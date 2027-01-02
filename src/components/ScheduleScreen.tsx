import { useState, type ReactNode } from 'react';
import { useAppStore } from '../store';
import { MealTime, PreparedMeal, NutrientInfo } from '../types';
import { countMeals, coverage, goodOn, mealsReady, mealWord, readyBatches, unscheduledServings } from '../utils/servings';
import { freshnessMessage } from '../utils/freshness';
import { MEAL_TIMES, MEAL_TIME_LABELS, shownMealTimes } from '../utils/mealTimes';
import { useBackClose } from '../hooks/back';
import CloseButton from './CloseButton';
import ExpiredWarning from './ExpiredWarning';
import FirstTip from './FirstTip';
import MoreMealTimes from './MoreMealTimes';
import ServingNutrition from './ServingNutrition';
import { EatenMark } from './FoodArt';
import { Sheet, Struck } from './Motion';
import { carry, spotOf, useStep, useSwitch } from '../hooks/motion';
import { buzz } from '../motion/motion';
import { useEatUndo } from '../store/eatUndo';
import { addDays, computeWeekStreak, format, formatDisplay, getDayLabel, getMondayOfWeek, parseISO, weekOf } from '../utils/dates';

type Tab = 'plan' | 'prep' | 'schedule' | 'meals' | 'recipes';

// Returns the Mon–Sun calendar week containing today (#16 — consistent week definition)
function getWeekDates(): string[] {
  return weekOf(format(new Date()));
}

// For desktop navigation: offset 0 = current week, +1 = next week, -1 = last week
function getWeekDatesWithOffset(offset: number): string[] {
  const monday = getMondayOfWeek(format(addDays(new Date(), offset * 7)));
  return Array.from({ length: 7 }, (_, i) => format(addDays(parseISO(monday), i)));
}

function formatDayFull(dateStr: string): string {
  return parseISO(dateStr).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

/** Names a slot in the page, so a meal can travel to it. */
const slotName = (date: string, mealTime: MealTime) => `${date}-${mealTime}`;
function carryToSlot(meal: PreparedMeal, from: DOMRect, date: string, mealTime: MealTime) {
  buzz('tick');
  carry(meal.recipeName, from, [`[data-slot="${slotName(date, mealTime)}"] [data-land]`]);
}

function Eaten({ id, className }: { id: string; className?: string }) {
  // Only the one just marked can still be undone, and only that one plays.
  const moment = useEatUndo((s) => (s.offer?.scheduledId === id ? `eaten-${s.offer.activityId}` : null));
  return <EatenMark moment={moment} className={className} />;
}

function mealSubtitle(meal: PreparedMeal): string | null {
  return meal.variantName && meal.variantName !== meal.recipeName ? meal.variantName : null;
}

/** Expired food isn't offered when filling a slot, so say where it went. */
function ExpiredNote() {
  const preparedMeals = useAppStore((s) => s.preparedMeals);
  const n = countMeals(preparedMeals) - mealsReady(preparedMeals);
  if (n === 0) return null;
  return <p className="text-xs text-brand-muted/75 text-center pb-2">{n} expired meal{n !== 1 ? 's are' : ' is'} not listed. See Ready.</p>;
}

/** Under a scheduled meal whose batch is past its date, or will be by that day. */
function ExpiredLine({ meal, date }: { meal: PreparedMeal; date: string }) {
  const expired = useAppStore((s) => s.getFreshnessStatus)(meal) === 'expired';
  const expDate = useAppStore((s) => s.getExpirationDate)(meal);
  // Good on its own day: nothing to warn about if it was eaten then.
  if (goodOn(meal, date)) return null;
  return (
    <p className="text-xs font-medium text-red-700 dark:text-red-400 mt-1">
      {expired ? `Expired ${formatDisplay(expDate)}. Check it first.` : date === expDate ? 'Expires by this day.' : `Expires ${formatDisplay(expDate)}, before this day.`}
    </p>
  );
}

/** Picks a batch for a slot. Food that won't last until that day comes last, and asks first. */
function PickSheet({ title, date, mealTime, onPick, onClose }: {
  title: string; date: string; mealTime: MealTime; onPick: (meal: PreparedMeal) => void; onClose: () => void;
}) {
  const preparedMeals      = useAppStore((s) => s.preparedMeals);
  const scheduledMeals     = useAppStore((s) => s.scheduledMeals);
  const eatenScheduledIds  = useAppStore((s) => s.eatenScheduledIds);
  const getFreshnessStatus = useAppStore((s) => s.getFreshnessStatus);
  const getDaysRemaining   = useAppStore((s) => s.getDaysRemaining);
  const [late, setLate] = useState<{ meal: PreparedMeal; from: DOMRect } | null>(null);
  useBackClose(onClose);

  const free = (m: PreparedMeal) => unscheduledServings(m, scheduledMeals, eatenScheduledIds);
  const available = readyBatches(preparedMeals)
    .filter((m) => free(m) > 0)
    .sort((a, b) => getDaysRemaining(a) - getDaysRemaining(b)); // expiring first
  const lasting = available.filter((m) => goodOn(m, date));
  const tooOld = available.filter((m) => !goodOn(m, date));

  function pick(meal: PreparedMeal, from: DOMRect) {
    onPick(meal);
    onClose();
    carryToSlot(meal, from, date, mealTime);
  }

  if (late) return <ExpiredWarning meal={late.meal} date={date} onContinue={() => pick(late.meal, late.from)} onClose={onClose} />;

  const row = (meal: PreparedMeal) => {
    const days = getDaysRemaining(meal);
    const isExpiring = getFreshnessStatus(meal) === 'expiring';
    return (
      <button key={meal.id}
        onClick={(e) => { const from = spotOf(e.currentTarget); if (goodOn(meal, date)) pick(meal, from); else setLate({ meal, from }); }}
        className={`w-full text-left px-3 py-3 rounded-lg border transition-colors hover:border-brand-accent hover:bg-brand-accent/10 ${
          isExpiring ? 'border-amber-600/40 bg-amber-900/10' : 'border-brand-raised/30'
        }`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-brand-muted">{meal.recipeName}</p>
            {mealSubtitle(meal) && <p className="text-xs text-brand-muted/75 truncate">{mealSubtitle(meal)}</p>}
          </div>
          <span className={`text-[11px] font-semibold shrink-0 ${isExpiring ? 'text-amber-800 dark:text-amber-400' : 'text-brand-muted/75'}`}>{days}d left</span>
        </div>
        <p className="text-xs text-brand-muted/75 mt-1">
          {meal.storage === 'refrigerated' ? 'Fridge' : 'Frozen'} · {free(meal)} to schedule
        </p>
        <ServingNutrition n={meal.nutrientsPerServing} className="mt-1" />
      </button>
    );
  };

  return (
    <Sheet onClose={onClose}>
        <div className="px-5 py-4 border-b border-brand-raised/30 flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-brand-muted">{title}</h3>
            <p className="text-xs text-brand-muted/75 mt-0.5">{MEAL_TIME_LABELS[mealTime]} · {formatDisplay(date)}</p>
          </div>
          <CloseButton onClick={onClose} />
        </div>
        <div className="p-4 space-y-2 max-h-72 overflow-y-auto">
          {available.length === 0 && <p className="text-sm text-brand-muted/75 text-center py-4">No meals available.</p>}
          {available.length === 0 && <ExpiredNote />}
          {lasting.map(row)}
          {tooOld.length > 0 && <p className={`text-xs font-semibold text-brand-muted/75 ${lasting.length > 0 ? 'pt-2' : ''}`}>Won't last until {formatDisplay(date)}</p>}
          {tooOld.map(row)}
        </div>
    </Sheet>
  );
}

function AssignModal({ date, mealTime, onClose }: { date: string; mealTime: MealTime; onClose: () => void }) {
  const scheduleMeal = useAppStore((s) => s.scheduleMeal);
  return <PickSheet title="Schedule Meal" date={date} mealTime={mealTime} onPick={(m) => scheduleMeal(date, mealTime, m.id)} onClose={onClose} />;
}

function SwapModal({ scheduledMealId, onClose }: { scheduledMealId: string; onClose: () => void }) {
  const slot = useAppStore((s) => s.scheduledMeals.find((m) => m.id === scheduledMealId));
  const swapScheduledMeal = useAppStore((s) => s.swapScheduledMeal);
  if (!slot) return null;
  return <PickSheet title="Swap Meal" date={slot.date} mealTime={slot.mealTime} onPick={(m) => swapScheduledMeal(slot.id, m.id)} onClose={onClose} />;
}

/** One question about a meal from yesterday that nobody marked. */
function YesterdayLine() {
  const scheduledMeals    = useAppStore((s) => s.scheduledMeals);
  const preparedMeals     = useAppStore((s) => s.preparedMeals);
  const eatenScheduledIds = useAppStore((s) => s.eatenScheduledIds);
  const eatScheduledMeal  = useAppStore((s) => s.eatScheduledMeal);
  const unscheduleMeal    = useAppStore((s) => s.unscheduleMeal);
  const yesterday = format(addDays(new Date(), -1));
  const nameOf = (id: string) => preparedMeals.find((m) => m.id === id && m.servingsRemaining > 0)?.recipeName;
  const slot = MEAL_TIMES
    .map((t) => scheduledMeals.find((s) => s.date === yesterday && s.mealTime === t))
    .find((s) => s && !eatenScheduledIds.includes(s.id) && nameOf(s.preparedMealId));
  if (!slot) return null;
  const name = nameOf(slot.preparedMealId);
  const button = 'min-w-[48px] min-h-[44px] px-3 text-sm font-semibold shrink-0';
  return (
    <div role="group" aria-label={`Yesterday's ${slot.mealTime}, ${name}`} className="mb-4 pl-4 pr-1 rounded-lg border border-brand-raised/40 bg-brand-surface flex items-center">
      <p className="flex-1 min-w-0 py-2 text-sm text-brand-muted">Yesterday's {slot.mealTime}: eaten?</p>
      <button onClick={() => { eatScheduledMeal(slot.id); buzz('tick'); }} className={`${button} text-brand-accent-text`}>Yes</button>
      <button onClick={() => unscheduleMeal(slot.id)} className={`${button} text-brand-muted/80`}>No</button>
    </div>
  );
}

// ── Week helpers ──────────────────────────────────────────────
function getLastWeekDates(): string[] {
  return Array.from({ length: 7 }, (_, i) => format(addDays(new Date(), -(i + 1))));
}

// ── Section label ─────────────────────────────────────────────
function SectionLabel({ label, right }: { label: string; right?: string }) {
  return (
    <div className="flex items-baseline justify-between mb-3">
      <p className="text-xs font-semibold text-brand-muted/80 uppercase tracking-widest">{label}</p>
      {right && <p className="text-xs text-brand-muted/75">{right}</p>}
    </div>
  );
}

// ── TODAY: Next action card ───────────────────────────────────
function NextActionCard({ onNavigate, onWeekly }: { onNavigate: (tab: Tab) => void; onWeekly: () => void }) {
  const preparedMeals     = useAppStore((s) => s.preparedMeals);
  const scheduledMeals    = useAppStore((s) => s.scheduledMeals);
  const eatenScheduledIds = useAppStore((s) => s.eatenScheduledIds);
  const planEntries       = useAppStore((s) => s.planEntries);
  const mealEatenDates    = useAppStore((s) => s.mealEatenDates);
  const getFreshnessStatus = useAppStore((s) => s.getFreshnessStatus);

  const today = format(new Date());
  const now = new Date();
  const dayOfWeek = now.getDay();
  const hour = now.getHours();

  const batches = preparedMeals.filter((m) => m.servingsRemaining > 0);
  // Expired food doesn't count as food to eat.
  const available = readyBatches(batches);
  const servingsLeft = countMeals(available);
  const freshness = freshnessMessage(
    countMeals(batches) - servingsLeft,
    countMeals(available.filter((m) => getFreshnessStatus(m) === 'expiring')),
  );
  const todayScheduled = scheduledMeals.filter((s) => s.date === today);
  const todayEaten     = todayScheduled.filter((s) => eatenScheduledIds.includes(s.id));
  const todayAllEaten  = todayScheduled.length > 0 && todayEaten.length === todayScheduled.length;

  // Weekly reset window: Sunday 5pm+ or Monday before 1pm
  const inResetWindow = (dayOfWeek === 0 && hour >= 17) || (dayOfWeek === 1 && hour < 13);
  const lastWeekEaten = inResetWindow
    ? mealEatenDates.filter((d) => getLastWeekDates().includes(d)).length
    : 0;
  const showWeeklyReset = inResetWindow && lastWeekEaten >= 3 && planEntries.length === 0;

  type Action = { message: string; cta?: string; tab?: Tab | 'weekly'; urgency: 'success' | 'warn' | 'normal' };
  let action: Action | null = null;

  const toSchedule = available.reduce((n, m) => n + unscheduledServings(m, scheduledMeals, eatenScheduledIds), 0);
  const startOfWeek = dayOfWeek === 0 || inResetWindow;

  if (startOfWeek && toSchedule > 0 && !freshness) {
    action = { message: `${mealWord(toSchedule)} to schedule.`, cta: 'Schedule →', tab: 'weekly', urgency: 'normal' };
  } else if (todayAllEaten) {
    if (available.length === 0)
      action = { message: 'All done today. Nothing left to eat, so plan your next batch.', cta: 'Plan prep →', tab: 'plan', urgency: 'normal' };
    else if (servingsLeft <= 2)
      action = { message: 'On track today. Running low on inventory.', cta: 'Plan prep →', tab: 'plan', urgency: 'normal' };
    else
      action = { message: 'All meals eaten today. You\'re on track.', urgency: 'success' };
  } else if (freshness) {
    action = { message: freshness, cta: 'View →', tab: 'meals', urgency: 'warn' };
  } else if (available.length === 0) {
    action = { message: 'No meals in inventory. Plan your next prep batch.', cta: 'Plan now →', tab: 'plan', urgency: 'normal' };
  } else if (showWeeklyReset) {
    action = {
      message: lastWeekEaten >= 5
        ? 'Strong week. Build this week\'s plan to keep the momentum.'
        : 'You stayed on track last week. Ready to plan this week?',
      cta: 'Plan now →',
      tab: 'plan',
      urgency: 'success',
    };
  } else if (todayScheduled.length === 0) {
    action = { message: `${mealWord(servingsLeft)} ready, none scheduled for today.`, urgency: 'normal' };
  } else if (planEntries.length > 0) {
    action = { message: 'Shopping list in progress.', cta: 'Continue →', tab: 'plan', urgency: 'normal' };
  } else if (servingsLeft <= 2) {
    action = { message: 'Running low. Plan your next prep soon.', cta: 'Plan prep →', tab: 'plan', urgency: 'normal' };
  }

  if (!action) return null;

  const st = {
    success: { wrap: 'bg-brand-raised border-brand-raised', text: 'text-brand-muted/80 dark:text-brand-muted', cta: 'text-brand-muted dark:text-brand-accent-text' },
    warn:    { wrap: 'bg-amber-100 border-amber-300 dark:bg-amber-900/20 dark:border-amber-700/25',       text: 'text-amber-800 dark:text-amber-300/80',   cta: 'text-amber-800 font-semibold dark:text-amber-400' },
    normal:  { wrap: 'bg-brand-raised border-brand-raised dark:bg-brand-raised/20 dark:border-brand-warm/30', text: 'text-brand-muted/80', cta: 'text-brand-muted dark:text-brand-warm-text' },
  }[action.urgency];

  return (
    <div className={`mb-4 px-3 py-2.5 rounded-lg border flex items-center justify-between gap-3 ${st.wrap}`}>
      <p className={`text-xs leading-relaxed ${st.text}`}>{action.message}</p>
      {action.cta && action.tab && (
        <button onClick={() => (action.tab === 'weekly' ? onWeekly() : onNavigate(action.tab!))} className={`min-h-[44px] -my-2.5 pl-2 text-xs font-medium shrink-0 ${st.cta}`}>
          {action.cta}
        </button>
      )}
    </div>
  );
}

// ── THIS WEEK zone ────────────────────────────────────────────
/** This week's eaten meals, and the ones still booked, against the weekly target. */
function useWeekProgress() {
  const scheduledMeals    = useAppStore((s) => s.scheduledMeals);
  const eatenScheduledIds = useAppStore((s) => s.eatenScheduledIds);
  const mealEatenDates    = useAppStore((s) => s.mealEatenDates);
  const target            = useAppStore((s) => s.userPrefs)?.mealsPerWeek ?? null;
  const week  = getWeekDates();
  const today = format(new Date());
  const eaten  = mealEatenDates.filter((d) => week.includes(d)).length;
  const booked = scheduledMeals.filter((s) => week.includes(s.date) && s.date >= today && !eatenScheduledIds.includes(s.id)).length;
  const gap = target ? Math.max(0, target - eaten - booked) : 0;
  const note = !target ? null
    : eaten >= target ? 'Weekly target hit'
    : gap === 0 ? `${booked} still scheduled, enough for your target`
    : `${gap} more to schedule for your target`;
  return { eaten, booked, target, note };
}

function WeekBar({ eaten, booked, target, className }: { eaten: number; booked: number; target: number; className: string }) {
  const width = (n: number) => `${Math.min(100, (n / target) * 100)}%`;
  return (
    <div className={`relative bg-brand-bg rounded-full overflow-hidden ${className}`}>
      <div className="absolute inset-y-0 left-0 bg-brand-accent/40 rounded-full transition-all duration-500" style={{ width: width(eaten + booked) }} />
      <div className="absolute inset-y-0 left-0 bg-brand-accent rounded-full transition-all duration-500" style={{ width: width(eaten) }} />
    </div>
  );
}

function ThisWeekZone() {
  const ready = mealsReady(useAppStore((s) => s.preparedMeals));
  const { eaten, booked, target, note } = useWeekProgress();

  return (
    <div className="space-y-2">
      {/* Eaten, and still booked, vs target */}
      <div className="bg-brand-surface rounded-lg border border-brand-muted/15 px-4 py-3">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs text-brand-muted/75">Meals eaten</p>
          <p className="text-sm font-semibold text-brand-muted">
            {eaten}
            {target !== null && <span className="font-normal text-brand-muted/75"> / {target}</span>}
          </p>
        </div>
        {target !== null && <WeekBar eaten={eaten} booked={booked} target={target} className="h-1.5" />}
        {note && <p className={`text-[11px] mt-1.5 ${eaten >= target! ? 'text-brand-accent-text' : 'text-brand-muted/75'}`}>{note}</p>}
      </div>

      <div className="flex gap-2">
        <div className="flex-1 bg-brand-surface rounded-lg border border-brand-muted/15 px-3 py-3">
          <p className="text-[11px] text-brand-muted/75 mb-1.5">Meals ready</p>
          <p className="text-base font-semibold text-brand-muted leading-none">{ready}</p>
        </div>
        <div className="flex-1 bg-brand-surface rounded-lg border border-brand-muted/15 px-3 py-3">
          <p className="text-[11px] text-brand-muted/75 mb-1.5">Still scheduled</p>
          <p className="text-base font-semibold text-brand-muted leading-none">{booked}</p>
        </div>
      </div>
    </div>
  );
}

// ── MOMENTUM zone ─────────────────────────────────────────────
function MomentumZone() {
  const mealEatenDates     = useAppStore((s) => s.mealEatenDates);
  const prepSessionsLogged = useAppStore((s) => s.prepSessionsLogged);
  const mealsEatenAllTime  = useAppStore((s) => s.mealsEatenAllTime);

  if (prepSessionsLogged === 0 && mealsEatenAllTime === 0) return null;

  const streak = computeWeekStreak(mealEatenDates);

  const stats = [
    { value: streak,             label: 'week streak' },
    { value: prepSessionsLogged, label: 'prep sessions' },
  ];

  return (
    <>
      <SectionLabel label="Momentum" />
      <div className="flex gap-2">
        {stats.map((stat) => (
          <div key={stat.label} className="flex-1 bg-brand-surface rounded-lg border border-brand-muted/15 px-3 py-3 text-center">
            <p className="text-base font-semibold text-brand-muted leading-none mb-1.5">{stat.value}</p>
            <p className="text-[11px] text-brand-muted/75 leading-tight">{stat.label}</p>
          </div>
        ))}
      </div>
    </>
  );
}

// ── TODAY: macro totals ───────────────────────────────────────
function TodayMacros() {
  const scheduledMeals   = useAppStore((s) => s.scheduledMeals);
  const preparedMeals    = useAppStore((s) => s.preparedMeals);
  const nutritionGoals   = useAppStore((s) => s.nutritionGoals);
  const today = format(new Date());

  const todayMeals = scheduledMeals
    .filter((s) => s.date === today)
    .map((s) => preparedMeals.find((m) => m.id === s.preparedMealId))
    .filter((m): m is PreparedMeal => !!m?.nutrientsPerServing);

  if (todayMeals.length === 0) return null;

  const total = todayMeals.reduce<NutrientInfo>(
    (acc, m) => ({
      calories: acc.calories + m.nutrientsPerServing!.calories,
      protein:  acc.protein  + m.nutrientsPerServing!.protein,
      carbs:    acc.carbs    + m.nutrientsPerServing!.carbs,
      fat:      acc.fat      + m.nutrientsPerServing!.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const macros = [
    { key: 'calories', val: Math.round(total.calories), goal: nutritionGoals.calories, label: 'calories' },
    { key: 'protein',  val: Math.round(total.protein),  goal: nutritionGoals.protein,  label: 'protein g' },
    { key: 'carbs',    val: Math.round(total.carbs),    goal: nutritionGoals.carbs,     label: 'carbs g' },
    { key: 'fat',      val: Math.round(total.fat),      goal: nutritionGoals.fat,       label: 'fat g' },
  ];

  return (
    <div className="mb-6">
      <SectionLabel label="Today's Nutrition" right={`${todayMeals.length} meal${todayMeals.length !== 1 ? 's' : ''} tracked`} />
      <div className="flex gap-2">
        {macros.map(({ key, val, goal, label }) => {
          const pct = goal ? Math.min(100, Math.round((val / goal) * 100)) : null;
          const over = goal && val > goal;
          return (
            <div key={key} className="flex-1 bg-brand-raised rounded-lg px-2 py-3 text-center">
              <p className="text-base font-semibold text-brand-muted leading-none">{val}</p>
              {goal && <p className="text-[10px] text-brand-muted/75 mt-0.5 leading-none">/ {goal}</p>}
              <p className="text-[11px] text-brand-muted/75 mt-1.5 leading-tight">{label}</p>
              {pct !== null && (
                <div className="mt-2 h-1 bg-brand-bg rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${over ? 'bg-amber-500' : 'bg-brand-accent'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The meals to show on these days, and the button that shows the rest. */
function useMealTimes(dates: string[]): { times: MealTime[]; more: ReactNode } {
  const userPrefs      = useAppStore((s) => s.userPrefs);
  const scheduledMeals = useAppStore((s) => s.scheduledMeals);
  const [all, setAll] = useState(false);
  const times = all ? MEAL_TIMES : shownMealTimes(userPrefs, scheduledMeals, dates);
  return { times, more: <MoreMealTimes hidden={MEAL_TIMES.filter((t) => !times.includes(t))} onShow={() => setAll(true)} /> };
}

function DailyView({ onNavigate, onWeekly }: { onNavigate: (tab: Tab) => void; onWeekly: () => void }) {
  const scheduledMeals = useAppStore((s) => s.scheduledMeals);
  const preparedMeals = useAppStore((s) => s.preparedMeals);
  const unscheduleMeal = useAppStore((s) => s.unscheduleMeal);
  const eatenScheduledIds = useAppStore((s) => s.eatenScheduledIds);
  const eatScheduledMeal = useAppStore((s) => s.eatScheduledMeal);
  const [assignTarget, setAssignTarget] = useState<MealTime | null>(null);
  const [swapTarget, setSwapTarget] = useState<string | null>(null);
  const today = format(new Date());
  const { times, more } = useMealTimes([today]);

  const mealsEatenAllTime  = useAppStore((s) => s.mealsEatenAllTime);
  const prepSessionsLogged = useAppStore((s) => s.prepSessionsLogged);
  const hasInventory = preparedMeals.filter(m => m.servingsRemaining > 0).length > 0;
  const hasTodayScheduled = scheduledMeals.some(s => s.date === today);
  const isFirstTimeUser = mealsEatenAllTime === 0 && prepSessionsLogged === 0;

  return (
    <div>
      {/* ── FIRST-USE GUIDE — only for brand new users, not returning users who've eaten everything ── */}
      {isFirstTimeUser && !hasInventory && !hasTodayScheduled && (
        <div className="mb-6 px-4 py-5 bg-brand-surface rounded-xl border border-brand-muted/10">
          <p className="text-sm font-semibold text-brand-muted mb-3">How it works</p>
          <div className="space-y-3">
            {[
              { step: '1', label: 'Plan', desc: 'Pick recipes and set how many meals you want to prep this week.', tab: 'plan' as const },
              { step: '2', label: 'Prep', desc: 'Check off your shopping list, cook, and log the session.', tab: 'prep' as const },
              { step: '3', label: 'Schedule', desc: 'Assign your prepped meals to days — then mark them eaten as you go.', tab: null },
            ].map(({ step, label, desc, tab }) => (
              <div key={step} className="flex gap-3 items-start">
                <span className="w-5 h-5 rounded-full bg-brand-accent/20 text-brand-accent-text text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">{step}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-brand-muted leading-tight">{label}</p>
                  <p className="text-xs text-brand-muted/75 mt-0.5 leading-relaxed">{desc}</p>
                  {tab && (
                    <button onClick={() => onNavigate(tab)} className="tap text-xs text-brand-accent-text font-medium mt-1 hover:text-brand-accent-text transition-colors">
                      Go to {label} →
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── TODAY ──────────────────────────────────────────── */}
      <div className="mb-6">
        <SectionLabel label="Today's Schedule" right={formatDayFull(today)} />
        <YesterdayLine />
        <NextActionCard onNavigate={onNavigate} onWeekly={onWeekly} />
        <div className="space-y-3">
          {times.map((mealTime) => {
            const scheduled = scheduledMeals.find((s) => s.date === today && s.mealTime === mealTime);
            const meal = scheduled ? preparedMeals.find((m) => m.id === scheduled.preparedMealId) : undefined;
          return (
            <div key={mealTime} data-slot={slotName(today, mealTime)} data-today-meal={meal?.recipeName} data-eaten={scheduled && eatenScheduledIds.includes(scheduled.id) ? '' : undefined}
              className="bg-brand-surface rounded-lg border border-brand-raised/40 overflow-hidden">
              <div className="px-4 py-2.5 bg-brand-raised flex items-center justify-between">
                <span className="text-sm font-semibold text-brand-muted">{MEAL_TIME_LABELS[mealTime]}</span>
                {meal && scheduled && !eatenScheduledIds.includes(scheduled.id) && (
                  <CloseButton danger label={`Remove ${meal.recipeName} from ${mealTime}`} onClick={() => unscheduleMeal(scheduled.id)} className="-my-3" />
                )}
              </div>
              {meal && scheduled ? (
                <div className="px-4 py-3">
                  <p data-land className="text-sm font-medium">
                    <Struck on={eatenScheduledIds.includes(scheduled.id)} className={eatenScheduledIds.includes(scheduled.id) ? 'text-brand-muted/75' : 'text-brand-muted'}>
                      {meal.recipeName}
                    </Struck>
                  </p>
                  {mealSubtitle(meal) && (
                    <p className={`text-xs mt-0.5 ${eatenScheduledIds.includes(scheduled.id) ? 'text-brand-muted/75' : 'text-brand-muted/75'}`}>{mealSubtitle(meal)}</p>
                  )}
                  {meal.nutrientsPerServing && (
                    <div className="mt-2">
                      <p className={`text-sm font-bold ${eatenScheduledIds.includes(scheduled.id) ? 'text-brand-muted/75' : 'text-brand-accent-text'}`}>
                        {Math.round(meal.nutrientsPerServing.calories)} cal
                      </p>
                      <div className={`flex gap-3 mt-0.5 text-sm transition-colors ${eatenScheduledIds.includes(scheduled.id) ? 'text-brand-muted/75' : 'text-brand-muted/75'}`}>
                        <span><span className="font-bold">{Math.round(meal.nutrientsPerServing.protein)}g</span> protein</span>
                        <span><span className="font-bold">{Math.round(meal.nutrientsPerServing.carbs)}g</span> carbs</span>
                        <span><span className="font-bold">{Math.round(meal.nutrientsPerServing.fat)}g</span> fat</span>
                      </div>
                    </div>
                  )}
                  {eatenScheduledIds.includes(scheduled.id) ? (
                    // As high as the buttons it replaces, so the page doesn't move.
                    <div className="mt-3 h-11 flex items-center"><Eaten id={scheduled.id} className="text-sm" /></div>
                  ) : (
                    <>
                    <ExpiredLine meal={meal} date={today} />
                    <div className="flex gap-2 mt-3">
                      <button
                        onClick={() => { eatScheduledMeal(scheduled.id); buzz('tick'); }}
                        className="flex-1 min-h-[44px] text-sm bg-brand-fill text-white rounded-lg hover:bg-brand-fill-hover transition-colors font-medium"
                      >
                        Mark as Eaten
                      </button>
                      <button
                        onClick={() => setSwapTarget(scheduled.id)}
                        className="px-4 min-h-[44px] text-sm bg-brand-slate/20 text-brand-slate-text border border-brand-slate/30 rounded-lg hover:bg-brand-slate/30 transition-colors font-medium"
                      >
                        Swap
                      </button>
                    </div>
                    </>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => setAssignTarget(mealTime)}
                  className="w-full min-h-[44px] px-4 py-3 text-left text-xs text-brand-muted/75 hover:text-brand-accent-text transition-colors"
                >
                  + Assign meal
                </button>
              )}
            </div>
          );
          })}
        </div>
        {more}
      </div>

      {/* ── TODAY'S NUTRITION ───────────────────────────────── */}
      <TodayMacros />

      {/* ── THIS WEEK ───────────────────────────────────────── */}
      <div className="mb-6">
        <SectionLabel label="This Week" />
        <ThisWeekZone />
      </div>

      {/* ── MOMENTUM ────────────────────────────────────────── */}
      <div className="mb-2">
        <MomentumZone />
      </div>

      {assignTarget && <AssignModal date={today} mealTime={assignTarget} onClose={() => setAssignTarget(null)} />}
      {swapTarget && <SwapModal scheduledMealId={swapTarget} onClose={() => setSwapTarget(null)} />}
    </div>
  );
}

function WeeklyView() {
  const scheduledMeals = useAppStore((s) => s.scheduledMeals);
  const preparedMeals = useAppStore((s) => s.preparedMeals);
  const unscheduleMeal = useAppStore((s) => s.unscheduleMeal);
  const eatenScheduledIds = useAppStore((s) => s.eatenScheduledIds);
  const [swapTarget, setSwapTarget] = useState<string | null>(null);
  const eatScheduledMeal = useAppStore((s) => s.eatScheduledMeal);
  const [assignTarget, setAssignTarget] = useState<{ date: string; mealTime: MealTime } | null>(null);
  // Seven days from today. Stats still count Monday to Sunday.
  const [offset, setOffset] = useState(0);
  const slide = useStep(offset);
  const today = format(new Date());
  const weekDates = Array.from({ length: 7 }, (_, i) => format(addDays(new Date(), offset * 7 + i)));
  const { times, more } = useMealTimes(weekDates);
  const step = 'w-11 h-11 rounded-md border border-brand-muted/15 text-brand-muted/75 hover:text-brand-muted flex items-center justify-center text-lg transition-colors';

  return (
    <div>
      <div className="flex items-center gap-1.5 mb-3">
        <div className="flex-1 min-w-0">
          <h2 className="text-xs font-semibold text-brand-muted/80 uppercase tracking-widest">Weekly Plan</h2>
          <p className="text-xs text-brand-muted/75 mt-0.5">{formatDisplay(weekDates[0])} to {formatDisplay(weekDates[6])}</p>
        </div>
        {offset !== 0 && <button onClick={() => setOffset(0)} className="min-h-[44px] px-2 text-xs font-semibold text-brand-accent-text">Today</button>}
        <button onClick={() => setOffset((o) => o - 1)} aria-label="7 days earlier" className={step}>‹</button>
        <button onClick={() => setOffset((o) => o + 1)} aria-label="7 days later" className={step}>›</button>
      </div>
      <div key={offset} className={`space-y-4 ${slide}`}>
        {weekDates.map((date) => {
          const dayCalories = MEAL_TIMES.reduce((sum, mt) => {
            const s = scheduledMeals.find(s => s.date === date && s.mealTime === mt);
            const m = s ? preparedMeals.find(m => m.id === s.preparedMealId) : undefined;
            return sum + (m?.nutrientsPerServing?.calories ?? 0);
          }, 0);
          return (
          <div key={date} aria-current={date === today ? 'date' : undefined}
            className={`bg-brand-surface rounded-lg border overflow-hidden ${date === today ? 'border-brand-accent' : 'border-brand-raised/40'}`}>
            <div className="px-4 py-2.5 bg-brand-raised flex items-center justify-between">
              <span className={`text-sm font-semibold ${date === today ? 'text-brand-accent-text' : 'text-brand-muted'}`}>
                {getDayLabel(date)}{date === today && ' · Today'}
              </span>
              <div className="flex items-center gap-2">
                {dayCalories > 0 && (
                  <span className="text-xs font-medium text-brand-accent-text">{Math.round(dayCalories)} cal</span>
                )}
                <span className="text-xs text-brand-muted/75">{formatDisplay(date)}</span>
              </div>
            </div>
            <div className="divide-y divide-brand-raised/20">
              {times.map((mealTime) => {
                const scheduled = scheduledMeals.find((s) => s.date === date && s.mealTime === mealTime);
                const meal: PreparedMeal | undefined = scheduled
                  ? preparedMeals.find((m) => m.id === scheduled.preparedMealId)
                  : undefined;
                return (
                  <div key={mealTime} data-slot={slotName(date, mealTime)} className={`px-4 flex gap-3 bg-brand-bg/40 ${meal ? 'py-3 items-start' : 'py-1 items-center'}`}>
                    <span className={`text-xs font-medium text-brand-muted/75 w-16 shrink-0 ${meal ? 'pt-0.5' : ''}`}>
                      {MEAL_TIME_LABELS[mealTime]}
                    </span>
                    {meal && scheduled ? (
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p data-land className="text-sm text-brand-muted truncate">{meal.recipeName}</p>
                            {mealSubtitle(meal) && <p className="text-xs text-brand-muted/75 truncate">{mealSubtitle(meal)}</p>}
                          </div>
                          <CloseButton danger label={`Remove ${meal.recipeName} from ${getDayLabel(date)} ${mealTime}`} onClick={() => unscheduleMeal(scheduled.id)} className="-mt-3" />
                        </div>
                        {!eatenScheduledIds.includes(scheduled.id) && <ExpiredLine meal={meal} date={date} />}
                        {meal.nutrientsPerServing && (
                          <div className="mt-1">
                            <p className="text-sm font-bold text-brand-accent-text">
                              {Math.round(meal.nutrientsPerServing.calories)} cal
                            </p>
                            <div className="flex flex-wrap gap-x-2 mt-0.5 text-sm text-brand-muted/75">
                              <span><span className="font-bold">{Math.round(meal.nutrientsPerServing.protein)}g</span> protein</span>
                              <span><span className="font-bold">{Math.round(meal.nutrientsPerServing.carbs)}g</span> carbs</span>
                              <span><span className="font-bold">{Math.round(meal.nutrientsPerServing.fat)}g</span> fat</span>
                            </div>
                          </div>
                        )}
                        <div className="flex gap-2 mt-2">
                          {eatenScheduledIds.includes(scheduled.id) ? (
                            <div className="h-11 flex items-center"><Eaten id={scheduled.id} /></div>
                          ) : (
                            <>
                              {date <= today && (
                                <button
                                  onClick={() => { eatScheduledMeal(scheduled.id); buzz('tick'); }}
                                  aria-label={`Mark ${meal.recipeName} as eaten`}
                                  className="flex-1 min-h-[44px] text-sm border border-brand-accent/50 text-brand-accent-text rounded-lg hover:bg-brand-accent/10 transition-colors font-medium"
                                >
                                  Eaten
                                </button>
                              )}
                              <button
                                onClick={() => setSwapTarget(scheduled.id)}
                                className="min-h-[44px] px-4 text-sm bg-brand-slate/20 text-brand-slate-text border border-brand-slate/30 rounded-lg hover:bg-brand-slate/30 transition-colors font-medium"
                              >
                                Swap
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setAssignTarget({ date, mealTime })}
                        className="flex-1 min-h-[44px] text-left text-xs text-brand-muted/75 hover:text-brand-accent-text transition-colors"
                      >
                        + Assign meal
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          );
        })}
      </div>
      {more}
      {swapTarget && <SwapModal scheduledMealId={swapTarget} onClose={() => setSwapTarget(null)} />}
      {assignTarget && (
        <AssignModal date={assignTarget.date} mealTime={assignTarget.mealTime} onClose={() => setAssignTarget(null)} />
      )}
    </div>
  );
}

// ── Desktop inventory sidebar ─────────────────────────────────
function InventorySidebar({
  target,
  onClose,
  onNavigate,
  onAssigned,
}: {
  target: { date: string; mealTime: MealTime } | null;
  onClose: () => void;
  onNavigate: (tab: string) => void;
  onAssigned: () => void;
}) {
  const preparedMeals    = useAppStore((s) => s.preparedMeals);
  const scheduledMeals   = useAppStore((s) => s.scheduledMeals);
  const eatenScheduledIds = useAppStore((s) => s.eatenScheduledIds);
  const scheduleMeal     = useAppStore((s) => s.scheduleMeal);
  const getDaysRemaining = useAppStore((s) => s.getDaysRemaining);
  const getFreshnessStatus = useAppStore((s) => s.getFreshnessStatus);

  // Won't last until the day being filled.
  const late = (m: PreparedMeal) => !!target && !goodOn(m, target.date);
  const available = preparedMeals
    .filter((m) => {
      if (m.servingsRemaining <= 0) return false;
      return unscheduledServings(m, scheduledMeals, eatenScheduledIds) > 0;
    })
    .sort((a, b) => Number(late(a)) - Number(late(b)) || getDaysRemaining(a) - getDaysRemaining(b));

  const [expiredMeal, setExpiredMeal] = useState<{ meal: PreparedMeal; from: DOMRect } | null>(null);
  function assignMeal(meal: PreparedMeal, from: DOMRect, checked = false) {
    if (!target) return;
    if (!checked && (late(meal) || getFreshnessStatus(meal) === 'expired')) { setExpiredMeal({ meal, from }); return; }
    setExpiredMeal(null);
    scheduleMeal(target.date, target.mealTime, meal.id);
    onAssigned(); // clears target in parent; sidebar stays open
    carryToSlot(meal, from, target.date, target.mealTime);
  }

  return (
    <div className="flex flex-col h-full bg-brand-surface border-l border-brand-muted/10 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-brand-muted/10 shrink-0">
        <div>
          <p className="text-xs font-semibold text-brand-muted/80 uppercase tracking-wide">Inventory</p>
          {target && (
            <p className="text-[11px] text-brand-accent-text mt-0.5">
              Assigning → {getDayLabel(target.date)} {MEAL_TIME_LABELS[target.mealTime]}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <CloseButton label="Close inventory" onClick={onClose} />
        </div>
      </div>

      {!target && <FirstTip id="schedule-slots" className="m-3">Tap an empty slot in the week, then pick a meal here.</FirstTip>}

      {/* Meal list */}
      <div className="flex-1 overflow-y-auto divide-y divide-brand-muted/8">
        {available.length === 0 && (
          <div className="px-4 py-8 text-center">
            <p className="text-sm text-brand-muted/75">No meals in inventory</p>
            <button onClick={() => onNavigate('prep')} className="tap mt-2 text-xs text-brand-accent-text font-medium">+ Log prep</button>
          </div>
        )}
        {available.map((meal) => {
          const days    = getDaysRemaining(meal);
          const status  = getFreshnessStatus(meal);
          const dayColor   = status === 'fresh' ? 'text-brand-muted/75' : status === 'expiring' ? 'text-brand-warm-text' : 'text-red-700 dark:text-red-400';
          const barColor   = status === 'fresh' ? 'bg-brand-accent' : status === 'expiring' ? 'bg-amber-400' : 'bg-red-500';
          const shelfLife  = meal.storage === 'refrigerated' ? 4 : 90;
          const pct        = Math.max(0, Math.min(100, (days / shelfLife) * 100));
          const n          = meal.nutrientsPerServing;
          const canAssign  = !!target;

          return (
            <button
              key={meal.id}
              onClick={(e) => canAssign && assignMeal(meal, spotOf(e.currentTarget))}
              disabled={!canAssign}
              className={`w-full text-left px-4 py-3 transition-colors ${
                canAssign ? 'hover:bg-brand-accent/10 cursor-pointer' : 'cursor-default'
              } ${canAssign && target ? 'hover:border-l-2 hover:border-brand-accent' : ''}`}
            >
              {/* Name + storage chip */}
              <div className="flex items-start justify-between gap-2 mb-1">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-brand-muted leading-tight">{meal.recipeName}</p>
                  {meal.variantName && meal.variantName !== meal.recipeName && (
                    <p className="text-[11px] text-brand-muted/75">{meal.variantName}</p>
                  )}
                </div>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                  meal.storage === 'refrigerated' ? 'bg-brand-raised text-brand-muted dark:text-brand-accent-text' : 'bg-brand-slate/20 text-brand-slate-text'
                }`}>
                  {meal.storage === 'refrigerated' ? 'Fridge' : 'Frozen'}
                </span>
              </div>
              {/* Servings + freshness */}
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[11px] text-brand-muted/75">{meal.servingsRemaining} serving{meal.servingsRemaining !== 1 ? 's' : ''}</p>
                <p className={`text-[11px] font-medium ${dayColor}`}>
                  {days <= 0 ? 'Expired' : target && late(meal) ? `Won't last until ${formatDisplay(target.date)}` : `${days}d left`}
                </p>
              </div>
              <div className="h-1 bg-brand-bg rounded-full overflow-hidden mb-2">
                <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
              </div>
              {/* Macros */}
              {n && (
                <div className="flex gap-3 text-[11px] text-brand-muted/75">
                  <span><span className="font-semibold text-brand-muted">{Math.round(n.calories)}</span> cal</span>
                  <span><span className="font-semibold text-brand-muted">{Math.round(n.protein)}g</span> pro</span>
                  <span><span className="font-semibold text-brand-muted">{Math.round(n.carbs)}g</span> carb</span>
                  <span><span className="font-semibold text-brand-muted">{Math.round(n.fat)}g</span> fat</span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {expiredMeal && (
        <ExpiredWarning meal={expiredMeal.meal} date={target?.date} onContinue={() => assignMeal(expiredMeal.meal, expiredMeal.from, true)} onClose={() => setExpiredMeal(null)} />
      )}

      {/* Footer */}
      <div className="px-4 py-3 border-t border-brand-muted/10 shrink-0">
        <button onClick={() => onNavigate('meals')} className="tap text-xs text-brand-muted/75 hover:text-brand-muted transition-colors">View all in Ready →</button>
      </div>
    </div>
  );
}

// ── Desktop weekly grid ───────────────────────────────────────
function DesktopWeeklyGrid({
  weekDates,
  sidebarTarget,
  onSlotClick,
}: {
  weekDates: string[];
  sidebarTarget: { date: string; mealTime: MealTime } | null;
  onSlotClick: (date: string, mealTime: MealTime) => void;
}) {
  const scheduledMeals     = useAppStore((s) => s.scheduledMeals);
  const preparedMeals      = useAppStore((s) => s.preparedMeals);
  const eatenScheduledIds  = useAppStore((s) => s.eatenScheduledIds);
  const getFreshnessStatus = useAppStore((s) => s.getFreshnessStatus);
  const eatScheduledMeal   = useAppStore((s) => s.eatScheduledMeal);
  const today = format(new Date());
  const { times, more } = useMealTimes(weekDates);

  return (
    <>
    <div className="grid grid-cols-7 gap-2" style={{ minHeight: 'calc(100vh - 260px)' }}>
      {weekDates.map((date) => {
        const isToday = date === today;

        // Day totals
        const dayMacros = MEAL_TIMES.reduce((acc, mt) => {
          const s = scheduledMeals.find(s => s.date === date && s.mealTime === mt);
          const m = s ? preparedMeals.find(m => m.id === s.preparedMealId) : undefined;
          const n = m?.nutrientsPerServing;
          if (!n) return acc;
          return { cal: acc.cal + n.calories, pro: acc.pro + n.protein, carb: acc.carb + n.carbs, fat: acc.fat + n.fat };
        }, { cal: 0, pro: 0, carb: 0, fat: 0 });
        const hasDayMacros = dayMacros.cal > 0;

        return (
          <div
            key={date}
            className={`rounded-xl border flex flex-col overflow-hidden ${
              isToday ? 'border-brand-accent bg-brand-accent/5' : 'border-brand-muted/10 bg-brand-surface'
            }`}
          >
            {/* Day header — name + date on one line */}
            <div className={`px-3 pt-3 pb-2.5 shrink-0 ${isToday ? 'bg-brand-accent/10' : 'bg-brand-raised/40'}`}>
              <p className={`text-sm font-semibold ${isToday ? 'text-brand-accent-text' : 'text-brand-muted/80'}`}>
                {getDayLabel(date)} {parseISO(date).getDate()}
              </p>
              {hasDayMacros ? (
                <div className="flex flex-wrap gap-x-2 mt-1.5">
                  <span className="text-[11px] text-brand-accent-text font-medium">{Math.round(dayMacros.cal)} cal</span>
                  <span className="text-[11px] text-brand-muted/75">{Math.round(dayMacros.pro)}g pro</span>
                  <span className="text-[11px] text-brand-muted/75">{Math.round(dayMacros.carb)}g carb</span>
                  <span className="text-[11px] text-brand-muted/75">{Math.round(dayMacros.fat)}g fat</span>
                </div>
              ) : (
                <p className="text-[11px] text-brand-muted/75 mt-1">No meals</p>
              )}
            </div>

            {/* Meal slots — flex-1 so columns fill available height, each slot flex-1 */}
            <div className="p-2 flex flex-col gap-2 flex-1">
              {times.map((mealTime) => {
                const scheduled = scheduledMeals.find(s => s.date === date && s.mealTime === mealTime);
                const meal      = scheduled ? preparedMeals.find(m => m.id === scheduled.preparedMealId) : undefined;
                const isEaten   = scheduled ? eatenScheduledIds.includes(scheduled.id) : false;
                const freshness = meal ? getFreshnessStatus(meal) : 'fresh';
                const isExpired  = !!meal && !isEaten && !goodOn(meal, date);
                const isExpiring = freshness === 'expiring' && !isEaten && !isExpired;
                const isTarget   = sidebarTarget?.date === date && sidebarTarget?.mealTime === mealTime;
                const n          = meal?.nutrientsPerServing;

                if (meal && scheduled) {
                  return (
                    <div
                      key={mealTime}
                      data-slot={slotName(date, mealTime)}
                      className={`flex-1 px-2.5 py-2.5 rounded-lg border ${
                        isTarget
                          ? 'border-brand-accent bg-brand-accent/10'
                          : isExpired
                          ? 'border-red-400/50 bg-red-400/5'
                          : isExpiring
                          ? 'border-amber-600/50 bg-amber-900/10'
                          : 'border-brand-muted/10 bg-brand-bg/60'
                      }`}
                    >
                      <p className="text-[11px] text-brand-muted/80 uppercase tracking-wide leading-none mb-1.5">
                        {MEAL_TIME_LABELS[mealTime]}
                      </p>
                      <p data-land className="text-sm font-semibold text-brand-muted leading-tight">
                        {meal.recipeName}
                      </p>
                      {meal.variantName && meal.variantName !== meal.recipeName && (
                        <p className="text-xs text-brand-muted/75 mt-0.5">{meal.variantName}</p>
                      )}
                      {n && (
                        <div className="mt-2">
                          <p className="text-sm font-bold text-brand-accent-text">
                            {Math.round(n.calories)} cal
                          </p>
                          <div className="flex flex-wrap gap-x-2 mt-0.5 text-xs text-brand-muted/75">
                            <span><span className="font-bold">{Math.round(n.protein)}g</span> pro</span>
                            <span><span className="font-bold">{Math.round(n.carbs)}g</span> carb</span>
                            <span><span className="font-bold">{Math.round(n.fat)}g</span> fat</span>
                          </div>
                        </div>
                      )}
                      {(isEaten || isExpired || isExpiring) && (
                        <div className="flex items-center gap-1.5 mt-1.5">
                          {isEaten    && <Eaten id={scheduled.id} className="text-[11px]" />}
                          {isExpired  && <ExpiredLine meal={meal} date={date} />}
                          {isExpiring && <span className="text-[11px] text-amber-800 dark:text-amber-400 font-medium">! Expiring</span>}
                        </div>
                      )}
                      {date <= today && !isEaten && (
                        <button
                          onClick={() => { eatScheduledMeal(scheduled.id); buzz('tick'); }}
                          aria-label={`Mark ${meal.recipeName} as eaten`}
                          className="mt-2 w-full min-h-[44px] text-xs font-medium rounded-lg border border-brand-accent/50 text-brand-accent-text hover:bg-brand-accent/10 transition-colors"
                        >
                          Mark eaten
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <button
                    key={mealTime}
                    onClick={() => onSlotClick(date, mealTime)}
                    className={`flex-1 w-full px-2.5 py-2.5 rounded-lg border border-dashed transition-colors text-left ${
                      isTarget
                        ? 'border-brand-accent bg-brand-accent/10'
                        : 'border-brand-muted/15 hover:border-brand-accent/40 hover:bg-brand-accent/5'
                    }`}
                  >
                    <p className="text-[11px] text-brand-muted/80 uppercase tracking-wide leading-none mb-1.5">
                      {MEAL_TIME_LABELS[mealTime]}
                    </p>
                    <p className={`text-xs transition-colors ${isTarget ? 'text-brand-accent-text font-medium' : 'text-brand-muted/75'}`}>
                      {isTarget ? 'Select from inventory →' : '+ Add meal'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
    {more}
    </>
  );
}

// ── Desktop week strip (summary bar) ─────────────────────────
function DesktopWeekStrip() {
  const ready              = mealsReady(useAppStore((s) => s.preparedMeals));
  const mealEatenDates     = useAppStore((s) => s.mealEatenDates);
  const prepSessionsLogged = useAppStore((s) => s.prepSessionsLogged);
  const streak             = computeWeekStreak(mealEatenDates);
  const { eaten, booked, target, note } = useWeekProgress();

  return (
    <div className="hidden lg:flex gap-4 mt-4 bg-brand-surface rounded-xl border border-brand-muted/10 px-5 py-3">
      {/* Meals eaten */}
      <div className="flex-1 flex flex-col gap-0.5">
        <p className="text-[10px] text-brand-muted/75 uppercase tracking-wide">Meals eaten</p>
        <p className="text-sm font-semibold text-brand-muted">
          {eaten}{target !== null && <span className="text-brand-muted/75 font-normal"> / {target}</span>}
        </p>
        {target !== null && <WeekBar eaten={eaten} booked={booked} target={target} className="h-1 mt-0.5" />}
        {note && <p className="text-[10px] text-brand-muted/75">{note}</p>}
      </div>

      {/* Still scheduled this week */}
      <div className="flex-1 flex flex-col gap-0.5">
        <p className="text-[10px] text-brand-muted/75 uppercase tracking-wide">Scheduled</p>
        <p className="text-sm font-semibold text-brand-muted">{booked}</p>
        <p className="text-[10px] text-brand-muted/75">still to eat this week</p>
      </div>

      {/* Ready to eat */}
      <div className="flex-1 flex flex-col gap-0.5">
        <p className="text-[10px] text-brand-muted/75 uppercase tracking-wide">In inventory</p>
        <p className="text-sm font-semibold text-brand-muted">{ready}</p>
        <p className="text-[10px] text-brand-muted/75">meals ready</p>
      </div>

      {/* Streak */}
      <div className="flex-1 flex flex-col gap-0.5">
        <p className="text-[10px] text-brand-muted/75 uppercase tracking-wide">Streak</p>
        <p className="text-sm font-semibold text-brand-muted">{streak} wk{streak !== 1 ? 's' : ''}</p>
        <p className="text-[10px] text-brand-muted/75">consecutive</p>
      </div>

      {/* Prep sessions */}
      <div className="flex-1 flex flex-col gap-0.5">
        <p className="text-[10px] text-brand-muted/75 uppercase tracking-wide">Prep sessions</p>
        <p className="text-sm font-semibold text-brand-muted">{prepSessionsLogged}</p>
        <p className="text-[10px] text-brand-muted/75">total logged</p>
      </div>
    </div>
  );
}

export default function ScheduleScreen({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const subTab = useAppStore((s) => s.calendarSubTab);
  const setSubTab = useAppStore((s) => s.setCalendarSubTab);
  const [desktopView, setDesktopView] = useState<'weekly' | 'daily'>('weekly');
  const [weekOffset, setWeekOffset] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTarget, setSidebarTarget] = useState<{ date: string; mealTime: MealTime } | null>(null);

  const subTabFade = useSwitch(subTab);
  const viewFade = useSwitch(desktopView);
  const weekSlide = useStep(weekOffset);

  function handleSlotClick(date: string, mealTime: MealTime) {
    setSidebarTarget({ date, mealTime });
    setSidebarOpen(true);
  }

  function handleSidebarClose() {
    setSidebarOpen(false);
    setSidebarTarget(null);
  }
  useBackClose(handleSidebarClose, sidebarOpen);
  function showWeekly() { setSubTab('weekly'); setDesktopView('weekly'); }

  const preparedMeals = useAppStore((s) => s.preparedMeals);
  const userPrefs     = useAppStore((s) => s.userPrefs);

  // Desktop week dates, Monday to Sunday (navigable)
  const desktopWeekDates = getWeekDatesWithOffset(weekOffset);
  const monday = desktopWeekDates[0];
  const sunday = desktopWeekDates[6];

  // Inventory coverage summary (#24)
  const ready      = mealsReady(preparedMeals);
  const covered    = coverage(preparedMeals, userPrefs?.mealsPerWeek ?? 7);
  const covThrough = covered.setForWeek ? 'Set for the week' : covered.through ? `Covered through ${covered.through}` : null;

  return (
    <div>
      {/* ── Mobile tab toggle ───────────────────────────────────── */}
      <div className="flex lg:hidden bg-brand-surface rounded-lg border border-brand-muted/15 p-1 mb-5">
        <button onClick={() => setSubTab('daily')} className={`tap flex-1 py-2 text-sm font-medium rounded-md transition-colors ${subTab === 'daily' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75'}`}>Daily</button>
        <button onClick={() => setSubTab('weekly')} className={`tap flex-1 py-2 text-sm font-medium rounded-md transition-colors ${subTab === 'weekly' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75'}`}>Weekly</button>
      </div>

      {/* ── Mobile content ──────────────────────────────────────── */}
      <div className="lg:hidden">
        <div key={subTab} className={subTabFade}>
          {subTab === 'daily' && <DailyView onNavigate={onNavigate} onWeekly={showWeekly} />}
          {subTab === 'weekly' && <WeeklyView />}
        </div>
      </div>

      {/* ── Desktop ─────────────────────────────────────────────── */}
      <div className="hidden lg:block">
        {/* Desktop header */}
        <div className="mb-5">
          <p className="text-[11px] font-semibold text-brand-accent-text uppercase tracking-widest mb-1">Schedule</p>
          <div className="flex items-center justify-between gap-4 mb-1.5">
            {/* Week title + nav */}
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-brand-muted">
                {formatDisplay(monday)} – {formatDisplay(sunday)}
              </h1>
              <div className="flex items-center gap-1 ml-2">
                <button aria-label="Previous week" onClick={() => setWeekOffset(w => w - 1)} className="w-11 h-11 rounded-md border border-brand-muted/15 text-brand-muted/75 hover:text-brand-muted hover:border-brand-muted/30 transition-colors flex items-center justify-center text-sm">‹</button>
                {weekOffset !== 0 && (
                  <button onClick={() => setWeekOffset(0)} className="tap px-2 py-0.5 rounded text-xs text-brand-accent-text border border-brand-accent/30 hover:bg-brand-accent/10 transition-colors">Today</button>
                )}
                <button aria-label="Next week" onClick={() => setWeekOffset(w => w + 1)} className="w-11 h-11 rounded-md border border-brand-muted/15 text-brand-muted/75 hover:text-brand-muted hover:border-brand-muted/30 transition-colors flex items-center justify-center text-sm">›</button>
              </div>
            </div>
            {/* Right controls: Weekly/Daily + inventory toggle */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex bg-brand-surface rounded-lg border border-brand-muted/15 p-0.5">
                <button onClick={() => setDesktopView('weekly')} className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${desktopView === 'weekly' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'}`}>Weekly</button>
                <button onClick={() => setDesktopView('daily')} className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${desktopView === 'daily' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'}`}>Daily</button>
              </div>
              <button
                onClick={() => sidebarOpen ? handleSidebarClose() : setSidebarOpen(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  sidebarOpen
                    ? 'bg-brand-fill text-white border-brand-fill'
                    : 'bg-brand-surface border-brand-muted/15 text-brand-muted/80 hover:text-brand-muted hover:border-brand-muted/30'
                }`}
              >
                {sidebarOpen ? 'Hide inventory' : 'Show inventory'}
              </button>
            </div>
          </div>
          {ready > 0 && (
            <p className="text-xs text-brand-muted/75">
              <span className="text-brand-accent-text font-medium">{mealWord(ready)} ready</span>
              {covThrough && <span> · {covThrough}</span>}
            </p>
          )}
        </div>

        {/* Desktop body: grid + optional sidebar */}
        <div className={`flex gap-4 items-start`}>
          {/* Schedule content — expands to fill when sidebar is closed */}
          <div key={desktopView} className={`flex-1 min-w-0 ${viewFade}`}>
            {desktopView === 'weekly' && (
              <>
                <div key={weekOffset} className={weekSlide}>
                  <DesktopWeeklyGrid
                    weekDates={desktopWeekDates}
                    sidebarTarget={sidebarTarget}
                    onSlotClick={handleSlotClick}
                  />
                </div>
                <DesktopWeekStrip />
              </>
            )}
            {desktopView === 'daily' && <DailyView onNavigate={onNavigate} onWeekly={showWeekly} />}
          </div>

          {/* Inventory sidebar — slides in/out */}
          {sidebarOpen && (
            <div className="m-fade w-[300px] shrink-0 sticky top-6 rounded-xl border border-brand-muted/15 overflow-hidden bg-brand-surface" style={{ maxHeight: 'calc(100vh - 120px)' }}>
              <InventorySidebar
                target={sidebarTarget}
                onClose={handleSidebarClose}
                onNavigate={onNavigate}
                onAssigned={() => setSidebarTarget(null)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
