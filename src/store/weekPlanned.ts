import type { ScheduledMeal } from '../types';

/** The number of meals this week, if the change just made is what reached the weekly target. Otherwise null. */
export function justPlanned(before: ScheduledMeal[], now: ScheduledMeal[], week: string[], target?: number): number | null {
  if (!target) return null;
  const inWeek = (meals: ScheduledMeal[]) => meals.filter((m) => week.includes(m.date)).length;
  return inWeek(before) < target && inWeek(now) >= target ? inWeek(now) : null;
}
