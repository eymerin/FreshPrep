import { expect, it } from 'vitest';
import { doneLast } from './doneLast';

const done = (s: string) => s.endsWith('*');
const heading = (s: string) => s.startsWith('#');

it('puts ticked items after the rest, in the order they had', () => {
  expect(doneLast(['a*', 'b', 'c*', 'd'], done)).toEqual(['b', 'd', 'a*', 'c*']);
});

it('keeps every item under its own heading', () => {
  expect(doneLast(['a*', 'b', '#Mild', 'c*', 'd', '#Spicy', 'e*'], done, heading))
    .toEqual(['b', 'a*', '#Mild', 'd', 'c*', '#Spicy', 'e*']);
});
