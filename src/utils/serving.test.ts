import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '../store';
import type { Recipe } from '../types';
import { servingOf, servingWords } from './nutrition';

const food = (calories: number) => ({ fdcId: 1, description: 'x', gramsPerUnit: 100, per100g: { calories, protein: 10, carbs: 20, fat: 5 } });
const ing = (id: string, calories: number, quantity = '400 g') => ({ id, name: id, quantity, nutrition: food(calories) });
const chili = { id: 'r', name: 'Chili', description: '', type: 'standard', serves: 4, coreIngredients: [ing('beef', 200)], variants: [] } as unknown as Recipe;
const bowl = {
  id: 'b', name: 'Bowl', description: '', type: 'composed', serves: 1, coreIngredients: [], variants: [],
  slots: [
    { id: 's1', label: 'Base', options: [{ name: 'Rice', quantity: '100 g', nutrition: food(130) }, { name: 'Greens', quantity: '100 g', nutrition: food(30) }] },
    { id: 's2', label: 'Top', options: [{ name: 'Beef', quantity: '100 g', nutrition: food(250) }] },
  ],
} as unknown as Recipe;
const text = (r: Recipe, chosen?: Parameters<typeof servingOf>[1]) => {
  const s = servingOf(r, chosen);
  return s && servingWords(s.n, s.max).map((w) => `${w.value} ${w.label}`).join(' · ');
};

describe('one serving of a recipe', () => {
  it('divides the batch by what the recipe makes', () => {
    expect(text(chili)).toBe('200 cal · 10g protein · 20g carbs · 5g fat');
  });
  it('gives a range while there is still a choice, and one number once it is made', () => {
    expect(text(bowl)).toBe('280–380 cal · 20g protein · 40g carbs · 10g fat');
    expect(text(bowl, { slotPicks: { s1: ['Rice'] } })).toBe('380 cal · 20g protein · 40g carbs · 10g fat');
    const variants = [{ id: 'a', name: 'A', additionalIngredients: [ing('cheese', 100)] }, { id: 'b', name: 'B', additionalIngredients: [ing('avocado', 160)] }];
    const two = { ...chili, variants } as unknown as Recipe;
    expect(text(two)).toBe('300–360 cal · 20g protein · 40g carbs · 10g fat');
    expect(text(two, { variantIds: ['b'] })).toBe('360 cal · 20g protein · 40g carbs · 10g fat');
  });
  it('is nothing when no ingredient has nutrition', () => {
    expect(servingOf({ ...chili, coreIngredients: [{ id: 'x', name: 'x', quantity: '1' }] } as unknown as Recipe)).toBeNull();
  });
});

describe('a prepped meal', () => {
  beforeEach(() => useAppStore.setState({ recipes: [chili], preparedMeals: [], pendingPreps: [] }));
  it('has the recipe’s serving however many servings were planned', () => {
    useAppStore.setState({ pendingPreps: [{ id: 'p', recipeId: 'r', recipeName: 'Chili', servings: 8 }] });
    useAppStore.getState().markPrepComplete('p', 'refrigerated');
    const meal = useAppStore.getState().preparedMeals[0];
    expect([meal.servingsTotal, meal.nutrientsPerServing?.calories]).toEqual([8, 200]);
  });
});
