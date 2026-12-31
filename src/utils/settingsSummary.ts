// The current value shown under each row in Settings.

import type { NotificationSettings, NutritionGoals, UserPrefs } from '../types';

const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

export function goalsSummary(g: NutritionGoals): string {
  const set = [
    g.calories != null && `${g.calories.toLocaleString('en-US')} kcal`,
    g.protein != null && `${g.protein} g protein`,
    g.carbs != null && `${g.carbs} g carbs`,
    g.fat != null && `${g.fat} g fat`,
  ].filter(Boolean);
  return set.join(', ') || 'None set';
}

const ORDER = ['breakfast', 'lunch', 'snack', 'dinner'];
export function prepSummary(p: UserPrefs): string {
  const types = ORDER.filter((t) => (p.mealTypes as string[]).includes(t));
  return `${p.mealsPerWeek} meal${p.mealsPerWeek === 1 ? '' : 's'} a week${types.length ? `, ${list(types)}` : ''}`;
}

export function alertsSummary(n: NotificationSettings): string {
  if (!n.enabled) return 'Off';
  const on = [n.expiryEnabled && 'expiring meals', n.inventoryEnabled && 'low inventory'].filter(Boolean) as string[];
  return on.length ? `On for ${list(on)}` : 'On, but not for expiring meals or low inventory';
}

export function hubSummary(h: { email: string | null; lastError: string | null }): string {
  if (!h.email) return 'Not connected';
  return h.lastError ? 'Last sync failed' : 'Connected';
}
