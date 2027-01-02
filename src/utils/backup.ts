// The backup file: everything FreshPrep saves, written and read back. Pure: nothing is stored here.
//
// Reading is strict. Only the fields listed below are ever looked at, each must be what the app
// itself would have written, and one bad value refuses the whole file. So a damaged or made-up file
// can't half load or break a page, and nothing about the Hub sign-in can come in with one.

import type { ActivityEvent, useActivityStore } from '../analytics/activity';
import { migrateStore, STORE_VERSION, type useAppStore } from '../store';
import { BACKUP_NOTE } from '../integrations/hub/sharing';
import { cleanImageUrl } from './recipeDetails';

type AppState = ReturnType<typeof useAppStore.getState>;
type ActivityState = ReturnType<typeof useActivityStore.getState>;
type Data<T> = { [K in keyof T as T[K] extends (...args: never[]) => unknown ? never : K]: T[K] };

/** Which page, tab or group is open, and celebrations not shown yet. Not worth carrying to another phone. */
export const LEFT_OUT = [
  'recipesSelectedId', 'planSubTab', 'calendarSubTab', 'collapsedEntries', 'shoppingCollapsed', 'pendingCelebrations',
] as const satisfies readonly (keyof Data<AppState>)[];

export type BackupData = Omit<Data<AppState>, (typeof LEFT_OUT)[number]>;
export type BackupActivity = Data<ActivityState>;
export interface Backup { savedAt: number; data: BackupData; activity: BackupActivity }

/** Goes up only when an older FreshPrep couldn't read the file any more. */
export const FORMAT = 1;
/** Far more than the app can hold. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const PROBLEMS = {
  notOurs: 'That isn’t a FreshPrep backup. Nothing was changed.',
  tooBig: 'That file is too big to be a FreshPrep backup. Nothing was changed.',
  newer: 'That backup is from a newer FreshPrep. Update this one first. Nothing was changed.',
  damaged: 'That backup is damaged. Nothing was changed.',
  unreadable: 'That file couldn’t be read. Nothing was changed.',
  noRoom: 'There isn’t enough space for that backup. Nothing was changed.',
};

// ── What each value has to be ────────────────────────────────────────────────

class Bad extends Error {}
type Read<T> = (v: unknown) => T;

const when = <T>(ok: (v: unknown) => boolean): Read<T> => (v) => {
  if (!ok(v)) throw new Bad();
  return v as T;
};
const text = when<string>((v) => typeof v === 'string');
/** Meals saved by old versions can lack a name. */
const textIfAny: Read<string> = (v) => (v === undefined || v === null ? '' : text(v));
const id = when<string>((v) => typeof v === 'string' && v.length > 0);
const flag = when<boolean>((v) => typeof v === 'boolean');
/** A sum that went wrong is saved as null (JSON has no NaN). It must not make someone's own backup unreadable. */
const number: Read<number> = (v) => (v === null ? 0 : when<number>((x) => typeof x === 'number' && Number.isFinite(x))(v));
const amount = when<number>((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
const time = when<number>((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < Date.UTC(2200, 0));
const day = when<string>((v) => {
  if (typeof v !== 'string' || !/^(19|20|21)\d\d-\d\d-\d\d$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
});
const oneOf = <T extends string | number>(...values: T[]) => when<T>((v) => values.includes(v as T));
const orNull = <T>(read: Read<T>): Read<T | null> => (v) => (v === null ? null : read(v));
const list = <T>(read: Read<T>): Read<T[]> => (v) => {
  if (!Array.isArray(v)) throw new Bad();
  return v.map(read);
};
/** A list of things with ids, each id once. */
const things = <T extends { id: string }>(read: Read<T>): Read<T[]> => (v) => {
  const all = list(read)(v);
  if (new Set(all.map((x) => x.id)).size !== all.length) throw new Bad();
  return all;
};
const plain = (v: unknown): Record<string, unknown> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Bad();
  return v as Record<string, unknown>;
};
const map = <T>(read: Read<T>): Read<Record<string, T>> => (v) =>
  Object.fromEntries(Object.entries(plain(v)).map(([key, value]) => [key, read(value)]));

/** Marks a field that may be missing. */
const maybe = <T>(read: Read<T>): Read<T | undefined> => Object.assign((v: unknown) => read(v), { maybe: true });
type Fields<T> = { [K in keyof Required<T>]: Read<T[K]> };
/** Reads the listed fields and drops the rest. Every field of the type has to be listed. */
const object = <T>(fields: Fields<T>): Read<T> => (v) => {
  const from = plain(v);
  const out: Record<string, unknown> = {};
  for (const [key, read] of Object.entries(fields) as [string, Read<unknown> & { maybe?: boolean }][]) {
    const value = Object.prototype.hasOwnProperty.call(from, key) ? from[key] : undefined;
    if (value === undefined && read.maybe) continue;
    const result = read(value);
    if (result !== undefined) out[key] = result;
  }
  return out as T;
};

// ── What the app saves ───────────────────────────────────────────────────────

type Item<T> = T extends (infer U)[] ? U : never;
type Recipe = Item<AppState['recipes']>;
type Nutrition = NonNullable<Item<Recipe['coreIngredients']>['nutrition']>;

const mealTime = oneOf('breakfast' as const, 'lunch' as const, 'snack' as const, 'dinner' as const);
const storage = oneOf('refrigerated' as const, 'frozen' as const);
const nutrients = object<Nutrition['per100g']>({ calories: number, protein: number, carbs: number, fat: number });
const food = object<AppState['ingredientLibrary'][string]>({ fdcId: number, foodDescription: text, per100g: nutrients });
const nutrition = object<Nutrition>({
  fdcId: number, foodDescription: text, source: maybe(oneOf('usda' as const, 'manual' as const)),
  per100g: nutrients, gramsPerUnit: number, portionLabel: text,
});
const ingredient = object<Item<Recipe['coreIngredients']>>({
  id, name: text, quantity: text, category: maybe(text), nutrition: maybe(nutrition),
});
/** Only web links: anything else is left out, as it is when a recipe is edited. */
const link: Read<string | undefined> = (v) => cleanImageUrl(text(v));

const recipe = object<Recipe>({
  id, name: text, description: text, type: oneOf('standard' as const, 'composed' as const), serves: amount,
  tags: maybe(list(text)), steps: maybe(list(text)), image: maybe(link), minutes: maybe(amount),
  origin: maybe(object<NonNullable<Recipe['origin']>>({ app: text, id: text, url: maybe(link) })),
  servesEstimated: maybe(flag),
  hubImport: maybe(object<NonNullable<Recipe['hubImport']>>({ handoffId: id, importedAt: time, fingerprint: text })),
  coreIngredients: things(ingredient),
  variants: things(object<Item<Recipe['variants']>>({ id, name: text, additionalIngredients: things(ingredient) })),
  slots: maybe(things(object<Item<NonNullable<Recipe['slots']>>>({
    id, label: text,
    options: list(object<Item<Item<NonNullable<Recipe['slots']>>['options']>>({ name: text, quantity: text, category: maybe(text), nutrition: maybe(nutrition) })),
  }))),
});

const data = object<BackupData>({
  recipes: things(recipe),
  unopenedRecipeIds: list(id),
  planEntries: things(object<Item<AppState['planEntries']>>({ id, recipeId: id, servings: amount, selectedVariantIds: list(id), slotPicks: map(list(text)) })),
  shoppingSortMode: oneOf('recipe' as const, 'category' as const),
  shoppingGrabbed: list(text),
  shoppingChosen: map(text),
  pendingPreps: things(object<Item<AppState['pendingPreps']>>({
    id, recipeId: id, recipeName: text, servings: amount, variantId: maybe(id), variantName: maybe(text),
    pendingVariants: maybe(list(object<{ id: string; name: string }>({ id, name: text }))), slotPicks: maybe(map(list(text))),
  })),
  preparedMeals: things(object<Item<AppState['preparedMeals']>>({
    id, prepEventId: textIfAny, recipeId: text, variantId: maybe(text), recipeName: textIfAny, variantName: textIfAny,
    servingsTotal: amount, servingsRemaining: amount, prepDate: day, storage, nutrientsPerServing: maybe(nutrients),
  })),
  scheduledMeals: things(object<Item<AppState['scheduledMeals']>>({ id, date: day, mealTime, preparedMealId: id })),
  eatenScheduledIds: list(id),
  mealsEatenAllTime: amount,
  prepSessionsLogged: amount,
  mealEatenDates: list(day),
  prepEventDates: list(day),
  userProfile: object<AppState['userProfile']>({ name: text, joinedAt: time }),
  nutritionGoals: object<AppState['nutritionGoals']>({ calories: orNull(amount), protein: orNull(amount), carbs: orNull(amount), fat: orNull(amount) }),
  onboardingComplete: flag,
  userPrefs: orNull(object<NonNullable<AppState['userPrefs']>>({
    mealsPerWeek: amount, mealTypes: list(mealTime), prepFrequency: maybe(oneOf('1x' as const, '2x' as const, 'flexible' as const)),
  })),
  notificationSettings: object<AppState['notificationSettings']>({
    enabled: flag, expiryEnabled: flag, expiryThresholdDays: oneOf(1 as const, 2 as const, 3 as const), phoneExpiry: maybe(flag),
    inventoryEnabled: flag, inventoryThreshold: oneOf(2 as const, 3 as const, 5 as const),
    preferredHour: when<number>((v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 24),
    minIntervalHours: oneOf(4 as const, 8 as const, 24 as const),
  }),
  appNotifications: things(object<Item<AppState['appNotifications']>>({
    id, type: oneOf('expiry' as const, 'inventory' as const, 'recipes' as const), recipeIds: maybe(list(id)),
    title: text, body: text, timestamp: time, read: flag,
  })),
  lastNotifiedAt: object<AppState['lastNotifiedAt']>({ expiry: orNull(time), inventory: orNull(time) }),
  ingredientLibrary: map(food),
  measurementUnit: oneOf('metric' as const, 'imperial' as const),
  unlockedMessageIds: list(id),
  insightsTipSeen: flag,
});

const base = { id, t: time, backfill: maybe(flag) };
const slot = { batchId: id, date: day, mealTime };
const batch = { batchId: id, recipeId: text, recipeName: text, storage };
type Kind = ActivityEvent['k'];
type Of<K extends Kind> = Extract<ActivityEvent, { k: K }>;
const EVENTS: { [K in Kind]: Read<Of<K>> } = {
  app_open: object<Of<'app_open'>>({ ...base, k: oneOf('app_open' as const) }),
  plan_queued: object<Of<'plan_queued'>>({ ...base, k: oneOf('plan_queued' as const), entries: amount, servings: amount }),
  prep_logged: object<Of<'prep_logged'>>({ ...base, ...batch, k: oneOf('prep_logged' as const), servings: amount, planned: flag }),
  meal_scheduled: object<Of<'meal_scheduled'>>({ ...base, ...slot, k: oneOf('meal_scheduled' as const) }),
  meal_unscheduled: object<Of<'meal_unscheduled'>>({ ...base, ...slot, k: oneOf('meal_unscheduled' as const) }),
  meal_eaten: object<Of<'meal_eaten'>>({
    ...base, k: oneOf('meal_eaten' as const), batchId: maybe(id), recipeId: maybe(text), date: maybe(day), mealTime: maybe(mealTime),
    source: oneOf('app' as const, 'widget' as const),
  }),
  batch_expired: object<Of<'batch_expired'>>({ ...base, ...batch, k: oneOf('batch_expired' as const), servingsLeft: amount }),
  batch_frozen: object<Of<'batch_frozen'>>({ ...base, k: oneOf('batch_frozen' as const), batchId: id, servings: amount, newBatchId: maybe(id) }),
  batch_closed: object<Of<'batch_closed'>>({
    ...base, ...batch, k: oneOf('batch_closed' as const), servingsLeft: amount, ageDays: number,
    outcome: oneOf('finished' as const, 'ate' as const, 'tossed' as const, 'expired' as const),
  }),
  feature_used: object<Of<'feature_used'>>({
    ...base, k: oneOf('feature_used' as const),
    feature: oneOf('shopping_list' as const, 'widget' as const, 'recipe_created' as const, 'recipe_imported' as const),
  }),
};
const event: Read<ActivityEvent> = (v) => {
  const { k } = plain(v);
  if (typeof k !== 'string' || !Object.prototype.hasOwnProperty.call(EVENTS, k)) throw new Bad();
  return EVENTS[k as Kind](v);
};
const activity = object<BackupActivity>({
  events: things(event), trackingSince: orNull(time), backfilled: flag, dismissedTips: map(time),
});

// ── The file ─────────────────────────────────────────────────────────────────

const without = (state: object, keys: readonly string[]) =>
  Object.fromEntries(Object.entries(state).filter(([key, v]) => typeof v !== 'function' && !keys.includes(key)));

export const dataOf = (app: AppState) => without(app, LEFT_OUT) as BackupData;
export const activityOf = (log: ActivityState) => without(log, []) as unknown as BackupActivity;

export function buildBackup(app: AppState, log: ActivityState, now = new Date()): { name: string; text: string } {
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    name: `freshprep-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`,
    text: JSON.stringify({
      app: 'FreshPrep', format: FORMAT, storeVersion: STORE_VERSION, savedAt: now.toISOString(), note: BACKUP_NOTE,
      data: dataOf(app), activity: activityOf(log),
    }, null, 2),
  };
}

export function readBackup(raw: string): Backup | { error: string } {
  if (raw.length > MAX_FILE_BYTES) return { error: PROBLEMS.tooBig };
  let file: Record<string, unknown>;
  try {
    file = plain(JSON.parse(raw));
  } catch {
    return { error: PROBLEMS.notOurs };
  }
  const version = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;
  if (file.app !== 'FreshPrep' || !version(file.format) || !version(file.storeVersion)) return { error: PROBLEMS.notOurs };
  if (file.format > FORMAT || file.storeVersion > STORE_VERSION) return { error: PROBLEMS.newer };
  try {
    const savedAt = time(Date.parse(text(file.savedAt)));
    const all = data(migrateStore(plain(file.data), file.storeVersion));
    // A planned meal whose recipe isn't there couldn't be shown or cooked.
    const known = new Set(all.recipes.map((r) => r.id));
    return {
      savedAt,
      data: {
        ...all,
        planEntries: all.planEntries.filter((e) => known.has(e.recipeId)),
        pendingPreps: all.pendingPreps.filter((p) => known.has(p.recipeId)),
      },
      activity: activity(file.activity),
    };
  } catch {
    return { error: PROBLEMS.damaged };
  }
}

/** What to show side by side before a backup replaces anything. */
export function compare(here: Pick<Backup, 'data' | 'activity'>, file: Pick<Backup, 'data' | 'activity'>) {
  const rows: [string, (b: Pick<Backup, 'data' | 'activity'>) => number][] = [
    ['Recipes', (b) => b.data.recipes.length],
    ['Meals ready', (b) => b.data.preparedMeals.reduce((n, m) => n + m.servingsRemaining, 0)],
    ['Meals eaten', (b) => b.data.mealsEatenAllTime],
    ['Activity records', (b) => b.activity.events.length],
  ];
  return rows.map(([label, count]) => ({ label, here: count(here), file: count(file) }));
}
