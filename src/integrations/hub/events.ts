// Turns FreshPrep's own records into Hub events. Pure functions: no storage, no network.
//
// FreshPrep already keeps an activity log (src/analytics/activity.ts), so most events are a
// straight translation of it. Event ids come from the source record (see makeEvent), so
// translating the whole history again produces the same ids and the outbox skips them.

import type { ActivityEvent } from '../../analytics/activity';
import type { NutritionGoals, PreparedMeal, Recipe, UserPrefs } from '../../types';
import { localDate, makeEvent, type AnyHubEvent, type Macros } from './contracts/index.ts';

const APP = 'freshprep' as const;

export type FreshPrepSnapshot = {
  recipes: Pick<Recipe, 'id' | 'name'>[];
  preparedMeals: Pick<PreparedMeal, 'id' | 'recipeName' | 'nutrientsPerServing'>[];
  userPrefs: Pick<UserPrefs, 'mealsPerWeek'> | null;
  nutritionGoals: NutritionGoals;
};

function macros(n: PreparedMeal['nutrientsPerServing']): Macros | undefined {
  return n ? { kcal: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat } : undefined;
}

/** One activity-log entry as zero or one Hub events. */
export function activityToEvents(e: ActivityEvent, snap: FreshPrepSnapshot): AnyHubEvent[] {
  switch (e.k) {
    case 'prep_logged':
      return [makeEvent(APP, 'prep.completed', e.batchId, e.t, {
        prepEventId: e.batchId,
        recipeId: e.recipeId,
        recipeName: e.recipeName,
        servings: e.servings,
        storage: e.storage,
        prepDate: localDate(new Date(e.t)),
      })];

    case 'meal_eaten': {
      const meal = e.batchId ? snap.preparedMeals.find((m) => m.id === e.batchId) : undefined;
      const recipeName = meal?.recipeName ?? snap.recipes.find((r) => r.id === e.recipeId)?.name;
      // Several servings of one batch can be eaten, so the log entry (not the batch) is the source.
      return [makeEvent(APP, 'meal.eaten', `${e.id}@${e.t}`, e.t, {
        ...(e.batchId ? { preparedMealId: e.batchId } : {}),
        ...(e.recipeId ? { recipeId: e.recipeId } : {}),
        ...(recipeName ? { recipeName } : {}),
        ...(e.mealTime ? { mealTime: e.mealTime } : {}),
        ...(e.date ? { scheduledFor: e.date } : {}),
        ...(meal?.nutrientsPerServing ? { nutrientsPerServing: macros(meal.nutrientsPerServing) } : {}),
      })];
    }

    // Expired and tossed-with-leftovers both mean servings lost. Keyed by batch, so a batch
    // reported by both entries is still one event.
    case 'batch_expired':
      return [makeEvent(APP, 'meal.expired', e.batchId, e.t, {
        preparedMealId: e.batchId, recipeId: e.recipeId, recipeName: e.recipeName, servingsLost: e.servingsLeft,
      })];
    case 'batch_closed':
      if ((e.outcome === 'expired' || e.outcome === 'tossed') && e.servingsLeft > 0) {
        return [makeEvent(APP, 'meal.expired', e.batchId, e.t, {
          preparedMealId: e.batchId, recipeId: e.recipeId, recipeName: e.recipeName, servingsLost: e.servingsLeft,
        })];
      }
      return [];

    default:
      return [];
  }
}

/** FreshPrep's goals as the Hub mirrors them. Same goals → same id, so unchanged goals aren't resent. */
export function goalEvent(snap: FreshPrepSnapshot, now: Date = new Date()): AnyHubEvent | null {
  if (!snap.userPrefs) return null;
  const payload = {
    app: APP,
    mealsPerWeek: snap.userPrefs.mealsPerWeek,
    nutritionGoals: { ...snap.nutritionGoals },
  };
  return makeEvent(APP, 'goal.synced', JSON.stringify(payload), now, payload);
}

/** Everything FreshPrep knows, as Hub events. Safe to call repeatedly (ids are stable). */
export function buildFreshPrepEvents(activity: ActivityEvent[], snap: FreshPrepSnapshot, now: Date = new Date()): AnyHubEvent[] {
  const events = activity.flatMap((e) => activityToEvents(e, snap));
  const goal = goalEvent(snap, now);
  return goal ? [...events, goal] : events;
}
