import { describe, expect, it } from 'vitest';
import type { ActivityEvent } from '../../analytics/activity';
import { buildFreshPrepEvents } from './events';
import { HUB_SENDS, hubKeeps, privacyText } from './sharing';

// Every field events.ts can send, and the word in HUB_SENDS that covers it. Null: an id or a date
// that says nothing by itself.
const COVERED: Record<string, RegExp | null> = {
  prepEventId: null, preparedMealId: null, recipeId: null, app: null,
  recipeName: /recipe’s name/, name: /planned meals/i, servings: /servings/, storage: /fridge or freezer/, prepDate: /date/,
  mealTime: /meal time/, scheduledFor: /date/, date: /next 7 days/, eaten: /whether you’ve eaten it/, meals: /planned meals/i,
  nutrientsPerServing: /protein, carbs and fat/, kcal: /calories/, calories: /calories/, protein: /protein/, carbs: /carbs/, fat: /fat/,
  servingsLost: /servings lost/, mealsPerWeek: /meals a week/, nutritionGoals: /goals/,
};
const keysOf = (v: unknown): string[] =>
  Array.isArray(v) ? v.flatMap(keysOf) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...keysOf(x)]) : [];

describe('what FreshPrep says it shares', () => {
  const now = new Date(2026, 11, 30, 12);
  const t = now.getTime();
  const n = { calories: 500, protein: 30, carbs: 40, fat: 20 };
  const activity = [
    { id: 'a', t, k: 'prep_logged', batchId: 'b', recipeId: 'r', recipeName: 'Chili', servings: 4, storage: 'fridge' },
    { id: 'c', t, k: 'meal_eaten', batchId: 'b', recipeId: 'r', mealTime: 'dinner', date: '2026-12-30' },
    { id: 'd', t, k: 'batch_expired', batchId: 'b', recipeId: 'r', recipeName: 'Chili', servingsLeft: 2 },
  ] as unknown as ActivityEvent[];
  const events = buildFreshPrepEvents(activity, {
    recipes: [{ id: 'r', name: 'Chili' }],
    preparedMeals: [{ id: 'b', recipeName: 'Chili', nutrientsPerServing: n }],
    userPrefs: { mealsPerWeek: 5 },
    nutritionGoals: n,
    scheduledMeals: [{ id: 's', preparedMealId: 'b', date: '2026-12-30', mealTime: 'dinner' }],
  } as unknown as Parameters<typeof buildFreshPrepEvents>[1], now);

  it('covers every kind of event and every field that is sent', () => {
    expect(new Set(events.map((e) => e.type))).toEqual(new Set(['prep.completed', 'meal.eaten', 'meal.expired', 'meals.planned', 'goal.synced']));
    const text = HUB_SENDS.join('\n');
    for (const key of new Set(events.flatMap((e) => keysOf(e.payload)))) {
      expect(COVERED, `${key} is sent but not described`).toHaveProperty(key);
      if (COVERED[key]) expect(text, key).toMatch(COVERED[key]!);
    }
  });

  it('says what’s waiting is sent with the app closed only where that happens', () => {
    expect(hubKeeps(true)).toMatch(/while FreshPrep is closed/);
    expect(hubKeeps(false)).not.toMatch(/closed/);
  });

  it('never says nothing is shared while connected', () => {
    expect(privacyText(true).hub).toMatch(/also sends/);
    expect(`${privacyText(true).title}${privacyText(true).hub}`).not.toMatch(/nothing|stays/i);
  });
});
