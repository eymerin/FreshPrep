import { describe, expect, it } from 'vitest';
import type { Recipe } from '../types';
import { cleanImageUrl, cleanRecipeDetails, formatMinutes, stepsFromText } from './recipeDetails';

const base: Recipe = {
  id: 'r1', name: 'Curry', description: '', type: 'standard', serves: 4, coreIngredients: [], variants: [],
};

describe('cleanRecipeDetails', () => {
  it('leaves a recipe saved before these fields existed unchanged', () => {
    expect(cleanRecipeDetails(base)).toEqual(base);
  });

  it('keeps valid steps, photo and cook time', () => {
    const r = cleanRecipeDetails({ ...base, steps: [' Chop ', 'Fry'], image: 'https://www.themealdb.com/a.jpg', minutes: 44.6 });
    expect(r.steps).toEqual(['Chop', 'Fry']);
    expect(r.image).toBe('https://www.themealdb.com/a.jpg');
    expect(r.minutes).toBe(45);
  });

  it('removes empty or invalid values instead of storing them', () => {
    const r = cleanRecipeDetails({ ...base, steps: ['', '  '], image: 'not a link', minutes: 0 });
    expect(r).toEqual(base);
    expect('steps' in r || 'image' in r || 'minutes' in r).toBe(false);
  });
});

describe('cleanImageUrl', () => {
  it('accepts only http(s) links', () => {
    expect(cleanImageUrl('https://x.test/p.png')).toBe('https://x.test/p.png');
    expect(cleanImageUrl('data:image/png;base64,AAA')).toBeUndefined();
    expect(cleanImageUrl('javascript:alert(1)')).toBeUndefined();
    expect(cleanImageUrl('')).toBeUndefined();
  });
});

describe('stepsFromText', () => {
  it('splits lines and strips numbering the way TheMealDB writes it', () => {
    expect(stepsFromText('STEP 1: Preheat oven\n\n2. Chop onions\r\nStep 3 - Fry')).toEqual(['Preheat oven', 'Chop onions', 'Fry']);
  });

  it('keeps numbers that belong to the step', () => {
    expect(stepsFromText('200g flour into a bowl')).toEqual(['200g flour into a bowl']);
  });
});

describe('formatMinutes', () => {
  it.each([[45, '45 min'], [60, '1 hr'], [75, '1 hr 15 min']])('%d → %s', (m, s) => expect(formatMinutes(m)).toBe(s));
});

describe('step numbers', () => {
  it('does not mistake a decimal amount for a step number', () => {
    expect(stepsFromText('2.5 cups of water go in\n2. Stir\n3) Rest\n1.Chop')).toEqual(['2.5 cups of water go in', 'Stir', 'Rest', 'Chop']);
  });
});
