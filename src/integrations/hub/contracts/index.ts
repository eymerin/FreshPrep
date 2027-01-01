// Vendored from hub-contracts v1.2.0 (C:\dev\hub\packages\contracts\src\index.ts).
// Do not edit here. Change the source, then run: node C:\dev\hub\scripts\vendor.mjs
// hub-contracts: the shared language between the Hub and every connected app.
//
// One file, no dependencies, and only "erasable" TypeScript (no enums or namespaces), so the
// same source runs in Vite apps, Expo, plain Node tests, and (types stripped) plain JavaScript.
// Apps don't import this package directly: scripts/vendor.mjs copies it into each app.
//
// Versioning: adding an optional field is a patch or minor bump. Renaming or removing a
// field, or changing what one means, needs SCHEMA_VERSION 2.

export const CONTRACTS_VERSION = '1.2.0';
export const SCHEMA_VERSION = 1;

export type AppId = 'brobot' | 'skilltrainer' | 'freshprep' | 'recipe-swipe' | 'hub';
export const APP_IDS: readonly AppId[] = ['brobot', 'skilltrainer', 'freshprep', 'recipe-swipe', 'hub'];

// ── Event payloads ───────────────────────────────────────────────────────────

export type Macros = { kcal: number; protein: number; carbs: number; fat: number };

// Brobot
export type WorkoutStatus = 'done' | 'excused' | 'skipped';
export type ReasonCategory = 'time' | 'tired' | 'sick' | 'injured' | 'motivation' | 'schedule' | 'other';
export type EncouragementStage = 'on_a_roll' | 'slipping' | 'rut' | 'comeback';
export type WorkoutDayResolved = {
  date: string;
  /** 'due' when a Done was taken back: the workout is still to do. The latest status counts. */
  status: WorkoutStatus | 'due';
  minutesPlanned: number | null;
  tier?: string | null;
  place?: 'home' | 'gym' | null;
  routineId?: string | null;
  routineName?: string | null;
  drops?: number;
  followups?: number;
  replied?: boolean;
  reasonCategory?: ReasonCategory;
  stage?: EncouragementStage;
  winsTotal?: number;
};
export type MoodRecorded = { date: string; mood: number; energy: number; confidence: 'low' | 'medium' | 'high' };
/** `times` is when it goes off, by weekday: { "1": "06:40" } (since 1.2). */
export type ReminderDefined = { reminderId: string; name: string; days: number[]; times?: Record<string, string> };
export type ReminderRemoved = { reminderId: string };
export type ReminderOutcome = { reminderId: string; date: string; doneAt?: string };

// SkillTrainer
export type PracticeSessionCompleted = {
  sessionId: string;
  routineId: string;
  routineName: string;
  subjects: string[];
  startedAt: string;
  completedAt: string;
  durationSeconds: number;
  entries: { complete: number; partial: number; rescheduled: number; other: number };
};
export type PracticeRankChanged = { subject: string; from: string; to: string };
export type PracticeMilestoneUnlocked = { milestoneId: string; name: string };

// FreshPrep
export type PrepCompleted = {
  prepEventId: string;
  recipeId: string;
  recipeName: string;
  servings: number;
  storage: 'refrigerated' | 'frozen';
  prepDate: string;
};
export type MealEaten = {
  preparedMealId?: string;
  recipeId?: string;
  recipeName?: string;
  mealTime?: 'breakfast' | 'lunch' | 'snack' | 'dinner';
  scheduledFor?: string;
  nutrientsPerServing?: Macros;
};
/**
 * What's on one day's plan, eaten or not (since 1.2). The newest one for a date replaces the
 * earlier ones, so an emptied day is sent as an empty list.
 */
export type MealsPlanned = {
  date: string;
  meals: { name: string; mealTime: 'breakfast' | 'lunch' | 'snack' | 'dinner'; /** One serving, when FreshPrep knows it. */ kcal?: number; protein?: number; carbs?: number; fat?: number; eaten: boolean }[];
};
export type MealExpired = { preparedMealId: string; recipeId: string; recipeName: string; servingsLost: number };
export type RecipeImported = { recipeId: string; origin: RecipeOrigin };

// Recipe Swipe
export type RecipeSaved = { recipeId: string; name: string };

// Goals each app already holds; the Hub mirrors them and never edits them.
export type GoalSynced =
  | {
      app: 'brobot';
      workoutDays: number[];
      /** When he checks in, by weekday: { "1": "16:45" } (since 1.2). */
      checkinTimes?: Record<string, string>;
      /** The routine up next, whatever day that turns out to be (since 1.2). */
      nextWorkout?: { name: string; minutes: number } | null;
    }
  | { app: 'skilltrainer'; routines: { name: string; scheduledDays: number[] }[] }
  | {
      app: 'freshprep';
      mealsPerWeek: number;
      nutritionGoals: { calories: number | null; protein: number | null; carbs: number | null; fat: number | null };
    };

// Hub-native
export type WeightLogged = { kg: number; source: 'manual' | 'health_connect' };
export type HabitChecked = { habitId: string; date: string; done: boolean };

/** Every event type and its payload. The Hub rejects types that aren't listed here. */
export type EventMap = {
  'workout.day_resolved': WorkoutDayResolved;
  'mood.recorded': MoodRecorded;
  'reminder.defined': ReminderDefined;
  'reminder.removed': ReminderRemoved;
  'reminder.completed': ReminderOutcome;
  'reminder.missed': ReminderOutcome;
  'practice.session_completed': PracticeSessionCompleted;
  'practice.rank_changed': PracticeRankChanged;
  'practice.milestone_unlocked': PracticeMilestoneUnlocked;
  'prep.completed': PrepCompleted;
  'meal.eaten': MealEaten;
  'meals.planned': MealsPlanned;
  'meal.expired': MealExpired;
  'recipe.imported': RecipeImported;
  'recipe.saved': RecipeSaved;
  'goal.synced': GoalSynced;
  'weight.logged': WeightLogged;
  'habit.checked': HabitChecked;
};
export type EventType = keyof EventMap;

// Required payload keys per type, for runtime checks in apps that can't use the types.
const REQUIRED: { [K in EventType]: string[] } = {
  'workout.day_resolved': ['date', 'status'],
  'mood.recorded': ['date', 'mood', 'energy', 'confidence'],
  'reminder.defined': ['reminderId', 'name', 'days'],
  'reminder.removed': ['reminderId'],
  'reminder.completed': ['reminderId', 'date'],
  'reminder.missed': ['reminderId', 'date'],
  'practice.session_completed': ['sessionId', 'routineId', 'routineName', 'startedAt', 'completedAt', 'durationSeconds', 'entries'],
  'practice.rank_changed': ['subject', 'from', 'to'],
  'practice.milestone_unlocked': ['milestoneId', 'name'],
  'prep.completed': ['prepEventId', 'recipeId', 'recipeName', 'servings', 'storage', 'prepDate'],
  'meal.eaten': [],
  'meals.planned': ['date', 'meals'],
  'meal.expired': ['preparedMealId', 'recipeId', 'recipeName', 'servingsLost'],
  'recipe.imported': ['recipeId', 'origin'],
  'recipe.saved': ['recipeId', 'name'],
  'goal.synced': ['app'],
  'weight.logged': ['kg', 'source'],
  'habit.checked': ['habitId', 'date', 'done'],
};

// ── Event envelope ───────────────────────────────────────────────────────────

export type HubEvent<K extends EventType = EventType> = {
  /** Deterministic: the same source record always produces the same id (see eventId). */
  id: string;
  app: AppId;
  type: K;
  schemaVersion: number;
  /** ISO timestamp of when it happened. */
  occurredAt: string;
  /** The user's own calendar day (YYYY-MM-DD) when it happened, not UTC's. */
  localDate: string;
  /** Minutes east of UTC at that moment (UTC-5 is -300). */
  tzOffsetMin: number;
  payload: EventMap[K];
};
export type AnyHubEvent = { [K in EventType]: HubEvent<K> }[EventType];

/** Local calendar day, YYYY-MM-DD. */
export function localDate(at: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}`;
}

export function tzOffsetMin(at: Date): number {
  return -at.getTimezoneOffset();
}

/**
 * Builds an event. `sourceKey` identifies the record it came from inside the app (a session id,
 * a date, an activity-log entry); together with the app and type it fixes the event id, so
 * sending the same history twice can never create duplicates.
 */
export function makeEvent<K extends EventType>(
  app: AppId,
  type: K,
  sourceKey: string,
  occurredAt: Date | number | string,
  payload: EventMap[K],
): HubEvent<K> {
  const at = occurredAt instanceof Date ? occurredAt : new Date(occurredAt);
  if (Number.isNaN(at.getTime())) throw new Error(`Invalid occurredAt for ${type} ${sourceKey}`);
  return {
    id: eventId(app, type, sourceKey),
    app,
    type,
    schemaVersion: SCHEMA_VERSION,
    occurredAt: at.toISOString(),
    localDate: localDate(at),
    tzOffsetMin: tzOffsetMin(at),
    payload,
  };
}

/** Problems with an event, or an empty list when it is valid. */
export function validateEvent(e: unknown): string[] {
  const errors: string[] = [];
  if (!e || typeof e !== 'object') return ['event is not an object'];
  const ev = e as Record<string, unknown>;
  if (typeof ev.id !== 'string' || !UUID_RE.test(ev.id)) errors.push('id must be a UUID');
  if (!APP_IDS.includes(ev.app as AppId)) errors.push(`unknown app "${String(ev.app)}"`);
  if (typeof ev.type !== 'string' || !(ev.type in REQUIRED)) errors.push(`unknown type "${String(ev.type)}"`);
  if (ev.schemaVersion !== SCHEMA_VERSION) errors.push(`schemaVersion must be ${SCHEMA_VERSION}`);
  if (typeof ev.occurredAt !== 'string' || Number.isNaN(Date.parse(ev.occurredAt))) errors.push('occurredAt must be an ISO timestamp');
  if (typeof ev.localDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ev.localDate)) errors.push('localDate must be YYYY-MM-DD');
  if (typeof ev.tzOffsetMin !== 'number' || Math.abs(ev.tzOffsetMin) > 14 * 60) errors.push('tzOffsetMin out of range');
  if (!ev.payload || typeof ev.payload !== 'object') errors.push('payload must be an object');
  else if (typeof ev.type === 'string' && ev.type in REQUIRED) {
    for (const key of REQUIRED[ev.type as EventType]) {
      const v = (ev.payload as Record<string, unknown>)[key];
      if (v === undefined || v === null) errors.push(`payload.${key} is required`);
    }
  }
  return errors;
}

// ── Deterministic ids (UUID v5) ──────────────────────────────────────────────

/** Fixed namespace for every Hub event id. Never change it: ids would stop matching. */
export const HUB_NAMESPACE = '3f1c2a6e-8a4b-5d2e-9c7f-1b6d4e8a2c90';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function eventId(app: AppId, type: string, sourceKey: string): string {
  return uuidV5(`${app}:${type}:${sourceKey}`, HUB_NAMESPACE);
}

/** RFC 4122 version 5 UUID: SHA-1 of namespace + name. Synchronous and runs everywhere. */
export function uuidV5(name: string, namespace: string): string {
  if (!UUID_RE.test(namespace)) throw new Error(`Invalid namespace UUID: ${namespace}`);
  const ns = namespace.replace(/-/g, '');
  const nsBytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) nsBytes[i] = parseInt(ns.slice(i * 2, i * 2 + 2), 16);
  const nameBytes = new TextEncoder().encode(name);
  const input = new Uint8Array(16 + nameBytes.length);
  input.set(nsBytes);
  input.set(nameBytes, 16);
  const h = sha1(input).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const hex = Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Plain SHA-1 (used only for UUID v5 above; not for security). */
export function sha1(data: Uint8Array): Uint8Array {
  const ml = data.length * 8;
  const withPad = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  withPad.set(data);
  withPad[data.length] = 0x80;
  const view = new DataView(withPad.buffer);
  view.setUint32(withPad.length - 8, Math.floor(ml / 2 ** 32));
  view.setUint32(withPad.length - 4, ml >>> 0);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  for (let off = 0; off < withPad.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 80; i++) {
      const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
      w[i] = (x << 1) | (x >>> 31);
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      const [f, k] =
        i < 20 ? [(b & c) | (~b & d), 0x5a827999]
        : i < 40 ? [b ^ c ^ d, 0x6ed9eba1]
        : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc]
        : [b ^ c ^ d, 0xca62c1d6];
      const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  const out = new Uint8Array(20);
  const ov = new DataView(out.buffer);
  [h0, h1, h2, h3, h4].forEach((v, i) => ov.setUint32(i * 4, v));
  return out;
}

// ── Outbox ───────────────────────────────────────────────────────────────────

/** Anything shaped like localStorage. */
export type KeyValueStore = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export type Outbox = {
  /** Adds events not already queued or already acknowledged. Returns how many were new. */
  enqueue(events: AnyHubEvent[]): number;
  /** Oldest first, at most `limit`. */
  pending(limit?: number): AnyHubEvent[];
  /** Removes delivered events and remembers their ids, so they're never queued again. */
  ack(ids: string[]): void;
  size(): number;
  /** Whether this event was ever queued. */
  has(id: string): boolean;
};

/** Told about every change to the queue, so a copy can be kept somewhere else (phoneCopy in client.ts). */
export type OutboxCopy = { added(events: AnyHubEvent[]): void; sent(ids: string[]): void };

type OutboxState = { queue: AnyHubEvent[]; sent: string[] };

/**
 * A durable queue of events waiting for the Hub. Survives restarts, ignores duplicates, and
 * keeps the ids of the last `rememberSent` delivered events so a re-run backfill is a no-op.
 * Nothing here talks to the network; a Hub client drains it with pending() and ack().
 */
export function createOutbox(store: KeyValueStore, key: string, opts: { rememberSent?: number; copy?: OutboxCopy } = {}): Outbox {
  const rememberSent = opts.rememberSent ?? 50_000;
  const read = (): OutboxState => {
    try {
      const raw = store.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as Partial<OutboxState>) : {};
      return { queue: parsed.queue ?? [], sent: parsed.sent ?? [] };
    } catch {
      return { queue: [], sent: [] };
    }
  };
  const write = (s: OutboxState) => store.setItem(key, JSON.stringify(s));

  return {
    enqueue(events) {
      const s = read();
      const known = new Set([...s.sent, ...s.queue.map((e) => e.id)]);
      const added: AnyHubEvent[] = [];
      for (const e of events) {
        if (known.has(e.id)) continue;
        known.add(e.id);
        added.push(e);
      }
      if (added.length) {
        s.queue = [...s.queue, ...added].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
        write(s);
        opts.copy?.added(added);
      }
      return added.length;
    },
    pending(limit = 100) {
      return read().queue.slice(0, limit);
    },
    ack(ids) {
      if (!ids.length) return;
      const s = read();
      const done = new Set(ids);
      s.queue = s.queue.filter((e) => !done.has(e.id));
      s.sent = [...s.sent, ...ids].slice(-rememberSent);
      write(s);
      opts.copy?.sent(ids);
    },
    size() {
      return read().queue.length;
    },
    has(id) {
      const s = read();
      return s.sent.includes(id) || s.queue.some((e) => e.id === id);
    },
  };
}

// ── Revisions ────────────────────────────────────────────────────────────────

/**
 * Tells one state of a record from the next, for events that say how something stands now (a
 * plan, a schedule). Putting the content in the event id isn't enough: moving a reminder from 8
 * to 9 and back to 8 would make the first id again, and the outbox would drop it. The same
 * content gives the same key; a change, even back to an old value, gives a new one. `at` is when it
 * changed, for one made on a widget before the app heard of it: HubTaps.java makes the same key.
 */
export function createRevisions(store: KeyValueStore, key: string): (record: string, content: unknown, at?: number) => string {
  return (record, content, at = Date.now()) => {
    let all: Record<string, { n: number; content: string }> = {};
    try {
      all = JSON.parse(store.getItem(key) ?? '{}') ?? {};
    } catch {
      // Unreadable: start over. The time below keeps new keys apart from old ones.
    }
    const text = JSON.stringify(content);
    const last = all[record];
    if (last?.content === text) return `${record}#${last.n}`;
    const n = Math.max(at, (last?.n ?? 0) + 1);
    all[record] = { n, content: text };
    store.setItem(key, JSON.stringify(all));
    return `${record}#${n}`;
  };
}

// ── Recipe handoff (Recipe Swipe → FreshPrep) ────────────────────────────────

export type RecipeOrigin = { app: string; id: string; url?: string };

export type ShoppingCategory =
  | 'Produce' | 'Proteins' | 'Grains & Carbs' | 'Dairy' | 'Canned & Dry Goods' | 'Condiments & Spices' | 'Frozen' | 'Other';
export const SHOPPING_CATEGORIES: readonly ShoppingCategory[] = [
  'Produce', 'Proteins', 'Grains & Carbs', 'Dairy', 'Canned & Dry Goods', 'Condiments & Spices', 'Frozen', 'Other',
];

export type ExchangeIngredient = {
  name: string;
  /** As written in the source: "1 1/2 cups". */
  quantityText: string;
  /** Normalized amount (no unicode or mixed fractions), when the text has one. */
  amount?: { value: number; unit: string };
  /** The sender's resolved total weight. */
  grams?: number;
  /** "to taste", "a pinch": no meaningful amount or nutrition. */
  negligible?: boolean;
  category: ShoppingCategory;
  food?: { source: 'usda'; fdcId: number; description: string; per100g: Macros };
};

/** What FreshPrep accepts. Every import becomes a standard recipe with no variants. */
export type ExchangeRecipe = {
  schemaVersion: number;
  origin: RecipeOrigin;
  name: string;
  description: string;
  tags: string[];
  servings: { count: number; estimated: boolean };
  minutes?: number;
  image?: string;
  steps: string[];
  ingredients: ExchangeIngredient[];
  nutritionSummary?: { perServing: Macros; matched: number; counted: number };
};

/** Problems that would stop FreshPrep from importing cleanly, or an empty list. */
export function validateExchangeRecipe(r: unknown): string[] {
  const errors: string[] = [];
  if (!r || typeof r !== 'object') return ['recipe is not an object'];
  const x = r as Partial<ExchangeRecipe>;
  if (x.schemaVersion !== SCHEMA_VERSION) errors.push(`schemaVersion must be ${SCHEMA_VERSION}`);
  if (!x.origin?.app || !x.origin?.id) errors.push('origin.app and origin.id are required');
  if (!x.name?.trim()) errors.push('name is required');
  if (typeof x.description !== 'string') errors.push('description is required');
  if (!Array.isArray(x.tags)) errors.push('tags must be a list');
  if (!x.servings || !(x.servings.count >= 1)) errors.push('servings.count must be at least 1');
  if (x.minutes !== undefined && !(x.minutes > 0)) errors.push('minutes must be positive');
  if (x.image !== undefined && !/^https?:\/\//.test(x.image)) errors.push('image must be an http(s) URL');
  if (!Array.isArray(x.steps)) errors.push('steps must be a list');
  if (!Array.isArray(x.ingredients) || x.ingredients.length === 0) errors.push('at least one ingredient is required');
  else {
    x.ingredients.forEach((ing, i) => {
      if (!ing?.name?.trim()) errors.push(`ingredients[${i}].name is required`);
      if (typeof ing?.quantityText !== 'string') errors.push(`ingredients[${i}].quantityText is required`);
      if (!SHOPPING_CATEGORIES.includes(ing?.category)) errors.push(`ingredients[${i}].category "${String(ing?.category)}" is not a shopping category`);
      if (ing?.amount && !(ing.amount.value > 0)) errors.push(`ingredients[${i}].amount.value must be positive`);
      if (ing?.grams !== undefined && !(ing.grams >= 0)) errors.push(`ingredients[${i}].grams must not be negative`);
    });
  }
  return errors;
}

// ── Reminder handoff (Hub → Brobot) ──────────────────────────────────────────

/**
 * A Hub habit that Brobot should remind about. Sent only for habits the person opted in, one by
 * one. There is no time: Brobot picks it, and it stays Brobot's to change.
 */
export type ReminderHandoff = {
  schemaVersion: number;
  habitId: string;
  name: string;
  /** Weekdays it's due, 0 = Sunday, in order. */
  days: number[];
};

export const REMINDER_NAME_MAX = 60;
const HABIT_REMINDER_PREFIX = 'hub-';

/**
 * The id Brobot must give the reminder it makes for a Hub habit. Because it is fixed, importing
 * twice updates one reminder, and the Hub knows that reminder's events are about its own habit.
 */
export const habitReminderId = (habitId: string): string => HABIT_REMINDER_PREFIX + habitId.toLowerCase();

/** The Hub habit a reminder came from, or null for one of Brobot's own. */
export function habitIdOfReminder(reminderId: string): string | null {
  const id = reminderId.startsWith(HABIT_REMINDER_PREFIX) ? reminderId.slice(HABIT_REMINDER_PREFIX.length) : '';
  return UUID_RE.test(id) ? id : null;
}

/** Problems that would stop Brobot from importing it, or an empty list. */
export function validateReminderHandoff(r: unknown): string[] {
  if (!r || typeof r !== 'object') return ['reminder is not an object'];
  const errors: string[] = [];
  const x = r as Partial<ReminderHandoff>;
  if (x.schemaVersion !== SCHEMA_VERSION) errors.push(`schemaVersion must be ${SCHEMA_VERSION}`);
  if (typeof x.habitId !== 'string' || !UUID_RE.test(x.habitId)) errors.push('habitId must be a UUID');
  if (typeof x.name !== 'string' || !x.name.trim()) errors.push('name is required');
  else if (x.name.length > REMINDER_NAME_MAX) errors.push(`name must be at most ${REMINDER_NAME_MAX} characters`);
  const days = x.days;
  if (!Array.isArray(days) || !days.length || new Set(days).size !== days.length || !days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) {
    errors.push('days must list weekdays from 0 to 6, each once');
  }
  return errors;
}

// ── Context for Brobot (Hub → Brobot) ────────────────────────────────────────

/**
 * The little Brobot may know about the other apps, so it can mention it in chat: two counts for
 * this week and which way the weight trend is going. Nothing else belongs here. No weigh-ins, no
 * recipe or routine names, no mood. Brobot passes this to a language model, so adding a field is
 * a privacy decision, not only a format change.
 *
 * A part is null when the Hub can't say (that app isn't connected, or hasn't synced lately). Null
 * is not zero: say nothing about it.
 */
export type BrobotContext = {
  schemaVersion: number;
  /** The local day it describes. Drop it once that day is over. */
  asOf: string;
  /** Monday of that week. Counts run from here to asOf. */
  weekStart: string;
  prep: { servings: number } | null;
  practice: { sessions: number } | null;
  /** Change in the 7-day average over about a week, in kg to one decimal. */
  weight: { direction: 'down' | 'steady' | 'up'; changeKg: number } | null;
};

/** Problems with a context, or an empty list. */
export function validateBrobotContext(c: unknown): string[] {
  if (!c || typeof c !== 'object') return ['context is not an object'];
  const errors: string[] = [];
  const x = c as Partial<BrobotContext>;
  const day = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const count = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;
  if (x.schemaVersion !== SCHEMA_VERSION) errors.push(`schemaVersion must be ${SCHEMA_VERSION}`);
  if (!day(x.asOf)) errors.push('asOf must be YYYY-MM-DD');
  if (!day(x.weekStart)) errors.push('weekStart must be YYYY-MM-DD');
  if (x.prep !== null && !count(x.prep?.servings)) errors.push('prep must be null or have a servings count');
  if (x.practice !== null && !count(x.practice?.sessions)) errors.push('practice must be null or have a sessions count');
  if (x.weight !== null && (!['down', 'steady', 'up'].includes(x.weight?.direction as string) || !Number.isFinite(x.weight?.changeKg))) {
    errors.push('weight must be null or have a direction and changeKg');
  }
  return errors;
}
