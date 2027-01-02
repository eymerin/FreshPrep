import { expect, it } from 'vitest';
import type { ScheduledMeal, UserPrefs } from '../types';
import { listMealTimes, MEAL_TIMES, shownMealTimes } from './mealTimes';

const prefs: UserPrefs = { mealsPerWeek: 5, mealTypes: ['dinner', 'lunch'] };
const snack: ScheduledMeal = { id: 's', date: '2026-12-30', mealTime: 'snack', preparedMealId: 'b' };

it('shows the chosen meals in meal order, and any that has food in it', () => {
  expect(shownMealTimes(prefs, [], ['2026-12-30'])).toEqual(['lunch', 'dinner']);
  expect(shownMealTimes(prefs, [snack], ['2026-12-30'])).toEqual(['lunch', 'snack', 'dinner']);
  expect(shownMealTimes(prefs, [snack], ['2026-12-31'])).toEqual(['lunch', 'dinner']);
});

it('shows every meal to someone who skipped setup', () => {
  expect(shownMealTimes(null, [], [])).toEqual(MEAL_TIMES);
});

it('names what is left out', () => {
  expect(listMealTimes(['breakfast', 'snack'])).toBe('breakfast or snack');
  expect(listMealTimes(['breakfast', 'lunch', 'snack'])).toBe('breakfast, lunch or snack');
});
