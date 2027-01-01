import { describe, expect, it } from 'vitest';
import type { ActivityEvent } from '../../analytics/activity';
import { createOutbox, validateEvent, type KeyValueStore } from './contracts/index.ts';
import { buildFreshPrepEvents, type FreshPrepSnapshot } from './events';

const t = new Date(2026, 11, 14, 18, 30).getTime();

const snap: FreshPrepSnapshot = {
  recipes: [{ id: 'r1', name: 'Turkey Bolognese' }],
  preparedMeals: [{ id: 'b1', recipeName: 'Turkey Bolognese', nutrientsPerServing: { calories: 378, protein: 20, carbs: 53, fat: 9 } }],
  userPrefs: { mealsPerWeek: 10 },
  nutritionGoals: { calories: 2200, protein: 160, carbs: null, fat: null },
};

const log: ActivityEvent[] = [
  { id: 'a1', t, k: 'app_open' },
  { id: 'a2', t, k: 'prep_logged', batchId: 'b1', recipeId: 'r1', recipeName: 'Turkey Bolognese', servings: 6, storage: 'frozen', planned: true },
  { id: 'a3', t: t + 86_400_000, k: 'meal_eaten', batchId: 'b1', recipeId: 'r1', date: '2026-12-15', mealTime: 'lunch', source: 'app' },
  { id: 'a4', t: t + 2 * 86_400_000, k: 'meal_eaten', batchId: 'b1', recipeId: 'r1', source: 'widget' },
  { id: 'a5', t: t + 9 * 86_400_000, k: 'batch_expired', batchId: 'b1', recipeId: 'r1', recipeName: 'Turkey Bolognese', servingsLeft: 2, storage: 'frozen' },
  { id: 'a6', t: t + 9 * 86_400_000, k: 'batch_closed', batchId: 'b1', recipeId: 'r1', recipeName: 'Turkey Bolognese', outcome: 'expired', servingsLeft: 2, ageDays: 9, storage: 'frozen' },
];

const now = new Date(2026, 11, 16);

describe('mealPlanEvents', () => {
  const planned = (scheduledMeals: FreshPrepSnapshot['scheduledMeals'], eatenScheduledIds: string[] = []) =>
    buildFreshPrepEvents([], { ...snap, scheduledMeals, eatenScheduledIds }, new Date(2026, 11, 16)).filter((e) => e.type === 'meals.planned');

  it('sends today and the week ahead in meal order, eaten or not', () => {
    const meals = planned([
      { id: 's2', date: '2026-12-16', mealTime: 'dinner', preparedMealId: 'b1' },
      { id: 's1', date: '2026-12-16', mealTime: 'lunch', preparedMealId: 'b1' },
      { id: 's0', date: '2026-12-15', mealTime: 'lunch', preparedMealId: 'b1' }, // yesterday
      { id: 's3', date: '2026-12-16', mealTime: 'snack', preparedMealId: 'gone' }, // its batch was deleted
    ], ['s1']);
    for (const e of meals) expect(validateEvent(e)).toEqual([]);
    expect(meals).toHaveLength(8);
    expect(meals[0].payload).toEqual({ date: '2026-12-16', meals: [
      { name: 'Turkey Bolognese', mealTime: 'lunch', kcal: 378, protein: 20, carbs: 53, fat: 9, eaten: true },
      { name: 'Turkey Bolognese', mealTime: 'dinner', kcal: 378, protein: 20, carbs: 53, fat: 9, eaten: false },
    ] });
    expect(meals[1].payload).toEqual({ date: '2026-12-17', meals: [] });
  });
});

describe('buildFreshPrepEvents', () => {
  const events = buildFreshPrepEvents(log, snap, now);

  it('produces only valid events', () => {
    for (const e of events) expect(validateEvent(e)).toEqual([]);
  });

  it('translates the activity log', () => {
    expect(events.map((e) => e.type)).toEqual([
      'prep.completed', 'meal.eaten', 'meal.eaten', 'meal.expired', 'meal.expired', 'goal.synced',
    ]);
    expect(events[0].payload).toEqual({
      prepEventId: 'b1', recipeId: 'r1', recipeName: 'Turkey Bolognese', servings: 6, storage: 'frozen', prepDate: '2026-12-14',
    });
    expect(events[1].payload).toEqual({
      preparedMealId: 'b1', recipeId: 'r1', recipeName: 'Turkey Bolognese', mealTime: 'lunch', scheduledFor: '2026-12-15',
      nutrientsPerServing: { kcal: 378, protein: 20, carbs: 53, fat: 9 },
    });
    expect(events[1].localDate).toBe('2026-12-15');
  });

  it('counts each serving eaten separately but each expired batch once', () => {
    const eaten = events.filter((e) => e.type === 'meal.eaten');
    expect(new Set(eaten.map((e) => e.id)).size).toBe(2);
    const expired = events.filter((e) => e.type === 'meal.expired');
    expect(expired[0].id).toBe(expired[1].id);
  });

  it('gives the same ids every time, so re-running history adds nothing', () => {
    const again = buildFreshPrepEvents(log, snap, new Date(2027, 0, 1));
    expect(again.map((e) => e.id)).toEqual(events.map((e) => e.id));

    const data = new Map<string, string>();
    const store: KeyValueStore = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
    const box = createOutbox(store, 'test');
    expect(box.enqueue(events)).toBe(5); // the two meal.expired entries are one event
    expect(box.enqueue(again)).toBe(0);
  });

  it('only resends goals when they change', () => {
    const changed = buildFreshPrepEvents([], { ...snap, userPrefs: { mealsPerWeek: 12 } }, now);
    expect(changed[0].id).not.toBe(events[events.length - 1].id);
    expect(buildFreshPrepEvents([], { ...snap, userPrefs: null }, now)).toEqual([]);
  });
});
