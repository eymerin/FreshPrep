// Small moving parts used across the pages. The rules are in the Hub's docs/motion.md.

import { useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useChange, useLeaving } from '../hooks/motion';
import { countTo, EASE_OUT, move, tuck } from '../motion/motion';

/** Fades or falls away when it's taken off the page. See LEAVE in hooks/motion.ts. */
export function Leaving({ leave, ...rest }: { leave: 'fade' | 'fall' } & HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useLeaving(ref);
  return <div ref={ref} data-leave={leave} {...rest} />;
}

/** A sheet that rises over the dimmed page. A tap outside closes it. */
export function Sheet({ onClose, edge, className = '', children, ...rest }: {
  onClose: () => void;
  /** Fills the bottom of the screen, instead of floating above it. */
  edge?: boolean;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <Leaving leave="fade" onClick={onClose}
      className={`m-fade fixed inset-0 bg-black/70 flex items-end z-50 ${edge ? '' : 'sm:items-center justify-center p-4'}`}>
      <div data-leave="fall" onClick={(e) => e.stopPropagation()} {...rest}
        className={`m-rise bg-brand-surface w-full shadow-2xl ${edge ? 'rounded-t-2xl sheet-edge' : 'max-w-sm rounded-xl border border-brand-muted/15'} ${className}`}>
        {children}
      </div>
    </Leaving>
  );
}

/** Opens and folds away without the page jumping. What's inside leaves the page once it's folded. */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(open);
  const now = useRef(open);
  now.current = open;
  if (open && !shown) setShown(true);

  useChange(open, () => {
    const el = ref.current;
    if (!el) return;
    el.getAnimations().forEach((a) => a.cancel());
    if (open) {
      void move(el, [{ height: 0, opacity: 0, overflow: 'hidden' }, { height: `${el.offsetHeight}px`, opacity: 1, overflow: 'hidden' }], { ms: 260, easing: EASE_OUT });
    } else {
      // In the same frame it ends, or the full height would show again for a moment.
      void tuck(el).then(() => { if (!now.current) flushSync(() => setShown(false)); });
    }
  });
  if (!shown) return null;
  return <div ref={ref} className="flow-root">{children}</div>;
}

/** The box that gets ticked. The check draws itself. */
export function Tick({ on }: { on: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const check = useRef<SVGPathElement>(null);
  useChange(on, () => {
    if (!on) return;
    void move(box.current, [{ transform: 'scale(.7)' }, { transform: 'none' }], { ms: 380 });
    void move(check.current, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { ms: 200, delay: 40, easing: 'ease-out' });
  });
  return (
    <span ref={box} aria-hidden="true"
      className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${on ? 'bg-brand-accent border-brand-accent' : 'border-brand-muted/60'}`}>
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={on ? '' : 'invisible'}>
        <path ref={check} pathLength={1} strokeDasharray={1} d="M2.5 7.5l3 3 6-7" />
      </svg>
    </span>
  );
}

/** Words that get crossed out as if with a pen, line by line when they wrap. */
export function Struck({ on, className = '', children }: { on: boolean; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useChange(on, () => {
    const sizes = [{ backgroundSize: '0% 1.5px' }, { backgroundSize: '100% 1.5px' }];
    void move(ref.current, on ? sizes : sizes.reverse(), { ms: on ? 280 : 140, delay: on ? 80 : 0, easing: on ? 'cubic-bezier(.5, 0, .2, 1)' : 'ease-in' });
  });
  return <span ref={ref} className={`pen transition-colors ${on ? 'pen-on' : ''} ${className}`}>{children}</span>;
}

/** A number that rolls to its new value. */
export function Rolling({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const stop = useRef(() => {});
  useChange(value, (before) => {
    stop.current();
    const el = ref.current;
    if (el) stop.current = countTo(before, value, (n) => { el.textContent = String(Math.round(n)); });
  });
  useLayoutEffect(() => () => stop.current(), []);
  return <span ref={ref} className="tabular-nums">{value}</span>;
}

/** Gives a small bounce when it becomes the current one. */
export function Pop({ on, className, children, ...rest }: { on: boolean } & HTMLAttributes<HTMLSpanElement>) {
  const ref = useRef<HTMLSpanElement>(null);
  useChange(on, () => { if (on) void move(ref.current, [{ transform: 'scale(.8)' }, { transform: 'none' }], { ms: 320 }); });
  return <span ref={ref} className={className} {...rest}>{children}</span>;
}
