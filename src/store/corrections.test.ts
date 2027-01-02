// Putting the record right: meals remembered later, batches finished off the schedule, freezing, and undo.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useActivityStore } from '../analytics/activity';
import { buildBatches, buildSlotHistory } from '../analytics/metrics';
import { activityToEvents } from '../integrations/hub/events';
import { localDate } from '../integrations/hub/contracts/index.ts';
import { activityOf, buildBackup, readBackup } from '../utils/backup';
import { useEatUndo } from './eatUndo';
import { useUndo } from './undo';
import { useAppStore } from '.';

const now = new Date(2026, 11, 30, 18, 30);
const app = () => useAppStore.getState();
const events = () => useActivityStore.getState().events;
const undo = () => { useUndo.getState().offer!.run(); };
const batch = (id: string, servingsRemaining: number, more = {}) => ({
  id, prepEventId: `p-${id}`, recipeId: 'r1', recipeName: 'Chili', variantName: '',
  servingsTotal: 6, servingsRemaining, prepDate: '2026-12-28', storage: 'refrigerated' as const, ...more,
});
const slot = (id: string, date: string, mealTime: 'lunch' | 'dinner' = 'lunch', preparedMealId = 'b1') => ({ id, date, mealTime, preparedMealId });

beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ['Date'] });
  useActivityStore.setState({ events: [] });
  useEatUndo.setState({ offer: null });
  useUndo.setState({ offer: null });
  useAppStore.setState({
    preparedMeals: [batch('b1', 6)], scheduledMeals: [slot('s1', '2026-12-29'), slot('s2', '2026-12-30'), slot('s3', '2026-12-31')],
    eatenScheduledIds: [], mealEatenDates: [], mealsEatenAllTime: 0, pendingPreps: [],
  });
  return () => { vi.useRealTimers(); };
});

describe('a meal marked eaten on a later day', () => {
  it('counts on its own day, here and in the Hub', () => {
    app().eatScheduledMeal('s1');
    expect(app().mealEatenDates).toEqual(['2026-12-29']);
    const [sent] = events().flatMap((e) => activityToEvents(e, app()));
    expect(localDate(new Date(sent.occurredAt))).toBe('2026-12-29');
    expect(sent.payload).toMatchObject({ scheduledFor: '2026-12-29' });
    app().undoEatScheduledMeal();
    expect([app().mealEatenDates, app().preparedMeals[0].servingsRemaining]).toEqual([[], 6]);
  });
  it('still counts a widget tap at the time of the tap', () => {
    app().eatScheduledMeal('s1', 'widget', new Date(2026, 11, 29, 21, 15).getTime());
    expect(events().find((e) => e.k === 'meal_eaten')!.t).toBe(new Date(2026, 11, 29, 21, 15).getTime());
  });
  it('is a missed meal when they say it was not eaten, and frees its serving', () => {
    useActivityStore.getState().log({ k: 'meal_scheduled', batchId: 'b1', date: '2026-12-29', mealTime: 'lunch' });
    app().unscheduleMeal('s1');
    expect(buildSlotHistory(events())).toMatchObject([{ date: '2026-12-29', eaten: false }]);
    expect(app().preparedMeals[0].servingsRemaining).toBe(6);
  });
});

describe('the rest of a batch was eaten', () => {
  it('counts every meal: scheduled ones on their day, the rest today', () => {
    app().removePreparedMeal('b1', 'ate');
    expect(app().mealsEatenAllTime).toBe(6);
    expect(app().mealEatenDates.filter((d) => d === '2026-12-29')).toHaveLength(1);
    expect(app().mealEatenDates.filter((d) => d === '2026-12-30')).toHaveLength(5);
    expect(app().preparedMeals).toEqual([]);
    expect(useEatUndo.getState().offer).toBeNull();
    const sent = events().flatMap((e) => activityToEvents(e, { ...app(), recipes: [{ id: 'r1', name: 'Chili' }] }));
    expect(sent.filter((e) => e.type === 'meal.eaten')).toHaveLength(6);
    expect(sent.filter((e) => e.type === 'meal.expired')).toHaveLength(0);
  });
  it('counts nothing when it was tossed', () => {
    app().removePreparedMeal('b1', 'tossed');
    expect([app().mealsEatenAllTime, app().mealEatenDates]).toEqual([0, []]);
  });
  it('never counts more meals than were left', () => {
    useAppStore.setState({ preparedMeals: [batch('b1', 1)] });
    app().removePreparedMeal('b1', 'ate');
    expect(app().mealsEatenAllTime).toBe(1);
  });
});

describe('freezing', () => {
  it('moves a whole batch, and back', () => {
    app().freezeMeal('b1', 6);
    expect(app().preparedMeals).toEqual([batch('b1', 6, { storage: 'frozen' })]);
    undo();
    expect(app().preparedMeals).toEqual([batch('b1', 6)]);
    expect(events()).toEqual([]);
  });
  it('splits a batch, keeps the cooking date, and sends the later meals with the frozen part', () => {
    app().freezeMeal('b1', 4);
    const [fridge, frozen] = app().preparedMeals;
    expect(fridge).toEqual(batch('b1', 2, { servingsTotal: 2 }));
    expect(frozen).toMatchObject({ storage: 'frozen', servingsTotal: 4, servingsRemaining: 4, prepDate: '2026-12-28' });
    expect(app().scheduledMeals.map((s) => s.preparedMealId)).toEqual(['b1', 'b1', frozen.id]);
    undo();
    expect(app().preparedMeals).toEqual([batch('b1', 6)]);
    expect(app().scheduledMeals.every((s) => s.preparedMealId === 'b1')).toBe(true);
  });
  it('leaves expired and frozen food alone', () => {
    const list = [batch('old', 3, { prepDate: '2026-12-20' }), batch('ice', 3, { storage: 'frozen' })];
    useAppStore.setState({ preparedMeals: list });
    app().freezeMeal('old', 3);
    app().freezeMeal('ice', 1);
    expect(app().preparedMeals).toEqual(list);
  });
  it('counts the cooked food once, sends nothing to the Hub, and fits in a backup', () => {
    useActivityStore.getState().log({ k: 'prep_logged', batchId: 'b1', recipeId: 'r1', recipeName: 'Chili', servings: 6, storage: 'refrigerated', planned: false });
    app().freezeMeal('b1', 4);
    const batches = buildBatches(events(), now);
    expect(batches.map((b) => [b.servings, b.storage])).toEqual([[2, 'refrigerated'], [4, 'frozen']]);
    expect(events().filter((e) => e.k === 'batch_frozen').flatMap((e) => activityToEvents(e, app()))).toEqual([]);
    const backup = readBackup(buildBackup(app(), useActivityStore.getState()).text);
    expect('error' in backup ? backup.error : backup.activity).toEqual(activityOf(useActivityStore.getState()));
  });
});

describe('undoing a removal', () => {
  it('puts a meal back in its slot', () => {
    const before = app().scheduledMeals;
    app().unscheduleMeal('s2');
    expect(app().scheduledMeals).toHaveLength(2);
    undo();
    expect([...app().scheduledMeals].sort((a, b) => a.id.localeCompare(b.id))).toEqual(before);
    expect(events()).toEqual([]);
  });
  it('leaves a slot that was filled again', () => {
    app().unscheduleMeal('s2');
    app().scheduleMeal('2026-12-30', 'lunch', 'b1');
    undo();
    expect(app().scheduledMeals).toHaveLength(3);
  });
  it('puts a meal back in the Prep queue, in the same place', () => {
    const queue = ['a', 'b', 'c'].map((id) => ({ id, recipeId: app().recipes[0].id, recipeName: id, servings: 4 }));
    useAppStore.setState({ pendingPreps: queue });
    app().removePendingPrep('b');
    expect(app().pendingPreps).toHaveLength(2);
    undo();
    expect(app().pendingPreps).toEqual(queue);
  });
});
