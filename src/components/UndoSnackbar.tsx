import { useEffect, useMemo, useState } from 'react';
import { canUndoEat, useAppStore } from '../store';
import { useEatUndo } from '../store/eatUndo';
import { useUndo } from '../store/undo';
import UndoBar from './UndoBar';

const UNDO_MS = 6000;

/** Undo for "Marked eaten" and for deletes. In Layout, so changing pages doesn't cut the time short. */
export default function UndoSnackbar({ onUndone }: { onUndone: () => void }) {
  const eat = useEatUndo((s) => s.offer);
  const setEat = useEatUndo((s) => s.setOffer);
  const undoEat = useAppStore((s) => s.undoEatScheduledMeal);
  const possible = useAppStore((s) => !!eat && canUndoEat(s, eat));
  const other = useUndo((s) => s.offer);
  const clearOther = useUndo((s) => s.clear);
  const [undone, setUndone] = useState('');    // read out after an undo

  useEffect(() => {
    if (eat || other) setUndone('');
    if (eat && !possible) setEat(null);
  }, [eat, other, possible, setEat]);

  const offer = useMemo(() => {
    if (eat && possible) return { text: `Marked ${eat.mealName} eaten`, ms: UNDO_MS };
    return other ? { text: other.text, ms: other.ms } : null;
  }, [eat, possible, other]);

  function undo() {
    if (eat) {
      undoEat();
      setUndone(`${eat.mealName} is no longer marked eaten`);
    } else if (other) {
      other.run();
      clearOther();
      setUndone(other.undone);
    }
    onUndone();
  }

  return <UndoBar offer={offer} undone={undone} onUndo={undo} onExpire={() => { setEat(null); clearOther(); }} />;
}
