import { expect, it } from 'vitest';
import { freshnessMessage } from './freshness';

it('never tells you to eat expired food first', () => {
  expect(freshnessMessage(0, 0)).toBeNull();
  expect(freshnessMessage(0, 2)).toBe('2 meals expiring soon — prioritize these.');
  expect(freshnessMessage(1, 0)).toBe("1 meal has expired. Check it, then toss what's gone bad.");
  expect(freshnessMessage(2, 0)).not.toMatch(/soon|prioritize/);
  expect(freshnessMessage(1, 1)).toBe('1 meal expired: check and toss. 1 meal expiring soon — prioritize this.');
});
