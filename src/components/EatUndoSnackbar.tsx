import { useEffect, useState } from 'react';
import { canUndoEat, useAppStore } from '../store';
import { useEatUndo } from '../store/eatUndo';

const UNDO_MS = 6000;

/** "Marked Chili eaten · Undo". In Layout, so changing tabs doesn't cut the time short. */
export default function EatUndoSnackbar({ onUndone }: { onUndone: () => void }) {
  const offer = useEatUndo((s) => s.offer);
  const setOffer = useEatUndo((s) => s.setOffer);
  const undoEat = useAppStore((s) => s.undoEatScheduledMeal);
  const possible = useAppStore((s) => !!offer && canUndoEat(s, offer));
  const [held, setHeld] = useState(false);     // pointer or keyboard focus is on it: don't take it away
  const [undone, setUndone] = useState('');    // read out after an undo

  useEffect(() => {
    if (!offer) { setHeld(false); return; }
    setUndone('');
    if (!possible) { setOffer(null); return; }
    if (held) return;
    const t = setTimeout(() => setOffer(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [offer, possible, held, setOffer]);

  // The status region stays in the page while empty, so screen readers announce what appears in it.
  return (
    <div role="status">
      {offer && possible ? (
        <div
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHeld(true); }}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className="fixed left-4 right-4 md:left-auto md:right-8 md:w-96 z-50 flex items-center gap-3 pl-4 pr-2 py-1.5 rounded-xl bg-brand-raised border border-brand-muted/20 shadow-2xl"
          style={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom, 0px))' }}>
          <span className="flex-1 text-sm text-brand-muted truncate">Marked {offer.mealName} eaten</span>
          <button onClick={() => { undoEat(); setUndone(`${offer.mealName} is no longer marked eaten`); onUndone(); }}
            className="min-h-[44px] px-4 text-sm font-semibold text-brand-accent-text">Undo</button>
        </div>
      ) : (
        <span className="sr-only">{undone}</span>
      )}
    </div>
  );
}
