import { describe, expect, it } from 'vitest';
import type { PreparedMeal, ScheduledMeal } from '../types';
import { unscheduledServings } from './servings';

const batch = (servingsRemaining: number) => ({ id: 'orzo', servingsRemaining }) as PreparedMeal;
const slot = (id: string, preparedMealId = 'orzo') => ({ id, preparedMealId, date: '2026-12-15', mealTime: 'lunch' }) as ScheduledMeal;

describe('unscheduledServings', () => {
  it('takes off slots still to be eaten, for this batch only', () => {
    expect(unscheduledServings(batch(4), [slot('a'), slot('b'), slot('c', 'chili')], [])).toBe(2);
  });
  it('does not count an eaten slot twice', () => {
    // 4 cooked, 1 scheduled and eaten: 3 left, all of them free.
    expect(unscheduledServings(batch(3), [slot('a')], ['a'])).toBe(3);
    // Half eaten: the last 2 servings can still be scheduled.
    expect(unscheduledServings(batch(2), [slot('a'), slot('b')], ['a', 'b'])).toBe(2);
  });
  it('never goes below zero', () => {
    expect(unscheduledServings(batch(1), [slot('a'), slot('b')], [])).toBe(0);
  });
});
