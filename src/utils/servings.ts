import type { PreparedMeal, ScheduledMeal } from '../types';
import { SHELF_LIFE_DAYS } from '../data/seed';
import { addDays, format, parseISO } from './dates';

/**
 * Servings left in a batch that have no slot yet. Eating a scheduled meal
 * already takes a serving off the batch, so eaten slots don't count again.
 */
export function unscheduledServings(meal: PreparedMeal, scheduledMeals: ScheduledMeal[], eatenScheduledIds: string[]): number {
  const waiting = scheduledMeals.filter((s) => s.preparedMealId === meal.id && !eatenScheduledIds.includes(s.id)).length;
  return Math.max(0, meal.servingsRemaining - waiting);
}

type Food = Pick<PreparedMeal, 'servingsRemaining' | 'prepDate' | 'storage'>;

/** The first day a batch counts as expired. The day before is its last good one. */
export const expiresOn = (meal: Pick<Food, 'prepDate' | 'storage'>): string =>
  format(addDays(parseISO(meal.prepDate), SHELF_LIFE_DAYS[meal.storage]));

export const goodOn = (meal: Pick<Food, 'prepDate' | 'storage'>, date: string): boolean => date < expiresOn(meal);

/** "Meals" always means servings, never batches. */
export const countMeals = (batches: Pick<Food, 'servingsRemaining'>[]): number => batches.reduce((n, m) => n + m.servingsRemaining, 0);

/** Batches with food in them that hasn't expired. */
export const readyBatches = <T extends Food>(meals: T[], now: Date = new Date()): T[] =>
  meals.filter((m) => m.servingsRemaining > 0 && goodOn(m, format(now)));

export const mealsReady = (meals: Food[], now: Date = new Date()): number => countMeals(readyBatches(meals, now));

export const mealWord = (n: number): string => `${n} meal${n === 1 ? '' : 's'}`;

export interface Coverage {
  setForWeek: boolean;
  /** "Thursday". Null when set for the week, or when there is nothing to eat. */
  through: string | null;
}

/**
 * How long the food lasts at the weekly pace, eating what expires first. Food never counts for a day
 * it's no longer good on, however much of it there is.
 */
export function coverage(meals: Food[], mealsPerWeek: number, now: Date = new Date()): Coverage {
  const perDay = mealsPerWeek / 7;
  const left = readyBatches(meals, now).map((m) => ({ until: expiresOn(m), n: m.servingsRemaining })).sort((a, b) => a.until.localeCompare(b.until));
  let days = 0;
  for (; perDay > 0 && days < 7; days++) {
    const date = format(addDays(now, days));
    const good = left.filter((b) => date < b.until);
    // Half a day's food rounds up to a day.
    if (good.reduce((n, b) => n + b.n, 0) < perDay / 2 - 1e-9) break;
    let need = perDay;
    for (const b of good) {
      const eaten = Math.min(b.n, need);
      b.n -= eaten;
      need -= eaten;
    }
  }
  return {
    setForWeek: days >= 7,
    through: days > 0 && days < 7 ? addDays(now, days - 1).toLocaleDateString('en-US', { weekday: 'long' }) : null,
  };
}
