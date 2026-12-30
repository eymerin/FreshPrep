import type { PreparedMeal, ScheduledMeal } from '../types';

/**
 * Servings left in a batch that have no slot yet. Eating a scheduled meal
 * already takes a serving off the batch, so eaten slots don't count again.
 */
export function unscheduledServings(meal: PreparedMeal, scheduledMeals: ScheduledMeal[], eatenScheduledIds: string[]): number {
  const waiting = scheduledMeals.filter((s) => s.preparedMealId === meal.id && !eatenScheduledIds.includes(s.id)).length;
  return Math.max(0, meal.servingsRemaining - waiting);
}
