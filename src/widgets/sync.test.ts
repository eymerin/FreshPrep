import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useActivityStore } from '../analytics/activity';
import { useAppStore } from '../store';
import type { WidgetPending } from '../plugins/widgetPlugin';
import { createWidgetSender } from './sender';
import { applyWidgetInteractions } from './sync';

const yesterday = new Date(2026, 11, 29, 19, 15).getTime();

function widget(pending: Partial<WidgetPending>) {
  return {
    syncFromWidget: vi.fn(async () => ({ pendingEaten: {}, shoppingChanges: {}, ...pending })),
    clearApplied: vi.fn(async () => {}),
  };
}
const servings = () => useAppStore.getState().preparedMeals[0].servingsRemaining;
const eatenEvents = () => useActivityStore.getState().events.filter((e) => e.k === 'meal_eaten');

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 30, 8, 0), toFake: ['Date'] });
  useActivityStore.setState({ events: [] });
  useAppStore.setState({
    preparedMeals: [{
      id: 'b1', prepEventId: 'p1', recipeId: 'r1', recipeName: 'Chili', variantName: '',
      servingsTotal: 4, servingsRemaining: 4, prepDate: '2026-12-28', storage: 'refrigerated',
    }],
    scheduledMeals: [{ id: 's1', date: '2026-12-29', mealTime: 'dinner', preparedMealId: 'b1' }],
    eatenScheduledIds: [], mealEatenDates: [], mealsEatenAllTime: 0, shoppingGrabbed: ['a'],
  });
  return () => { vi.useRealTimers(); };
});

describe('meals marked eaten', () => {
  it('uses one serving however many times and wherever it is marked', async () => {
    const w = widget({ pendingEaten: { s1: yesterday } });
    await applyWidgetInteractions(w);
    await applyWidgetInteractions(w);
    useAppStore.getState().eatScheduledMeal('s1');
    expect(servings()).toBe(3);
    expect(useAppStore.getState().eatenScheduledIds).toEqual(['s1']);
    expect(useAppStore.getState().mealsEatenAllTime).toBe(1);
    expect(eatenEvents()).toHaveLength(1);
  });

  it('uses one serving when the app marked it before the widget queue was applied', async () => {
    useAppStore.getState().eatScheduledMeal('s1');
    await applyWidgetInteractions(widget({ pendingEaten: { s1: yesterday } }));
    expect(servings()).toBe(3);
    expect(eatenEvents()).toHaveLength(1);
  });

  it("records yesterday's tap with yesterday's date and time", async () => {
    await applyWidgetInteractions(widget({ pendingEaten: { s1: yesterday } }));
    expect(useAppStore.getState().mealEatenDates).toEqual(['2026-12-29']);
    expect(eatenEvents()[0]).toMatchObject({ t: yesterday, date: '2026-12-29', source: 'widget' });
  });

  it('ignores a meal that is no longer scheduled', async () => {
    const w = widget({ pendingEaten: { gone: yesterday } });
    await applyWidgetInteractions(w);
    expect(servings()).toBe(4);
    expect(w.clearApplied).toHaveBeenCalledOnce();
  });
});

describe('the widget queue', () => {
  it('is cleared only after everything was applied', async () => {
    const w = widget({ pendingEaten: { s1: yesterday }, shoppingChanges: { a: false, b: true } });
    w.clearApplied.mockImplementation(async () => {
      expect(servings()).toBe(3);
      expect(useAppStore.getState().shoppingGrabbed).toEqual(['b']);
    });
    await applyWidgetInteractions(w);
    expect(w.clearApplied).toHaveBeenCalledWith({ eatenIds: ['s1'], shoppingChanges: { a: false, b: true } });
  });

  it('is kept when applying fails', async () => {
    const w = widget({ pendingEaten: { s1: yesterday } });
    const real = useAppStore.getState().eatScheduledMeal;
    useAppStore.setState({ eatScheduledMeal: () => { throw new Error('crash'); } });
    await expect(applyWidgetInteractions(w)).rejects.toThrow('crash');
    useAppStore.setState({ eatScheduledMeal: real });
    expect(w.clearApplied).not.toHaveBeenCalled();
  });
});

describe('createWidgetSender', () => {
  const data = { mealsByDateJson: '{}', inventoryCount: 1, streak: 0 };

  it('sends each part only when it changed', () => {
    const plugin = { updateWidgetData: vi.fn(async () => {}), updateShoppingList: vi.fn(async () => {}) };
    const send = createWidgetSender(plugin);
    send(data, '[]');
    send({ ...data }, '[]');
    send({ ...data, streak: 1 }, '[]');
    expect(plugin.updateWidgetData).toHaveBeenCalledTimes(2);
    expect(plugin.updateShoppingList).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failed send', async () => {
    const plugin = {
      updateWidgetData: vi.fn(async () => {}).mockRejectedValueOnce(new Error('no')),
      updateShoppingList: vi.fn(async () => {}),
    };
    const send = createWidgetSender(plugin);
    send(data, '[]');
    await Promise.resolve();
    await Promise.resolve();
    send(data, '[]');
    expect(plugin.updateWidgetData).toHaveBeenCalledTimes(2);
  });
});
