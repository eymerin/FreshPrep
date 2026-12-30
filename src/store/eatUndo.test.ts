import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useActivityStore } from '../analytics/activity';
import { queueHubEvents } from '../integrations/hub';
import { createOutbox, type KeyValueStore } from '../integrations/hub/contracts/index.ts';
import { applyWidgetInteractions } from '../widgets/sync';
import { useEatUndo } from './eatUndo';
import { useAppStore } from '.';

const now = new Date(2026, 11, 30, 12, 0);
const app = () => useAppStore.getState();
const offer = () => useEatUndo.getState().offer;
const batch = (id: string, servingsRemaining: number) => ({
  id, prepEventId: `p-${id}`, recipeId: 'r1', recipeName: 'Chili', variantName: '',
  servingsTotal: 4, servingsRemaining, prepDate: '2026-12-28', storage: 'refrigerated' as const,
});
const snapshot = () => {
  const { preparedMeals, scheduledMeals, eatenScheduledIds, mealEatenDates, mealsEatenAllTime } = app();
  return { preparedMeals, scheduledMeals, eatenScheduledIds, mealEatenDates, mealsEatenAllTime, events: useActivityStore.getState().events };
};

function memory(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
/** The Hub's side: each sync queues, sends everything and returns what was sent. */
function hub() {
  const store = memory();
  const outbox = createOutbox(store, 'outbox');
  return () => {
    queueHubEvents(outbox, new Date(), store);
    const sent = outbox.pending(500);
    outbox.ack(sent.map((e) => e.id));
    return sent;
  };
}
const eatenIn = (sent: ReturnType<ReturnType<typeof hub>>) => sent.filter((e) => e.type === 'meal.eaten');
const planFor = (sent: ReturnType<ReturnType<typeof hub>>, date: string) =>
  sent.flatMap((e) => (e.type === 'meals.planned' && (e.payload as { date: string }).date === date ? [e.payload] : []));

beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ['Date'] });
  useActivityStore.setState({ events: [] });
  useEatUndo.setState({ offer: null });
  useAppStore.setState({
    preparedMeals: [batch('b1', 4), batch('b2', 2)],
    scheduledMeals: [
      { id: 's1', date: '2026-12-30', mealTime: 'lunch', preparedMealId: 'b1' },
      { id: 's2', date: '2026-12-30', mealTime: 'dinner', preparedMealId: 'b1' },
    ],
    eatenScheduledIds: [], mealEatenDates: ['2026-12-29', '2026-12-30'], mealsEatenAllTime: 7,
  });
  return () => { vi.useRealTimers(); };
});

describe('undoing Mark eaten', () => {
  it('puts everything back exactly as it was', () => {
    const before = snapshot();
    app().eatScheduledMeal('s1');
    expect(app().preparedMeals[0].servingsRemaining).toBe(3);
    app().undoEatScheduledMeal();
    expect(snapshot()).toEqual(before);
    expect(offer()).toBeNull();
  });

  it('does nothing the second time', () => {
    app().eatScheduledMeal('s1');
    app().undoEatScheduledMeal();
    const after = snapshot();
    app().undoEatScheduledMeal();
    expect(snapshot()).toEqual(after);
  });

  it('does not invent a serving for a batch that had none', () => {
    useAppStore.setState({ preparedMeals: [batch('b1', 0)] });
    app().eatScheduledMeal('s1');
    app().undoEatScheduledMeal();
    expect(app().preparedMeals[0].servingsRemaining).toBe(0);
  });

  it('only takes back the last meal marked', () => {
    app().eatScheduledMeal('s1');
    app().eatScheduledMeal('s2');
    app().undoEatScheduledMeal();
    expect(app().eatenScheduledIds).toEqual(['s1']);
    expect(app().preparedMeals[0].servingsRemaining).toBe(3);
  });

  it.each([
    ['swapped', () => app().swapScheduledMeal('s1', 'b2')],
    ['unscheduled', () => app().unscheduleMeal('s1')],
    ['removed with its batch', () => app().removePreparedMeal('b1', 'tossed')],
  ])('changes nothing once the meal was %s', (_, change) => {
    app().eatScheduledMeal('s1');
    change();
    const before = snapshot();
    app().undoEatScheduledMeal();
    expect(snapshot()).toEqual(before);
    expect(offer()).toBeNull();
  });
});

describe('the Hub', () => {
  it('hears nothing about a mark that was undone, even when it synced in between', () => {
    const sync = hub();
    sync();
    app().eatScheduledMeal('s1');
    expect(sync()).toEqual([]);
    app().undoEatScheduledMeal();
    expect(sync()).toEqual([]);
  });

  it('hears about the meal once, after undo is no longer offered', () => {
    const sync = hub();
    sync();
    app().eatScheduledMeal('s1');
    sync();
    useEatUndo.getState().setOffer(null);
    const sent = sync();
    expect(eatenIn(sent)).toHaveLength(1);
    expect(planFor(sent, '2026-12-30')).toMatchObject([{ meals: [{ eaten: true }, { eaten: false }] }]);
    expect(sync()).toEqual([]);
  });

  it('still hears about an earlier meal while a later one can be undone', () => {
    const sync = hub();
    app().eatScheduledMeal('s1');
    app().eatScheduledMeal('s2');
    expect(eatenIn(sync())).toHaveLength(1);
  });

  it('hears about a meal that was undone and then marked again', () => {
    const sync = hub();
    app().eatScheduledMeal('s1');
    app().undoEatScheduledMeal();
    app().eatScheduledMeal('s1');
    useEatUndo.getState().setOffer(null);
    expect(eatenIn(sync())).toHaveLength(1);
  });
});

describe('meals marked on the widget', () => {
  const widget = (id: string) => ({
    syncFromWidget: async () => ({ pendingEaten: { [id]: now.getTime() }, shoppingChanges: {} }),
    clearApplied: async () => {},
  });

  it('offer no undo, and go to the Hub at the next sync', async () => {
    await applyWidgetInteractions(widget('s1'));
    expect(offer()).toBeNull();
    expect(eatenIn(hub()())).toHaveLength(1);
  });

  it('leave the undo for a meal marked in the app alone', async () => {
    app().eatScheduledMeal('s1');
    await applyWidgetInteractions(widget('s2'));
    app().undoEatScheduledMeal();
    expect(app().eatenScheduledIds).toEqual(['s2']);
    expect(app().preparedMeals[0].servingsRemaining).toBe(3);
  });
});
