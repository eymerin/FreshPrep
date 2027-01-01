// Turns FreshPrep's own records into Hub events. Pure functions: no storage, no network.
//
// FreshPrep already keeps an activity log (src/analytics/activity.ts), so most events are a
// straight translation of it. Event ids come from the source record (see makeEvent), so
// translating the whole history again produces the same ids and the outbox skips them.

import type { ActivityEvent } from '../../analytics/activity';
import type { NutritionGoals, PreparedMeal, Recipe, ScheduledMeal, UserPrefs } from '../../types';
import { untimed, type PhoneTaps } from './contracts/client.ts';
import { localDate, makeEvent, type AnyHubEvent, type Macros } from './contracts/index.ts';

const APP = 'freshprep' as const;

export type FreshPrepSnapshot = {
  recipes: Pick<Recipe, 'id' | 'name'>[];
  preparedMeals: (Pick<PreparedMeal, 'id' | 'recipeName' | 'nutrientsPerServing'> & { recipeId?: string })[];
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

const FROM_WIDGET = 'widget-';
/** The log entry for a meal marked eaten on the widget. Fixed, because the phone may have sent it before the app knew. */
export const widgetEntryId = (scheduledId: string) => FROM_WIDGET + scheduledId;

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
      return [makeEvent(APP, 'meal.eaten', e.id.startsWith(FROM_WIDGET) ? e.id : `${e.id}@${e.t}`, e.t, {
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

const planRecord = (date: string) => `plan:${date}`;
/** Today and the week ahead. */
const planDays = (now: Date) => Array.from({ length: 8 }, (_, i) => localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)));

/** A day's planned meals in meal order, and the slot each one is in. */
function planFor({ scheduledMeals = [], eatenScheduledIds = [], preparedMeals }: FreshPrepSnapshot, date: string) {
  const slots = scheduledMeals
    .filter((s) => s.date === date && preparedMeals.some((m) => m.id === s.preparedMealId))
    .sort((a, b) => MEAL_ORDER.indexOf(a.mealTime) - MEAL_ORDER.indexOf(b.mealTime));
  const meals = slots.map((s) => {
    const meal = preparedMeals.find((m) => m.id === s.preparedMealId)!;
    return { name: meal.recipeName, mealTime: s.mealTime, ...macros(meal.nutrientsPerServing), eaten: eatenScheduledIds.includes(s.id) };
  });
  return { slots, meals };
}

/** Each day's planned meals, today and the week ahead. A day with none is sent too, so a cleared plan clears there. */
export function mealPlanEvents(snap: FreshPrepSnapshot, now: Date = new Date(), revise: Revise = byContent): AnyHubEvent[] {
  if (!snap.scheduledMeals) return [];
  return planDays(now).map((date) => {
    const { meals } = planFor(snap, date);
    return makeEvent(APP, 'meals.planned', revise(planRecord(date), meals), now, { date, meals });
  });
}

/**
 * What marking each planned meal eaten on the widget sends while the app is closed: the meal, and that
 * day's plan with it eaten. `revise` must be the app's own, and mealPlanEvents must have run with it.
 */
export function widgetTaps(snap: FreshPrepSnapshot, now: Date, revise: Revise): PhoneTaps {
  const out: Required<PhoneTaps> = { taps: {}, lists: {} };
  for (const date of planDays(now)) {
    const { slots, meals } = planFor(snap, date);
    const record = planRecord(date);
    slots.forEach((s, index) => {
      if (meals[index].eaten) return;
      const recipeId = snap.preparedMeals.find((m) => m.id === s.preparedMealId)?.recipeId;
      const [eaten] = activityToEvents({ id: widgetEntryId(s.id), t: now.getTime(), k: 'meal_eaten', batchId: s.preparedMealId, recipeId, date, mealTime: s.mealTime, source: 'widget' }, snap);
      out.taps[s.id] = { event: untimed(eaten), list: { record, index } };
      if (out.lists[record]) return;
      const { id: _id, ...event } = untimed(makeEvent(APP, 'meals.planned', '', now, { date, meals }));
      out.lists[record] = { n: Number(revise(record, meals).split('#').pop()), event };
    });
  }
  return out;
}

/** Notes a day's plan as it was after a tap at `at`, so the app's event for it is the one the phone made. */
export function notePlanAfterTap(snap: FreshPrepSnapshot, date: string, at: number, revise: (record: string, content: unknown, at: number) => string): void {
  revise(planRecord(date), planFor(snap, date).meals, at);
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
