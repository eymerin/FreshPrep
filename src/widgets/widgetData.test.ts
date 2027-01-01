import { describe, expect, it } from 'vitest';
import type { MealTime, Recipe } from '../types';
import { applyShoppingChanges, buildMealsByDate, buildShoppingItems, WIDGET_DAYS } from './widgetData';

const now = new Date(2026, 11, 30, 23, 30);
const batches = [
  { id: 'b1', recipeName: 'Chili', nutrientsPerServing: { calories: 450.4, protein: 30, carbs: 40, fat: 12 } },
  { id: 'b2', recipeName: 'Overnight oats' },
];
const slot = (id: string, date: string, mealTime: MealTime, preparedMealId = 'b1') => ({ id, date, mealTime, preparedMealId });
const build = (scheduledMeals: ReturnType<typeof slot>[], eatenScheduledIds: string[] = [], at = now) =>
  buildMealsByDate({ scheduledMeals, preparedMeals: batches, eatenScheduledIds }, at);

describe('buildMealsByDate', () => {
  it('covers seven local days from today, across the new year, with empty days present', () => {
    const days = build([]);
    expect(WIDGET_DAYS).toBe(7);
    expect(Object.keys(days)).toEqual([
      '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05',
    ]);
    expect(days['2026-12-30']).toEqual([]);
  });

  it('puts each meal under its own date and leaves out days outside the range', () => {
    const days = build([
      slot('old', '2026-12-29', 'lunch'), slot('t', '2026-12-30', 'lunch'),
      slot('n', '2026-12-31', 'lunch'), slot('far', '2027-01-06', 'lunch'),
    ]);
    expect(Object.values(days).flat().map((m) => m.id)).toEqual(['t', 'n']);
    expect(days['2026-12-31'][0].id).toBe('n');
  });

  it('lists meals in meal order with calories only when known, and eaten state', () => {
    const days = build([
      slot('d', '2026-12-30', 'dinner'), slot('b', '2026-12-30', 'breakfast', 'b2'),
      slot('s', '2026-12-30', 'snack'), slot('l', '2026-12-30', 'lunch'),
    ], ['b']);
    expect(days['2026-12-30'].map((m) => m.id)).toEqual(['b', 'l', 's', 'd']);
    expect(days['2026-12-30'][0]).toEqual({ id: 'b', slot: 'Breakfast', name: 'Overnight oats', eaten: true });
    expect(days['2026-12-30'][1]).toEqual({ id: 'l', slot: 'Lunch', name: 'Chili', kcal: 450, macros: '30g protein · 40g carbs · 12g fat', eaten: false });
  });

  it('keeps both meals when two share a slot', () => {
    const days = build([slot('one', '2026-12-30', 'lunch'), slot('two', '2026-12-30', 'lunch', 'b2')]);
    expect(days['2026-12-30'].map((m) => m.name)).toEqual(['Chili', 'Overnight oats']);
  });

  it('skips a slot whose batch is gone', () => {
    expect(build([slot('x', '2026-12-30', 'lunch', 'missing')])['2026-12-30']).toEqual([]);
  });
});

describe('buildShoppingItems', () => {
  const ing = (id: string, name: string, quantity: string) => ({ id, name, quantity });
  const standard: Recipe = {
    id: 'r1', name: 'Chili', description: '', type: 'standard', serves: 2,
    coreIngredients: [ing('i1', 'Beans', '2 cups')],
    variants: [
      { id: 'v1', name: 'Beef', additionalIngredients: [ing('i2', 'Beef', '1 lb')] },
      { id: 'v2', name: 'Tofu', additionalIngredients: [ing('i3', 'Tofu', '1 block')] },
    ],
  };
  const composed: Recipe = {
    id: 'r2', name: 'Bowl', description: '', type: 'composed', serves: 1, coreIngredients: [], variants: [],
    slots: [{ id: 's1', label: 'Grain', options: [{ name: 'Rice', quantity: '1 cup' }, { name: 'Quinoa', quantity: '1 cup' }] }],
  };

  it('scales quantities, takes only what was picked, and marks what was grabbed', () => {
    const items = buildShoppingItems({
      recipes: [standard, composed],
      planEntries: [
        { id: 'e1', recipeId: 'r1', servings: 4, selectedVariantIds: ['v1'], slotPicks: {} },
        { id: 'e2', recipeId: 'r2', servings: 1, selectedVariantIds: [], slotPicks: { s1: ['Rice'] } },
        { id: 'e3', recipeId: 'deleted', servings: 1, selectedVariantIds: [], slotPicks: {} },
      ],
      shoppingGrabbed: ['e1-v1-i2'],
    });
    expect(items.map((i) => [i.key, i.name, i.grabbed])).toEqual([
      ['e1-core-i1', 'Beans', false], ['e1-v1-i2', 'Beef', true], ['e2-s1-Rice', 'Rice', false],
    ]);
    expect(items[0].quantity).toMatch(/^4 /);
  });
});

describe('applyShoppingChanges', () => {
  it('checks and unchecks, and gives the same result applied twice', () => {
    const changes = { a: false, c: true };
    const once = applyShoppingChanges(['a', 'b'], changes);
    expect(once).toEqual(['b', 'c']);
    expect(applyShoppingChanges(once, changes)).toEqual(once);
  });
});
