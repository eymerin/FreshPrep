import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { alertsWith, alertsWithout, isNewRecipes } from './recipeAlerts';
import { unscheduledServings } from '../utils/servings';
import { Recipe, RecipeVariant, Ingredient, ComponentSlot, SlotOption, PreparedMeal, PrepEvent, ScheduledMeal, MealTime, PlanEntry, PendingPrep, StorageType, UserPrefs, IngredientNutrition, FoodRecord, NotificationSettings, AppNotification, UserProfile, NutritionGoals, PendingCelebration, RecipeDetails } from '../types';
import { SEED_RECIPES, SHELF_LIFE_DAYS } from '../data/seed';
import { withStarterCooking } from '../data/starterCooking';
import { addDays, format, parseISO, differenceInDays } from '../utils/dates';
import { computeRecipeNutrientsPerServing, servesOf } from '../utils/nutrition';
import { cleanRecipeDetails } from '../utils/recipeDetails';
import { track, trackDaily, useActivityStore, BatchOutcome, EatSource } from '../analytics/activity';
import { widgetEntryId } from '../integrations/hub/events';
import { useEatUndo, type EatUndo } from './eatUndo';
import { offerUndo } from './undo';
import { useShoppingDone, type ShoppingDone } from './shoppingDone';

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

/** Roughly when each meal is eaten, for one marked on a later day. */
const MEAL_HOURS: Record<MealTime, number> = { breakfast: 8, lunch: 12, snack: 15, dinner: 18 };

// ── Ingredient library helpers ────────────────────────────────────────────────

function normName(name: string): string {
  return name.toLowerCase().trim();
}

function recordFromNutrition(n: IngredientNutrition): FoodRecord {
  return { fdcId: n.fdcId, foodDescription: n.foodDescription, per100g: n.per100g };
}

// Propagate per100g / fdcId / foodDescription to every ingredient with the same

// Build the initial library from seed recipe data so it's populated on first load.
function buildLibraryFromRecipes(recipes: Recipe[]): Record<string, FoodRecord> {
  const lib: Record<string, FoodRecord> = {};
  for (const r of recipes) {
    const items = [
      ...r.coreIngredients,
      ...r.variants.flatMap(v => v.additionalIngredients),
      ...(r.slots ?? []).flatMap(s => s.options),
    ];
    for (const item of items) {
      const key = normName(item.name);
      if (item.nutrition && !lib[key]) lib[key] = recordFromNutrition(item.nutrition);
    }
  }
  return lib;
}

/** False once the meal was unscheduled, swapped or its batch removed: there is nothing left to restore. */
export function canUndoEat(s: Pick<AppState, 'scheduledMeals' | 'preparedMeals' | 'eatenScheduledIds'>, offer: EatUndo): boolean {
  return s.eatenScheduledIds.includes(offer.scheduledId)
    && s.scheduledMeals.some((m) => m.id === offer.scheduledId && m.preparedMealId === offer.preparedMealId)
    && s.preparedMeals.some((m) => m.id === offer.preparedMealId);
}

/** False once one of the moved meals was prepped or removed: the plan can't be put back as it was. */
export function canUndoShopping(s: Pick<AppState, 'pendingPreps'>, done: ShoppingDone): boolean {
  return done.moved.every((m) => s.pendingPreps.some((p) => p.id === m.id));
}

/** A planned meal as it goes to Prep, or null while its variant or build isn't picked. Prep asks which of several picks was used. */
function toPending(entry: PlanEntry, recipe: Recipe): PendingPrep | null {
  const base = { id: uid(), recipeId: recipe.id, recipeName: recipe.name, servings: entry.servings };
  if (recipe.type === 'composed') {
    const slotPicks: Record<string, string[]> = {};
    for (const slot of recipe.slots ?? []) {
      const picks = entry.slotPicks[slot.id] ?? [];
      if (picks.length > 0) slotPicks[slot.id] = [...picks];
    }
    return Object.keys(slotPicks).length > 0 ? { ...base, slotPicks } : null;
  }
  const selected = recipe.variants.filter((v) => entry.selectedVariantIds.includes(v.id));
  if (selected.length === 0) return recipe.variants.length > 0 ? null : base;
  if (selected.length === 1) return { ...base, variantId: selected[0].id, variantName: selected[0].name };
  return { ...base, pendingVariants: selected.map((v) => ({ id: v.id, name: v.name })) };
}

/** What a recipe is used for: cooked meals outlive it, meals not cooked yet don't. */
export function recipeUse(s: Pick<AppState, 'planEntries' | 'pendingPreps' | 'preparedMeals'>, id: string) {
  return {
    uncooked: {
      planned: s.planEntries.filter((e) => e.recipeId === id),
      toPrep: s.pendingPreps.filter((p) => p.recipeId === id),
    },
    mealsLeft: s.preparedMeals.reduce((n, m) => (m.recipeId === id ? n + m.servingsRemaining : n), 0),
  };
}

interface AppState {
  // ── Recipes ────────────────────────────────────────────────
  recipes: Recipe[];
  addRecipe: (name: string, description: string, type?: 'standard' | 'composed', serves?: number) => string;
  updateRecipe: (id: string, name: string, description: string) => void;
  updateRecipeServings: (id: string, serves: number) => void;
  updateRecipeTags: (id: string, tags: string[]) => void;
  /** Steps, photo URL and cook time. Empty values are removed rather than stored. */
  updateRecipeDetails: (id: string, details: RecipeDetails) => void;
  /** Food already cooked from it stays, and so do its scheduled meals. Undo is offered for a moment. */
  /** `takenBack`: removed by the app that sent it, which has been told it's gone, so no undo is offered. */
  deleteRecipe: (id: string, takenBack?: boolean) => void;
  /** Adds a recipe received through the Hub; library entries are only added, never overwritten. */
  importHubRecipe: (recipe: Recipe, libraryAdds: Record<string, FoodRecord>) => void;
  /** Received recipes not opened yet: marked New and listed first. */
  unopenedRecipeIds: string[];
  /** The recipe list was seen, so the alert about new recipes has done its job. */
  markReceivedSeen: () => void;

  addCoreIngredient: (recipeId: string, name: string, quantity: string, category?: string, nutrition?: IngredientNutrition) => void;
  updateCoreIngredient: (recipeId: string, ingId: string, name: string, quantity: string) => void;
  deleteCoreIngredient: (recipeId: string, ingId: string) => void;
  setIngredientNutrition: (recipeId: string, ingId: string, nutrition: IngredientNutrition | undefined) => void;
  setVariantIngredientNutrition: (recipeId: string, variantId: string, ingId: string, nutrition: IngredientNutrition | undefined) => void;
  setSlotOptionNutrition: (recipeId: string, slotId: string, optionName: string, nutrition: IngredientNutrition | undefined) => void;

  addVariant: (recipeId: string, name: string) => string;
  updateVariantName: (recipeId: string, variantId: string, name: string) => void;
  deleteVariant: (recipeId: string, variantId: string) => void;

  addVariantIngredient: (recipeId: string, variantId: string, name: string, quantity: string, category?: string, nutrition?: IngredientNutrition) => void;
  updateVariantIngredient: (recipeId: string, variantId: string, ingId: string, name: string, quantity: string, category?: string) => void;
  deleteVariantIngredient: (recipeId: string, variantId: string, ingId: string) => void;
  /** Put back an ingredient or variant removed moments ago (undo), at its old position. */
  restoreIngredient: (recipeId: string, variantId: string | null, ing: Ingredient, index: number) => void;
  restoreVariant: (recipeId: string, variant: RecipeVariant, index: number) => void;

  // Composed recipe slot management
  addSlot: (recipeId: string, label: string) => void;
  updateSlotLabel: (recipeId: string, slotId: string, label: string) => void;
  deleteSlot: (recipeId: string, slotId: string) => void;
  addSlotOption: (recipeId: string, slotId: string, name: string, quantity: string, category?: string, nutrition?: IngredientNutrition) => void;
  deleteSlotOption: (recipeId: string, slotId: string, optionName: string) => void;

  // ── Plan entries ──────────────────────────────────────────
  planEntries: PlanEntry[];
  addPlanEntry: (recipeId: string) => void;
  removePlanEntry: (entryId: string) => void;
  updatePlanServings: (entryId: string, servings: number) => void;
  togglePlanVariant: (entryId: string, variantId: string) => void;
  togglePlanSlotOption: (entryId: string, slotId: string, option: string) => void;
  clearPlan: () => void;

  collapsedEntries: Record<string, boolean>;
  toggleEntryCollapsed: (entryId: string) => void;

  // ── Plan sub-tab + shopping sort ──────────────────────────
  planSubTab: 'picks' | 'shopping';
  setPlanSubTab: (tab: 'picks' | 'shopping') => void;
  shoppingSortMode: 'recipe' | 'category';
  setShoppingSortMode: (mode: 'recipe' | 'category') => void;

  // ── Calendar ───────────────────────────────────────────────
  calendarSubTab: 'daily' | 'weekly';
  setCalendarSubTab: (tab: 'daily' | 'weekly') => void;
  eatenScheduledIds: string[];
  /** Marks a scheduled meal eaten and takes its serving, together and only once. `at` is when it was eaten (epoch ms). */
  eatScheduledMeal: (scheduledId: string, source?: EatSource, at?: number) => void;
  /** Takes back the last meal marked eaten in the app, while that's still offered (see eatUndo.ts). */
  undoEatScheduledMeal: () => void;

  // ── Recipes navigation ─────────────────────────────────────
  recipesSelectedId: string | null;
  setRecipesSelectedId: (id: string | null) => void;

  // ── Shopping list UI state ─────────────────────────────────
  shoppingGrabbed: string[];
  shoppingChosen: Record<string, string>;
  shoppingCollapsed: Record<string, boolean>;
  setShoppingGrabbed: (keys: string[]) => void;
  setShoppingChosen: (chosen: Record<string, string>) => void;
  setShoppingCollapsed: (collapsed: Record<string, boolean>) => void;
  resetShoppingState: () => void;

  // ── Prep queue ─────────────────────────────────────────────
  pendingPreps: PendingPrep[];
  addPendingPreps: (preps: PendingPrep[]) => void;
  /** Moves the planned meals to Prep. Meals with no variant or build picked stay in the plan. */
  finishShopping: () => void;
  /** Puts the plan and its ticks back, while none of the moved meals was prepped or removed (canUndoShopping). */
  undoFinishShopping: () => void;
  markPrepComplete: (pendingId: string, storage: StorageType, finalSlotPicks?: Record<string, string>, finalVariantId?: string) => void;
  removePendingPrep: (pendingId: string) => void;

  // ── Prep ───────────────────────────────────────────────────
  preparedMeals: PreparedMeal[];
  logPrepEvent: (event: PrepEvent) => void;
  // outcome: how a batch with servings left ended. Ignored when it is used up.
  removePreparedMeal: (mealId: string, outcome?: 'ate' | 'tossed') => void;
  /** Moves some or all of a fridge batch to the freezer. Part of one becomes its own batch. */
  freezeMeal: (mealId: string, servings: number) => void;

  // ── Schedule ───────────────────────────────────────────────
  scheduledMeals: ScheduledMeal[];
  scheduleMeal: (date: string, mealTime: MealTime, preparedMealId: string) => void;
  unscheduleMeal: (scheduledMealId: string) => void;
  swapScheduledMeal: (scheduledMealId: string, newPreparedMealId: string) => void;

  // ── Freshness helpers ──────────────────────────────────────
  getFreshnessStatus: (meal: PreparedMeal) => 'fresh' | 'expiring' | 'expired';
  getExpirationDate: (meal: PreparedMeal) => string;
  getDaysRemaining: (meal: PreparedMeal) => number;

  // ── Profile & goals ────────────────────────────────────────
  userProfile: UserProfile;
  updateUserProfile: (p: Partial<UserProfile>) => void;
  nutritionGoals: NutritionGoals;
  updateNutritionGoals: (g: Partial<NutritionGoals>) => void;

  // ── Onboarding ─────────────────────────────────────────────
  onboardingComplete: boolean;
  userPrefs: UserPrefs | null;
  completeOnboarding: (prefs: UserPrefs) => void;
  updateUserPrefs: (p: Partial<UserPrefs>) => void;

  // ── Stats ──────────────────────────────────────────────────
  mealsEatenAllTime: number;
  prepSessionsLogged: number;
  mealEatenDates: string[];

  // ── Notifications ──────────────────────────────────────────
  notificationSettings: NotificationSettings;
  updateNotificationSettings: (s: Partial<NotificationSettings>) => void;
  appNotifications: AppNotification[];
  addAppNotification: (n: Omit<AppNotification, 'id' | 'timestamp' | 'read'>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  lastNotifiedAt: Record<'expiry' | 'inventory', number | null>;
  setLastNotifiedAt: (type: 'expiry' | 'inventory', ts: number) => void;

  // ── Ingredient library ─────────────────────────────────────
  // Maps normalised ingredient name → shared food record.
  // Ensures the same ingredient always references the same USDA food
  // across all recipes, while each recipe keeps its own portion data.
  ingredientLibrary: Record<string, FoodRecord>;
  setLibraryEntry: (name: string, record: FoodRecord) => void;
  removeLibraryEntry: (name: string) => void;

  // ── Measurement preference ─────────────────────────────────
  measurementUnit: 'metric' | 'imperial';
  setMeasurementUnit: (unit: 'metric' | 'imperial') => void;

  // ── Collection ────────────────────────────────────────────────
  unlockedMessageIds: string[];
  pendingCelebrations: PendingCelebration[];
  prepEventDates: string[];
  dismissCelebration: () => void;

  // ── UI hints ───────────────────────────────────────────────
  insightsTipSeen: boolean;
  markInsightsTipSeen: () => void;
}


export const STORE_VERSION = 6;

// Older saved data, brought up to the current version. Exported for tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- its shape depends on the version that saved it
export function migrateStore(persisted: any, storedVersion: number) {
  const saved = migrateTo5(persisted, storedVersion);
  if (storedVersion >= 6 || !Array.isArray(saved.recipes)) return saved;
  // The starter recipes came without cooking steps.
  return { ...saved, recipes: (saved.recipes as Recipe[]).map((r) => withStarterCooking(r, SEED_RECIPES)) };
}

function migrateTo5(persisted: Parameters<typeof migrateStore>[0], storedVersion: number) {
  if (storedVersion < 3) {
    return {
      ...persisted,
      recipes: SEED_RECIPES,
      ingredientLibrary: buildLibraryFromRecipes(SEED_RECIPES),
    };
  }
  if (storedVersion < 4) {
    // Remove seeded demo data — users now start with a clean slate
    return {
      ...persisted,
      preparedMeals: [],
      scheduledMeals: [],
      eatenScheduledIds: [],
      mealEatenDates: [],
      mealsEatenAllTime: 0,
      prepSessionsLogged: 0,
      unlockedMessageIds: [],
      pendingCelebrations: [],
      prepEventDates: [],
    };
  }
  if (storedVersion < 5 && persisted.recipes) {
    // Received recipes used to carry a "New" tag that never went away. The mark that clears
    // when a recipe is opened replaces it, and recipes from before it don't count as new.
    return {
      ...persisted,
      recipes: (persisted.recipes as Recipe[]).map((r) =>
        r.hubImport ? { ...r, tags: r.tags?.filter((t) => t !== 'New') } : r
      ),
    };
  }
  return persisted;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
  // ── Recipes ────────────────────────────────────────────────
  recipes: SEED_RECIPES,

  addRecipe: (name, description, type = 'standard', serves) => {
    const id = uid();
    const defaultServes = serves ?? (type === 'composed' ? 1 : 4);
    set((s) => ({ recipes: [...s.recipes, { id, name, description, type, serves: defaultServes, coreIngredients: [], variants: [], slots: type === 'composed' ? [] : undefined }] }));
    trackDaily({ k: 'feature_used', feature: 'recipe_created' });
    return id;
  },

  updateRecipe: (id, name, description) => {
    set((s) => ({ recipes: s.recipes.map((r) => r.id === id ? { ...r, name, description } : r) }));
  },

  updateRecipeServings: (id, serves) => {
    set((s) => ({ recipes: s.recipes.map((r) => r.id === id ? { ...r, serves: Math.max(1, serves) } : r) }));
  },

  updateRecipeTags: (id, tags) => {
    set((s) => ({ recipes: s.recipes.map((r) => r.id === id ? { ...r, tags } : r) }));
  },

  updateRecipeDetails: (id, details) => {
    set((s) => ({ recipes: s.recipes.map((r) => r.id === id ? cleanRecipeDetails({ ...r, ...details }) : r) }));
  },

  deleteRecipe: (id, takenBack) => {
    const before = get();
    const index = before.recipes.findIndex((r) => r.id === id);
    if (index < 0) return;
    const recipe = before.recipes[index];
    const { uncooked } = recipeUse(before, id);
    set((s) => ({
      recipes: s.recipes.filter((r) => r.id !== id),
      // Cooked batches carry their own name and nutrition, so they don't need the recipe.
      preparedMeals: s.preparedMeals.map((m) => m.recipeId === id && !m.recipeName ? { ...m, recipeName: recipe.name } : m),
      // Meals not cooked yet do need it.
      planEntries: s.planEntries.filter((e) => e.recipeId !== id),
      pendingPreps: s.pendingPreps.filter((p) => p.recipeId !== id),
      recipesSelectedId: s.recipesSelectedId === id ? null : s.recipesSelectedId,
      unopenedRecipeIds: s.unopenedRecipeIds.filter((x) => x !== id),
      appNotifications: alertsWithout(id, s.appNotifications, s.recipes),
    }));
    if (takenBack) return;
    offerUndo({
      text: `Deleted ${recipe.name}`,
      undone: `${recipe.name} is back`,
      ms: 10_000,
      run: () => set((s) => {
        if (s.recipes.some((r) => r.id === id)) return {};
        // Added to what is there now, so anything done since the delete is kept.
        const back = <T extends { id: string }>(now: T[], old: T[]) => [...now, ...old.filter((o) => !now.some((n) => n.id === o.id))];
        return {
          recipes: [...s.recipes.slice(0, index), recipe, ...s.recipes.slice(index)],
          planEntries: back(s.planEntries, uncooked.planned),
          pendingPreps: back(s.pendingPreps, uncooked.toPrep),
          unopenedRecipeIds: before.unopenedRecipeIds.includes(id) ? [...s.unopenedRecipeIds, id] : s.unopenedRecipeIds,
        };
      }),
    });
  },

  importHubRecipe: (recipe, libraryAdds) => {
    set((s) => ({
      recipes: [...s.recipes, recipe],
      ingredientLibrary: { ...libraryAdds, ...s.ingredientLibrary },
      unopenedRecipeIds: [...s.unopenedRecipeIds, recipe.id],
      appNotifications: s.notificationSettings.enabled ? alertsWith(recipe, s.appNotifications, s.recipes) : s.appNotifications,
    }));
    trackDaily({ k: 'feature_used', feature: 'recipe_imported' });
  },
  unopenedRecipeIds: [],
  markReceivedSeen: () => set((s) => (s.appNotifications.some(isNewRecipes)
    ? { appNotifications: s.appNotifications.map((n) => (isNewRecipes(n) ? { ...n, read: true } : n)) }
    : {})),

  addCoreIngredient: (recipeId, name, quantity, category, nutrition) => {
    const ing: Ingredient = { id: uid(), name, quantity, ...(category ? { category } : {}), ...(nutrition ? { nutrition } : {}) };
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId ? { ...r, coreIngredients: [...r.coreIngredients, ing] } : r
      ),
    }));
  },

  updateCoreIngredient: (recipeId, ingId, name, quantity) => {
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId
          ? { ...r, coreIngredients: r.coreIngredients.map((i) => i.id === ingId ? { ...i, name, quantity } : i) }
          : r
      ),
    }));
  },

  deleteCoreIngredient: (recipeId, ingId) => {
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId ? { ...r, coreIngredients: r.coreIngredients.filter((i) => i.id !== ingId) } : r
      ),
    }));
  },

  setIngredientNutrition: (recipeId, ingId, nutrition) => {
    set((s) => {
      const ingName = s.recipes.find(r => r.id === recipeId)
        ?.coreIngredients.find(i => i.id === ingId)?.name ?? '';
      // First apply the change, then sync the food record across all matching ingredient names
      const patched = s.recipes.map((r) =>
        r.id === recipeId
          ? { ...r, coreIngredients: r.coreIngredients.map((i) => i.id === ingId ? { ...i, nutrition } : i) }
          : r
      );
      if (!nutrition || !ingName) return { recipes: patched };
      const record = recordFromNutrition(nutrition);
      // Update library for suggestions only — do NOT sync back to other recipes
      return {
        recipes: patched,
        ingredientLibrary: { ...s.ingredientLibrary, [normName(ingName)]: record },
      };
    });
  },

  setVariantIngredientNutrition: (recipeId, variantId, ingId, nutrition) => {
    set((s) => {
      const ingName = s.recipes.find(r => r.id === recipeId)
        ?.variants.find(v => v.id === variantId)
        ?.additionalIngredients.find(i => i.id === ingId)?.name ?? '';
      const patched = s.recipes.map((r) =>
        r.id === recipeId
          ? {
              ...r,
              variants: r.variants.map((v) =>
                v.id === variantId
                  ? { ...v, additionalIngredients: v.additionalIngredients.map((i) => i.id === ingId ? { ...i, nutrition } : i) }
                  : v
              ),
            }
          : r
      );
      if (!nutrition || !ingName) return { recipes: patched };
      const record = recordFromNutrition(nutrition);
      return {
        recipes: patched,
        ingredientLibrary: { ...s.ingredientLibrary, [normName(ingName)]: record },
      };
    });
  },

  setSlotOptionNutrition: (recipeId, slotId, optionName, nutrition) => {
    set((s) => {
      const patched = s.recipes.map((r) =>
        r.id === recipeId
          ? {
              ...r,
              slots: (r.slots ?? []).map((slot) =>
                slot.id === slotId
                  ? { ...slot, options: slot.options.map((o) => o.name === optionName ? { ...o, nutrition } : o) }
                  : slot
              ),
            }
          : r
      );
      if (!nutrition || !optionName) return { recipes: patched };
      const record = recordFromNutrition(nutrition);
      return {
        recipes: patched,
        ingredientLibrary: { ...s.ingredientLibrary, [normName(optionName)]: record },
      };
    });
  },

  addVariant: (recipeId, name) => {
    const id = uid();
    const variant: RecipeVariant = { id, name, additionalIngredients: [] };
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId ? { ...r, variants: [...r.variants, variant] } : r
      ),
    }));
    return id;
  },

  updateVariantName: (recipeId, variantId, name) => {
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId
          ? { ...r, variants: r.variants.map((v) => v.id === variantId ? { ...v, name } : v) }
          : r
      ),
    }));
  },

  deleteVariant: (recipeId, variantId) => {
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId ? { ...r, variants: r.variants.filter((v) => v.id !== variantId) } : r
      ),
    }));
  },

  addVariantIngredient: (recipeId, variantId, name, quantity, category, nutrition) => {
    const ing: Ingredient = { id: uid(), name, quantity, ...(category ? { category } : {}), ...(nutrition ? { nutrition } : {}) };
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId
          ? {
              ...r,
              variants: r.variants.map((v) =>
                v.id === variantId ? { ...v, additionalIngredients: [...v.additionalIngredients, ing] } : v
              ),
            }
          : r
      ),
    }));
  },

  updateVariantIngredient: (recipeId, variantId, ingId, name, quantity) => {
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId
          ? {
              ...r,
              variants: r.variants.map((v) =>
                v.id === variantId
                  ? { ...v, additionalIngredients: v.additionalIngredients.map((i) => i.id === ingId ? { ...i, name, quantity } : i) }
                  : v
              ),
            }
          : r
      ),
    }));
  },

  restoreIngredient: (recipeId, variantId, ing, index) => {
    const insert = (list: Ingredient[]) =>
      list.some((i) => i.id === ing.id) ? list : [...list.slice(0, index), ing, ...list.slice(index)];
    set((s) => ({
      recipes: s.recipes.map((r) => {
        if (r.id !== recipeId) return r;
        if (!variantId) return { ...r, coreIngredients: insert(r.coreIngredients) };
        return {
          ...r,
          variants: r.variants.map((v) => v.id === variantId ? { ...v, additionalIngredients: insert(v.additionalIngredients) } : v),
        };
      }),
    }));
  },

  restoreVariant: (recipeId, variant, index) => {
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId && !r.variants.some((v) => v.id === variant.id)
          ? { ...r, variants: [...r.variants.slice(0, index), variant, ...r.variants.slice(index)] }
          : r
      ),
    }));
  },

  deleteVariantIngredient: (recipeId, variantId, ingId) => {
    set((s) => ({
      recipes: s.recipes.map((r) =>
        r.id === recipeId
          ? {
              ...r,
              variants: r.variants.map((v) =>
                v.id === variantId
                  ? { ...v, additionalIngredients: v.additionalIngredients.filter((i) => i.id !== ingId) }
                  : v
              ),
            }
          : r
      ),
    }));
  },

  // ── Composed recipe slot management ───────────────────────
  addSlot: (recipeId, label) => {
    const slot: ComponentSlot = { id: uid(), label, options: [] };
    set((s) => ({ recipes: s.recipes.map((r) => r.id === recipeId ? { ...r, slots: [...(r.slots || []), slot] } : r) }));
  },

  updateSlotLabel: (recipeId, slotId, label) => {
    set((s) => ({
      recipes: s.recipes.map((r) => r.id === recipeId
        ? { ...r, slots: (r.slots || []).map((s) => s.id === slotId ? { ...s, label } : s) }
        : r),
    }));
  },

  deleteSlot: (recipeId, slotId) => {
    set((s) => ({ recipes: s.recipes.map((r) => r.id === recipeId ? { ...r, slots: (r.slots || []).filter((s) => s.id !== slotId) } : r) }));
  },

  addSlotOption: (recipeId, slotId, name, quantity, category, nutrition) => {
    const opt: SlotOption = { name, quantity, ...(category ? { category } : {}), ...(nutrition ? { nutrition } : {}) };
    set((s) => ({
      recipes: s.recipes.map((r) => r.id === recipeId
        ? { ...r, slots: (r.slots || []).map((s) => s.id === slotId ? { ...s, options: [...s.options, opt] } : s) }
        : r),
    }));
  },

  deleteSlotOption: (recipeId, slotId, optionName) => {
    set((s) => ({
      recipes: s.recipes.map((r) => r.id === recipeId
        ? { ...r, slots: (r.slots || []).map((s) => s.id === slotId ? { ...s, options: s.options.filter((o) => o.name !== optionName) } : s) }
        : r),
    }));
  },

  // ── Plan entries ──────────────────────────────────────────
  planEntries: [],

  addPlanEntry: (recipeId) => {
    set((s) => {
      const serves = s.recipes.find(r => r.id === recipeId)?.serves ?? 1;
      return { planEntries: [...s.planEntries, { id: uid(), recipeId, servings: serves, selectedVariantIds: [], slotPicks: {} }] };
    });
  },

  removePlanEntry: (entryId) => {
    set((s) => {
      const collapsedEntries = { ...s.collapsedEntries };
      delete collapsedEntries[entryId];
      return { planEntries: s.planEntries.filter((e) => e.id !== entryId), collapsedEntries };
    });
  },

  updatePlanServings: (entryId, servings) => {
    set((s) => ({
      planEntries: s.planEntries.map((e) => e.id === entryId ? { ...e, servings } : e),
    }));
  },

  togglePlanVariant: (entryId, variantId) => {
    set((s) => ({
      planEntries: s.planEntries.map((e) => {
        if (e.id !== entryId) return e;
        // Single-select: clicking the selected variant deselects it; clicking another replaces it
        return {
          ...e,
          selectedVariantIds: e.selectedVariantIds.includes(variantId) ? [] : [variantId],
        };
      }),
    }));
  },

  togglePlanSlotOption: (entryId, slotId, option) => {
    set((s) => ({
      planEntries: s.planEntries.map((e) => {
        if (e.id !== entryId) return e;
        const current = e.slotPicks[slotId] || [];
        return {
          ...e,
          slotPicks: {
            ...e.slotPicks,
            [slotId]: current.includes(option) ? current.filter((o) => o !== option) : [...current, option],
          },
        };
      }),
    }));
  },

  clearPlan: () => set({ planEntries: [], collapsedEntries: {} }),

  collapsedEntries: {},

  toggleEntryCollapsed: (entryId) => {
    set((s) => ({
      collapsedEntries: { ...s.collapsedEntries, [entryId]: !s.collapsedEntries[entryId] },
    }));
  },

  // ── Plan sub-tab ───────────────────────────────────────────
  planSubTab: 'picks',
  setPlanSubTab: (tab) => set({ planSubTab: tab }),
  shoppingSortMode: 'category',
  setShoppingSortMode: (mode) => set({ shoppingSortMode: mode }),

  calendarSubTab: 'daily',
  setCalendarSubTab: (tab) => set({ calendarSubTab: tab }),
  eatenScheduledIds: [],
  eatScheduledMeal: (id, source = 'app', at) => {
    const st = get();
    const slot = st.scheduledMeals.find((m) => m.id === id);
    // Taps can arrive twice, or from both the widget and the app: one meal is one serving.
    if (!slot || st.eatenScheduledIds.includes(id)) return;
    const batch = st.preparedMeals.find((m) => m.id === slot.preparedMealId);
    // A meal remembered later counts on its own day.
    const ownDay = slot.date < format(new Date()) ? parseISO(slot.date).setHours(MEAL_HOURS[slot.mealTime]) : Date.now();
    const eatenAt = Math.min(at ?? ownDay, Date.now());
    const eatenDate = format(new Date(eatenAt));
    const activityId = track({
      k: 'meal_eaten',
      batchId: slot.preparedMealId,
      recipeId: batch?.recipeId,
      date: slot.date,
      mealTime: slot.mealTime,
      source,
    }, eatenAt, source === 'widget' ? widgetEntryId(id) : undefined);
    if (source === 'widget') trackDaily({ k: 'feature_used', feature: 'widget' });
    set((s) => ({
      preparedMeals: s.preparedMeals.map((m) =>
        m.id === slot.preparedMealId ? { ...m, servingsRemaining: Math.max(0, m.servingsRemaining - 1) } : m
      ),
      eatenScheduledIds: [...s.eatenScheduledIds, id],
      mealsEatenAllTime: s.mealsEatenAllTime + 1,
      mealEatenDates: [...s.mealEatenDates, eatenDate],
    }));
    // Widget taps are applied when the app opens, long after the tap, so only taps here offer undo.
    if (source === 'app') {
      useEatUndo.getState().setOffer({
        scheduledId: id,
        preparedMealId: slot.preparedMealId,
        mealName: batch?.recipeName ?? 'Meal',
        activityId,
        eatenDate,
        tookServing: (batch?.servingsRemaining ?? 0) > 0,
      });
    }
  },
  undoEatScheduledMeal: () => {
    const { offer, setOffer } = useEatUndo.getState();
    if (!offer) return;
    if (canUndoEat(get(), offer)) {
      set((s) => {
        const dateIndex = s.mealEatenDates.lastIndexOf(offer.eatenDate);
        return {
          preparedMeals: s.preparedMeals.map((m) =>
            m.id === offer.preparedMealId && offer.tookServing ? { ...m, servingsRemaining: m.servingsRemaining + 1 } : m
          ),
          eatenScheduledIds: s.eatenScheduledIds.filter((x) => x !== offer.scheduledId),
          mealsEatenAllTime: Math.max(0, s.mealsEatenAllTime - 1),
          mealEatenDates: s.mealEatenDates.filter((_, i) => i !== dateIndex),
        };
      });
      useActivityStore.getState().remove(offer.activityId);
    }
    // Last, because clearing the offer is what lets the Hub hear about the meal.
    setOffer(null);
  },

  recipesSelectedId: null,
  setRecipesSelectedId: (id) => set((s) => ({
    recipesSelectedId: id,
    unopenedRecipeIds: s.unopenedRecipeIds.filter((x) => x !== id),
  })),

  // ── Shopping list UI state ─────────────────────────────────
  shoppingGrabbed: [],
  shoppingChosen: {},
  shoppingCollapsed: {},
  setShoppingGrabbed: (keys) => {
    if (keys.length > get().shoppingGrabbed.length) trackDaily({ k: 'feature_used', feature: 'shopping_list' });
    set({ shoppingGrabbed: keys });
  },
  setShoppingChosen: (chosen) => set({ shoppingChosen: chosen }),
  setShoppingCollapsed: (collapsed) => set({ shoppingCollapsed: collapsed }),
  resetShoppingState: () => set({ shoppingGrabbed: [], shoppingChosen: {}, shoppingCollapsed: {} }),

  // ── Prep queue ─────────────────────────────────────────────
  pendingPreps: [],

  addPendingPreps: (preps) => {
    set((s) => ({ pendingPreps: [...s.pendingPreps, ...preps] }));
  },

  finishShopping: () => {
    const { planEntries, recipes, shoppingGrabbed, shoppingChosen, shoppingCollapsed, collapsedEntries } = get();
    const moved: PendingPrep[] = [];
    const keptEntries: PlanEntry[] = [];
    const kept: string[] = [];
    for (const entry of planEntries) {
      const recipe = recipes.find((r) => r.id === entry.recipeId);
      if (!recipe) continue;
      const pending = toPending(entry, recipe);
      if (pending) moved.push(pending);
      else { keptEntries.push(entry); kept.push(recipe.name); }
    }
    const before = { planEntries, grabbed: shoppingGrabbed, chosen: shoppingChosen, collapsed: shoppingCollapsed, collapsedEntries };
    if (moved.length === 0) {
      if (kept.length > 0) useShoppingDone.setState({ done: { moved, kept, before, activityId: '' } });
      return;
    }
    const activityId = track({ k: 'plan_queued', entries: moved.length, servings: moved.reduce((n, q) => n + q.servings, 0) });
    set((s) => ({
      pendingPreps: [...s.pendingPreps, ...moved],
      planEntries: keptEntries,
      shoppingGrabbed: s.shoppingGrabbed.filter((key) => keptEntries.some((e) => key.startsWith(`${e.id}-`))),
      shoppingChosen: {},
      shoppingCollapsed: {},
      collapsedEntries: Object.fromEntries(Object.entries(s.collapsedEntries).filter(([id]) => keptEntries.some((e) => e.id === id))),
    }));
    useShoppingDone.setState({ done: { moved, kept, before, activityId } });
  },

  undoFinishShopping: () => {
    const { done, clear } = useShoppingDone.getState();
    if (!done) return;
    clear();
    if (!canUndoShopping(get(), done)) return;
    const { before } = done;
    set((s) => ({
      pendingPreps: s.pendingPreps.filter((p) => !done.moved.some((m) => m.id === p.id)),
      // Meals added to the plan since stay. A recipe deleted since doesn't come back through its plan entry.
      planEntries: [
        ...before.planEntries.filter((e) => s.recipes.some((r) => r.id === e.recipeId)).map((e) => s.planEntries.find((x) => x.id === e.id) ?? e),
        ...s.planEntries.filter((e) => !before.planEntries.some((x) => x.id === e.id)),
      ],
      shoppingGrabbed: [...new Set([...before.grabbed, ...s.shoppingGrabbed])],
      shoppingChosen: before.chosen,
      shoppingCollapsed: before.collapsed,
      collapsedEntries: { ...before.collapsedEntries, ...s.collapsedEntries },
    }));
    useActivityStore.getState().remove(done.activityId);
  },

  markPrepComplete: (pendingId, storage, finalSlotPicks, finalVariantId) => {
    const { pendingPreps, recipes } = get();
    const pending = pendingPreps.find((p) => p.id === pendingId);
    if (!pending) return;

    const recipe = recipes.find((r) => r.id === pending.recipeId);
    if (!recipe) return;

    let variantName: string;
    let variantId: string | undefined;

    if (recipe.type === 'composed') {
      const picks = finalSlotPicks || {};
      variantName = (recipe.slots || [])
        .map((s) => picks[s.id] || (pending.slotPicks?.[s.id]?.[0] ?? ''))
        .filter(Boolean)
        .join(' · ');
    } else {
      const vid = finalVariantId || pending.variantId;
      const variant = recipe.variants.find((v) => v.id === vid);
      variantId = vid;
      variantName = variant?.name || pending.variantName || '';
    }

    const resolvedSlotPicks: Record<string, string> | undefined =
      recipe.type === 'composed'
        ? Object.fromEntries(
            Object.entries(finalSlotPicks || pending.slotPicks || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])
          )
        : undefined;

    const meal: PreparedMeal = {
      id: uid(),
      prepEventId: uid(),
      recipeId: pending.recipeId,
      variantId,
      recipeName: pending.recipeName,
      variantName,
      servingsTotal: pending.servings,
      servingsRemaining: pending.servings,
      prepDate: format(new Date()),
      storage,
      nutrientsPerServing: computeRecipeNutrientsPerServing(recipe, servesOf(recipe), variantId, resolvedSlotPicks) ?? undefined,
    };

    track({
      k: 'prep_logged', batchId: meal.id, recipeId: meal.recipeId, recipeName: meal.recipeName,
      servings: meal.servingsTotal, storage, planned: true,
    });
    const today = meal.prepDate;
    set((s) => ({
      preparedMeals: [meal, ...s.preparedMeals],
      pendingPreps: s.pendingPreps.filter((p) => p.id !== pendingId),
      prepSessionsLogged: s.prepSessionsLogged + 1,
      prepEventDates: s.prepEventDates.includes(today) ? s.prepEventDates : [...s.prepEventDates, today],
    }));
  },

  removePendingPrep: (pendingId) => {
    const index = get().pendingPreps.findIndex((p) => p.id === pendingId);
    if (index < 0) return;
    const pending = get().pendingPreps[index];
    set((s) => ({ pendingPreps: s.pendingPreps.filter((p) => p.id !== pendingId) }));
    offerUndo({
      text: `Removed ${pending.recipeName}`,
      undone: `${pending.recipeName} is back in Prep`,
      run: () => set((s) => (s.recipes.some((r) => r.id === pending.recipeId)
        ? { pendingPreps: [...s.pendingPreps.slice(0, index), pending, ...s.pendingPreps.slice(index)] } : s)),
    });
  },

  // ── Prep ───────────────────────────────────────────────────
  preparedMeals: [],

  logPrepEvent: (event) => {
    const recipe = get().recipes.find((r) => r.id === event.recipeId);
    if (!recipe) return;

    let variantName: string;
    if (recipe.type === 'composed' && event.slotPicks) {
      variantName = (recipe.slots || [])
        .map((s) => event.slotPicks![s.id])
        .filter(Boolean)
        .join(' · ');
    } else {
      const variant = recipe.variants.find((v) => v.id === event.variantId);
      if (!variant && recipe.variants.length > 0) return;
      variantName = variant?.name || '';
    }

    const meal: PreparedMeal = {
      id: uid(),
      prepEventId: event.id,
      recipeId: event.recipeId,
      variantId: event.variantId,
      recipeName: recipe.name,
      variantName,
      servingsTotal: event.servings,
      servingsRemaining: event.servings,
      prepDate: event.prepDate,
      storage: event.storage,
      nutrientsPerServing: computeRecipeNutrientsPerServing(recipe, servesOf(recipe), event.variantId, event.slotPicks) ?? undefined,
    };
    track({
      k: 'prep_logged', batchId: meal.id, recipeId: meal.recipeId, recipeName: meal.recipeName,
      servings: meal.servingsTotal, storage: meal.storage, planned: false,
    });
    const today = format(new Date());
    set((s) => ({
      preparedMeals: [meal, ...s.preparedMeals],
      prepSessionsLogged: s.prepSessionsLogged + 1,
      prepEventDates: s.prepEventDates.includes(today) ? s.prepEventDates : [...s.prepEventDates, today],
    }));

  },

  removePreparedMeal: (mealId, outcome) => {
    if (outcome === 'ate') {
      // All eaten, so its meals up to today were too, each on its own day.
      const { scheduledMeals, eatenScheduledIds, eatScheduledMeal } = get();
      const until = format(new Date());
      const waiting = scheduledMeals
        .filter((s) => s.preparedMealId === mealId && s.date <= until && !eatenScheduledIds.includes(s.id))
        .sort((a, b) => a.date.localeCompare(b.date));
      const left = get().preparedMeals.find((m) => m.id === mealId)?.servingsRemaining ?? 0;
      for (const slot of waiting.slice(0, left)) eatScheduledMeal(slot.id);
      if (waiting.length > 0) useEatUndo.getState().setOffer(null);
    }
    const st = get();
    const meal = st.preparedMeals.find((m) => m.id === mealId);
    let ateToday: string[] = [];
    if (meal) {
      if (outcome === 'ate') {
        ateToday = Array(meal.servingsRemaining).fill(format(new Date()));
        // Without the batch, so nobody's nutrition for today gets a whole batch added to it.
        for (let i = 0; i < ateToday.length; i++) track({ k: 'meal_eaten', recipeId: meal.recipeId, source: 'app' });
      }
      const expired = st.getDaysRemaining(meal) <= 0;
      const result: BatchOutcome =
        meal.servingsRemaining === 0 ? 'finished'
        : outcome === 'ate' ? 'ate'
        : expired ? 'expired'
        : 'tossed';
      track({
        k: 'batch_closed', batchId: meal.id, recipeId: meal.recipeId, recipeName: meal.recipeName,
        outcome: result, servingsLeft: meal.servingsRemaining,
        ageDays: Math.max(0, differenceInDays(new Date(), parseISO(meal.prepDate))),
        storage: meal.storage,
      });
      // Future slots for this batch are cancelled, not missed.
      const today = format(new Date());
      for (const slot of st.scheduledMeals) {
        if (slot.preparedMealId === mealId && slot.date >= today && !st.eatenScheduledIds.includes(slot.id)) {
          track({ k: 'meal_unscheduled', batchId: mealId, date: slot.date, mealTime: slot.mealTime });
        }
      }
    }
    set((s) => ({
      preparedMeals: s.preparedMeals.filter((m) => m.id !== mealId),
      scheduledMeals: s.scheduledMeals.filter((s) => s.preparedMealId !== mealId),
      mealsEatenAllTime: s.mealsEatenAllTime + ateToday.length,
      mealEatenDates: [...s.mealEatenDates, ...ateToday],
    }));
  },

  freezeMeal: (mealId, servings) => {
    const st = get();
    const meal = st.preparedMeals.find((m) => m.id === mealId);
    if (!meal || meal.storage === 'frozen' || st.getDaysRemaining(meal) <= 0) return;
    const n = Math.min(Math.max(1, servings), meal.servingsRemaining);
    if (meal.servingsRemaining <= 0) return;
    const all = n === meal.servingsRemaining;
    const frozenId = all ? mealId : uid();
    const activityId = track({ k: 'batch_frozen', batchId: mealId, servings: n, ...(all ? {} : { newBatchId: frozenId }) });
    // The fridge part keeps the earliest slots it has food for. Later ones move with the frozen part.
    const waiting = st.scheduledMeals
      .filter((s) => s.preparedMealId === mealId && !st.eatenScheduledIds.includes(s.id))
      .sort((a, b) => a.date.localeCompare(b.date) || MEAL_HOURS[a.mealTime] - MEAL_HOURS[b.mealTime]);
    const moved = all ? [] : waiting.slice(meal.servingsRemaining - n).slice(0, n).map((s) => s.id);
    set((s) => ({
      preparedMeals: all
        ? s.preparedMeals.map((m) => (m.id === mealId ? { ...m, storage: 'frozen' as const } : m))
        : s.preparedMeals.flatMap((m) => (m.id === mealId ? [
            { ...m, servingsTotal: m.servingsTotal - n, servingsRemaining: m.servingsRemaining - n },
            { ...m, id: frozenId, storage: 'frozen' as const, servingsTotal: n, servingsRemaining: n },
          ] : [m])),
      scheduledMeals: s.scheduledMeals.map((x) => (moved.includes(x.id) ? { ...x, preparedMealId: frozenId } : x)),
    }));
    offerUndo({
      text: `Froze ${n} ${meal.recipeName}`,
      undone: `${meal.recipeName} is back in the fridge`,
      run: () => {
        const frozen = get().preparedMeals.find((m) => m.id === frozenId);
        if (!frozen || !get().preparedMeals.some((m) => m.id === mealId)) return;
        set((s) => ({
          preparedMeals: all
            ? s.preparedMeals.map((m) => (m.id === mealId ? { ...m, storage: meal.storage } : m))
            : s.preparedMeals.filter((m) => m.id !== frozenId).map((m) => (m.id === mealId
              ? { ...m, servingsTotal: m.servingsTotal + n, servingsRemaining: m.servingsRemaining + frozen.servingsRemaining } : m)),
          scheduledMeals: s.scheduledMeals.map((x) => (x.preparedMealId === frozenId ? { ...x, preparedMealId: mealId } : x)),
        }));
        useActivityStore.getState().remove(activityId);
      },
    });
  },

  // ── Schedule ───────────────────────────────────────────────
  scheduledMeals: [],

  scheduleMeal: (date, mealTime, preparedMealId) => {
    const existing = get().scheduledMeals.find((s) => s.date === date && s.mealTime === mealTime);
    if (existing) track({ k: 'meal_unscheduled', batchId: existing.preparedMealId, date, mealTime });
    track({ k: 'meal_scheduled', batchId: preparedMealId, date, mealTime });
    if (existing) {
      set((s) => ({
        scheduledMeals: s.scheduledMeals.map((s) => s.id === existing.id ? { ...s, preparedMealId } : s),
      }));
    } else {
      set((s) => ({
        scheduledMeals: [...s.scheduledMeals, { id: uid(), date, mealTime, preparedMealId }],
      }));
    }
  },

  unscheduleMeal: (scheduledMealId) => {
    const before = get();
    const slot = before.scheduledMeals.find((m) => m.id === scheduledMealId);
    if (!slot) return;
    const wasEaten = before.eatenScheduledIds.includes(slot.id);
    // A day that's over was missed, not cancelled.
    const activityId = slot.date >= format(new Date())
      ? track({ k: 'meal_unscheduled', batchId: slot.preparedMealId, date: slot.date, mealTime: slot.mealTime })
      : null;
    set((s) => ({
      scheduledMeals: s.scheduledMeals.filter((m) => m.id !== scheduledMealId),
      eatenScheduledIds: s.eatenScheduledIds.filter((id) => id !== scheduledMealId),
    }));
    const name = before.preparedMeals.find((m) => m.id === slot.preparedMealId)?.recipeName ?? 'Meal';
    offerUndo({
      text: `Removed ${name}`,
      undone: `${name} is back`,
      run: () => {
        const s = get();
        const batch = s.preparedMeals.find((m) => m.id === slot.preparedMealId);
        if (!batch || s.scheduledMeals.some((m) => m.date === slot.date && m.mealTime === slot.mealTime)) return;
        // Its serving may have gone to another day since.
        if (!wasEaten && unscheduledServings(batch, s.scheduledMeals, s.eatenScheduledIds) === 0) return;
        set({
          scheduledMeals: [...s.scheduledMeals, slot],
          eatenScheduledIds: wasEaten ? [...s.eatenScheduledIds, slot.id] : s.eatenScheduledIds,
        });
        if (activityId) useActivityStore.getState().remove(activityId);
      },
    });
  },

  swapScheduledMeal: (scheduledMealId, newPreparedMealId) => {
    const slot = get().scheduledMeals.find((m) => m.id === scheduledMealId);
    if (slot) {
      track({ k: 'meal_unscheduled', batchId: slot.preparedMealId, date: slot.date, mealTime: slot.mealTime });
      track({ k: 'meal_scheduled', batchId: newPreparedMealId, date: slot.date, mealTime: slot.mealTime });
    }
    set((s) => ({
      scheduledMeals: s.scheduledMeals.map((s) =>
        s.id === scheduledMealId ? { ...s, preparedMealId: newPreparedMealId } : s
      ),
    }));
  },

  // ── Freshness helpers ──────────────────────────────────────
  getFreshnessStatus: (meal) => {
    const days = get().getDaysRemaining(meal);
    const total = SHELF_LIFE_DAYS[meal.storage];
    if (days <= 0) return 'expired';
    if (days / total <= 0.25) return 'expiring';
    return 'fresh';
  },

  getExpirationDate: (meal) => {
    return format(addDays(parseISO(meal.prepDate), SHELF_LIFE_DAYS[meal.storage]));
  },

  getDaysRemaining: (meal) => {
    return differenceInDays(addDays(parseISO(meal.prepDate), SHELF_LIFE_DAYS[meal.storage]), new Date());
  },

  // ── Profile & goals ────────────────────────────────────────
  userProfile: { name: '', joinedAt: Date.now() },
  updateUserProfile: (p) => set((s) => ({ userProfile: { ...s.userProfile, ...p } })),
  nutritionGoals: { calories: null, protein: null, carbs: null, fat: null },
  updateNutritionGoals: (g) => {
    set((s) => ({ nutritionGoals: { ...s.nutritionGoals, ...g } }));
  },

  // ── Onboarding ─────────────────────────────────────────────
  onboardingComplete: false,
  userPrefs: null,
  completeOnboarding: (prefs) => set({ onboardingComplete: true, userPrefs: prefs }),
  updateUserPrefs: (p) => set((s) => s.userPrefs ? { userPrefs: { ...s.userPrefs, ...p } } : {}),

  // ── Stats (start empty — earned by real user actions) ──────
  mealsEatenAllTime: 0,
  prepSessionsLogged: 0,
  mealEatenDates: [],

  // ── Notifications ──────────────────────────────────────────
  notificationSettings: {
    enabled: true,
    expiryEnabled: true,
    expiryThresholdDays: 2,
    inventoryEnabled: true,
    inventoryThreshold: 3,
    preferredHour: 8,
    minIntervalHours: 24,
  },
  updateNotificationSettings: (s) => set((state) => ({
    notificationSettings: { ...state.notificationSettings, ...s },
  })),
  appNotifications: [],
  addAppNotification: (n) => set((s) => ({
    appNotifications: [
      { ...n, id: uid(), timestamp: Date.now(), read: false },
      ...s.appNotifications,
    ].slice(0, 50), // keep last 50
  })),
  markNotificationRead: (id) => set((s) => ({
    appNotifications: s.appNotifications.map((n) => n.id === id ? { ...n, read: true } : n),
  })),
  markAllNotificationsRead: () => set((s) => ({
    appNotifications: s.appNotifications.map((n) => ({ ...n, read: true })),
  })),
  clearNotifications: () => set({ appNotifications: [] }),
  lastNotifiedAt: { expiry: null, inventory: null },
  setLastNotifiedAt: (type, ts) => set((s) => ({
    lastNotifiedAt: { ...s.lastNotifiedAt, [type]: ts },
  })),

  // ── Ingredient library ─────────────────────────────────────
  ingredientLibrary: buildLibraryFromRecipes(SEED_RECIPES),
  setLibraryEntry: (name, record) => set((s) => ({
    ingredientLibrary: { ...s.ingredientLibrary, [normName(name)]: record },
  })),
  removeLibraryEntry: (name) => set((s) => {
    const lib = { ...s.ingredientLibrary };
    delete lib[normName(name)];
    return { ingredientLibrary: lib };
  }),

  // ── Measurement preference ─────────────────────────────────
  measurementUnit: 'imperial',
  setMeasurementUnit: (unit) => set({ measurementUnit: unit }),

  // ── Collection ────────────────────────────────────────────────
  unlockedMessageIds: [],
  pendingCelebrations: [],
  prepEventDates: [],
  dismissCelebration: () => set((s) => ({ pendingCelebrations: s.pendingCelebrations.slice(1) })),

  // ── UI hints ───────────────────────────────────────────────
  insightsTipSeen: false,
  markInsightsTipSeen: () => set({ insightsTipSeen: true }),
    }),
    {
      name: 'freshprep-store',
      version: STORE_VERSION,
      migrate: migrateStore,
    }
  )
);
