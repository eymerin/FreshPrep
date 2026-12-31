import { useEffect, useState } from 'react';
import { Leaving } from './Motion';

/**
 * "Marked Chili eaten · Undo", above the tab bar. It goes away after `ms`, but not while a mouse or
 * the keyboard is on it.
 */
export default function UndoBar({ offer, undone, onUndo, onExpire }: {
  /** null hides the bar. A new object restarts the time. */
  offer: { text: string; ms: number } | null;
  /** Read out after an undo. */
  undone: string;
  onUndo: () => void;
  onExpire: () => void;
}) {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!offer) { setHeld(false); return; }
    if (held) return;
    const t = setTimeout(onExpire, offer.ms);
    return () => clearTimeout(t);
    // onExpire is a new function on every render; only the offer and the hold restart the time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer, held]);

  // The status region stays in the page while empty, so screen readers announce what appears in it.
  return (
    <div role="status">
      {offer ? (
        <Leaving leave="fall"
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHeld(true); }}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className="m-rise fixed left-4 right-4 md:left-auto md:right-8 md:w-96 z-50 flex items-center gap-3 pl-4 pr-2 py-1.5 rounded-xl bg-brand-raised border border-brand-muted/20 shadow-2xl"
          style={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom, 0px))' }}>
          <span className="flex-1 text-sm text-brand-muted truncate">{offer.text}</span>
          <button onClick={onUndo} className="min-h-[44px] px-4 text-sm font-semibold text-brand-accent-text">Undo</button>
        </Leaving>
      ) : (
        <span className="sr-only">{undone}</span>
      )}
    </div>
  );
}
