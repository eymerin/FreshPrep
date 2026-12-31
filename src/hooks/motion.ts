// FreshPrep's own moves, built on the family's kit (src/motion, copied from the Hub).

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { EASE_OUT, flyFrom, move, spring, still } from '../motion/motion';

/** The page a step goes to: deeper slides in from the right, back from the left. Nothing on first sight. */
export function nextStep(last: { depth: number; cls: string }, depth: number) {
  if (depth === last.depth) return last;
  return { depth, cls: depth > last.depth ? 'm-deeper' : 'm-back' };
}
export function useStep(depth: number): string {
  const last = useRef({ depth, cls: '' });
  last.current = nextStep(last.current, depth);
  return last.current.cls;
}

/** For equals that take each other's place, such as tabs: a fade, but not for the one shown first. */
export function useSwitch(value: unknown): string {
  const first = useRef(value);
  const switched = useRef(false);
  if (value !== first.current) switched.current = true;
  return switched.current ? 'm-tab' : '';
}

/** Runs when a value changes, before it is painted. Not when the component first appears. */
export function useChange<T>(value: T, run: (before: T) => void) {
  const before = useRef(value);
  useLayoutEffect(() => {
    if (before.current === value) return;
    const old = before.current;
    before.current = value;
    run(old);
  });
}

const played = new Set<string>();
/** True for `ms` the first time a moment is shown. Coming back to the page later doesn't play it again. */
export function useOnce(moment: string | null, ms = 1800): boolean {
  const [fresh] = useState(() => (moment !== null && !played.has(moment) ? moment : null));
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!fresh) return;
    played.add(fresh);
    const t = setTimeout(() => setOver(true), ms);
    return () => clearTimeout(t);
  }, [fresh, ms]);
  return fresh !== null && !over;
}

/** Takes something decorative off the page when its move ends, or soon after if the move never does. */
function removeAfter(el: HTMLElement, moved: Promise<unknown>) {
  return Promise.race([moved, new Promise((done) => setTimeout(done, 1200))]).then(() => el.remove());
}

// How the parts marked data-leave go.
const LEAVE: Record<string, Keyframe[]> = {
  fade: [{ opacity: 1 }, { opacity: 0 }],
  fall: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(32px)' }],
  back: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(28px)' }],
  left: [{ transform: 'none' }, { transform: 'translateX(-100%)' }],
};

/**
 * Sheets and messages close at once, so nothing waits for the animation. What the eye follows out is a copy
 * that can't be tapped, focused or read out.
 */
export function useLeaving(ref: RefObject<HTMLElement>, on = true) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    return () => {
      if (still() || el.getClientRects().length === 0) return;
      const copy = el.cloneNode(true) as HTMLElement;
      const parts = [el, ...el.querySelectorAll('*')];
      const scrolled = parts.map((p) => p.scrollTop);
      queueMicrotask(() => {
        if (el.isConnected) return; // still there: React only checked the effect (development)
        copy.inert = true;
        copy.setAttribute('aria-hidden', 'true');
        copy.dataset.ghost = '';
        const copies = [copy, ...copy.querySelectorAll('*')];
        copies.forEach((c) => ['id', 'name', 'role', 'autofocus'].forEach((a) => c.removeAttribute(a)));
        document.body.append(copy);
        copies.forEach((c, i) => { if (scrolled[i]) c.scrollTop = scrolled[i]; });
        const moving = copies.filter((c): c is HTMLElement => c instanceof HTMLElement && !!c.dataset.leave);
        void removeAfter(copy, Promise.all(moving.map((c) => move(c, LEAVE[c.dataset.leave!], { ms: 180, easing: 'ease-in' }))));
      });
    };
  }, [ref, on]);
}

/** Makes a change to a list, then lets every row glide from where it was. Rows are marked data-row. */
export function reflow(list: HTMLElement | null, change: () => void) {
  const rows = [...(list?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
  const before = rows.map((r) => r.getBoundingClientRect());
  const focused = document.activeElement as HTMLElement | null;
  flushSync(change);
  // Moving an element in the page drops its focus.
  if (focused?.isConnected && focused !== document.activeElement && list?.contains(focused)) focused.focus({ preventScroll: true });
  if (still()) return;
  rows.forEach((row, i) => {
    if (!row.isConnected || before[i].height === 0) return;
    if (Math.abs(row.getBoundingClientRect().top - before[i].top) > 1) void flyFrom(row, before[i], { ms: 320, easing: EASE_OUT });
  });
}

const onScreen = (el: Element) => {
  const r = el.getBoundingClientRect();
  const nav = document.querySelector('[data-bottom-nav]')?.getBoundingClientRect();
  const floor = nav && nav.height > 0 ? nav.top : innerHeight;
  return r.height > 0 && r.top >= 0 && r.bottom <= floor;
};

/** Where the name in a tapped row is. Read it before saving, because the row goes away. */
export const spotOf = (row: Element) => (row.querySelector('p') ?? row).getBoundingClientRect();

/**
 * A meal travels from where it was tapped to where it now belongs, and settles there. Call it right after saving.
 * `spots` are tried in order, for the first that is on the screen: the slot itself, then what stands for it.
 */
export function carry(name: string, from: DOMRect, spots: string[]) {
  requestAnimationFrame(() => {
    const found = spots.flatMap((s) => [...document.querySelectorAll<HTMLElement>(s)])
      .find((el) => onScreen(el) || (!!el.closest('[data-bottom-nav]') && el.getClientRects().length > 0));
    if (!found) return;
    if (still()) { void move(found, [], { fade: true }); return; }

    const to = found.getBoundingClientRect();
    const small = found.dataset.land === 'icon';
    const chip = document.createElement('div');
    chip.className = 'meal-chip';
    chip.setAttribute('aria-hidden', 'true');
    chip.textContent = name;
    document.body.append(chip);
    const w = chip.offsetWidth, h = chip.offsetHeight;
    // Text lands on text; on an icon, the chip shrinks into its middle.
    const start = `translate(${from.left - 14}px, ${from.top + from.height / 2 - h / 2}px)`;
    const end = small
      ? `translate(${to.left + to.width / 2 - w / 2}px, ${to.top + to.height / 2 - h / 2}px) scale(.3)`
      : `translate(${to.left - 14}px, ${Math.min(to.top + 10, to.top + to.height / 2) - h / 2}px)`;
    void removeAfter(chip, move(chip, [
      { transform: start, opacity: 1, easing: 'cubic-bezier(.3, .1, .15, 1)' },
      { transform: end, opacity: 1, offset: 0.78 },
      { transform: end, opacity: 0 },
    ], { ms: 430, easing: 'linear' }));
    // The words are there when the chip fades off them.
    if (!small) void move(found, [{ opacity: 0 }, { opacity: 0, offset: 0.99 }, { opacity: 1 }], { ms: 320, easing: 'linear' });
    // The counter gives a little as the bowl touches it.
    const holder = found.closest<HTMLElement>('[data-slot]') ?? found;
    const give = !small ? '.97' : holder.offsetWidth > 100 ? '1.02' : '1.25';
    void move(holder, [{ scale: '1', easing: 'ease-out' }, { scale: give, offset: 0.25, easing: spring() }, { scale: '1' }],
      { ms: 280, delay: 220, easing: 'linear' });
  });
}
