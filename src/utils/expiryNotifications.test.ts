import { describe, expect, it } from 'vitest';
import type { NotificationSettings, PreparedMeal } from '../types';
import { buildExpiryNotifications, isExpiryNotification } from './expiryNotifications';
import { format } from './dates';

const now = new Date(2026, 11, 30, 12, 0);
const on: NotificationSettings = {
  enabled: true, expiryEnabled: true, phoneExpiry: true, expiryThresholdDays: 2, inventoryEnabled: true,
  inventoryThreshold: 3, preferredHour: 8, minIntervalHours: 24,
};
const batch = (recipeName: string, prepDate: string, more: Partial<PreparedMeal> = {}): PreparedMeal => ({
  id: recipeName, prepEventId: 'p', recipeId: 'r', recipeName, variantName: '', servingsTotal: 4, servingsRemaining: 4,
  prepDate, storage: 'refrigerated', ...more,
});
const build = (meals: PreparedMeal[], more: Partial<NotificationSettings> = {}) =>
  buildExpiryNotifications(meals, { ...on, ...more }, now).map((n) => [format(n.at), n.at.getHours(), n.title, n.body]);

describe('expiry notifications', () => {
  it('are off until turned on, and for settings saved before they existed', () => {
    expect(build([batch('Chili', '2026-12-30')], { phoneExpiry: undefined })).toEqual([]);
    expect(build([batch('Chili', '2026-12-30')], { enabled: false })).toEqual([]);
    expect(build([batch('Chili', '2026-12-30')], { expiryEnabled: false })).toEqual([]);
  });

  it('come at the chosen days left and on the last day', () => {
    expect(build([batch('Chili', '2026-12-30')])).toEqual([
      ['2027-01-01', 8, 'Chili expiring soon', 'Chili: 2 days left.'],
      ['2027-01-02', 8, 'Last day for Chili', 'Eat it today.'],
    ]);
  });

  it('come once a day at most, naming everything', () => {
    const list = build([batch('Chili', '2026-12-30'), batch('Stew', '2026-12-29'), batch('Soup', '2026-12-29')]);
    expect(list.map((n) => n[0])).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
    expect(list[1].slice(2)).toEqual(['Last day for 2 meals', 'Eat Stew, Soup today. Chili: 2 days left.']);
  });

  it('leave out expired and empty batches and times that have passed', () => {
    expect(build([batch('Old', '2026-12-20'), batch('Gone', '2026-12-30', { servingsRemaining: 0 })])).toEqual([]);
    expect(build([batch('Today', '2026-12-27')])).toEqual([]);
    expect(build([batch('Today', '2026-12-27')], { preferredHour: 18 })).toHaveLength(1);
  });

  it('only say it once when the threshold is the last day', () => {
    expect(build([batch('Chili', '2026-12-30')], { expiryThresholdDays: 1 })).toHaveLength(1);
  });

  it('stay within their own ids', () => {
    const many = Array.from({ length: 60 }, (_, i) => batch(`M${i}`, format(new Date(2026, 11, 30 + i))));
    const list = buildExpiryNotifications(many, on, now);
    expect(list).toHaveLength(30);
    expect(list.every((n) => isExpiryNotification(n.id))).toBe(true);
    expect(new Set(list.map((n) => n.id)).size).toBe(30);
  });
});
