import { useState } from 'react';
import { useAppStore } from '../store';
import { useBackClose } from '../hooks/back';
import type { PreparedMeal } from '../types';
import { addDays, format, formatDisplay, parseISO } from '../utils/dates';
import { mealWord } from '../utils/servings';
import { SHELF_LIFE_DAYS } from '../data/seed';
import CloseButton from './CloseButton';
import { Sheet } from './Motion';

/** Moves some or all of a fridge batch to the freezer. */
export default function FreezeSheet({ meal, onClose }: { meal: PreparedMeal; onClose: () => void }) {
  const freezeMeal = useAppStore((s) => s.freezeMeal);
  const left = meal.servingsRemaining;
  const [n, setN] = useState(left);
  useBackClose(onClose);
  const until = formatDisplay(format(addDays(parseISO(meal.prepDate), SHELF_LIFE_DAYS.frozen)));
  const step = 'w-11 h-11 rounded-full border border-brand-muted/20 text-brand-muted/80 hover:border-brand-accent hover:text-brand-accent-text disabled:opacity-30 flex items-center justify-center text-lg font-light transition-colors';

  return (
    <Sheet onClose={onClose} className="p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-brand-muted">Freeze {meal.recipeName}</h3>
        <CloseButton onClick={onClose} />
      </div>
      <div className="flex items-center justify-between gap-3 mt-4">
        <p className="text-sm text-brand-muted">Meals to freeze <span className="text-brand-muted/75">of {left}</span></p>
        <div className="flex items-center gap-2">
          <button onClick={() => setN(n - 1)} disabled={n <= 1} aria-label="Fewer meals" className={step}>−</button>
          <span aria-live="polite" className="w-7 text-center text-lg font-semibold text-brand-muted tabular-nums">{n}</span>
          <button onClick={() => setN(n + 1)} disabled={n >= left} aria-label="More meals" className={step}>+</button>
        </div>
      </div>
      <p className="text-sm text-brand-muted/80 mt-3 leading-relaxed">
        {n === left ? 'The whole batch moves' : 'They become their own batch'} and FreshPrep counts 90 days from the day you cooked it, to {until}. The date is an estimate.
      </p>
      <button onClick={() => { freezeMeal(meal.id, n); onClose(); }}
        className="w-full min-h-[44px] mt-4 rounded-lg bg-brand-accent text-white text-sm font-semibold hover:bg-brand-accent/80 transition-colors">Freeze {mealWord(n)}</button>
    </Sheet>
  );
}
