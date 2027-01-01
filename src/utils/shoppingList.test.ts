import { expect, it } from 'vitest';
import type { PlanEntry, Recipe } from '../types';
import { countShopping, shoppingSections } from './shoppingList';

const ing = (id: string, name: string) => ({ id, name, quantity: '1 cup' });
const recipe = (id: string, names: string[], variants: string[][] = []) => ({
  id, name: id, description: '', type: 'standard', serves: 1, coreIngredients: names.map((n) => ing(n, n)),
  variants: variants.map((v, i) => ({ id: `v${i}`, name: `v${i}`, additionalIngredients: v.map((n) => ing(n, n)) })),
}) as unknown as Recipe;
const entry = (id: string, recipeId: string, selectedVariantIds: string[] = []): PlanEntry => ({ id, recipeId, servings: 1, selectedVariantIds, slotPicks: {} });

const recipes = [recipe('a', ['Garlic', 'Rice'], [['Lime'], ['Beans']]), recipe('b', ['garlic', 'Milk'])];
const plan = [entry('1', 'a', ['v0', 'v1']), entry('2', 'b')];

it('counts a shared ingredient once by category and twice by recipe, and never a heading', () => {
  expect(countShopping(shoppingSections(plan, recipes, 'category'), new Set(), {})).toEqual({ total: 5, done: 0 });
  expect(countShopping(shoppingSections(plan, recipes, 'recipe'), new Set(), {})).toEqual({ total: 6, done: 0 });
});

it('counts a shared ingredient as bought only once every recipe has it', () => {
  const list = shoppingSections(plan, recipes, 'category');
  expect(countShopping(list, new Set(['1-core-Garlic']), {}).done).toBe(0);
  expect(countShopping(list, new Set(['1-core-Garlic', '2-core-garlic']), {}).done).toBe(1);
});
