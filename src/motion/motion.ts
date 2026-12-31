// Copied from hub/packages/motion by scripts/vendor-motion.mjs. Change it there.
// The family's motion: every app moves by the same rules, with its own spring (motion.css).
// docs/motion.md has the rules. Nothing here moves when the phone asks for less motion.

export type Buzz = 'tick' | 'click' | 'success' | 'error';

/** Movement is off: show the end state at once, or a short fade. */
export const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A touch the phone makes, if its owner has touch feedback on. Does nothing on the web. */
export function buzz(kind: Buzz): void {
  const touch = (globalThis as { Capacitor?: { Plugins?: { Touch?: { buzz(o: { kind: Buzz }): Promise<void> } } } }).Capacitor?.Plugins?.Touch;
  try { touch?.buzz({ kind }).catch(() => {}); } catch { /* an older build without it */ }
}

/** This app's spring, as an easing. */
export function spring(): string {
  const s = getComputedStyle(document.documentElement).getPropertyValue('--spring').trim();
  return s && CSS.supports('transition-timing-function', s) ? s : 'cubic-bezier(.2, 1.2, .4, 1)';
}
export const EASE_OUT = 'cubic-bezier(.2, 0, 0, 1)';

type Move = { ms?: number; easing?: string; delay?: number; fade?: boolean };
/** Animates an element from the first frame to the last. Resolves when it's over, even if it's cut short. */
export function move(el: Element | null | undefined, frames: Keyframe[], o: Move = {}): Promise<void> {
  if (!el?.animate) return Promise.resolve();
  const quiet = still();
  if (quiet && !o.fade) return Promise.resolve();
  const a = quiet
    ? el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 })
    : el.animate(frames, { duration: o.ms ?? 300, delay: o.delay ?? 0, easing: o.easing ?? spring(), fill: 'backwards' });
  return a.finished.then(() => {}, () => {});
}

/** Lands an element where it is now, from where something was (its getBoundingClientRect, taken before). */
export function flyFrom(el: HTMLElement | null, from: DOMRect, o: Move = {}): Promise<void> {
  if (!el) return Promise.resolve();
  const to = el.getBoundingClientRect();
  return move(el, [
    { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`, zIndex: 5, position: 'relative' },
    { transform: 'none', zIndex: 5, position: 'relative' },
  ], { ms: 420, fade: true, ...o });
}

/** Folds a row away. Remove it when this resolves. */
export function tuck(el: HTMLElement | null): Promise<void> {
  if (!el) return Promise.resolve();
  const height = `${el.offsetHeight}px`;
  return move(el, [
    { height, minHeight: 0, opacity: 1, overflow: 'hidden' },
    { height: 0, minHeight: 0, paddingTop: 0, paddingBottom: 0, marginTop: 0, marginBottom: 0, opacity: 0, overflow: 'hidden' },
  ], { ms: 240, easing: EASE_OUT });
}

/** "That didn't work": a small shake and a firmer buzz. Always say what's wrong in words too. */
export function nudge(el: Element | null): Promise<void> {
  buzz('error');
  return move(el, [0, -7, 6, -3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { ms: 300, easing: 'ease-in-out' });
}

/** Rolls a number to its new value. Call the returned function to stop. */
export function countTo(from: number, to: number, draw: (n: number) => void, ms = 420): () => void {
  if (from === to || still()) { draw(to); return () => {}; }
  let frame = 0;
  const start = performance.now();
  const step = (now: number) => {
    const p = Math.max(0, Math.min(1, (now - start) / ms));
    draw(p === 1 ? to : from + (to - from) * (1 - (1 - p) ** 3));
    if (p < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

const PRESSABLE = 'button, a[href], [role="button"], summary';
const HOLD_MS = 40; // long enough to tell a tap from the start of a scroll

/** Every button dips under the finger and springs back. Call once. Returns a way to take it off again. */
export function installPress(root: Document = document): () => void {
  let release: (() => void) | null = null;
  const down = (e: PointerEvent) => {
    release?.();
    const el = (e.target as Element | null)?.closest?.(PRESSABLE) as HTMLElement | null;
    if (!el || el.matches(':disabled, [aria-disabled="true"], [data-no-press]') || still() || !el.animate) return;
    // Wide things move the same few pixels as small ones, not the same percentage.
    const small = String(Math.max(0.92, 1 - 8 / Math.max(el.offsetWidth, 1)));
    let held: Animation | null = null;
    const dip = () => { held = el.animate({ scale: ['1', small] }, { duration: 90, easing: 'ease-out', fill: 'forwards' }); };
    const timer = setTimeout(dip, HOLD_MS);
    const up = (ev: Event) => {
      clearTimeout(timer);
      root.removeEventListener('pointerup', up);
      root.removeEventListener('pointercancel', up);
      release = null;
      if (!held && ev.type === 'pointercancel') return; // it was a scroll
      held?.cancel();
      el.animate({ scale: [small, '1'] }, { duration: 260, easing: spring() });
    };
    release = () => up(new Event('pointercancel'));
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
  };
  root.addEventListener('pointerdown', down);
  return () => { release?.(); root.removeEventListener('pointerdown', down); };
}
