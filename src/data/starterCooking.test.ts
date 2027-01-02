import { expect, it } from 'vitest';
import { migrateStore } from '../store';
import { SEED_RECIPES } from './seed';
import type { Recipe } from '../types';

const bare = (id: string): Recipe => {
  const recipe = { ...SEED_RECIPES.find((r) => r.id === id)! };
  delete recipe.steps;
  delete recipe.minutes;
  return recipe;
};

it('gives every starter 4 to 6 steps and a time', () => {
  for (const r of SEED_RECIPES) {
    expect(r.steps!.length, r.id).toBeGreaterThanOrEqual(4);
    expect(r.steps!.length, r.id).toBeLessThanOrEqual(6);
    expect(r.minutes, r.id).toBeGreaterThan(0);
  }
});

it('tells people to chill cooked food within 2 hours', () => {
  const cooked = SEED_RECIPES.filter((r) => !['smashed-chickpea-feta', 'overnight-oats', 'protein-hummus-plate'].includes(r.id));
  for (const r of cooked) expect(r.steps!.join(' '), r.id).toMatch(/within 2 hours/);
});

it('adds the steps to starters saved by an older version, and leaves changed ones alone', () => {
  const own = { ...bare('rice-bowl'), id: 'mine' };
  const renamed = { ...bare('turkey-bolognese'), name: 'Beef Bolognese' };
  const swapped = { ...bare('lemon-chicken-orzo'), coreIngredients: [{ id: 'x', name: 'Tofu', quantity: '1 lb' }] };
  const withSteps = { ...bare('overnight-oats'), steps: ['My way'] };
  const moreOfIt = { ...bare('breakfast-burrito'), serves: 12 };
  const { recipes } = migrateStore({ recipes: [bare('protein-plate'), own, renamed, swapped, withSteps, moreOfIt] }, 5) as { recipes: Recipe[] };
  expect(recipes[0]).toEqual(SEED_RECIPES.find((r) => r.id === 'protein-plate'));
  expect(recipes.slice(1, 5)).toEqual([own, renamed, swapped, withSteps]);
  expect(recipes[5].steps).toHaveLength(6);
});

it('leaves data from this version alone, steps removed or not', () => {
  const saved = { recipes: [bare('rice-bowl')] };
  expect(migrateStore(saved, 6)).toEqual(saved);
});
