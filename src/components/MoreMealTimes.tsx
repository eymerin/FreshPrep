import type { MealTime } from '../types';
import { listMealTimes } from '../utils/mealTimes';

/** Brings back the meals someone left out in setup. */
export default function MoreMealTimes({ hidden, onShow }: { hidden: MealTime[]; onShow: () => void }) {
  if (hidden.length === 0) return null;
  return (
    <button onClick={onShow} className="w-full min-h-[44px] mt-2 text-xs font-medium text-brand-muted/75 hover:text-brand-accent-text transition-colors">
      + Add {listMealTimes(hidden)}
    </button>
  );
}
