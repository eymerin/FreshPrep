// Turns FreshPrep's own records into Hub events. Pure functions: no storage, no network.
//
// FreshPrep already keeps an activity log (src/analytics/activity.ts), so most events are a
// straight translation of it. Event ids come from the source record (see makeEvent), so
// translating the whole history again produces the same ids and the outbox skips them.

import type { ActivityEvent } from '../../analytics/activity';
import type { NutritionGoals, PreparedMeal, Recipe, ScheduledMeal, UserPrefs } from '../../types';
import { localDate, makeEvent, type AnyHubEvent, type Macros } from './contracts/index.ts';

const APP = 'freshprep' as const;

export type FreshPrepSnapshot = {
  recipes: Pick<Recipe, 'id' | 'name'>[];
  preparedMeals: Pick<PreparedMeal, 'id' | 'recipeName' | 'nutrientsPerServing'>[];
  userPrefs: Pick<UserPrefs, 'mealsPerWeek'> | null;
  nutritionGoals: NutritionGoals;
  scheduledMeals?: ScheduledMeal[];
  eatenScheduledIds?: string[];
};

/** Makes an event key from a record and what it now says. The app's comes from createRevisions, so going back to an earlier value is sent too. */
export type Revise = (record: string, content: unknown) => string;
const byContent: Revise = (record, content) => `${record}:${JSON.stringify(content)}`;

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

const MEAL_ORDER = ['breakfast', 'lunch', 'snack', 'dinner'];

/** Each day's planned meals, today and the week ahead. A day with none is sent too, so a cleared plan clears there. */
export function mealPlanEvents(snap: FreshPrepSnapshot, now: Date = new Date(), revise: Revise = byContent): AnyHubEvent[] {
  const { scheduledMeals, eatenScheduledIds = [] } = snap;
  if (!scheduledMeals) return [];
  return Array.from({ length: 8 }, (_, i) => {
    const date = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
    const meals = scheduledMeals
      .filter((s) => s.date === date)
      .sort((a, b) => MEAL_ORDER.indexOf(a.mealTime) - MEAL_ORDER.indexOf(b.mealTime))
      .flatMap((s) => {
        const meal = snap.preparedMeals.find((m) => m.id === s.preparedMealId);
        if (!meal) return [];
        const kcal = meal.nutrientsPerServing?.calories;
        return [{ name: meal.recipeName, mealTime: s.mealTime, ...(kcal != null ? { kcal } : {}), eaten: eatenScheduledIds.includes(s.id) }];
      });
    return makeEvent(APP, 'meals.planned', revise(`plan:${date}`, meals), now, { date, meals });
  });
}

/** FreshPrep's goals as the Hub mirrors them. Unchanged goals aren't resent. */
export function goalEvent(snap: FreshPrepSnapshot, now: Date = new Date(), revise: Revise = byContent): AnyHubEvent | null {
  if (!snap.userPrefs) return null;
  const payload = {
    app: APP,
    mealsPerWeek: snap.userPrefs.mealsPerWeek,
    nutritionGoals: { ...snap.nutritionGoals },
  };
  return makeEvent(APP, 'goal.synced', revise('goal', payload), now, payload);
}

/** Everything FreshPrep knows, as Hub events. Safe to call repeatedly (ids are stable). */
export function buildFreshPrepEvents(activity: ActivityEvent[], snap: FreshPrepSnapshot, now: Date = new Date(), revise: Revise = byContent): AnyHubEvent[] {
  const events = [...activity.flatMap((e) => activityToEvents(e, snap)), ...mealPlanEvents(snap, now, revise)];
  const goal = goalEvent(snap, now, revise);
  return goal ? [...events, goal] : events;
}
