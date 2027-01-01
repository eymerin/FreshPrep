// What the Android home screen widgets show. Pure functions: no storage, no plugin calls.

import type { MealTime, PlanEntry, PreparedMeal, Recipe, ScheduledMeal } from '../types';
import { addDays, format } from '../utils/dates';
import { servingWords } from '../utils/nutrition';
import { scaleQuantity } from '../utils/scale';

/** Days sent ahead, today included, so the widget is right after midnight without the app opening. */
export const WIDGET_DAYS = 7;

const SLOTS: MealTime[] = ['breakfast', 'lunch', 'snack', 'dinner'];
const SLOT_LABELS: Record<MealTime, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' };

export interface WidgetMeal {
  id: string;      // scheduled meal id, sent back when it's marked eaten
  slot: string;
  name: string;
  kcal?: number;   // per serving, when known
  macros?: string; // the rest of that serving: "32g protein · 40g carbs · 18g fat"
  eaten: boolean;
}

export interface ShoppingItem {
  key: string;
  name: string;
  quantity: string;
  grabbed: boolean;
}

export interface MealsState {
  scheduledMeals: ScheduledMeal[];
  preparedMeals: Pick<PreparedMeal, 'id' | 'recipeName' | 'nutrientsPerServing'>[];
  eatenScheduledIds: string[];
}

export interface ShoppingState {
  planEntries: PlanEntry[];
  recipes: Recipe[];
  shoppingGrabbed: string[];
}

/**
 * Planned meals by local date, in meal order. Every day in range has a key: an empty list means
 * nothing is planned, while a missing date means the widget has no data for it.
 */
export function buildMealsByDate(state: MealsState, now: Date): Record<string, WidgetMeal[]> {
  const batches = new Map(state.preparedMeals.map((m) => [m.id, m]));
  const eaten = new Set(state.eatenScheduledIds);
  const days: Record<string, WidgetMeal[]> = {};

  for (let i = 0; i < WIDGET_DAYS; i++) {
    const date = format(addDays(now, i));
    days[date] = state.scheduledMeals
      .filter((s) => s.date === date)
      .sort((a, b) => SLOTS.indexOf(a.mealTime) - SLOTS.indexOf(b.mealTime))
      .flatMap((s) => {
        const batch = batches.get(s.preparedMealId);
        if (!batch) return [];
        const kcal = batch.nutrientsPerServing?.calories;
        return [{
          id: s.id,
          slot: SLOT_LABELS[s.mealTime],
          name: batch.recipeName,
          ...(kcal != null ? { kcal: Math.round(kcal), macros: servingWords(batch.nutrientsPerServing!).slice(1).map((w) => `${w.value} ${w.label}`).join(' · ') } : {}),
          eaten: eaten.has(s.id),
        }];
      });
  }
  return days;
}

/** A flat shopping list from the current plan. Keys match the ones the Plan screen uses. */
export function buildShoppingItems(state: ShoppingState): ShoppingItem[] {
  const items: ShoppingItem[] = [];
  const grabbed = new Set(state.shoppingGrabbed);

  for (const entry of state.planEntries) {
    const recipe = state.recipes.find((r) => r.id === entry.recipeId);
    if (!recipe) continue;
    const add = (id: string, name: string, quantity: string) => {
      const key = `${entry.id}-${id}`;
      items.push({
        key,
        name,
        quantity: scaleQuantity(quantity, entry.servings / Math.max(1, recipe.serves ?? 1)),
        grabbed: grabbed.has(key),
      });
    };

    if (recipe.type === 'composed' && recipe.slots) {
      for (const slot of recipe.slots) {
        for (const pick of entry.slotPicks[slot.id] || []) {
          add(`${slot.id}-${pick}`, pick, slot.options.find((o) => o.name === pick)?.quantity ?? '');
        }
      }
    } else {
      for (const ing of recipe.coreIngredients) add(`core-${ing.id}`, ing.name, ing.quantity);
      for (const variant of recipe.variants) {
        if (!entry.selectedVariantIds.includes(variant.id)) continue;
        for (const ing of variant.additionalIngredients) add(`${variant.id}-${ing.id}`, ing.name, ing.quantity);
      }
    }
  }
  return items;
}

/** The app's checked-off keys after what was checked or unchecked on the widget. */
export function applyShoppingChanges(grabbed: string[], changes: Record<string, boolean>): string[] {
  const next = new Set(grabbed);
  for (const [key, on] of Object.entries(changes)) {
    if (on) next.add(key);
    else next.delete(key);
  }
  return [...next];
}
