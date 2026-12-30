import { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAppStore } from '../store';
import { useActivityStore } from '../analytics/activity';
import { hubConfigured, useHubStore } from '../integrations/hub/connection';
import { EXPORT_NOTE, HUB_KEEPS, HUB_SENDS, privacyText } from '../integrations/hub/sharing';
import { computeAnalytics, MEAL_TIMES, WEEKDAYS } from '../analytics/metrics';
import { buildCoachTips, dataReadiness, CoachTab, CoachTip } from '../analytics/coach';
import {
  computeWeekStreak, computeBestWeekStreak, computeWeeksOnTarget,
  getMondayOfWeek, getCalendarWeekDates, format, addDays,
} from '../utils/dates';

// ── Icons (Heroicons outline, 1.5 stroke) ─────────────────────

function Icon({ d, size = 16, className = '' }: { d: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICON = {
  bulb: 'M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18',
  alert: 'M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z',
  sparkles: 'M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z',
  shield: 'M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z',
  download: 'M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3',
  trash: 'm14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0',
};

// ── Shared pieces ─────────────────────────────────────────────

function SectionHead({ label, description }: { label: string; description: string }) {
  return (
    <div className="mb-3">
      <p className="text-[11px] font-semibold text-brand-muted/75 uppercase tracking-widest">{label}</p>
      <p className="text-xs text-brand-muted/75 mt-0.5">{description}</p>
    </div>
  );
}

function Stat({ value, unit, label, accent = false, wide = false }: {
  value: number | string; unit?: string; label: string; accent?: boolean; wide?: boolean;
}) {
  return (
    <div className={`bg-brand-bg rounded-lg px-4 py-4 ${wide ? 'col-span-2' : ''} ${accent ? 'border border-brand-accent/30' : ''}`}>
      <div className="flex items-baseline gap-1.5 mb-1.5">
        <p className={`text-2xl font-semibold leading-none ${accent ? 'text-brand-accent-text' : 'text-brand-muted'}`}>{value}</p>
        {unit && <p className={`text-xs leading-none ${accent ? 'text-brand-accent-text' : 'text-brand-muted/75'}`}>{unit}</p>}
      </div>
      <p className="text-[11px] text-brand-muted/75 leading-tight">{label}</p>
    </div>
  );
}

function PatternRow({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-brand-muted/10 last:border-0">
      <div className="min-w-0">
        <p className="text-sm text-brand-muted">{label}</p>
        {detail && <p className="text-[11px] text-brand-muted/75 mt-0.5 leading-snug">{detail}</p>}
      </div>
      <p className="text-sm font-semibold text-brand-muted shrink-0">{value}</p>
    </div>
  );
}

const pct = (r: number) => `${Math.round(r * 100)}%`;

// ── Coach card ────────────────────────────────────────────────

function TipCard({ tip, onAction, onDismiss }: {
  tip: CoachTip; onAction?: (tab: CoachTab) => void; onDismiss: () => void;
}) {
  const tone = {
    urgent:   { icon: ICON.alert,    color: 'text-brand-warm-text',   border: 'border-brand-warm/30' },
    improve:  { icon: ICON.bulb,     color: 'text-brand-accent-text', border: 'border-brand-muted/15' },
    positive: { icon: ICON.sparkles, color: 'text-brand-accent-text', border: 'border-brand-accent/30' },
  }[tip.tone];
  return (
    <div className={`bg-brand-bg rounded-lg border ${tone.border} px-4 py-3.5`}>
      <div className="flex gap-3">
        <Icon d={tone.icon} size={18} className={`${tone.color} shrink-0 mt-0.5`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-brand-muted leading-snug">{tip.title}</p>
          <p className="text-xs text-brand-muted/80 mt-1 leading-relaxed">{tip.body}</p>
          <p className="text-[11px] text-brand-muted/75 mt-1.5 leading-snug">{tip.evidence}</p>
          <div className="flex items-center gap-4 mt-2.5">
            {tip.action && onAction && (
              <button onClick={() => onAction(tip.action!.tab)} className="min-h-[44px] -my-3 text-xs font-semibold text-brand-accent-text hover:text-brand-accent-text transition-colors">
                {tip.action.label} →
              </button>
            )}
            <button onClick={onDismiss} className="min-h-[44px] -my-3 text-xs text-brand-muted/75 hover:text-brand-muted transition-colors">
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────

export default function InsightsContent({ onNavigate }: { onNavigate?: (tab: CoachTab) => void }) {
  const mealEatenDates       = useAppStore((s) => s.mealEatenDates);
  const mealsEatenAllTime    = useAppStore((s) => s.mealsEatenAllTime);
  const prepSessionsLogged   = useAppStore((s) => s.prepSessionsLogged);
  const userPrefs            = useAppStore((s) => s.userPrefs);
  const preparedMeals        = useAppStore((s) => s.preparedMeals);
  const scheduledMeals       = useAppStore((s) => s.scheduledMeals);
  const eatenScheduledIds = useAppStore((s) => s.eatenScheduledIds);
  const notificationSettings = useAppStore((s) => s.notificationSettings);
  const events        = useActivityStore((s) => s.events);
  const trackingSince = useActivityStore((s) => s.trackingSince);
  const dismissedTips = useActivityStore((s) => s.dismissedTips);
  const dismissTip    = useActivityStore((s) => s.dismissTip);
  const clearHistory  = useActivityStore((s) => s.clearHistory);

  const [confirmClear, setConfirmClear] = useState(false);
  const [exportNote, setExportNote]     = useState<string | null>(null);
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
  const weekDates      = getCalendarWeekDates();
  const weekEaten      = mealEatenDates.filter((d) => weekDates.includes(d)).length;
  const sl = (n: number) => n === 0 ? '—' : String(n);
  const su = (n: number) => n > 0 ? (n === 1 ? 'wk' : 'wks') : undefined;

  async function handleExport() {
    const payload = JSON.stringify({
      exportedAt: new Date().toISOString(),
      note: EXPORT_NOTE,
      trackingSince: trackingSince ? new Date(trackingSince).toISOString() : null,
      events,
    }, null, 2);
    if (!isNative) {
      const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `freshprep-activity-${format(new Date())}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setExportNote('Downloaded.');
      return;
    }
    try {
      await navigator.clipboard.writeText(payload);
      setExportNote('Copied to your clipboard as JSON.');
    } catch {
      setExportNote('Couldn\'t access the clipboard on this device.');
    }
  }

  const privacy = (
    <PrivacyPanel eventCount={events.length} trackingSince={trackingSince} onExport={handleExport} exportNote={exportNote}
      confirmClear={confirmClear} setConfirmClear={setConfirmClear} onClear={clearHistory} />
  );

  if (isEmpty && events.every((e) => e.k === 'app_open' || e.k === 'feature_used')) {
    return (
      <div className="space-y-7">
        <div className="py-10 text-center">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="text-brand-muted/20 mx-auto mb-4">
            <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" />
          </svg>
          <p className="text-sm font-medium text-brand-muted/80">No data yet</p>
          <p className="text-xs text-brand-muted/75 mt-1.5 leading-relaxed">
            Complete your first prep session. FreshPrep will start learning your rhythm and suggest ways to waste less and stay covered.
          </p>
        </div>
        {privacy}
      </div>
    );
  }

  // Last 10 weeks of meals eaten
  const weeks = Array.from({ length: 10 }, (_, i) => {
    const refDate = format(addDays(new Date(), -(9 - i) * 7));
    const monday = getMondayOfWeek(refDate);
    const count = mealEatenDates.filter(d => getMondayOfWeek(d) === monday).length;
    return { monday, count, isCurrentWeek: i === 9 };
  });
  const maxCount = Math.max(...weeks.map(w => w.count), userPrefs?.mealsPerWeek ?? 5);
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
        <SectionHead label="Coach" description="Suggestions based on how you actually prep and eat." />
        {tips.length > 0 ? (
          <div className="space-y-2">
            {tips.map((tip) => (
              <TipCard key={tip.id} tip={tip} onAction={onNavigate}
                onDismiss={() => dismissTip(tip.id, 14)} />
            ))}
          </div>
        ) : (
          <div className="bg-brand-bg rounded-lg px-4 py-3.5 flex gap-3">
            <Icon d={ICON.bulb} size={18} className="text-brand-muted/75 shrink-0 mt-0.5" />
            {readiness.ready ? (
              <p className="text-xs text-brand-muted/80 leading-relaxed">
                Nothing to fix right now. New suggestions appear here as patterns show up.
              </p>
            ) : (
              <div className="text-xs text-brand-muted/80 leading-relaxed">
                <p>Still learning your rhythm. Suggestions start after a couple of prep sessions and a few meals eaten.</p>
                <p className="text-[11px] text-brand-muted/75 mt-1">
                  {Math.min(readiness.preps, 2)}/2 prep sessions · {Math.min(readiness.eaten, 5)}/5 meals eaten
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* THIS WEEK */}
      <div>
        <SectionHead label="This week" description="Monday to Sunday: your plan compared with what actually happened." />
        <div className="grid grid-cols-3 gap-2">
          <Stat value={`${tw.eaten}/${tw.target}`} label="eaten vs target" accent={tw.eaten >= tw.target} />
          <Stat value={tw.scheduled} label="scheduled" />
          <Stat value={tw.prepped} label="servings prepped" />
        </div>
        <p className="text-xs text-brand-muted/75 mt-2.5 leading-relaxed">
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
        <SectionHead label="Patterns" description="Last 8 weeks. These get sharper the more you use FreshPrep." />
        <div className="bg-brand-bg rounded-lg px-4 py-1">
          <PatternRow
            label="Scheduled meals eaten"
            value={ft.overall.rate !== null ? pct(ft.overall.rate) : '—'}
            detail={ft.overall.planned > 0
              ? `${ft.overall.eaten} of ${ft.overall.planned} past scheduled meals`
              : 'Schedule meals and mark them eaten to see this'}
          />
          {mealTimesShown.length > 1 && (
            <div className="py-2.5 border-b border-brand-muted/10 space-y-1.5">
              {mealTimesShown.map((m) => {
                const r = ft.byMealTime[m];
                return (
                  <div key={m} className="flex items-center gap-3">
                    <p className="text-[11px] text-brand-muted/75 w-16 capitalize">{m}</p>
                    <div className="flex-1 h-1.5 rounded-full bg-brand-muted/10 overflow-hidden">
                      <div className="h-full rounded-full bg-brand-accent/70" style={{ width: `${(r.rate ?? 0) * 100}%` }} />
                    </div>
                    <p className="text-[11px] text-brand-muted/75 w-10 text-right">{r.eaten}/{r.planned}</p>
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
        <SectionHead label="Consistency" description="Weeks with at least one meal eaten from your prep inventory." />
        <div className="grid grid-cols-2 gap-2">
          <Stat value={sl(currentStreak)} unit={su(currentStreak)} label="current streak" accent={atPeak && currentStreak > 0} />
          <Stat value={sl(bestStreak)} unit={su(bestStreak)} label="best streak" />
          <Stat value={activeWeeks} unit={activeWeeks === 1 ? 'wk' : 'wks'} label="active weeks total" wide />
        </div>
        <p className="text-xs text-brand-muted/75 mt-2.5 leading-relaxed">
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

        <div className="grid grid-cols-10 gap-1.5 items-end h-20 mt-3 px-1">
          {weeks.map((week, i) => {
            const heightPct = maxCount > 0 ? (week.count / maxCount) * 100 : 0;
            const atTarget = userPrefs && week.count >= (userPrefs.mealsPerWeek ?? 0);
            const barColor = week.count === 0
              ? 'bg-brand-muted/10'
              : week.isCurrentWeek
              ? 'bg-brand-accent'
              : atTarget
              ? 'bg-brand-accent/70'
              : 'bg-brand-muted/25';
            return (
              <div key={i} className="flex flex-col items-center justify-end gap-1 h-full">
                <div
                  className={`w-full rounded-sm transition-all ${barColor}`}
                  style={{ height: `${Math.max(heightPct, week.count > 0 ? 8 : 4)}%` }}
                  title={`Week of ${week.monday}: ${week.count} meals`}
                />
                {week.count > 0 && <span className="text-[9px] text-brand-muted/75 leading-none">{week.count}</span>}
              </div>
            );
          })}
        </div>
        <p className="text-[10px] text-brand-muted/75 mt-1 text-right">last 10 weeks</p>
      </div>

      <div className="lg:grid lg:grid-cols-2 lg:gap-5 space-y-7 lg:space-y-0">
        <div>
          <SectionHead label="Execution" description="Meals cooked and eaten since you started tracking." />
          <div className="grid grid-cols-2 gap-2">
            <Stat value={prepSessionsLogged} label="prep sessions" />
            <Stat value={weekEaten} label="eaten this week" />
            <Stat value={mealsEatenAllTime} label="total meals eaten from prep" wide />
          </div>
        </div>
        <div>
          <SectionHead
            label="Planning"
            description={userPrefs ? `Weeks where you hit your target of ${target} meal${target !== 1 ? 's' : ''}.` : 'Weeks where you ate 3 or more prepped meals.'}
          />
          <div className="grid grid-cols-2 gap-2">
            <Stat value={weeksOnTarget} label="weeks on target" />
            <Stat value={activeWeeks > 0 ? `${hitRate}%` : '—'} label="hit rate" />
          </div>
          <p className="text-xs text-brand-muted/75 mt-2.5 leading-relaxed">
            {activeWeeks === 0
              ? 'Complete a week with prepped meals to see your planning rate.'
              : hitRate >= 80
              ? `${hitRate}% hit rate. Your planning is working.`
              : hitRate >= 50
              ? `${hitRate}% hit rate across ${activeWeeks} active week${activeWeeks !== 1 ? 's' : ''}. Room to grow.`
              : `${hitRate}% hit rate. A smaller weekly target can help build the habit first.`}
          </p>
        </div>
      </div>

      {privacy}
    </div>
  );
}

// ── Privacy / data panel ──────────────────────────────────────

function PrivacyPanel({ eventCount, trackingSince, onExport, exportNote, confirmClear, setConfirmClear, onClear }: {
  eventCount: number;
  trackingSince: number | null;
  onExport: () => void;
  exportNote: string | null;
  confirmClear: boolean;
  setConfirmClear: (v: boolean) => void;
  onClear: () => void;
}) {
  const since = trackingSince
    ? new Date(trackingSince).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : null;
  const connected = useHubStore((s) => !!s.email);
  const words = privacyText(connected);
  return (
    <div>
      <SectionHead label="Your data" description="How these insights are made." />
      <div className="bg-brand-bg rounded-lg px-4 py-4">
        <div className="flex gap-3">
          <Icon d={ICON.shield} size={18} className="text-brand-accent-text shrink-0 mt-0.5" />
          <div className="text-xs text-brand-muted/80 leading-relaxed space-y-1.5">
            <p className="text-sm font-medium text-brand-muted">{words.title}</p>
            <p>
              FreshPrep records what you do in the app (preps, schedule changes, meals eaten, batches that expire) and
              calculates these insights on your phone or computer. There are no ads and no analytics service.
            </p>
            {hubConfigured && (
              <>
                <p>{words.hub}</p>
                <ul className="list-disc pl-4 space-y-1">
                  {HUB_SENDS.map((line) => <li key={line}>{line}</li>)}
                </ul>
                <p>{HUB_KEEPS}</p>
              </>
            )}
            <p>
              When you tap Search USDA, the food name you typed is sent to the USDA nutrition database.
            </p>
            {Capacitor.isNativePlatform() && (
              <p>If your phone backs up apps to your Google account, FreshPrep's saved data may be in that backup.</p>
            )}
            <p className="text-[11px] text-brand-muted/75">
              {eventCount} activity record{eventCount !== 1 ? 's' : ''}{since ? ` since ${since}` : ''}. Kept for up to 13 months.
              Uninstalling the app or clearing browser data deletes them from this device.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3.5 pl-[30px]">
          <button onClick={onExport} disabled={eventCount === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-muted/20 text-xs font-medium text-brand-muted/80 hover:border-brand-accent/50 hover:text-brand-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
            <Icon d={ICON.download} size={14} /> Export history
          </button>
          {confirmClear ? (
            <>
              <button onClick={() => { onClear(); setConfirmClear(false); }}
                className="px-3 py-1.5 rounded-lg bg-red-500/10 text-xs font-medium text-red-400 hover:bg-red-500/20 transition-colors">
                Clear history
              </button>
              <button onClick={() => setConfirmClear(false)} className="px-2 py-1.5 text-xs text-brand-muted/75 hover:text-brand-muted">
                Cancel
              </button>
            </>
          ) : (
            <button onClick={() => setConfirmClear(true)} disabled={eventCount === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-brand-muted/75 hover:text-red-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
              <Icon d={ICON.trash} size={14} /> Clear history
            </button>
          )}
        </div>
        {confirmClear && (
          <p className="text-[11px] text-brand-muted/75 mt-2 pl-[30px] leading-snug">
            This clears the activity history behind Coach and Patterns. Your recipes, inventory, schedule and streak stay.
          </p>
        )}
        {exportNote && <p className="text-[11px] text-brand-accent-text mt-2 pl-[30px]">{exportNote}</p>}
      </div>
    </div>
  );
}
