import { expect, it } from 'vitest';
import { useTips } from './tips';

it('hides a tip after Got it, and shows them all again when asked', () => {
  const { gotIt, showAgain } = useTips.getState();
  expect(useTips.getState().seen).toEqual([]);
  gotIt('prep');
  gotIt('prep');
  expect(useTips.getState().seen).toEqual(['prep']);
  showAgain();
  expect(useTips.getState().seen).toEqual([]);
});
