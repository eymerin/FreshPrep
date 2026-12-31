import { describe, expect, it } from 'vitest';
import type { NotificationSettings, UserPrefs } from '../types';
import { alertsSummary, goalsSummary, hubSummary, prepSummary } from './settingsSummary';

describe('the values shown in Settings', () => {
  it('lists the goals that are set, zero included', () => {
    expect(goalsSummary({ calories: null, protein: null, carbs: null, fat: null })).toBe('None set');
    expect(goalsSummary({ calories: 2200, protein: 150, carbs: null, fat: 0 })).toBe('2,200 kcal, 150 g protein, 0 g fat');
  });
  it('says the meal types in the order of the day', () => {
    const prefs = (mealsPerWeek: number, mealTypes: string[]) => ({ mealsPerWeek, mealTypes, prepFrequency: '1x' }) as UserPrefs;
    expect(prepSummary(prefs(7, ['dinner', 'lunch']))).toBe('7 meals a week, lunch and dinner');
    expect(prepSummary(prefs(1, ['dinner', 'snack', 'breakfast']))).toBe('1 meal a week, breakfast, snack and dinner');
  });
  it('says which alerts are really on', () => {
    const n = (enabled: boolean, expiryEnabled: boolean, inventoryEnabled: boolean) => ({ enabled, expiryEnabled, inventoryEnabled }) as NotificationSettings;
    expect(alertsSummary(n(false, true, true))).toBe('Off');
    expect(alertsSummary(n(true, true, true))).toBe('On for expiring meals and low inventory');
    expect(alertsSummary(n(true, false, true))).toBe('On for low inventory');
    expect(alertsSummary(n(true, false, false))).toBe('On, but not for expiring meals or low inventory');
  });
  it('never calls a failed or signed-out Hub connected', () => {
    expect(hubSummary({ email: null, lastError: 'expired' })).toBe('Not connected');
    expect(hubSummary({ email: 'a@b.c', lastError: 'down' })).toBe('Last sync failed');
    expect(hubSummary({ email: 'a@b.c', lastError: null })).toBe('Connected');
  });
});
