import { describe, expect, it } from 'vitest';
import { CATEGORY_ORDER, categorizeIngredient } from './categorize';

// Real ingredient names as TheMealDB writes them, plus FreshPrep's own seed names.
const CASES: [string, string][] = [
  // The old rules got these wrong.
  ['Ground Cumin', 'Condiments & Spices'],
  ['Black Pepper', 'Condiments & Spices'],
  ['Aubergine', 'Produce'],
  ['Eggplant', 'Produce'],
  ['Chicken Stock', 'Canned & Dry Goods'],
  ['Chicken broth', 'Canned & Dry Goods'],
  ['Olive Oil', 'Condiments & Spices'],
  ['Peanut butter', 'Canned & Dry Goods'],
  ['Salt & pepper', 'Condiments & Spices'],
  ['Parmesan', 'Dairy'],
  ['Frozen hash browns', 'Frozen'],
  ['Caster Sugar', 'Canned & Dry Goods'],
  ['Red Pepper Flakes', 'Condiments & Spices'],
  ['Garlic Clove', 'Produce'],
  ['Ground Almonds', 'Canned & Dry Goods'],
  ['Dried Apricots', 'Canned & Dry Goods'],
  ['Dried Oregano', 'Condiments & Spices'],
  // Should stay where they were.
  ['Minced Beef', 'Proteins'],
  ['Ground turkey', 'Proteins'],
  ['Egg Yolks', 'Proteins'],
  ['Eggs', 'Proteins'],
  ['Chicken breast', 'Proteins'],
  ['Red Pepper', 'Produce'],
  ['Green Peppers', 'Produce'],
  ['Jalapeño', 'Produce'],
  ['Spring Onions', 'Produce'],
  ['Coriander', 'Produce'],
  ['Coriander Seeds', 'Condiments & Spices'],
  ['Ground Ginger', 'Condiments & Spices'],
  ['Ginger', 'Produce'],
  ['Garlic Powder', 'Condiments & Spices'],
  ['Lemon Juice', 'Produce'],
  ['Red Chilli', 'Produce'],
  ['Chilli Powder', 'Condiments & Spices'],
  ['Coconut Milk', 'Canned & Dry Goods'],
  ['Almond milk', 'Dairy'],
  ['Double Cream', 'Dairy'],
  ['Butter', 'Dairy'],
  ['Butter Beans', 'Canned & Dry Goods'],
  ['Kidney Beans', 'Canned & Dry Goods'],
  ['Green beans', 'Produce'],
  ['Chopped Tomatoes', 'Canned & Dry Goods'],
  ['Cherry tomatoes', 'Produce'],
  ['Tomato Puree', 'Canned & Dry Goods'],
  ['Soy Sauce', 'Condiments & Spices'],
  ['Fish Sauce', 'Condiments & Spices'],
  ['Teriyaki sauce', 'Canned & Dry Goods'],
  ['Mint Sauce', 'Condiments & Spices'],
  ['Bay Leaves', 'Condiments & Spices'],
  ['Cinnamon Stick', 'Condiments & Spices'],
  ['Plain Flour', 'Grains & Carbs'],
  ['Self-raising Flour', 'Grains & Carbs'],
  ['Basmati Rice', 'Grains & Carbs'],
  ['Spaghetti', 'Grains & Carbs'],
  ['Sweet potatoes', 'Grains & Carbs'],
  ['Chickpeas', 'Canned & Dry Goods'],
  ['Peas', 'Produce'],
  ['Sesame seeds', 'Condiments & Spices'],
  ['Pickled ginger', 'Produce'],
  ['Water', 'Other'],
];

describe('categorizeIngredient', () => {
  it.each(CASES)('%s → %s', (name, category) => {
    expect(categorizeIngredient(name)).toBe(category);
  });

  it('only returns categories the shopping list knows', () => {
    for (const [name] of CASES) expect(CATEGORY_ORDER).toContain(categorizeIngredient(name));
  });
});
