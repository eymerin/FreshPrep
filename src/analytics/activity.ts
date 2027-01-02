// On-device activity log.
//
// Everything here is persisted to localStorage under `freshprep-activity`
// (the Android build keeps it in the WebView's storage). Nothing is sent
// anywhere: there is no network code in this module or the ones that read it.
// It lives in its own store so the main app store's migrations stay simple,
// and so "clear history" can wipe it without touching recipes or inventory.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { MealTime, StorageType } from '../types';
import { format } from '../utils/dates';

export type FeatureKey = 'shopping_list' | 'widget' | 'recipe_created' | 'recipe_imported';
export type BatchOutcome = 'finished' | 'ate' | 'tossed' | 'expired';
export type EatSource = 'app' | 'widget';

interface Base {
  id: string;
  t: number;            // epoch ms
  backfill?: boolean;   // reconstructed from pre-tracking data
}

export type ActivityEvent =
  | (Base & { k: 'app_open' })
  | (Base & { k: 'plan_queued'; entries: number; servings: number })
  | (Base & {
      k: 'prep_logged';
      batchId: string;
      recipeId: string;
      recipeName: string;
      servings: number;
      storage: StorageType;
      planned: boolean;   // came through Plan → Prep queue
    })
  | (Base & { k: 'meal_scheduled'; batchId: string; date: string; mealTime: MealTime })
  | (Base & { k: 'meal_unscheduled'; batchId: string; date: string; mealTime: MealTime })
  | (Base & {
      k: 'meal_eaten';
      batchId?: string;
      recipeId?: string;
      date?: string;      // the slot it was scheduled for
      mealTime?: MealTime;
      source: EatSource;
    })
  | (Base & {
      k: 'batch_expired';
      batchId: string;
      recipeId: string;
      recipeName: string;
      servingsLeft: number;
      storage: StorageType;
    })
  | (Base & {
      k: 'batch_frozen';
      batchId: string;
      servings: number;
      newBatchId?: string;  // set when only part was frozen
    })
  | (Base & {
      k: 'batch_closed';
      batchId: string;
      recipeId: string;
      recipeName: string;
      outcome: BatchOutcome;
      servingsLeft: number;
      ageDays: number;
      storage: StorageType;
    })
  | (Base & { k: 'feature_used'; feature: FeatureKey });

type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewActivityEvent = DistOmit<ActivityEvent, 'id' | 't'>;

const RETENTION_MS = 400 * 86_400_000;  // ~13 months
const MAX_EVENTS   = 6000;

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function prune(events: ActivityEvent[], now: number): ActivityEvent[] {
  const cutoff = now - RETENTION_MS;
  const kept = events.filter((e) => e.t >= cutoff);
  return kept.length > MAX_EVENTS ? kept.slice(kept.length - MAX_EVENTS) : kept;
}

interface ActivityState {
  events: ActivityEvent[];
  trackingSince: number | null;
  backfilled: boolean;
  dismissedTips: Record<string, number>;  // tip id → hidden until (epoch ms)

  /** Returns the new entry's id: a random one, unless it's given. */
  log: (e: NewActivityEvent, at?: number, id?: string) => string;
  /** Takes back an entry whose action was undone. */
  remove: (id: string) => void;
  // Logs a once-per-local-day event (app opens, feature use).
  logDaily: (e: Extract<NewActivityEvent, { k: 'app_open' } | { k: 'feature_used' }>) => void;
  importBackfill: (events: NewActivityEvent[], ats: number[]) => void;
  dismissTip: (id: string, days: number) => void;
  clearHistory: () => void;
}

export const useActivityStore = create<ActivityState>()(
  persist(
    (set, get) => ({
      events: [],
      trackingSince: null,
      backfilled: false,
      dismissedTips: {},

      log: (e, at, id = uid()) => {
        const now = Date.now();
        const ev = { ...e, id, t: at ?? now } as ActivityEvent;
        set((s) => ({
          events: prune([...s.events, ev], now),
          trackingSince: s.trackingSince ?? now,
        }));
        return ev.id;
      },

      remove: (id) => set((s) => ({ events: s.events.filter((e) => e.id !== id) })),

      logDaily: (e) => {
        const today = format(new Date());
        const dup = get().events.some((x) =>
          x.k === e.k &&
          (e.k !== 'feature_used' || (x.k === 'feature_used' && x.feature === e.feature)) &&
          format(new Date(x.t)) === today,
        );
        if (!dup) get().log(e);
      },

      importBackfill: (events, ats) => {
        const now = Date.now();
        const evs = events.map((e, i) => ({ ...e, id: uid(), t: ats[i], backfill: true }) as ActivityEvent);
        set((s) => ({
          events: prune([...evs, ...s.events].sort((a, b) => a.t - b.t), now),
          backfilled: true,
          trackingSince: s.trackingSince ?? now,
        }));
      },

      dismissTip: (id, days) =>
        set((s) => ({ dismissedTips: { ...s.dismissedTips, [id]: Date.now() + days * 86_400_000 } })),

      // Backfill stays marked as done so history is not rebuilt from old state.
      clearHistory: () => set({ events: [], dismissedTips: {}, trackingSince: Date.now(), backfilled: true }),
    }),
    { name: 'freshprep-activity', version: 1 },
  ),
);

// Convenience for store actions and hooks outside React.
export function track(e: NewActivityEvent, at?: number, id?: string): string {
  return useActivityStore.getState().log(e, at, id);
}

export function trackDaily(e: Extract<NewActivityEvent, { k: 'app_open' } | { k: 'feature_used' }>) {
  useActivityStore.getState().logDaily(e);
}
