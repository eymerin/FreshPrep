// What the Android home screen widgets show. Pure functions: no storage, no plugin calls.

import type { MealTime, PlanEntry, PreparedMeal, Recipe, ScheduledMeal } from '../types';
import { addDays, format } from '../utils/dates';
import { servingWords } from '../utils/nutrition';
import { doneLast } from '../utils/doneLast';
import { shoppingSections } from '../utils/shoppingList';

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
  heading?: boolean; // a store section, not something to buy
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

/** One merged row stands for several saved items. Their keys have no line breaks, so one joins them. */
const JOIN = '\n';

/** The app's own list by store section: the same merged rows in the same order, each section under a heading. */
export function buildShoppingItems(state: ShoppingState): ShoppingItem[] {
  const grabbed = new Set(state.shoppingGrabbed);
  return shoppingSections(state.planEntries, state.recipes, 'category').flatMap((section) => {
    const rows = section.items.flatMap((item) => {
      if (item.kind !== 'single' && item.kind !== 'merged') return [];
      const keys = item.kind === 'merged' ? item.mergedKeys : [item.key];
      return [{ key: keys.join(JOIN), name: item.name, quantity: item.quantity ?? '', grabbed: keys.every((k) => grabbed.has(k)) }];
    });
    return rows.length === 0 ? [] : [
      { key: `section:${section.title}`, name: section.title, quantity: '', grabbed: false, heading: true },
      ...doneLast(rows, (r) => r.grabbed),
    ];
  });
}

/** The app's checked-off keys after what was checked or unchecked on the widget. */
export function applyShoppingChanges(grabbed: string[], changes: Record<string, boolean>): string[] {
  const next = new Set(grabbed);
  for (const [row, on] of Object.entries(changes)) {
    for (const key of row.split(JOIN)) {
      if (on) next.add(key);
      else next.delete(key);
    }
  }
  return [...next];
}
