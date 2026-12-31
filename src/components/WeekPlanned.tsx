import { useEffect, useState } from 'react';
import { useAppStore } from '../store';
import { useEatUndo } from '../store/eatUndo';
import { useUndo } from '../store/undo';
import { justPlanned } from '../store/weekPlanned';
import { format, weekOf } from '../utils/dates';
import { buzz } from '../motion/motion';
import { GrowingSprout } from './FoodArt';
import { Leaving } from './Motion';

const LANDING = 420; // the last meal reaches its slot first
const STAYS = 4000;
const told = new Set<string>();

/** Once a week, when the last meal of the weekly target goes on the schedule. In Layout, because that can be done from two pages. */
export default function WeekPlanned() {
  const [week, setWeek] = useState<{ monday: string; meals: number } | null>(null);
  const undoShown = useEatUndo((s) => !!s.offer);
  const otherUndoShown = useUndo((s) => !!s.offer);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = useAppStore.subscribe((now, before) => {
      if (now.scheduledMeals === before.scheduledMeals) return;
      const days = weekOf(format(new Date()));
      const meals = justPlanned(before.scheduledMeals, now.scheduledMeals, days, now.userPrefs?.mealsPerWeek);
      if (!meals || told.has(days[0])) return;
      told.add(days[0]);
      clearTimeout(timer);
      timer = setTimeout(() => { buzz('success'); setWeek({ monday: days[0], meals }); }, LANDING);
    });
    return () => { stop(); clearTimeout(timer); };
  }, []);
  useEffect(() => {
    if (!week) return;
    const t = setTimeout(() => setWeek(null), STAYS);
    return () => clearTimeout(t);
  }, [week]);

  // It only tells, so taps go through it to the page. An Undo bar keeps its place, and this sits above it.
  const above = undoShown || otherUndoShown ? '9.75rem' : '5.5rem';
  return (
    <div role="status">
      {week && (
        <Leaving leave="fall" style={{ bottom: `calc(${above} + env(safe-area-inset-bottom, 0px))` }}
          className="m-rise pointer-events-none fixed left-4 right-4 md:left-auto md:right-8 md:w-96 z-50 flex items-center gap-4 p-3 rounded-2xl bg-brand-surface border border-brand-accent/40 shadow-2xl">
          <GrowingSprout moment={`week-${week.monday}`} size={60} />
          <div>
            <p className="text-base font-semibold text-brand-muted">Your week is planned</p>
            <p className="text-sm text-brand-muted/80">{week.meals} meals on the schedule</p>
          </div>
        </Leaving>
      )}
    </div>
  );
}
