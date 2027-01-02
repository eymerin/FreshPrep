// Pure functions that turn the activity log + current app state into metrics.
// No React, no storage: easy to reason about and to test in isolation.

import { countMeals, coverage, expiresOn, readyBatches, unscheduledServings } from '../utils/servings';
import type { ActivityEvent } from './activity';
import type { MealTime, PreparedMeal, ScheduledMeal, UserPrefs, NotificationSettings, StorageType } from '../types';
import { SHELF_LIFE_DAYS } from '../data/seed';
import {
  addDays, format, parseISO, getMondayOfWeek, getCalendarWeekDates, differenceInDays,
} from '../utils/dates';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MEAL_TIMES: MealTime[] = ['breakfast', 'lunch', 'snack', 'dinner'];

export interface Snapshot {
  events: ActivityEvent[];
  preparedMeals: PreparedMeal[];
  scheduledMeals: ScheduledMeal[];
  eatenScheduledIds: string[];
  mealEatenDates: string[];
  userPrefs: UserPrefs | null;
  notificationSettings: NotificationSettings;
  isNative: boolean;
  now: Date;
}

const dayOf = (t: number) => format(new Date(t));
const weekdayOf = (date: string) => parseISO(date).getDay();

// ── Scheduled slots: planned vs. actual ─────────────────────────────────────

export interface SlotRecord { date: string; mealTime: MealTime; batchId?: string; eaten: boolean }

export function buildSlotHistory(events: ActivityEvent[]): SlotRecord[] {
  const slots = new Map<string, SlotRecord & { scheduled: boolean }>();
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (e.k === 'meal_scheduled') {
      const key = `${e.date}|${e.mealTime}`;
      const cur = slots.get(key);
      slots.set(key, { date: e.date, mealTime: e.mealTime, batchId: e.batchId, scheduled: true, eaten: cur?.eaten ?? false });
    } else if (e.k === 'meal_unscheduled') {
      const cur = slots.get(`${e.date}|${e.mealTime}`);
      if (cur && !cur.eaten && cur.batchId === e.batchId) cur.scheduled = false;
    } else if (e.k === 'meal_eaten' && e.date && e.mealTime) {
      const key = `${e.date}|${e.mealTime}`;
      const cur = slots.get(key);
      slots.set(key, { date: e.date, mealTime: e.mealTime, batchId: e.batchId ?? cur?.batchId, scheduled: true, eaten: true });
    }
  }
  return [...slots.values()].filter((s) => s.scheduled);
}

export interface FollowThrough {
  overall: { eaten: number; planned: number; rate: number | null };
  byMealTime: Record<MealTime, { eaten: number; planned: number; rate: number | null }>;
  missedLast14: number;
}

export function computeFollowThrough(slots: SlotRecord[], now: Date, windowDays = 56): FollowThrough {
  const today = format(now);
  const from = format(addDays(now, -windowDays));
  const from14 = format(addDays(now, -14));
  const past = slots.filter((s) => s.date < today && s.date >= from);
  const rate = (e: number, p: number) => (p > 0 ? e / p : null);
  const byMealTime = Object.fromEntries(MEAL_TIMES.map((mt) => {
    const list = past.filter((s) => s.mealTime === mt);
    const eaten = list.filter((s) => s.eaten).length;
    return [mt, { eaten, planned: list.length, rate: rate(eaten, list.length) }];
  })) as FollowThrough['byMealTime'];
  const eaten = past.filter((s) => s.eaten).length;
  return {
    overall: { eaten, planned: past.length, rate: rate(eaten, past.length) },
    byMealTime,
    missedLast14: past.filter((s) => !s.eaten && s.date >= from14).length,
  };
}

// ── Batches: how prepped food was used ──────────────────────────────────────

export interface BatchRecord {
  batchId: string;
  recipeId: string;
  recipeName: string;
  servings: number;
  storage: StorageType;
  prepDate: string;
  planned: boolean;
  backfill: boolean;
  wasted: number;         // servings tossed or expired
  settled: boolean;       // outcome is known (closed, expired or past fridge life)
}

export function buildBatches(events: ActivityEvent[], now: Date): BatchRecord[] {
  const map = new Map<string, BatchRecord>();
  for (const e of events) {
    if (e.k === 'prep_logged') {
      map.set(e.batchId, {
        batchId: e.batchId, recipeId: e.recipeId, recipeName: e.recipeName, servings: e.servings,
        storage: e.storage, prepDate: dayOf(e.t), planned: e.planned, backfill: !!e.backfill,
        wasted: 0, settled: false,
      });
    }
  }
  for (const e of events) {
    const b = e.k === 'batch_frozen' ? map.get(e.batchId) : undefined;
    if (e.k !== 'batch_frozen' || !b) continue;
    if (!e.newBatchId) { b.storage = 'frozen'; continue; }
    // Part of it: the same food, now counted as two batches.
    b.servings -= e.servings;
    map.set(e.newBatchId, { ...b, batchId: e.newBatchId, servings: e.servings, storage: 'frozen' });
  }
  for (const e of events) {
    if (e.k === 'batch_expired') {
      const b = map.get(e.batchId);
      if (b && !b.settled) { b.wasted = e.servingsLeft; b.settled = true; }
    }
  }
  // A close overrides an earlier expiry record (the user may say they ate it).
  for (const e of events) {
    if (e.k === 'batch_closed') {
      const b = map.get(e.batchId);
      if (!b) continue;
      b.wasted = e.outcome === 'tossed' || e.outcome === 'expired' ? e.servingsLeft : 0;
      b.settled = true;
    }
  }
  for (const b of map.values()) {
    if (!b.settled && differenceInDays(now, parseISO(b.prepDate)) > SHELF_LIFE_DAYS[b.storage]) b.settled = true;
  }
  return [...map.values()].sort((a, b) => a.prepDate.localeCompare(b.prepDate));
}

export interface WasteSummary {
  prepped: number;
  wasted: number;
  rate: number | null;
  byRecipe: { recipeName: string; wasted: number; prepped: number }[];
  fridgeWasted: number;
  everFroze: boolean;
}

export function computeWaste(batches: BatchRecord[], now: Date, windowDays = 56): WasteSummary {
  const from = format(addDays(now, -windowDays));
  const settled = batches.filter((b) => b.settled && b.prepDate >= from);
  const prepped = settled.reduce((n, b) => n + b.servings, 0);
  const wasted = settled.reduce((n, b) => n + b.wasted, 0);
  const rec = new Map<string, { recipeName: string; wasted: number; prepped: number }>();
  for (const b of settled) {
    const r = rec.get(b.recipeId) ?? { recipeName: b.recipeName, wasted: 0, prepped: 0 };
    r.wasted += b.wasted; r.prepped += b.servings;
    rec.set(b.recipeId, r);
  }
  return {
    prepped, wasted,
    rate: prepped > 0 ? wasted / prepped : null,
    byRecipe: [...rec.values()].filter((r) => r.wasted > 0).sort((a, b) => b.wasted - a.wasted),
    fridgeWasted: settled.filter((b) => b.storage === 'refrigerated').reduce((n, b) => n + b.wasted, 0),
    everFroze: batches.some((b) => b.storage === 'frozen'),
  };
}

// ── Prep day ────────────────────────────────────────────────────────────────

export interface PrepDayInsight {
  usualDay: number | null;        // most common prep weekday
  usualCount: number;
  sessions: number;
  best: { day: number; usedRate: number; sessions: number } | null;
  overallUsedRate: number | null;
}

export function computePrepDay(batches: BatchRecord[]): PrepDayInsight {
  // A session = all batches prepped on the same date.
  const sessions = new Map<string, { servings: number; wasted: number; settled: boolean }>();
  for (const b of batches) {
    const s = sessions.get(b.prepDate) ?? { servings: 0, wasted: 0, settled: true };
    s.servings += b.servings; s.wasted += b.wasted; s.settled = s.settled && b.settled;
    sessions.set(b.prepDate, s);
  }
  const counts = new Array(7).fill(0);
  for (const d of sessions.keys()) counts[weekdayOf(d)]++;
  const usualCount = Math.max(...counts);
  const usualDay = usualCount > 0 ? counts.indexOf(usualCount) : null;

  const byDay = new Map<number, { servings: number; wasted: number; n: number }>();
  let totS = 0, totW = 0;
  for (const [d, s] of sessions) {
    if (!s.settled || s.servings === 0) continue;
    const w = byDay.get(weekdayOf(d)) ?? { servings: 0, wasted: 0, n: 0 };
    w.servings += s.servings; w.wasted += s.wasted; w.n++;
    byDay.set(weekdayOf(d), w);
    totS += s.servings; totW += s.wasted;
  }
  // "Best" needs at least two weekdays with enough sessions to compare.
  let best: PrepDayInsight['best'] = null;
  const comparable = [...byDay.values()].filter((w) => w.n >= 2).length >= 2;
  for (const [day, w] of comparable ? byDay : new Map<number, { servings: number; wasted: number; n: number }>()) {
    if (w.n < 2) continue;
    const usedRate = 1 - w.wasted / w.servings;
    if (!best || usedRate > best.usedRate) best = { day, usedRate, sessions: w.n };
  }
  return {
    usualDay, usualCount, sessions: sessions.size, best,
    overallUsedRate: totS > 0 ? 1 - totW / totS : null,
  };
}

// ── Weekly rhythm ───────────────────────────────────────────────────────────

export interface WeekRow { monday: string; eaten: number; prepped: number; planned: number; scheduled: number }

export function buildWeeks(snap: Snapshot, slots: SlotRecord[], count: number): WeekRow[] {
  const thisMonday = getMondayOfWeek(format(snap.now));
  const rows: WeekRow[] = [];
  for (let i = count; i >= 1; i--) {
    const monday = format(addDays(parseISO(thisMonday), -7 * i));
    rows.push({ monday, eaten: 0, prepped: 0, planned: 0, scheduled: 0 });
  }
  const idx = new Map(rows.map((r, i) => [r.monday, i]));
  for (const d of snap.mealEatenDates) {
    const i = idx.get(getMondayOfWeek(d)); if (i !== undefined) rows[i].eaten++;
  }
  for (const e of snap.events) {
    const i = idx.get(getMondayOfWeek(dayOf(e.t)));
    if (i === undefined) continue;
    if (e.k === 'prep_logged') rows[i].prepped += e.servings;
    if (e.k === 'plan_queued') rows[i].planned += e.servings;
  }
  for (const s of slots) {
    const i = idx.get(getMondayOfWeek(s.date)); if (i !== undefined) rows[i].scheduled++;
  }
  return rows;
}

// Weekday on which prepped meals typically run out, in weeks that fell short of target.
export function computeRunOutDay(snap: Snapshot, target: number): { day: number; weeks: number } | null {
  const thisMonday = getMondayOfWeek(format(snap.now));
  const lastEat: number[] = [];
  for (let i = 1; i <= 8; i++) {
    const monday = format(addDays(parseISO(thisMonday), -7 * i));
    const days = snap.mealEatenDates.filter((d) => getMondayOfWeek(d) === monday);
    if (days.length === 0 || days.length >= target) continue;
    const last = days.sort()[days.length - 1];
    lastEat.push((weekdayOf(last) + 6) % 7);  // 0 = Monday
  }
  if (lastEat.length < 3) return null;
  const sorted = [...lastEat].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (median >= 5) return null;              // lasting into the weekend is fine
  return { day: (median + 1) % 7, weeks: lastEat.length };
}

// ── This week ───────────────────────────────────────────────────────────────

export interface ThisWeek {
  eaten: number;
  target: number;
  scheduled: number;
  upcomingScheduled: number;
  prepped: number;
  available: number;            // meals (servings) that haven't expired
  coverageDay: string | null;   // "Thursday", or null when set for the week / nothing left
  setForWeek: boolean;
  expiringUnscheduled: number;  // servings expiring within a day that have no slot
}

export function computeThisWeek(snap: Snapshot): ThisWeek {
  const week = getCalendarWeekDates(snap.now);
  const today = format(snap.now);
  const target = snap.userPrefs?.mealsPerWeek ?? 3;
  const weekSlots = snap.scheduledMeals.filter((s) => week.includes(s.date));
  // Expired food isn't food you can count on this week.
  const available = readyBatches(snap.preparedMeals, snap.now);
  const covered = coverage(available, target, snap.now);
  const tomorrow = format(addDays(snap.now, 1));
  const upcoming = snap.scheduledMeals.filter((s) => s.date >= today);
  const expiringUnscheduled = available.reduce(
    (n, m) => (expiresOn(m) === tomorrow ? n + unscheduledServings(m, upcoming, snap.eatenScheduledIds) : n), 0);
  return {
    eaten: snap.mealEatenDates.filter((d) => week.includes(d)).length,
    target,
    scheduled: weekSlots.length,
    upcomingScheduled: weekSlots.filter((s) => s.date >= today).length,
    prepped: snap.events
      .filter((e) => e.k === 'prep_logged' && week.includes(dayOf(e.t)))
      .reduce((n, e) => n + (e.k === 'prep_logged' ? e.servings : 0), 0),
    available: countMeals(available),
    setForWeek: covered.setForWeek,
    coverageDay: covered.through,
    expiringUnscheduled,
  };
}

// ── Streak risk ─────────────────────────────────────────────────────────────

// Streak of consecutive weeks with ≥1 meal eaten, ending last week.
export function streakThroughLastWeek(mealEatenDates: string[], now: Date): number {
  const weeks = new Set(mealEatenDates.map(getMondayOfWeek));
  let monday = format(addDays(parseISO(getMondayOfWeek(format(now))), -7));
  let n = 0;
  while (weeks.has(monday)) { n++; monday = format(addDays(parseISO(monday), -7)); }
  return n;
}

// ── Feature adoption ────────────────────────────────────────────────────────

export interface Adoption {
  usedShoppingList: boolean;
  usedWidget: boolean;
  plannedShare: number | null;   // share of tracked preps that came through Plan
  trackedPreps: number;
  schedulingShare: number | null; // scheduled slots / prepped servings, last 4 weeks
  activeDays14: number;
}

export function computeAdoption(snap: Snapshot, slots: SlotRecord[]): Adoption {
  const live = snap.events.filter((e) => !e.backfill);
  const preps = live.filter((e) => e.k === 'prep_logged');
  const planned = preps.filter((e) => e.k === 'prep_logged' && e.planned).length;
  const from28 = format(addDays(snap.now, -28));
  const prepped28 = snap.events
    .filter((e) => e.k === 'prep_logged' && dayOf(e.t) >= from28)
    .reduce((n, e) => n + (e.k === 'prep_logged' ? e.servings : 0), 0);
  const slots28 = slots.filter((s) => s.date >= from28).length;
  const from14 = format(addDays(snap.now, -14));
  return {
    usedShoppingList: snap.events.some((e) => e.k === 'feature_used' && e.feature === 'shopping_list'),
    usedWidget: snap.events.some((e) => (e.k === 'feature_used' && e.feature === 'widget') || (e.k === 'meal_eaten' && e.source === 'widget')),
    plannedShare: preps.length > 0 ? planned / preps.length : null,
    trackedPreps: preps.length,
    schedulingShare: prepped28 > 0 ? slots28 / prepped28 : null,
    activeDays14: new Set(snap.events.filter((e) => e.k === 'app_open' && dayOf(e.t) >= from14).map((e) => dayOf(e.t))).size,
  };
}

// ── Everything together ─────────────────────────────────────────────────────

export interface Analytics {
  thisWeek: ThisWeek;
  followThrough: FollowThrough;
  waste: WasteSummary;
  prepDay: PrepDayInsight;
  weeks: WeekRow[];          // last 4 complete weeks
  runOut: { day: number; weeks: number } | null;
  streakThroughLastWeek: number;
  adoption: Adoption;
  eatenTracked: number;
}

export function computeAnalytics(snap: Snapshot): Analytics {
  const slots = buildSlotHistory(snap.events);
  const batches = buildBatches(snap.events, snap.now);
  const target = snap.userPrefs?.mealsPerWeek ?? 3;
  return {
    thisWeek: computeThisWeek(snap),
    followThrough: computeFollowThrough(slots, snap.now),
    waste: computeWaste(batches, snap.now),
    prepDay: computePrepDay(batches),
    weeks: buildWeeks(snap, slots, 4),
    runOut: computeRunOutDay(snap, target),
    streakThroughLastWeek: streakThroughLastWeek(snap.mealEatenDates, snap.now),
    adoption: computeAdoption(snap, slots),
    eatenTracked: snap.events.filter((e) => e.k === 'meal_eaten').length,
  };
}
