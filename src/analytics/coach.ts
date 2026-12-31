// Turns metrics into a short, ranked list of personal tips.
// Every rule has a minimum-data threshold so new users don't get noise,
// and every tip carries the evidence it is based on.

import type { Analytics } from './metrics';
import { WEEKDAYS } from './metrics';
import type { MealTime, NotificationSettings } from '../types';

export type CoachTab = 'plan' | 'prep' | 'schedule' | 'meals' | 'settings';

/** Where a tip's button goes. `page` is the page of Settings with the setting it is about. */
export interface CoachAction { label: string; tab: CoachTab; page?: 'prep' | 'alerts' }

export interface CoachTip {
  id: string;
  priority: number;            // lower shows first
  tone: 'urgent' | 'improve' | 'positive';
  title: string;
  body: string;
  evidence: string;
  action?: CoachAction;
}

const pct = (r: number) => `${Math.round(r * 100)}%`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const mealLabel: Record<MealTime, string> = { breakfast: 'breakfasts', lunch: 'lunches', snack: 'snacks', dinner: 'dinners' };

export function buildCoachTips(a: Analytics, settings: NotificationSettings, isNative: boolean, now: Date): CoachTip[] {
  const tips: CoachTip[] = [];
  const dow = now.getDay();                    // 0 = Sunday
  const tw = a.thisWeek;

  // ── Streak risk ──────────────────────────────────────────────
  if (a.streakThroughLastWeek >= 1 && tw.eaten === 0 && (dow >= 4 || dow === 0) && tw.upcomingScheduled === 0) {
    tips.push({
      id: 'streak-risk', priority: 10, tone: 'urgent',
      title: `Your ${a.streakThroughLastWeek}-week streak ends Sunday`,
      body: tw.available > 0
        ? 'You have food ready. Schedule one meal this week and mark it eaten to keep it going.'
        : 'Nothing is in your inventory. A quick one-recipe prep keeps the streak alive.',
      evidence: 'No prepped meals eaten yet this week.',
      action: tw.available > 0 ? { label: 'Schedule a meal', tab: 'schedule' } : { label: 'Log a prep', tab: 'prep' },
    });
  }

  // ── Food about to expire ─────────────────────────────────────
  if (tw.expiringUnscheduled > 0) {
    tips.push({
      id: 'expiring-unscheduled', priority: 15, tone: 'urgent',
      title: `${plural(tw.expiringUnscheduled, 'serving')} expire${tw.expiringUnscheduled === 1 ? 's' : ''} within a day`,
      body: 'They aren\'t on your schedule. Put them on today or tomorrow, or move them to the freezer before they turn.',
      evidence: 'Based on your current inventory and schedule.',
      action: { label: 'Open schedule', tab: 'schedule' },
    });
  }

  // ── Waste by recipe ──────────────────────────────────────────
  const worst = a.waste.byRecipe[0];
  if (worst && worst.wasted >= 3 && worst.wasted / worst.prepped >= 0.25) {
    tips.push({
      id: `waste-recipe-${worst.recipeName}`, priority: 30, tone: 'improve',
      title: `${worst.recipeName} often goes uneaten`,
      body: `Make a smaller batch next time, or freeze half the day you cook it.`,
      evidence: `${worst.wasted} of ${worst.prepped} servings expired or were thrown out in the last 8 weeks.`,
      action: { label: 'Adjust your plan', tab: 'plan' },
    });
  }

  // ── Freezer ──────────────────────────────────────────────────
  if (a.waste.fridgeWasted >= 3 && !a.waste.everFroze) {
    tips.push({
      id: 'try-freezer', priority: 35, tone: 'improve',
      title: 'Freeze what you won\'t eat by day 3',
      body: 'Fridge meals last 4 days; frozen ones keep for 90. Choose Frozen when you mark a batch as prepped.',
      evidence: `${plural(a.waste.fridgeWasted, 'fridge serving')} went to waste in the last 8 weeks, and you haven't frozen a batch yet.`,
      action: { label: 'Go to Prep', tab: 'prep' },
    });
  }

  // ── Run-out day ──────────────────────────────────────────────
  if (a.runOut) {
    const runOut = WEEKDAYS[a.runOut.day];
    tips.push({
      id: 'run-out-day', priority: 40, tone: 'improve',
      title: `Your meals usually run out by ${runOut}`,
      body: `A small second prep on ${runOut} would carry you through the weekend.`,
      evidence: `In ${plural(a.runOut.weeks, 'week')} where you fell short of your target, the last prepped meal was eaten around ${runOut}.`,
      action: { label: 'Plan a top-up', tab: 'plan' },
    });
  }

  // ── Best prep day ────────────────────────────────────────────
  const pd = a.prepDay;
  if (pd.best && pd.overallUsedRate !== null && pd.sessions >= 4 && pd.best.usedRate - pd.overallUsedRate >= 0.1) {
    const day = WEEKDAYS[pd.best.day];
    tips.push({
      id: `best-prep-day-${pd.best.day}`, priority: 45, tone: 'improve',
      title: `${day} preps work best for you`,
      body: pd.usualDay !== null && pd.usualDay !== pd.best.day
        ? `You usually prep on ${WEEKDAYS[pd.usualDay]}, but more of your ${day} cooking actually gets eaten.`
        : `Food you cook on ${day} gets eaten more than food cooked on other days. Keep it as your main prep day.`,
      evidence: `${pct(pd.best.usedRate)} of servings eaten from ${plural(pd.best.sessions, `${day} session`)} vs ${pct(pd.overallUsedRate)} overall.`,
    });
  }

  // ── Follow-through by meal time ──────────────────────────────
  const ft = a.followThrough.byMealTime;
  const rated = (Object.keys(ft) as MealTime[]).filter((m) => ft[m].planned >= 5);
  if (rated.length >= 2) {
    const low = rated.reduce((x, y) => (ft[x].rate! <= ft[y].rate! ? x : y));
    const high = rated.reduce((x, y) => (ft[x].rate! >= ft[y].rate! ? x : y));
    if (ft[low].rate! < 0.6 && ft[high].rate! - ft[low].rate! >= 0.25) {
      tips.push({
        id: `followthrough-${low}`, priority: 50, tone: 'improve',
        title: `Scheduled ${mealLabel[low]} often get skipped`,
        body: `Schedule fewer ${mealLabel[low]}, or pick recipes that reheat in a few minutes. Prepped ${mealLabel[high]} are working well.`,
        evidence: `You ate ${ft[low].eaten} of ${ft[low].planned} scheduled ${mealLabel[low]} vs ${ft[high].eaten} of ${ft[high].planned} ${mealLabel[high]} (last 8 weeks).`,
        action: { label: 'Review schedule', tab: 'schedule' },
      });
    }
  } else if (a.followThrough.overall.planned >= 8 && a.followThrough.overall.rate! < 0.6) {
    tips.push({
      id: 'followthrough-overall', priority: 50, tone: 'improve',
      title: 'Many scheduled meals go uneaten',
      body: 'Schedule only the meals you\'re sure about. A lighter schedule you keep beats a full one you don\'t.',
      evidence: `${a.followThrough.overall.eaten} of ${a.followThrough.overall.planned} scheduled meals eaten in the last 8 weeks.`,
      action: { label: 'Review schedule', tab: 'schedule' },
    });
  }

  // ── Target vs. actual ────────────────────────────────────────
  const activeWeeks = a.weeks.filter((w) => w.eaten > 0 || w.prepped > 0);
  if (activeWeeks.length >= 3) {
    const avg = activeWeeks.reduce((n, w) => n + w.eaten, 0) / activeWeeks.length;
    const target = tw.target;
    if (avg < target * 0.6) {
      const suggested = Math.max(2, Math.round(avg) + 1);
      tips.push({
        id: `target-down-${target}`, priority: 55, tone: 'improve',
        title: `Try a target of ${suggested} meals a week`,
        body: `Your target is ${target}. Hitting a smaller goal every week builds the habit faster than missing a big one.`,
        evidence: `You averaged ${avg.toFixed(1)} prepped meals a week over your last ${plural(activeWeeks.length, 'active week')}.`,
        action: { label: 'Change target', tab: 'settings', page: 'prep' },
      });
    } else if (activeWeeks.length >= 4 && activeWeeks.every((w) => w.eaten >= target + 2)) {
      tips.push({
        id: `target-up-${target}`, priority: 80, tone: 'positive',
        title: 'You\'re beating your target every week',
        body: `Raise it from ${target} so your coverage and "Covered through" estimates match how you really eat.`,
        evidence: `At least ${target + 2} meals eaten in each of the last ${activeWeeks.length} weeks.`,
        action: { label: 'Change target', tab: 'settings', page: 'prep' },
      });
    }
  }

  // ── Feature adoption ─────────────────────────────────────────
  const ad = a.adoption;
  if (ad.schedulingShare !== null && ad.schedulingShare < 0.3 && a.weeks.reduce((n, w) => n + w.prepped, 0) >= 6) {
    tips.push({
      id: 'use-schedule', priority: 60, tone: 'improve',
      title: 'Put your prepped meals on the schedule',
      body: 'Scheduling is how FreshPrep counts what you eat, keeps your streak and warns you before food expires.',
      evidence: `Only ${pct(ad.schedulingShare)} of the servings you prepped in the last 4 weeks were scheduled.`,
      action: { label: 'Open schedule', tab: 'schedule' },
    });
  }
  if (a.waste.wasted > 0 && (!settings.enabled || !settings.expiryEnabled)) {
    tips.push({
      id: 'expiry-alerts', priority: 65, tone: 'improve',
      title: 'Turn on expiry alerts',
      body: 'A heads-up a day or two before food expires gives you time to eat or freeze it.',
      evidence: `${plural(a.waste.wasted, 'serving')} expired or were thrown out recently, and expiry alerts are off.`,
      action: { label: 'Alert settings', tab: 'settings', page: 'alerts' },
    });
  }
  if (ad.trackedPreps >= 3 && ad.plannedShare !== null && ad.plannedShare < 0.3 && !ad.usedShoppingList) {
    tips.push({
      id: 'use-plan', priority: 70, tone: 'improve',
      title: 'Plan before you shop',
      body: 'Picking recipes in Plan builds a shopping list and queues the prep, so cooking day starts with everything ready.',
      evidence: `${pct(1 - ad.plannedShare)} of your preps were logged without a plan.`,
      action: { label: 'Open Plan', tab: 'plan' },
    });
  }
  if (isNative && !ad.usedWidget && a.eatenTracked >= 5) {
    tips.push({
      id: 'try-widget', priority: 75, tone: 'improve',
      title: 'Add the home-screen widget',
      body: 'See today\'s meals and mark them eaten without opening the app. Long-press your home screen, then Widgets, then FreshPrep.',
      evidence: `You've marked ${a.eatenTracked} meals eaten, all from inside the app.`,
    });
  }

  // ── Positive reinforcement ───────────────────────────────────
  if (a.waste.prepped >= 8 && a.waste.rate === 0) {
    tips.push({
      id: 'zero-waste', priority: 85, tone: 'positive',
      title: 'Nothing wasted in 8 weeks',
      body: 'Every serving you prepped got eaten. Your batch sizes fit how you eat.',
      evidence: `${a.waste.prepped} servings prepped, 0 expired or thrown out.`,
    });
  }

  return tips.sort((x, y) => x.priority - y.priority);
}

// Progress toward having enough data for most patterns.
export function dataReadiness(a: Analytics) {
  const preps = a.prepDay.sessions;
  const eaten = a.eatenTracked;
  return { preps, eaten, ready: preps >= 2 && eaten >= 5 };
}
