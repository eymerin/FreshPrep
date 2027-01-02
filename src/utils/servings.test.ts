import { describe, expect, it } from 'vitest';
import type { PreparedMeal, ScheduledMeal } from '../types';
import { coverage, expiresOn, goodOn, mealsReady, unscheduledServings } from './servings';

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

const wed = new Date(2026, 11, 30, 12, 0); // a Wednesday
const food = (servingsRemaining: number, prepDate: string, storage: 'refrigerated' | 'frozen' = 'refrigerated') => ({ servingsRemaining, prepDate, storage });

describe('meals ready', () => {
  it('counts servings in every batch that has not expired', () => {
    expect(mealsReady([food(6, '2026-12-30'), food(9, '2026-12-29'), food(4, '2026-12-20'), food(0, '2026-12-30')], wed)).toBe(15);
  });
  it('treats the day before the expiry date as the last good day', () => {
    const chili = food(1, '2026-12-30');
    expect(expiresOn(chili)).toBe('2027-01-03');
    expect([goodOn(chili, '2027-01-02'), goodOn(chili, '2027-01-03')]).toEqual([true, false]);
  });
});

describe('coverage', () => {
  it('follows the weekly pace while the food is good', () => {
    expect(coverage([food(2, '2026-12-30')], 7, wed)).toEqual({ setForWeek: false, through: 'Thursday' });
    expect(coverage([food(7, '2026-12-30', 'frozen')], 7, wed)).toEqual({ setForWeek: true, through: null });
    expect(coverage([], 7, wed)).toEqual({ setForWeek: false, through: null });
  });
  it('never runs past the last good day, however much there is', () => {
    // 20 fridge servings last until Saturday, Jan 2.
    expect(coverage([food(20, '2026-12-30')], 7, wed)).toEqual({ setForWeek: false, through: 'Saturday' });
    expect(coverage([food(20, '2026-12-27')], 7, wed)).toEqual({ setForWeek: false, through: 'Wednesday' });
    expect(coverage([food(20, '2026-12-20')], 7, wed)).toEqual({ setForWeek: false, through: null });
  });
  it('eats what expires first, then goes on with the rest', () => {
    expect(coverage([food(3, '2026-12-30', 'frozen'), food(1, '2026-12-27')], 7, wed).through).toBe('Saturday');
  });
});
