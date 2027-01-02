import { beforeEach, expect, it, vi } from 'vitest';
import { useAppStore } from '../store';
import { checkAlerts } from './useNotificationCheck';

const titles = () => useAppStore.getState().appNotifications.map((n) => n.title);
const batch = (recipeName: string, prepDate: string, servingsRemaining = 4) => ({
  id: recipeName, prepEventId: 'p', recipeId: 'r', recipeName, variantName: '', servingsTotal: 4, servingsRemaining,
  prepDate, storage: 'refrigerated' as const,
});

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 30, 12, 0), toFake: ['Date'] });
  useAppStore.setState({ preparedMeals: [], prepSessionsLogged: 0, appNotifications: [], lastNotifiedAt: { expiry: null, inventory: null } });
  return () => { vi.useRealTimers(); };
});

it('gives a new user no alert', () => {
  checkAlerts();
  expect(titles()).toEqual([]);
});

it('says when someone who preps has run out', () => {
  useAppStore.setState({ prepSessionsLogged: 1 });
  checkAlerts();
  expect(titles()).toEqual(['No meals left']);
});

it('does not call expired food expiring', () => {
  useAppStore.setState({ prepSessionsLogged: 2, preparedMeals: [batch('Old', '2026-12-20'), batch('Chili', '2026-12-28', 2)] });
  checkAlerts();
  expect(titles()).toEqual(['Running low on meals', 'Chili expiring soon']);
});

it('counts meals, not batches, before saying food is low', () => {
  useAppStore.setState({ prepSessionsLogged: 2, preparedMeals: [batch('Chili', '2026-12-30', 8)] });
  checkAlerts();
  expect(titles()).toEqual([]);
  useAppStore.setState({ preparedMeals: [batch('Chili', '2026-12-30', 1)] });
  checkAlerts();
  expect(useAppStore.getState().appNotifications[0].body).toMatch(/^Only 1 meal left\./);
});
