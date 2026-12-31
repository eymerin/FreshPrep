import { expect, it } from 'vitest';
import { nextStep } from './motion';

it('slides in going deeper, slides back coming out, and does not repeat in between', () => {
  const start = { depth: 0, cls: '' };
  expect(nextStep(start, 0)).toBe(start);
  const inside = nextStep(start, 1);
  expect(inside.cls).toBe('m-deeper');
  expect(nextStep(inside, 1)).toBe(inside);
  expect(nextStep(inside, 0).cls).toBe('m-back');
});
