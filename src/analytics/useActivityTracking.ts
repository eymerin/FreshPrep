import { useEffect } from 'react';
import { useAppStore } from '../store';
import { useActivityStore, trackDaily, NewActivityEvent } from './activity';
import { SHELF_LIFE_DAYS } from '../data/seed';
import { addDays, parseISO } from '../utils/dates';

// One-time reconstruction of history from data the app already stored before
// the activity log existed, so returning users don't start from zero.
function backfillFromAppState() {
  const activity = useActivityStore.getState();
  if (activity.backfilled) return;

  const app = useAppStore.getState();
  const events: NewActivityEvent[] = [];
  const ats: number[] = [];
  const push = (e: NewActivityEvent, at: number) => { events.push(e); ats.push(at); };
  const noon = (d: string) => parseISO(d).getTime();

  for (const m of app.preparedMeals) {
    push({
      k: 'prep_logged', batchId: m.id, recipeId: m.recipeId, recipeName: m.recipeName,
      servings: m.servingsTotal, storage: m.storage, planned: false,
    }, noon(m.prepDate));
  }

  for (const slot of app.scheduledMeals) {
    push({ k: 'meal_scheduled', batchId: slot.preparedMealId, date: slot.date, mealTime: slot.mealTime }, noon(slot.date) - 86_400_000);
  }

  // Attach slot details to eaten dates where a still-existing eaten slot matches.
  const eatenSlots = app.scheduledMeals.filter((s) => app.eatenScheduledIds.includes(s.id));
  for (const date of app.mealEatenDates) {
    const i = eatenSlots.findIndex((s) => s.date === date);
    const slot = i >= 0 ? eatenSlots.splice(i, 1)[0] : undefined;
    const batch = slot ? app.preparedMeals.find((m) => m.id === slot.preparedMealId) : undefined;
    push({
      k: 'meal_eaten', source: 'app',
      batchId: slot?.preparedMealId, recipeId: batch?.recipeId, date: slot?.date, mealTime: slot?.mealTime,
    }, noon(date));
  }

  activity.importBackfill(events, ats);
}

// Records a batch_expired event once per batch, dated to its expiry day.
function detectExpiredBatches() {
  const app = useAppStore.getState();
  const { events, log } = useActivityStore.getState();
  const known = new Set(events.filter((e) => e.k === 'batch_expired').map((e) => (e as { batchId: string }).batchId));
  for (const m of app.preparedMeals) {
    if (m.servingsRemaining <= 0 || known.has(m.id)) continue;
    if (app.getDaysRemaining(m) > 0) continue;
    const expiredAt = addDays(parseISO(m.prepDate), SHELF_LIFE_DAYS[m.storage]).getTime();
    log({
      k: 'batch_expired', batchId: m.id, recipeId: m.recipeId, recipeName: m.recipeName,
      servingsLeft: m.servingsRemaining, storage: m.storage,
    }, Math.min(expiredAt, Date.now()));
  }
}

function onActive() {
  trackDaily({ k: 'app_open' });
  detectExpiredBatches();
}

export function useActivityTracking() {
  useEffect(() => {
    const start = () => {
      backfillFromAppState();
      onActive();
    };
    // Wait for both persisted stores to load before reading them.
    const appReady = useAppStore.persist.hasHydrated();
    const actReady = useActivityStore.persist.hasHydrated();
    if (appReady && actReady) start();
    const unsubs = [
      useAppStore.persist.onFinishHydration(() => { if (useActivityStore.persist.hasHydrated()) start(); }),
      useActivityStore.persist.onFinishHydration(() => { if (useAppStore.persist.hasHydrated()) start(); }),
    ];

    // Capacitor resumes the WebView rather than reloading it, so count returns too.
    const onVisible = () => { if (document.visibilityState === 'visible') onActive(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unsubs.forEach((u) => u());
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}
