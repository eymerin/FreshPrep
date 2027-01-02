import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../store';
import { PreparedMeal, MealTime } from '../types';
import { countMeals, goodOn, unscheduledServings } from '../utils/servings';
import { MEAL_TIMES, MEAL_TIME_LABELS, shownMealTimes } from '../utils/mealTimes';
import { useBackClose } from '../hooks/back';
import CloseButton from './CloseButton';
import ExpiredWarning from './ExpiredWarning';
import FreezeSheet from './FreezeSheet';
import MoreMealTimes from './MoreMealTimes';
import ServingNutrition from './ServingNutrition';
import { Rolling, Sheet } from './Motion';
import { carry, reflow, spotOf } from '../hooks/motion';
import { buzz } from '../motion/motion';
import { formatDisplay, addDays, format, getDayLabel } from '../utils/dates';

function getWeekDates(): string[] {
  return Array.from({ length: 7 }, (_, i) => format(addDays(new Date(), i)));
}

// ── Schedule modal ────────────────────────────────────────────
function ScheduleModal({ meal, onClose }: { meal: PreparedMeal; onClose: () => void }) {
  const scheduledMeals = useAppStore((s) => s.scheduledMeals);
  const eatenScheduledIds = useAppStore((s) => s.eatenScheduledIds);
  const scheduleMeal = useAppStore((s) => s.scheduleMeal);

  const userPrefs = useAppStore((s) => s.userPrefs);

  const expired = useAppStore((s) => s.getFreshnessStatus)(meal) === 'expired';
  const expDate = useAppStore((s) => s.getExpirationDate)(meal);
  const [checked, setChecked] = useState(false);
  const [late, setLate] = useState<{ date: string; mealTime: MealTime; from: DOMRect } | null>(null);
  const [allTimes, setAllTimes] = useState(false);
  useBackClose(onClose);

  const weekDates = getWeekDates();
  const times = allTimes ? MEAL_TIMES : shownMealTimes(userPrefs, scheduledMeals, weekDates);

  const servingsLeft = unscheduledServings(meal, scheduledMeals, eatenScheduledIds);

  // Build list of unassigned slots (slots with no meal scheduled yet)
  const unassignedSlots: { date: string; mealTime: MealTime }[] = [];
  for (const date of weekDates) {
    for (const mealTime of times) {
      const taken = scheduledMeals.some((s) => s.date === date && s.mealTime === mealTime);
      if (!taken) unassignedSlots.push({ date, mealTime });
    }
  }

  // Group by date for display
  const slotsByDate: Record<string, MealTime[]> = {};
  for (const { date, mealTime } of unassignedSlots) {
    if (!slotsByDate[date]) slotsByDate[date] = [];
    slotsByDate[date].push(mealTime);
  }

  function handlePick(date: string, mealTime: MealTime, from: DOMRect, asked = false) {
    if (!asked && !expired && !goodOn(meal, date)) { setLate({ date, mealTime, from }); return; }
    scheduleMeal(date, mealTime, meal.id);
    onClose();
    buzz('tick');
    carry(meal.recipeName, from, ['[data-tab="schedule"]']); // its slot is on that page
  }

  if (late) return <ExpiredWarning meal={meal} date={late.date} onContinue={() => handlePick(late.date, late.mealTime, late.from, true)} onClose={() => setLate(null)} />;
  if (expired && !checked) return <ExpiredWarning meal={meal} onContinue={() => setChecked(true)} onClose={onClose} />;

  return (
    <Sheet onClose={onClose} className="max-h-[75vh] flex flex-col">
        <div className="px-5 py-4 border-b border-brand-raised/30 flex items-start justify-between shrink-0">
          <div>
            <h3 className="font-semibold text-brand-muted">Schedule Meal</h3>
            <p className="text-xs text-brand-muted/75 mt-0.5 truncate max-w-[220px]">
              {meal.recipeName}{meal.variantName && meal.variantName !== meal.recipeName ? ` · ${meal.variantName}` : ''}
            </p>
            <ServingNutrition n={meal.nutrientsPerServing} className="mt-1" />
          </div>
          <CloseButton onClick={onClose} />
        </div>

        <div className="overflow-y-auto flex-1 p-4">
          {servingsLeft <= 0 ? (
            <p className="text-sm text-brand-muted/75 text-center py-6">All servings are already scheduled.</p>
          ) : Object.keys(slotsByDate).length === 0 ? (
            <p className="text-sm text-brand-muted/75 text-center py-6">All slots this week are filled.</p>
          ) : (
            <div className="space-y-4">
              {weekDates.filter((d) => slotsByDate[d]).map((date, i, shown) => (
                <div key={date}>
                  {!expired && !goodOn(meal, date) && (i === 0 || goodOn(meal, shown[i - 1])) && (
                    <p className="text-sm font-semibold text-red-700 dark:text-red-400 border-t border-brand-muted/15 pt-4 mb-3">After it expires ({formatDisplay(expDate)})</p>
                  )}
                  <p className="text-xs font-semibold text-brand-muted/75 uppercase tracking-wide mb-2">
                    {getDayLabel(date)} · {formatDisplay(date)}
                  </p>
                  <div className="space-y-1.5">
                    {slotsByDate[date].map((mealTime) => (
                      <button
                        key={mealTime}
                        onClick={(e) => handlePick(date, mealTime, spotOf(e.currentTarget))}
                        className="w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg border border-brand-raised/30 hover:border-brand-accent hover:bg-brand-accent/10 transition-colors flex items-center justify-between"
                      >
                        <span className="text-sm text-brand-muted">{MEAL_TIME_LABELS[mealTime]}</span>
                        <span className="text-xs text-brand-muted/75">+</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {servingsLeft > 0 && <MoreMealTimes hidden={MEAL_TIMES.filter((t) => !times.includes(t))} onShow={() => setAllTimes(true)} />}
        </div>
    </Sheet>
  );
}


type MealFilter = 'all' | 'fridge' | 'frozen' | 'expiring' | 'expired' | 'unscheduled';

// ── Meal card (shared between card and list views) ────────────
function MealCard({
  meal,
  viewMode,
  unassigned,
  onSchedule,
  onFreeze,
  onRemove,
  confirmRemoveId,
  setConfirmRemoveId,
}: {
  meal: PreparedMeal;
  viewMode: 'card' | 'list';
  unassigned: number;
  onSchedule: () => void;
  onFreeze: () => void;
  // How the rest of the batch ended: eaten outside the schedule, or thrown out.
  onRemove: (outcome: 'ate' | 'tossed') => void;
  confirmRemoveId: string | null;
  setConfirmRemoveId: (id: string | null) => void;
}) {
  const getFreshnessStatus = useAppStore((s) => s.getFreshnessStatus);
  const getDaysRemaining   = useAppStore((s) => s.getDaysRemaining);
  const getExpirationDate  = useAppStore((s) => s.getExpirationDate);
  const status      = getFreshnessStatus(meal);
  const days        = getDaysRemaining(meal);
  const expDate     = getExpirationDate(meal);
  const shelfLife   = meal.storage === 'refrigerated' ? 4 : 90;
  const freshPct    = Math.max(0, Math.min(100, (days / shelfLife) * 100));
  const isFridge    = meal.storage === 'refrigerated';
  const storageLabel = isFridge ? 'Fridge' : 'Frozen';
  // Only food that is still good is worth freezing.
  const canFreeze   = isFridge && status !== 'expired';
  const freezeCls   = 'min-h-[44px] text-[13px] font-semibold rounded-lg bg-brand-slate/20 text-brand-slate-text border border-brand-slate/30 hover:bg-brand-slate/30 transition-colors';

  if (viewMode === 'list') {
    const n = meal.nutrientsPerServing;
    return (
      <div data-row className="bg-brand-surface rounded-lg border border-brand-muted/15 px-4 py-2.5 flex items-center gap-4">
        {/* Name + variant */}
        <div className="min-w-0" style={{ width: '22%' }}>
          <p className="font-semibold text-brand-muted text-sm leading-tight truncate">{meal.recipeName}</p>
          {meal.variantName && meal.variantName !== meal.recipeName && (
            <p className="text-xs text-brand-muted/75 truncate">{meal.variantName}</p>
          )}
        </div>
        {/* Storage + servings */}
        <div className="flex items-center gap-3 shrink-0" style={{ width: '14%' }}>
          <span className="flex items-center gap-1.5 text-xs font-medium text-brand-muted/80">
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isFridge ? 'bg-brand-accent' : 'bg-brand-slate'}`} />
            {storageLabel}
          </span>
          <span className="text-xs text-brand-muted/75">{meal.servingsRemaining} srv</span>
        </div>
        {/* Macros — 4 columns */}
        {n ? (
          <div className="flex gap-5 shrink-0" style={{ width: '38%' }} aria-label="Per serving" title="Per serving">
            {[
              { val: Math.round(n.calories), label: 'cal' },
              { val: Math.round(n.protein),  label: 'protein' },
              { val: Math.round(n.carbs),    label: 'carbs' },
              { val: Math.round(n.fat),      label: 'fat' },
            ].map(({ val, label }) => (
              <div key={label} className="flex flex-col min-w-[36px]">
                <span className="text-sm font-semibold text-brand-muted leading-none">
                  {val}{label !== 'cal' ? 'g' : ''}
                </span>
                <span className="text-[10px] text-brand-muted/75 mt-0.5">{label}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex-1" style={{ width: '38%' }}>
            <span className="text-xs text-brand-muted/75 italic">No nutrition data</span>
          </div>
        )}
        {/* Actions */}
        <div className="flex gap-2 shrink-0 ml-auto">
          <button
            onClick={onSchedule}
            disabled={unassigned <= 0}
            className={`text-xs px-3 min-h-[44px] rounded-lg font-medium transition-colors ${
              unassigned > 0
                ? 'bg-brand-fill text-white hover:bg-brand-fill-hover'
                : 'bg-brand-surface border border-brand-muted/15 text-brand-muted/75 cursor-not-allowed'
            }`}
          >
            {unassigned > 0 ? 'Schedule' : 'Scheduled'}
          </button>
          {canFreeze && <button onClick={onFreeze} className={`px-3 ${freezeCls}`}>Freeze</button>}
          {confirmRemoveId === meal.id ? (
            <>
              <span className="text-[11px] text-brand-muted/75">Rest was</span>
              <button onClick={() => onRemove('ate')} className="text-xs text-brand-accent-text px-2 min-h-[44px]">Eaten</button>
              <button onClick={() => onRemove('tossed')} className="text-xs text-red-700 dark:text-red-400 px-2 min-h-[44px]">Tossed</button>
              <button onClick={() => setConfirmRemoveId(null)} className="text-xs text-brand-muted/75 px-2 min-h-[44px]">Cancel</button>
            </>
          ) : (
            <CloseButton danger label={`Remove ${meal.recipeName}`} onClick={() => setConfirmRemoveId(meal.id)} className="!m-0" />
          )}
        </div>
      </div>
    );
  }

  // Status pill colours: dark text on pale fills in light mode; v5 dark-mode colours kept
  const storagePillCls = isFridge
    ? 'bg-brand-raised text-brand-muted dark:text-brand-accent-text'
    : 'bg-brand-slate/20 text-brand-slate-text';
  const freshnessPillCls = status === 'fresh'
    ? 'bg-brand-raised text-brand-muted dark:text-brand-accent-text'
    : status === 'expiring'
    ? 'bg-amber-100 text-amber-900 dark:bg-brand-warm/15 dark:text-brand-warm-text'
    : 'bg-red-100 text-red-800 dark:bg-red-400/10 dark:text-red-400';
  const freshnessLabel = status === 'fresh' ? 'Fresh' : status === 'expiring' ? 'Expiring soon' : 'Expired';
  const barCls = status === 'fresh' ? 'bg-brand-accent' : status === 'expiring' ? 'bg-amber-400' : 'bg-red-500';
  const expiryText = days > 0 ? `${days}d · ${formatDisplay(expDate)}` : `Expired ${formatDisplay(expDate)}`;

  return (
    <div data-row className="bg-brand-surface rounded-xl border border-brand-muted/15 p-4 flex flex-col gap-[11px] relative">

      {/* 1. Head — name + variant left, storage pill right */}
      <div className="flex items-start justify-between gap-[10px]">
        <div>
          <p className="text-[14px] font-semibold text-brand-muted leading-[1.25]">{meal.recipeName}</p>
          {meal.variantName && meal.variantName !== meal.recipeName && (
            <p className="text-[12px] text-brand-muted/75 mt-[2px]">{meal.variantName}</p>
          )}
        </div>
        <span className={`inline-flex items-center gap-[6px] text-[11px] font-semibold px-[9px] py-[3px] rounded-full shrink-0 ${storagePillCls}`}>
          <span className="w-[6px] h-[6px] rounded-full bg-current shrink-0" />
          {storageLabel}
        </span>
      </div>

      {/* 2. Meta — "Prepped date · N servings · N unscheduled" */}
      <div className="flex gap-[14px] flex-wrap text-[11px] text-brand-muted/75">
        <span>Prepped {formatDisplay(meal.prepDate)}</span>
        <span><span className="font-semibold text-brand-muted">{meal.servingsRemaining}</span> servings</span>
        {unassigned > 0
          ? <span><span className="font-semibold text-brand-muted">{unassigned}</span> unscheduled</span>
          : <span className="text-brand-muted/75">Fully scheduled</span>
        }
      </div>

      {/* 3. Freshness block — status pill + days/date, then progress bar */}
      <div>
        <div className="flex items-center justify-between mb-[6px] gap-[8px]">
          <span className={`inline-flex items-center text-[11px] font-semibold px-[9px] py-[3px] rounded-full ${freshnessPillCls}`}>
            {freshnessLabel}
          </span>
          <span className="text-[11px] text-brand-muted/80">{expiryText}</span>
        </div>
        <div className="h-[4px] bg-brand-bg rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all ${barCls}`} style={{ width: `${freshPct}%` }} />
        </div>
        {status === 'expired' && (
          <p className="text-[11px] text-brand-muted/80 mt-[8px] leading-snug">Dates are estimates. Check it before you eat it, or clear it out.</p>
        )}
      </div>

      {/* 4. Macros mini — border-top, 4 stacked value/label columns */}
      <div className="flex items-center gap-[12px] pt-[10px] border-t border-brand-muted/[0.08] text-[11px] text-brand-muted/75">
        {meal.nutrientsPerServing && <span className="leading-tight">Per<br />serving</span>}
        {meal.nutrientsPerServing ? (
          [
            { val: Math.round(meal.nutrientsPerServing.calories), label: 'cal' },
            { val: Math.round(meal.nutrientsPerServing.protein),  label: 'protein' },
            { val: Math.round(meal.nutrientsPerServing.carbs),    label: 'carbs' },
            { val: Math.round(meal.nutrientsPerServing.fat),      label: 'fat' },
          ].map(({ val, label }) => (
            <div key={label} className="flex flex-col">
              <span className="text-[12px] font-semibold text-brand-muted">{val}{label !== 'cal' ? 'g' : ''}</span>
              <span>{label}</span>
            </div>
          ))
        ) : (
          <span className="text-brand-muted/75 italic">No nutrition data</span>
        )}
      </div>

      {/* 5. Actions — border-top, Schedule (flex-1) + trash icon */}
      {confirmRemoveId === meal.id ? (
        <div className="pt-[10px] border-t border-brand-muted/[0.08]">
          <p className="text-[11px] text-brand-muted/75 mb-1.5">Remove batch. What happened to the rest?</p>
          <div className="flex items-center gap-1.5">
            <button onClick={() => onRemove('ate')} className="flex-1 min-h-[44px] text-[13px] font-semibold rounded-lg border border-brand-accent/40 text-brand-accent-text hover:bg-brand-accent/10 transition-colors">Eaten</button>
            <button onClick={() => onRemove('tossed')} className="flex-1 min-h-[44px] text-[13px] font-semibold rounded-lg border border-red-400/40 text-red-700 dark:text-red-400 hover:bg-red-400/10 transition-colors">Tossed</button>
            <button onClick={() => setConfirmRemoveId(null)} className="min-h-[44px] text-[13px] text-brand-muted/75 hover:text-brand-muted px-2">Cancel</button>
          </div>
        </div>
      ) : (
      <div className="flex gap-[6px] pt-[10px] border-t border-brand-muted/[0.08]">
        {status === 'expired' && (
          <button onClick={() => setConfirmRemoveId(meal.id)}
            className="flex-1 min-h-[44px] px-[10px] text-[13px] font-semibold rounded-lg transition-colors bg-brand-fill text-white hover:bg-brand-fill-hover">
            Clear it out
          </button>
        )}
        <button
          onClick={onSchedule}
          disabled={unassigned <= 0}
          className={`flex-1 min-h-[44px] px-[10px] text-[13px] font-semibold rounded-lg transition-colors ${
            unassigned > 0
              ? status === 'expired'
                ? 'border border-brand-muted/20 text-brand-muted/80 hover:text-brand-muted'
                : 'bg-brand-fill text-white hover:bg-brand-fill-hover'
              : 'border border-brand-muted/15 text-brand-muted/75 cursor-not-allowed'
          }`}
        >
          {unassigned > 0 ? 'Schedule' : 'Fully scheduled'}
        </button>
        {canFreeze && <button onClick={onFreeze} className={`px-4 ${freezeCls}`}>Freeze</button>}
        {status !== 'expired' && <button
            onClick={() => setConfirmRemoveId(meal.id)}
            className="w-11 h-11 shrink-0 flex items-center justify-center text-brand-muted/75 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
            aria-label={`Remove ${meal.recipeName}`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>}
      </div>
      )}
    </div>
  );
}

// ── Main screen ───────────────────────────────────────────────
export default function MealsScreen({ onNavigate }: { onNavigate?: (tab: string) => void } = {}) {
  const preparedMeals      = useAppStore((s) => s.preparedMeals);
  const scheduledMeals     = useAppStore((s) => s.scheduledMeals);
  const eatenScheduledIds  = useAppStore((s) => s.eatenScheduledIds);
  const removePreparedMeal = useAppStore((s) => s.removePreparedMeal);
  const getFreshnessStatus = useAppStore((s) => s.getFreshnessStatus);
  const getDaysRemaining   = useAppStore((s) => s.getDaysRemaining);
  const [schedulingMeal, setSchedulingMeal] = useState<PreparedMeal | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [freezing, setFreezing] = useState<PreparedMeal | null>(null);
  // Mobile filters: empty = show all; otherwise show meals matching any checked filter
  const [activeFilters, setActiveFilters] = useState<MealFilter[]>([]);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const filterMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!filterMenuOpen) return;
    const close = (e: MouseEvent) => { if (!filterMenuRef.current?.contains(e.target as Node)) setFilterMenuOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [filterMenuOpen]);
  useBackClose(() => setFilterMenuOpen(false), filterMenuOpen);
  function toggleFilter(id: MealFilter) {
    if (id === 'all') { setActiveFilters([]); return; }
    setActiveFilters((cur) => cur.includes(id) ? cur.filter((f) => f !== id) : [...cur, id]);
  }
  const [viewMode, setViewMode] = useState<'card' | 'list'>('card');
  const [sortMode, setSortMode] = useState<'urgency' | 'recent'>('urgency');

  // Desktop sidebar filters
  const [storageFilter, setStorageFilter] = useState('any');
  const [freshnessFilter, setFreshnessFilter] = useState('any');
  const [scheduleFilter, setScheduleFilter] = useState('any');

  const root = useRef<HTMLDivElement>(null);
  const remove = (id: string, outcome?: 'ate' | 'tossed') =>
    reflow(root.current, () => { removePreparedMeal(id, outcome); setConfirmRemoveId(null); });

  const available      = preparedMeals.filter((m) => m.servingsRemaining > 0);
  const empty          = preparedMeals.filter((m) => m.servingsRemaining === 0);
  const expiringSoon   = available.filter((m) => getFreshnessStatus(m) === 'expiring');
  const expired        = available.filter((m) => getFreshnessStatus(m) === 'expired');

  const unscheduled = (m: PreparedMeal) => unscheduledServings(m, scheduledMeals, eatenScheduledIds);

  const sortedAll = [...available].sort((a, b) => {
    if (sortMode === 'urgency') {
      const order = { expired: 0, expiring: 1, fresh: 2 };
      return (order[getFreshnessStatus(a)] - order[getFreshnessStatus(b)])
        || (getDaysRemaining(a) - getDaysRemaining(b));
    }
    return new Date(b.prepDate).getTime() - new Date(a.prepDate).getTime();
  });

  // Filter chips counts (for mobile)
  const fridgeCount      = available.filter((m) => m.storage === 'refrigerated').length;
  const frozenCount      = available.filter((m) => m.storage === 'frozen').length;
  const expiringCount    = expiringSoon.length;
  const unscheduledCount = available.filter((m) => unscheduled(m) > 0).length;

  const filterChips: { id: MealFilter; label: string; count: number }[] = [
    { id: 'all',         label: 'All',         count: available.length },
    { id: 'fridge',      label: 'Fridge',      count: fridgeCount },
    { id: 'frozen',      label: 'Frozen',      count: frozenCount },
    { id: 'expiring',    label: 'Expiring',    count: expiringCount },
    ...(expired.length > 0 || activeFilters.includes('expired') ? [{ id: 'expired' as const, label: 'Expired', count: expired.length }] : []),
    { id: 'unscheduled', label: 'Unscheduled', count: unscheduledCount },
  ];

  // Apply mobile filters: a meal shows if it matches any checked filter
  const matchesFilter = (m: PreparedMeal, f: MealFilter) => {
    if (f === 'fridge')      return m.storage === 'refrigerated';
    if (f === 'frozen')      return m.storage === 'frozen';
    if (f === 'expiring')    return expiringSoon.includes(m);
    if (f === 'expired')     return expired.includes(m);
    if (f === 'unscheduled') return unscheduled(m) > 0;
    return true;
  };
  const mobileFiltered = activeFilters.length === 0
    ? sortedAll
    : sortedAll.filter((m) => activeFilters.some((f) => matchesFilter(m, f)));
  const filterSummary = activeFilters.length === 0
    ? 'All'
    : filterChips.filter((c) => activeFilters.includes(c.id)).map((c) => c.label).join(', ');

  // Apply desktop sidebar filters
  const desktopFiltered = sortedAll.filter((m) => {
    if (storageFilter === 'fridge' && m.storage !== 'refrigerated') return false;
    if (storageFilter === 'frozen' && m.storage !== 'frozen') return false;
    const freshness = getFreshnessStatus(m);
    if (freshnessFilter === 'fresh' && freshness !== 'fresh') return false;
    if (freshnessFilter === 'expiring' && freshness !== 'expiring') return false;
    if (freshnessFilter === 'expired' && freshness !== 'expired') return false;
    if (scheduleFilter === 'unscheduled' && unscheduled(m) === 0) return false;
    if (scheduleFilter === 'scheduled' && unscheduled(m) > 0) return false;
    return true;
  });

  return (
    <div ref={root}>
      <div className="flex items-start justify-between gap-4 mb-5">
        {/* Inventory at a glance: three stat tiles. Unscheduled jumps to that filter. */}
        <h2 className="sr-only">Meals ready</h2>
        <div className="grid grid-cols-3 gap-2.5 flex-1 lg:max-w-xl">
          {([
            { label: available.length === 1 ? 'Batch' : 'Batches', value: available.length },
            { label: 'Meals', value: countMeals(available) },
            { label: 'To schedule', value: available.reduce((n, m) => n + unscheduled(m), 0), filter: 'unscheduled' as MealFilter },
          ]).map((stat) => {
            const highlight = stat.filter && stat.value > 0;
            const body = (
              <>
                <span className={`block text-[28px] leading-none font-display font-extrabold tracking-tight tabular-nums ${highlight ? 'text-white dark:text-brand-muted' : 'text-brand-muted'}`}>
                  <Rolling value={stat.value} />
                </span>
                <span className={`block mt-1.5 text-[11px] font-semibold uppercase tracking-normal min-[380px]:tracking-wider ${highlight ? 'text-white dark:text-brand-muted' : 'text-brand-muted/80'}`}>
                  {stat.label}
                </span>
              </>
            );
            const tile = `rounded-xl px-2.5 min-[380px]:px-3.5 py-3 text-left ${highlight ? 'bg-brand-fill dark:bg-brand-raised' : 'bg-brand-raised dark:bg-brand-surface'}`;
            return highlight ? (
              <button key={stat.label} onClick={() => setActiveFilters([stat.filter!])} className={`${tile} hover:bg-brand-fill-hover dark:hover:bg-brand-raised dark:hover:opacity-90 transition`}>
                {body}
              </button>
            ) : (
              <div key={stat.label} className={tile}>{body}</div>
            );
          })}
        </div>
        <button
          onClick={() => onNavigate?.('prep')}
          className="hidden lg:flex shrink-0 items-center gap-2 bg-brand-fill text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-brand-fill-hover transition-colors"
        >
          + Log prep session
        </button>
      </div>

      {/* Toolbar (view + sort) */}
      {available.length > 0 && (
        <div className="flex items-center justify-between gap-3 mb-4">
          {/* View toggle — desktop only */}
          <div className="hidden lg:flex bg-brand-surface rounded-lg border border-brand-muted/15 p-0.5">
            <button
              onClick={() => setViewMode('card')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${viewMode === 'card' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'}`}
              aria-label="Card view"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
                <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
              </svg>
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${viewMode === 'list' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'}`}
              aria-label="List view"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
            </button>
          </div>
          {/* Sort control */}
          <div className="flex flex-1 lg:flex-none bg-brand-surface rounded-lg border border-brand-muted/15 p-0.5">
            <button
              onClick={() => setSortMode('urgency')}
              className={`tap flex-1 lg:flex-none px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${sortMode === 'urgency' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'}`}
            >
              By urgency
            </button>
            <button
              onClick={() => setSortMode('recent')}
              className={`tap flex-1 lg:flex-none px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${sortMode === 'recent' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'}`}
            >
              By recent
            </button>
          </div>
        </div>
      )}

      {/* Filter dropdown with checkboxes — mobile only */}
      {available.length > 0 && (
        <div ref={filterMenuRef} className="relative lg:hidden mb-4">
          <button
            type="button"
            onClick={() => setFilterMenuOpen((o) => !o)}
            aria-expanded={filterMenuOpen}
            aria-haspopup="true"
            className={`tap w-full flex items-center gap-2 rounded-lg border bg-brand-surface px-3 py-2 text-left transition-colors ${filterMenuOpen ? 'border-brand-accent' : 'border-brand-muted/15'}`}
          >
            <span className="text-xs font-medium text-brand-muted/80 shrink-0">Show</span>
            <span className="flex-1 truncate text-xs font-semibold text-brand-muted">{filterSummary}</span>
            <svg className={`shrink-0 text-brand-muted/60 transition-transform ${filterMenuOpen ? 'rotate-180' : ''}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          {filterMenuOpen && (
            <div className="m-fade absolute left-0 right-0 top-full mt-1 z-20 rounded-lg border border-brand-muted/15 bg-brand-surface shadow-lg py-1">
              {filterChips.map((chip) => {
                const checked = chip.id === 'all' ? activeFilters.length === 0 : activeFilters.includes(chip.id);
                return (
                  <label key={chip.id} className="flex items-center gap-3 px-3 min-h-[44px] cursor-pointer hover:bg-brand-raised/40">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFilter(chip.id)}
                      className="w-4 h-4 rounded accent-[rgb(var(--brand-accent))] cursor-pointer"
                    />
                    <span className="flex-1 text-sm text-brand-muted">{chip.label}</span>
                    <span className="text-xs font-semibold text-brand-muted/75 tabular-nums">{chip.count}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Desktop 2-column layout ─────────────────────────── */}
      <div className="lg:grid lg:grid-cols-[1fr_clamp(220px,18vw,260px)] lg:gap-8 lg:items-start">

        {/* Main content column */}
        <div>
          {desktopFiltered.length === 0 && available.length === 0 && (
            <div className="text-center py-16">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="text-brand-muted/20 mx-auto mb-4">
                <path d="M6 10h12v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7Z" />
                <line x1="5" y1="10" x2="19" y2="10" />
                <path d="M9 10V8.5C9 7.7 10.3 7 12 7s3 .7 3 1.5V10" />
              </svg>
              <p className="font-medium text-brand-muted/80">No meals in inventory</p>
              <p className="text-sm mt-1.5 text-brand-muted/75 max-w-xs mx-auto">
                Cook a batch and log it as a prep session to start tracking your meals.
              </p>
              <button
                onClick={() => onNavigate?.('prep')}
                className="tap mt-4 text-sm font-medium text-brand-accent-text hover:text-brand-accent-text transition-colors"
              >
                Log a prep session →
              </button>
            </div>
          )}

          {desktopFiltered.length === 0 && available.length > 0 && (
            <div className="text-center py-10">
              <p className="text-sm text-brand-muted/75">No batches match this filter.</p>
            </div>
          )}

          {/* Desktop card grid */}
          <div className={viewMode === 'card' ? 'hidden lg:grid grid-cols-3 gap-3' : 'hidden lg:flex flex-col gap-1'}>
            {desktopFiltered.map((meal) => (
              <MealCard
                key={meal.id}
                meal={meal}
                viewMode={viewMode}
                unassigned={unscheduled(meal)}
                onSchedule={() => unscheduled(meal) > 0 && setSchedulingMeal(meal)}
                onFreeze={() => setFreezing(meal)}
                onRemove={(outcome) => remove(meal.id, outcome)}
                confirmRemoveId={confirmRemoveId}
                setConfirmRemoveId={setConfirmRemoveId}
              />
            ))}
          </div>

          {/* Mobile grid (unchanged filter logic) */}
          <div className="lg:hidden">
            {mobileFiltered.length === 0 && available.length > 0 && (
              <div className="text-center py-10">
                <p className="text-sm text-brand-muted/75">No batches match this filter.</p>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3">
              {mobileFiltered.map((meal) => (
                <MealCard
                  key={meal.id}
                  meal={meal}
                  viewMode="card"
                  unassigned={unscheduled(meal)}
                  onSchedule={() => unscheduled(meal) > 0 && setSchedulingMeal(meal)}
                  onFreeze={() => setFreezing(meal)}
                  onRemove={(outcome) => remove(meal.id, outcome)}
                  confirmRemoveId={confirmRemoveId}
                  setConfirmRemoveId={setConfirmRemoveId}
                />
              ))}
            </div>
          </div>

          {empty.length > 0 && (
            <div className="mt-6">
              <p className="text-xs text-brand-muted/75 uppercase tracking-widest font-semibold mb-2">Used Up</p>
              {empty.map((meal) => (
                <div key={meal.id} data-row className="flex items-center justify-between py-2 px-3 bg-brand-surface/40 rounded-lg mb-1.5">
                  <p className="text-sm text-brand-muted/75">{meal.recipeName}</p>
                  <button onClick={() => remove(meal.id)} aria-label={`Remove ${meal.recipeName}`} className="min-h-[44px] -my-2 px-2 text-xs text-brand-muted/75 hover:text-red-700 dark:hover:text-red-400 transition-colors">
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Desktop filter sidebar */}
        <div className="hidden lg:flex flex-col gap-4 sticky top-6 bg-brand-surface border border-brand-muted/10 rounded-xl p-4">

          {/* Storage */}
          <div className="flex flex-col gap-1.5">
            <p className="text-[10px] font-bold text-brand-muted/75 uppercase tracking-wider">Storage</p>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Storage filter"
                value={storageFilter}
                onChange={(e) => setStorageFilter(e.target.value)}
                className="flex-1 bg-brand-bg border border-brand-muted/15 rounded-lg px-3 py-2 text-sm text-brand-muted focus:outline-none focus:border-brand-accent-text appearance-none"
              >
                <option value="any">Any storage</option>
                <option value="fridge">Fridge</option>
                <option value="frozen">Frozen</option>
              </select>
              <CloseButton label="Clear storage filter" onClick={() => setStorageFilter('any')} />
            </div>
            <button className="text-xs text-brand-muted/75 hover:text-brand-accent-text transition-colors text-left">+ Add storage</button>
          </div>

          <div className="h-px bg-brand-muted/8" />

          {/* Freshness */}
          <div className="flex flex-col gap-1.5">
            <p className="text-[10px] font-bold text-brand-muted/75 uppercase tracking-wider">Freshness</p>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Freshness filter"
                value={freshnessFilter}
                onChange={(e) => setFreshnessFilter(e.target.value)}
                className="flex-1 bg-brand-bg border border-brand-muted/15 rounded-lg px-3 py-2 text-sm text-brand-muted focus:outline-none focus:border-brand-accent-text appearance-none"
              >
                <option value="any">Any</option>
                <option value="fresh">Fresh</option>
                <option value="expiring">Expiring soon</option>
                <option value="expired">Expired</option>
              </select>
              <CloseButton label="Clear freshness filter" onClick={() => setFreshnessFilter('any')} />
            </div>
            <button className="text-xs text-brand-muted/75 hover:text-brand-accent-text transition-colors text-left">+ Add freshness</button>
          </div>

          <div className="h-px bg-brand-muted/8" />

          {/* Schedule */}
          <div className="flex flex-col gap-1.5">
            <p className="text-[10px] font-bold text-brand-muted/75 uppercase tracking-wider">Schedule</p>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Schedule filter"
                value={scheduleFilter}
                onChange={(e) => setScheduleFilter(e.target.value)}
                className="flex-1 bg-brand-bg border border-brand-muted/15 rounded-lg px-3 py-2 text-sm text-brand-muted focus:outline-none focus:border-brand-accent-text appearance-none"
              >
                <option value="any">Any</option>
                <option value="unscheduled">Unscheduled</option>
                <option value="scheduled">Fully scheduled</option>
              </select>
              <CloseButton label="Clear schedule filter" onClick={() => setScheduleFilter('any')} />
            </div>
            <button className="text-xs text-brand-muted/75 hover:text-brand-accent-text transition-colors text-left">+ Add status</button>
          </div>

        </div>
      </div>

      {freezing && <FreezeSheet meal={freezing} onClose={() => setFreezing(null)} />}
      {schedulingMeal && (
        <ScheduleModal meal={schedulingMeal} onClose={() => setSchedulingMeal(null)} />
      )}
    </div>
  );
}
