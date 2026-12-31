import { beforeEach, describe, expect, it } from 'vitest';
import { useActivityStore } from '../analytics/activity';
import { useEatUndo } from './eatUndo';
import { useUndo } from './undo';
import { recipeUse, useAppStore } from '.';

const app = () => useAppStore.getState();
const recipe = (id: string, name: string) => ({
  id, name, description: '', type: 'standard' as const, serves: 4, coreIngredients: [], variants: [],
});
const macros = { calories: 500, protein: 40, carbs: 30, fat: 12, fiber: 5, sugar: 3, sodium: 400 };
const batch = (id: string, recipeId: string, servingsRemaining: number) => ({
  id, prepEventId: `p-${id}`, recipeId, recipeName: 'Chili', variantName: 'Spicy', servingsTotal: 4, servingsRemaining,
  prepDate: '2026-12-28', storage: 'refrigerated' as const, nutrientsPerServing: macros,
});
const entry = (id: string, recipeId: string) => ({ id, recipeId, servings: 4, selectedVariantIds: [], slotPicks: {} });

beforeEach(() => {
  useActivityStore.setState({ events: [] });
  useEatUndo.setState({ offer: null });
  useUndo.setState({ offer: null });
  useAppStore.setState({
    recipes: [recipe('r0', 'Soup'), recipe('r1', 'Chili'), recipe('r2', 'Stew')],
    preparedMeals: [batch('b1', 'r1', 3), batch('b2', 'r2', 2)],
    scheduledMeals: [{ id: 's1', date: '2026-12-30', mealTime: 'lunch', preparedMealId: 'b1' }],
    planEntries: [entry('e1', 'r1'), entry('e2', 'r2')],
    pendingPreps: [{ id: 'pp1', recipeId: 'r1', recipeName: 'Chili', servings: 4 }],
    eatenScheduledIds: [], unopenedRecipeIds: ['r1'], recipesSelectedId: 'r1',
  });
});

describe('deleting a recipe', () => {
  it('keeps the food cooked from it, with its name, nutrition and schedule', () => {
    const { preparedMeals, scheduledMeals } = app();
    app().deleteRecipe('r1');
    expect(app().recipes.map((r) => r.id)).toEqual(['r0', 'r2']);
    expect(app().preparedMeals).toEqual(preparedMeals);
    expect(app().scheduledMeals).toEqual(scheduledMeals);
    expect(app().recipesSelectedId).toBeNull();
  });

  it('lets the kept food be eaten, scheduled and closed as before', () => {
    app().deleteRecipe('r1');
    app().eatScheduledMeal('s1');
    expect(app().preparedMeals[0].servingsRemaining).toBe(2);
    app().scheduleMeal('2026-12-31', 'dinner', 'b1');
    expect(app().scheduledMeals).toHaveLength(2);
    app().removePreparedMeal('b1', 'ate');
    expect(app().preparedMeals.map((m) => m.id)).toEqual(['b2']);
  });

  it('removes only what is not cooked yet, and counts it', () => {
    const use = recipeUse(app(), 'r1');
    expect([use.uncooked.planned.length, use.uncooked.toPrep.length, use.mealsLeft]).toEqual([1, 1, 3]);
    app().deleteRecipe('r1');
    expect(app().planEntries.map((e) => e.id)).toEqual(['e2']);
    expect(app().pendingPreps).toEqual([]);
  });

  it('names a batch saved without a name', () => {
    useAppStore.setState({ preparedMeals: [{ ...batch('b1', 'r1', 3), recipeName: '' }] });
    app().deleteRecipe('r1');
    expect(app().preparedMeals[0].recipeName).toBe('Chili');
  });

  it('can be undone: the recipe is back in its place with its plan', () => {
    const before = app();
    app().deleteRecipe('r1');
    expect(useUndo.getState().offer?.text).toBe('Deleted Chili');
    useUndo.getState().offer!.run();
    expect(app().recipes).toEqual(before.recipes);
    expect(app().planEntries.map((e) => e.id).sort()).toEqual(['e1', 'e2']);
    expect(app().pendingPreps).toEqual(before.pendingPreps);
    expect(app().unopenedRecipeIds).toEqual(['r1']);
  });

  it('keeps what was done between the delete and the undo', () => {
    app().deleteRecipe('r1');
    const { run } = useUndo.getState().offer!;
    app().removePlanEntry('e2');
    app().addPlanEntry('r0');
    run();
    run(); // a second tap changes nothing
    expect(app().recipes).toHaveLength(3);
    expect(app().planEntries.map((e) => e.recipeId)).toEqual(['r0', 'r1']);
  });

  it('only one undo is on offer at a time', () => {
    app().deleteRecipe('r2');
    app().eatScheduledMeal('s1');
    expect(useUndo.getState().offer).toBeNull();
    app().deleteRecipe('r1');
    expect(useEatUndo.getState().offer).toBeNull();
  });
});
