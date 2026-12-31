import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// The hook needs no page here: run its effect directly, as React would on mount and unmount.
const cleanups: (() => void)[] = [];
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useRef: <T,>(current: T) => ({ current }),
  useEffect: (effect: () => (() => void) | void) => { const c = effect(); if (c) cleanups.push(c); },
}));
const { goBack, useBackClose } = await import('./back');

const page = { isFirst: false, toFirst: vi.fn(), exit: vi.fn() };
beforeEach(() => { page.isFirst = false; page.toFirst.mockClear(); page.exit.mockClear(); });
afterEach(() => { cleanups.splice(0).forEach((c) => c()); });

function Opened({ close, active }: { close: () => void; active?: boolean }) {
  useBackClose(close, active);
  return null;
}

it('closes what was opened last, before anything else', () => {
  const [recipe, dialog] = [vi.fn(), vi.fn()];
  Opened({ close: recipe });
  Opened({ close: dialog });
  goBack(page);
  expect(dialog).toHaveBeenCalledOnce();
  cleanups.pop()!();
  goBack(page);
  expect(recipe).toHaveBeenCalledOnce();
  expect(page.toFirst).not.toHaveBeenCalled();
});

it('then goes to the first page, then leaves the app', () => {
  Opened({ close: vi.fn(), active: false });
  goBack(page);
  expect(page.toFirst).toHaveBeenCalledOnce();
  expect(page.exit).not.toHaveBeenCalled();
  goBack({ ...page, isFirst: true });
  expect(page.exit).toHaveBeenCalledOnce();
});
