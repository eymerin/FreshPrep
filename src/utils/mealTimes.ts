import type { MealTime, ScheduledMeal, UserPrefs } from '../types';

export const MEAL_TIMES: MealTime[] = ['breakfast', 'lunch', 'snack', 'dinner'];
export const MEAL_TIME_LABELS: Record<MealTime, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' };

/** The meals someone said they prep for, plus any that has food in it on these days. */
export function shownMealTimes(prefs: UserPrefs | null, scheduled: ScheduledMeal[], dates: string[]): MealTime[] {
  if (!prefs || prefs.mealTypes.length === 0) return MEAL_TIMES;
  return MEAL_TIMES.filter((t) => prefs.mealTypes.includes(t) || scheduled.some((s) => s.mealTime === t && dates.includes(s.date)));
}

/** "breakfast or snack" */
export const listMealTimes = (times: MealTime[]): string =>
  times.length < 3 ? times.join(' or ') : `${times.slice(0, -1).join(', ')} or ${times[times.length - 1]}`;
