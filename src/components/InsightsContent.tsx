import { useMemo } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAppStore } from '../store';
import { useActivityStore } from '../analytics/activity';
import { computeAnalytics, MEAL_TIMES, WEEKDAYS } from '../analytics/metrics';
import { buildCoachTips, dataReadiness, type CoachAction, type CoachTip } from '../analytics/coach';
import { card, Icon, LinkRow, SectionLabel } from './SettingsUI';
import { PAGE_ICONS, PAGE_TITLES, type SettingsPage } from './SettingsPages';
import {
  computeWeekStreak, computeBestWeekStreak, computeWeeksOnTarget,
  getMondayOfWeek, format, addDays,
} from '../utils/dates';

// ── Icons (Heroicons outline, 1.5 stroke) ─────────────────────

const ICON = {
  bulb: 'M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18',
  alert: 'M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z',
  sparkles: 'M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z',
};

// ── Shared pieces ─────────────────────────────────────────────

/** The stat tiles from Ready: a big number over a small label. */
function Stat({ value, unit, label, highlight = false }: { value: number | string; unit?: string; label: string; highlight?: boolean }) {
  return (
    <div className={`rounded-xl px-2.5 min-[380px]:px-3.5 py-3 ${highlight ? 'bg-brand-raised border border-brand-accent' : 'bg-brand-raised dark:bg-brand-surface border border-transparent'}`}>
      <p className="text-[28px] leading-none font-display font-extrabold tracking-tight tabular-nums text-brand-muted">
        {value}{unit && <span className="ml-1 font-sans text-xs font-medium tracking-normal">{unit}</span>}
      </p>
      <p className="mt-1.5 text-xs font-medium leading-tight text-brand-muted/80">{label}</p>
    </div>
  );
}

function PatternRow({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium text-brand-muted">{label}</p>
        <p className="text-sm font-semibold text-brand-muted shrink-0">{value}</p>
      </div>
      <p className="text-xs text-brand-muted/80 mt-0.5 leading-snug">{detail}</p>
    </div>
  );
}

const pct = (r: number) => `${Math.round(r * 100)}%`;

// ── Coach card ────────────────────────────────────────────────

function TipCard({ tip, onAction, onDismiss }: {
  tip: CoachTip; onAction?: (action: CoachAction) => void; onDismiss: () => void;
}) {
  const tone = {
    urgent:   { icon: ICON.alert,    color: 'text-brand-warm-text',   border: 'border-brand-warm/40' },
    improve:  { icon: ICON.bulb,     color: 'text-brand-accent-text', border: 'border-brand-muted/15' },
    positive: { icon: ICON.sparkles, color: 'text-brand-accent-text', border: 'border-brand-accent/30' },
  }[tip.tone];
  return (
    <div className={`bg-brand-surface rounded-xl border ${tone.border} px-4 pt-3.5 pb-1`}>
      <div className="flex gap-3">
        <Icon d={tone.icon} size={18} className={`${tone.color} shrink-0 mt-0.5`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-brand-muted leading-snug">{tip.title}</p>
          <p className="text-sm text-brand-muted/80 mt-1 leading-snug">{tip.body}</p>
          <p className="text-xs text-brand-muted/75 mt-1.5 leading-snug">{tip.evidence}</p>
          <div className="flex items-center gap-2 mt-1 -ml-2">
            {tip.action && onAction && (
              <button onClick={() => onAction(tip.action!)} className="min-h-[44px] px-2 text-sm font-semibold text-brand-accent-text">
                {tip.action.label} →
              </button>
            )}
            <button onClick={onDismiss} className="min-h-[44px] px-2 text-sm text-brand-muted/80 hover:text-brand-muted transition-colors">
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────

export default function InsightsContent({ onAction, onOpenData }: { onAction: (action: CoachAction) => void; onOpenData: () => void }) {
  const mealEatenDates       = useAppStore((s) => s.mealEatenDates);
  const mealsEatenAllTime    = useAppStore((s) => s.mealsEatenAllTime);
  const prepSessionsLogged   = useAppStore((s) => s.prepSessionsLogged);
  const userPrefs            = useAppStore((s) => s.userPrefs);
  const preparedMeals        = useAppStore((s) => s.preparedMeals);
  const scheduledMeals       = useAppStore((s) => s.scheduledMeals);
  const eatenScheduledIds = useAppStore((s) => s.eatenScheduledIds);
  const notificationSettings = useAppStore((s) => s.notificationSettings);
  const events        = useActivityStore((s) => s.events);
  const dismissedTips = useActivityStore((s) => s.dismissedTips);
  const dismissTip    = useActivityStore((s) => s.dismissTip);

  const isNative = Capacitor.isNativePlatform();

  const analytics = useMemo(() => computeAnalytics({
    events, preparedMeals, scheduledMeals, eatenScheduledIds, mealEatenDates, userPrefs, notificationSettings, isNative, now: new Date(),
  }), [events, preparedMeals, scheduledMeals, eatenScheduledIds, mealEatenDates, userPrefs, notificationSettings, isNative]);

  const tips = useMemo(() => {
    const now = Date.now();
    return buildCoachTips(analytics, notificationSettings, isNative, new Date())
      .filter((t) => !(dismissedTips[t.id] > now))
      .slice(0, 3);
  }, [analytics, notificationSettings, isNative, dismissedTips]);

  const readiness = dataReadiness(analytics);

  // Existing consistency stats
  const isEmpty        = mealsEatenAllTime === 0 && prepSessionsLogged === 0;
  const currentStreak  = computeWeekStreak(mealEatenDates);
  const bestStreak     = computeBestWeekStreak(mealEatenDates);
  const atPeak         = currentStreak > 0 && currentStreak === bestStreak;
  const activeWeeks    = new Set(mealEatenDates.map(getMondayOfWeek)).size;
  const target         = userPrefs?.mealsPerWeek ?? 3;
  const weeksOnTarget  = computeWeeksOnTarget(mealEatenDates, target);
  const sl = (n: number) => n === 0 ? '—' : String(n);
  const su = (n: number) => n > 0 ? (n === 1 ? 'wk' : 'wks') : undefined;

  const data = 'data' satisfies SettingsPage;
  const yourData = (
    <div className={`${card} overflow-hidden`}>
      <LinkRow icon={PAGE_ICONS[data]} title={PAGE_TITLES[data]} value="What’s saved and shared, export, clear" opens={data} onClick={onOpenData} />
    </div>
  );

  if (isEmpty && events.every((e) => e.k === 'app_open' || e.k === 'feature_used')) {
    return (
      <div className="space-y-7">
        <div className={`${card} px-5 py-10 text-center`}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="text-brand-muted/20 mx-auto mb-4">
            <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" />
          </svg>
          <p className="text-sm font-medium text-brand-muted/80">No data yet</p>
          <p className="text-sm text-brand-muted/80 mt-1.5 leading-relaxed">
            Complete your first prep session. FreshPrep will start learning your rhythm and suggest ways to waste less and stay covered.
          </p>
        </div>
        {yourData}
      </div>
    );
  }

  // Last 10 weeks of meals eaten
  const weeks = Array.from({ length: 10 }, (_, i) => {
    const refDate = format(addDays(new Date(), -(9 - i) * 7));
    const monday = getMondayOfWeek(refDate);
    const count = mealEatenDates.filter(d => getMondayOfWeek(d) === monday).length;
    return { monday, count };
  });
  const maxCount = Math.max(...weeks.map(w => w.count), target);
  const hitRate = activeWeeks > 0 ? Math.round((weeksOnTarget / activeWeeks) * 100) : 0;

  const tw = analytics.thisWeek;
  const ft = analytics.followThrough;
  const waste = analytics.waste;
  const pd = analytics.prepDay;
  const mealTimesShown = MEAL_TIMES.filter((m) => ft.byMealTime[m].planned > 0);

  return (
    <div className="space-y-7">
      {/* COACH */}
      <div>
        <SectionLabel label="Coach" />
        {tips.length > 0 ? (
          <div className="space-y-2">
            {tips.map((tip) => (
              <TipCard key={tip.id} tip={tip} onAction={onAction}
                onDismiss={() => dismissTip(tip.id, 14)} />
            ))}
          </div>
        ) : (
          <div className={`${card} px-4 py-3.5 flex gap-3`}>
            <Icon d={ICON.bulb} size={18} className="text-brand-muted/75 shrink-0 mt-0.5" />
            {readiness.ready ? (
              <p className="text-sm text-brand-muted/80 leading-snug">
                Nothing to fix right now. New suggestions appear here as patterns show up.
              </p>
            ) : (
              <div className="text-sm text-brand-muted/80 leading-snug">
                <p>Still learning your rhythm. Suggestions start after a couple of prep sessions and a few meals eaten.</p>
                <p className="text-xs text-brand-muted/75 mt-1">
                  {Math.min(readiness.preps, 2)}/2 prep sessions · {Math.min(readiness.eaten, 5)}/5 meals eaten
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* THIS WEEK */}
      <div>
        <SectionLabel label="This week" right="Monday to Sunday" />
        <div className="grid grid-cols-3 gap-2.5">
          <Stat value={`${tw.eaten}/${tw.target}`} label="Eaten of target" highlight={tw.eaten >= tw.target} />
          <Stat value={tw.scheduled} label="Scheduled" />
          <Stat value={tw.prepped} label="Servings prepped" />
        </div>
        <p className="text-sm text-brand-muted/80 mt-2.5 leading-snug">
          {tw.available === 0
            ? 'Inventory is empty. Your next prep sets up the rest of the week.'
            : tw.setForWeek
            ? `${tw.available} servings ready. You're set for the week.`
            : tw.coverageDay
            ? `${tw.available} serving${tw.available !== 1 ? 's' : ''} ready. Covered through ${tw.coverageDay}.`
            : `${tw.available} serving${tw.available !== 1 ? 's' : ''} ready.`}
        </p>
      </div>

      {/* PATTERNS */}
      <div>
        <SectionLabel label="Patterns" right="Last 8 weeks" />
        <div className={`${card} divide-y divide-brand-muted/10`}>
          <PatternRow
            label="Scheduled meals eaten"
            value={ft.overall.rate !== null ? pct(ft.overall.rate) : '—'}
            detail={ft.overall.planned > 0
              ? `${ft.overall.eaten} of ${ft.overall.planned} past scheduled meals`
              : 'Schedule meals and mark them eaten to see this'}
          />
          {mealTimesShown.length > 1 && (
            <div className="px-4 py-3 space-y-1.5">
              {mealTimesShown.map((m) => {
                const r = ft.byMealTime[m];
                return (
                  <div key={m} className="flex items-center gap-3">
                    <p className="text-xs text-brand-muted/80 w-16 capitalize">{m}</p>
                    <div className="flex-1 h-1.5 rounded-full bg-brand-muted/10 overflow-hidden">
                      <div className="h-full rounded-full bg-brand-accent" style={{ width: `${(r.rate ?? 0) * 100}%` }} />
                    </div>
                    <p className="text-xs text-brand-muted/80 w-10 text-right tabular-nums">{r.eaten}/{r.planned}</p>
                  </div>
                );
              })}
            </div>
          )}
          <PatternRow
            label="Prepped food wasted"
            value={waste.rate !== null ? pct(waste.rate) : '—'}
            detail={waste.prepped > 0
              ? `${waste.wasted} of ${waste.prepped} servings expired or thrown out${waste.byRecipe[0] ? `; most from ${waste.byRecipe[0].recipeName}` : ''}`
              : 'Shows once a batch is finished or expires'}
          />
          <PatternRow
            label="Best prep day"
            value={pd.best ? WEEKDAYS[pd.best.day] : pd.usualDay !== null && pd.usualCount >= 2 ? WEEKDAYS[pd.usualDay] : '—'}
            detail={pd.best
              ? `${pct(pd.best.usedRate)} of servings eaten from ${pd.best.sessions} sessions`
              : pd.usualDay !== null && pd.usualCount >= 2
              ? `Your usual prep day (${pd.usualCount} sessions). Needs more finished batches to compare days`
              : 'Needs at least two prep sessions on the same weekday'}
          />
          <PatternRow
            label="Meals usually run out"
            value={analytics.runOut ? WEEKDAYS[analytics.runOut.day] : '—'}
            detail={analytics.runOut
              ? `In ${analytics.runOut.weeks} weeks that fell short of your target`
              : 'Not enough short weeks to spot a pattern. That\'s a good sign'}
          />
        </div>
      </div>

      {/* CONSISTENCY */}
      <div>
        <SectionLabel label="Consistency" right="Weeks you ate a prepped meal" />
        <div className="grid grid-cols-3 gap-2.5">
          <Stat value={sl(currentStreak)} unit={su(currentStreak)} label="Current streak" highlight={atPeak} />
          <Stat value={sl(bestStreak)} unit={su(bestStreak)} label="Best streak" />
          <Stat value={activeWeeks} unit={activeWeeks === 1 ? 'wk' : 'wks'} label="Active in total" />
        </div>
        <p className="text-sm text-brand-muted/80 mt-2.5 leading-snug">
          {atPeak && currentStreak > 1
            ? `${currentStreak}-week streak, your best ever. Keep it going.`
            : currentStreak > 0 && bestStreak > currentStreak
            ? `${currentStreak}-week streak, ${bestStreak - currentStreak} week${bestStreak - currentStreak !== 1 ? 's' : ''} short of your best.`
            : currentStreak === 0 && activeWeeks > 0
            ? 'No meals eaten yet this week. Log one to keep your streak going.'
            : activeWeeks === 0
            ? 'Eat a prepped meal to start your first streak.'
            : `${currentStreak} week${currentStreak !== 1 ? 's' : ''} and counting.`}
        </p>

        <figure className={`${card} mt-3 px-3 pt-4 pb-3`}>
          <div role="img" aria-label={`Meals eaten in each of the last 10 weeks, oldest first: ${weeks.map((w) => w.count).join(', ')}`}
            className="grid grid-cols-10 gap-1.5 items-end h-24">
            {weeks.map((week) => {
              const color = week.count === 0 ? 'bg-brand-muted/20' : week.count >= target ? 'bg-brand-accent' : 'bg-brand-muted/50';
              return (
                <div key={week.monday} title={`Week of ${week.monday}: ${week.count} meals`} className="flex flex-col items-center justify-end gap-1 h-full">
                  <span className="text-xs text-brand-muted/80 leading-none tabular-nums">{week.count > 0 ? week.count : ''}</span>
                  <div className={`w-full rounded-sm ${color}`} style={{ height: `${Math.max((week.count / maxCount) * 80, week.count > 0 ? 8 : 3)}%` }} />
                </div>
              );
            })}
          </div>
          <figcaption className="mt-2 flex justify-between gap-3 text-xs text-brand-muted/80">
            <span>Last 10 weeks</span><span>Green: {target} or more</span>
          </figcaption>
        </figure>
      </div>

      {/* SO FAR */}
      <div>
        <SectionLabel label="So far" right={`Target: ${target} meal${target !== 1 ? 's' : ''} a week`} />
        <div className="grid grid-cols-3 gap-2.5">
          <Stat value={prepSessionsLogged} label="Prep sessions" />
          <Stat value={weeksOnTarget} unit={weeksOnTarget === 1 ? 'wk' : 'wks'} label="On target" />
          <Stat value={activeWeeks > 0 ? `${hitRate}%` : '—'} label="Hit rate" />
        </div>
        {activeWeeks > 0 && (
          <p className="text-sm text-brand-muted/80 mt-2.5 leading-snug">
            {hitRate >= 80
              ? 'Your planning is working.'
              : hitRate >= 50
              ? 'More than half your weeks are on target.'
              : 'A smaller weekly target can help build the habit first.'}
          </p>
        )}
      </div>

      {yourData}
    </div>
  );
}
