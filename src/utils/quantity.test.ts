import { describe, expect, it } from 'vitest';
import { formatAmount, normalizeFractions, parseQuantity, quantityNumber, scaleQuantity } from './quantity';
import { quantityToGrams } from './nutrition';

describe('normalizeFractions', () => {
  it('expands unicode fractions, attached or alone', () => {
    expect(normalizeFractions('1½ cups')).toBe('1 1/2 cups');
    expect(normalizeFractions('½ tsp')).toBe('1/2 tsp');
    expect(normalizeFractions('2 ¾ cups')).toBe('2 3/4 cups');
    expect(normalizeFractions('1⁄3 cup')).toBe('1/3 cup');
  });
});

describe('quantityNumber', () => {
  it.each([
    ['1 1/2 cups', 1.5],
    ['1/4 cup', 0.25],
    ['½ tsp', 0.5],
    ['1¾ cups', 1.75],
    ['2.5 lbs', 2.5],
    ['.5 tsp', 0.5],
    ['200g', 200],
    ['3', 3],
    ['2-3 cloves', 2],
    ['1 2-inch piece', 1],
  ])('%s → %d', (q, n) => expect(quantityNumber(q)).toBeCloseTo(n));

  it.each(['to taste', 'Pinch', 'as needed', '', 'a handful'])('%s has no amount', (q) => {
    expect(quantityNumber(q)).toBeNull();
  });
});

describe('parseQuantity', () => {
  it('keeps ranges and the rest of the text', () => {
    expect(parseQuantity('2-3 cloves')).toEqual({ value: 2, valueMax: 3, rest: 'cloves', gap: ' ' });
    expect(parseQuantity('2 to 3 cloves')).toMatchObject({ value: 2, valueMax: 3, rest: 'cloves' });
    expect(parseQuantity('200g')).toEqual({ value: 200, rest: 'g', gap: '' });
  });
});

describe('formatAmount', () => {
  it.each([
    [3, '3'], [1.5, '1 1/2'], [0.25, '1/4'], [2 / 3, '2/3'], [1 / 3 * 2, '2/3'],
    [0.999999, '1'], [2.37, '2.37'], [4.5, '4 1/2'],
  ])('%d → %s', (n, s) => expect(formatAmount(n)).toBe(s));
});

describe('scaleQuantity (shopping list)', () => {
  it.each([
    // The old bug: only the whole-number part was multiplied ("2 1/2 cups").
    ['1 1/2 cups', 2, '3 cups'],
    ['1 1/2 cups', 3, '4 1/2 cups'],
    // Unicode fractions used to stay unscaled.
    ['½ tsp', 2, '1 tsp'],
    ['¾ cup', 3, '2 1/4 cup'],
    ['1/3 cup', 2, '2/3 cup'],
    ['200g', 2, '400g'],
    ['6 oz', 1.5, '9 oz'],
    ['2-3 cloves', 2, '4-6 cloves'],
    ['1 2-inch piece ginger', 2, '2 2-inch piece ginger'],
    ['2 medium onions', 3, '6 medium onions'],
    ['3', 2, '6'],
  ])('%s × %d = %s', (q, f, out) => expect(scaleQuantity(q, f)).toBe(out));

  it('leaves amounts without a number alone', () => {
    expect(scaleQuantity('to taste', 3)).toBe('to taste');
    expect(scaleQuantity('Pinch', 2)).toBe('Pinch');
  });

  it('returns the original text at 1×', () => {
    expect(scaleQuantity('1½ cups', 1)).toBe('1½ cups');
  });
});

describe('quantityToGrams', () => {
  it('uses weight units directly', () => {
    expect(quantityToGrams('6 oz', 999)).toBeCloseTo(170.1, 1);
    expect(quantityToGrams('200g', 999)).toBe(200);
    expect(quantityToGrams('½ lb', 999)).toBeCloseTo(226.8, 1);
  });

  it('multiplies counts by grams per unit, including fractions', () => {
    expect(quantityToGrams('1 1/2 cups', 100)).toBe(150);
    expect(quantityToGrams('¼ cup', 100)).toBe(25);
    expect(quantityToGrams('to taste', 5)).toBe(5);
  });
});

describe('amounts as people write them', () => {
  it('reads commas', () => {
    expect(quantityToGrams('1,000 g', 999)).toBe(1000);
    expect(quantityNumber('1,5 dl')).toBe(1.5);
    expect(quantityNumber('2, chopped')).toBe(2);
  });

  it('weighs a range at its middle', () => {
    expect(quantityToGrams('4-5 pound', 999)).toBeCloseTo(2041.2, 1);
  });

  it.each([
    ['Juice of 1', 'Juice of 2'],
    ['Zest and juice of 1/2', 'Zest and juice of 1'],
    ['1 lb 4 oz', '2 lb 8 oz'],
    ['1 tbsp + 1 tsp', '2 tbsp + 2 tsp'],
    ['250g/9oz', '500g/18oz'],
    ['1 kg 200 g', '2 kg 400 g'],
    ['2 x 400g tins', '4 x 400g tins'],
    ['1 (400g) tin', '2 (400g) tin'],
    ['2 cups, cut in 3 pieces', '4 cups, cut in 3 pieces'],
    ['1 cup/handful', '2 cup/handful'],
    ['to taste', 'to taste'],
  ])('doubles %s to %s', (from, to) => expect(scaleQuantity(from, 2)).toBe(to));
});
