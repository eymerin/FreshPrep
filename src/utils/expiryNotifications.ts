import { SHELF_LIFE_DAYS } from '../data/seed';
import type { NotificationSettings, PreparedMeal } from '../types';
import { addDays, format, parseISO } from './dates';
import { countMeals } from './servings';

/** The ids these notifications use, so nothing else is ever cancelled with them. */
const FIRST_ID = 2000;
const MAX = 30;
export const isExpiryNotification = (id: number) => id >= FIRST_ID && id < FIRST_ID + MAX;

export interface ExpiryNotification { id: number; title: string; body: string; at: Date }

const join = (meals: PreparedMeal[]) => {
  const names = meals.map((m) => m.recipeName);
  return names.length <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
};

/**
 * What the phone should say about food that is about to expire: at most one notification a day, on
 * days a batch reaches the chosen number of days left, and on its last day. Expired or empty batches
 * say nothing. Rebuilt whenever the food changes.
 */
export function buildExpiryNotifications(meals: PreparedMeal[], settings: NotificationSettings, now: Date): ExpiryNotification[] {
  if (!settings.enabled || !settings.expiryEnabled || !settings.phoneExpiry) return [];
  const days = new Map<string, { last: PreparedMeal[]; soon: PreparedMeal[] }>();
  const on = (day: string) => days.get(day) ?? days.set(day, { last: [], soon: [] }).get(day)!;

  for (const meal of meals) {
    if (meal.servingsRemaining <= 0) continue;
    const expires = addDays(parseISO(meal.prepDate), SHELF_LIFE_DAYS[meal.storage]);
    on(format(addDays(expires, -1))).last.push(meal);
    if (settings.expiryThresholdDays > 1) on(format(addDays(expires, -settings.expiryThresholdDays))).soon.push(meal);
  }

  const out: ExpiryNotification[] = [];
  for (const [day, { last, soon }] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const at = parseISO(day);
    at.setHours(settings.preferredHour, 0, 0, 0);
    if (at <= now || out.length === MAX) continue;
    const soonText = `${join(soon)}: ${settings.expiryThresholdDays} days left.`;
    out.push({
      id: FIRST_ID + out.length,
      at,
      title: last.length > 0
        ? `Last day for ${last.length === 1 ? last[0].recipeName : `${countMeals(last)} meals`}`
        : `${soon.length === 1 ? soon[0].recipeName : `${countMeals(soon)} meals`} expiring soon`,
      body: last.length > 0
        ? [`Eat ${last.length === 1 ? 'it' : join(last)} today.`, soon.length > 0 && soonText].filter(Boolean).join(' ')
        : soonText,
    });
  }
  return out;
}
