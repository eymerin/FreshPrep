import { beforeEach, describe, expect, it } from 'vitest';
import { useActivityStore } from '../analytics/activity';
import { useShoppingDone } from './shoppingDone';
import { canUndoShopping, useAppStore } from '.';

const app = () => useAppStore.getState();
const done = () => useShoppingDone.getState().done;
const variant = (id: string) => ({ id, name: `V ${id}`, additionalIngredients: [] });
const recipes = [
  { id: 'plain', name: 'Chili', description: '', type: 'standard' as const, serves: 4, coreIngredients: [], variants: [] },
  { id: 'var', name: 'Rice Bowl', description: '', type: 'standard' as const, serves: 4, coreIngredients: [], variants: [variant('v1'), variant('v2')] },
  { id: 'build', name: 'Plate', description: '', type: 'composed' as const, serves: 1, coreIngredients: [], variants: [],
    slots: [{ id: 'p', label: 'Protein', options: [] }, { id: 'c', label: 'Carb', options: [] }] },
];
const entry = (id: string, recipeId: string, more = {}) => ({ id, recipeId, servings: 4, selectedVariantIds: [] as string[], slotPicks: {}, ...more });
const planState = () => {
  const { planEntries, pendingPreps, shoppingGrabbed, shoppingCollapsed, collapsedEntries } = app();
  return { planEntries, pendingPreps, shoppingGrabbed, shoppingCollapsed, collapsedEntries, events: useActivityStore.getState().events };
};

beforeEach(() => {
  useActivityStore.setState({ events: [] });
  useShoppingDone.setState({ done: null });
  useAppStore.setState({
    recipes, pendingPreps: [], collapsedEntries: { e1: true }, shoppingChosen: {}, shoppingCollapsed: { Produce: true },
    planEntries: [entry('e1', 'plain'), entry('e2', 'var', { selectedVariantIds: ['v2'] }), entry('e3', 'build', { slotPicks: { p: ['Beef'] } })],
    shoppingGrabbed: ['e1-core-i1', 'e2-v2-i1'],
  });
});

describe('finishing the shopping list', () => {
  it('moves every meal to Prep, whether or not everything was ticked', () => {
    app().finishShopping();
    expect(app().planEntries).toEqual([]);
    expect(app().shoppingGrabbed).toEqual([]);
    expect(app().pendingPreps).toMatchObject([
      { recipeName: 'Chili', servings: 4 },
      { recipeName: 'Rice Bowl', variantId: 'v2', variantName: 'V v2' },
      { recipeName: 'Plate', slotPicks: { p: ['Beef'] } },
    ]);
    expect(done()).toMatchObject({ kept: [] });
    expect(done()!.moved).toHaveLength(3);
  });

  it('keeps every pick for a part of a meal, so Prep can ask which was used', () => {
    useAppStore.setState({ planEntries: [entry('e3', 'build', { slotPicks: { p: ['Beef', 'Chicken'], c: ['Rice'] } })] });
    app().finishShopping();
    expect(app().pendingPreps[0].slotPicks).toEqual({ p: ['Beef', 'Chicken'], c: ['Rice'] });
  });

  it('logs a meal with a part left out', () => {
    useAppStore.setState({ planEntries: [entry('e3', 'build', { slotPicks: { p: ['Beef'] } })], preparedMeals: [] });
    app().finishShopping();
    app().markPrepComplete(app().pendingPreps[0].id, 'frozen', { p: 'Beef' });
    expect(app().pendingPreps).toEqual([]);
    expect(app().preparedMeals).toMatchObject([{ recipeName: 'Plate', variantName: 'Beef', storage: 'frozen' }]);
  });

  it('keeps a meal whose variant was never picked, with its ticks', () => {
    useAppStore.setState({ planEntries: [entry('e1', 'plain'), entry('e2', 'var')], shoppingGrabbed: ['e1-core-i1', 'e2-core-i1'] });
    app().finishShopping();
    expect(app().planEntries.map((e) => e.id)).toEqual(['e2']);
    expect(app().shoppingGrabbed).toEqual(['e2-core-i1']);
    expect(done()!.kept).toEqual(['Rice Bowl']);
  });

  it('says so when no meal can move yet, and changes nothing', () => {
    useAppStore.setState({ planEntries: [entry('e2', 'var')] });
    const before = planState();
    app().finishShopping();
    expect(planState()).toEqual(before);
    expect(done()).toMatchObject({ moved: [], kept: ['Rice Bowl'] });
  });

  it('undo puts the plan, the ticks and the log back', () => {
    const before = planState();
    app().finishShopping();
    app().undoFinishShopping();
    expect(planState()).toEqual(before);
    expect(done()).toBeNull();
  });

  it('undo keeps a meal added to the plan since', () => {
    app().finishShopping();
    app().addPlanEntry('plain');
    app().undoFinishShopping();
    expect(app().planEntries).toHaveLength(4);
  });

  it('cannot be undone once a moved meal was prepped', () => {
    app().finishShopping();
    app().markPrepComplete(app().pendingPreps[0].id, 'refrigerated');
    expect(canUndoShopping(app(), done()!)).toBe(false);
    app().undoFinishShopping();
    expect(app().planEntries).toEqual([]);
    expect(app().pendingPreps).toHaveLength(2);
    expect(app().preparedMeals).not.toHaveLength(0);
  });
});
