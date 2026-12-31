import { expect, it } from 'vitest';
import { justPlanned } from './weekPlanned';
import { weekOf } from '../utils/dates';
import type { ScheduledMeal } from '../types';

const week = weekOf('2026-12-31');
const meal = (date: string, n: number): ScheduledMeal => ({ id: `${date}-${n}`, date, mealTime: 'lunch', preparedMealId: 'a' });

it('starts the week on Monday, across a new year', () => {
  expect(week[0]).toBe('2026-12-28');
  expect(week[6]).toBe('2027-01-03');
});

it('counts the week as planned only for the change that reaches the target', () => {
  const two = [meal(week[0], 1), meal(week[3], 2)];
  const three = [...two, meal(week[6], 3)];
  expect(justPlanned(two, three, week, 3)).toBe(3);
  expect(justPlanned([], two, week, 3)).toBeNull();
  expect(justPlanned(three, [...three, meal(week[1], 4)], week, 3)).toBeNull();
  expect(justPlanned(three, two, week, 3)).toBeNull();
});

it('ignores meals of another week, and people without a target', () => {
  const two = [meal(week[0], 1), meal(week[3], 2)];
  expect(justPlanned(two, [...two, meal('2027-01-04', 3)], week, 3)).toBeNull();
  expect(justPlanned([], two, week, undefined)).toBeNull();
});
