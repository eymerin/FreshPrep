import { useAppStore } from '../store';
import { SHELF_LIFE_DAYS } from '../data/seed';
import { Sheet } from './Motion';
import { useBackClose } from '../hooks/back';
import { PreparedMeal } from '../types';
import { formatDisplay } from '../utils/dates';

/** Asked before food goes on a day it's expired by. It can go ahead, because the dates are estimates. */
export default function ExpiredWarning({ meal, date, onContinue, onClose }: { meal: PreparedMeal; /** The day it would be eaten. */ date?: string; onContinue: () => void; onClose: () => void }) {
  const expDate = useAppStore((s) => s.getExpirationDate)(meal);
  const expired = useAppStore((s) => s.getFreshnessStatus)(meal) === 'expired';
  useBackClose(onClose);
  return (
    <Sheet onClose={onClose} role="alertdialog" aria-labelledby="expired-title" aria-describedby="expired-text" className="p-5">
        <h3 id="expired-title" className="font-semibold text-brand-muted">{meal.recipeName} {expired ? 'expired' : 'expires'} {formatDisplay(expDate)}{!expired && date && date !== expDate ? `, before ${formatDisplay(date)}` : ''}</h3>
        <p id="expired-text" className="text-sm text-brand-muted/80 mt-2 leading-relaxed">
          The date is an estimate: {SHELF_LIFE_DAYS[meal.storage]} days {meal.storage === 'refrigerated' ? 'in the fridge' : 'in the freezer'} from
          the day you prepped it. {expired || meal.storage === 'frozen'
            ? "Check the food before you plan to eat it. If you're not sure, toss it."
            : 'Pick an earlier day, or freeze it while it\'s still good.'}
        </p>
        <div className="flex gap-2 mt-5">
          <button autoFocus onClick={onClose}
            className="flex-1 min-h-[44px] rounded-lg bg-brand-accent text-white text-sm font-semibold hover:bg-brand-accent/80 transition-colors">Don't schedule</button>
          <button onClick={onContinue}
            className="flex-1 min-h-[44px] rounded-lg border border-red-400/40 text-red-700 dark:text-red-400 text-sm font-semibold hover:bg-red-400/10 transition-colors">Schedule anyway</button>
        </div>
    </Sheet>
  );
}
