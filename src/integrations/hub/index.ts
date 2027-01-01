// FreshPrep's connection to the Hub.
//
// Layout (the same in every connected app):
//   contracts/  vendored from C:\dev\hub (never edit here)
//   events.ts   FreshPrep records → Hub events (pure)
//   index.ts    the outbox, and queueing FreshPrep's history into it
//
// App code never calls the Hub directly; it only goes through this folder. Only
// connection.ts touches the network (sign-in, sync, receiving recipes, all opt-in),
// and receive.ts turns incoming recipes into FreshPrep recipes. On Android the phone also keeps a copy
// of the outbox and sends it once the app is closed (HubSendPlugin.java), only while connected.

import { useActivityStore } from '../../analytics/activity';
import { useAppStore } from '../../store';
import { useEatUndo } from '../../store/eatUndo';
import { phoneCopy, savePhoneTaps } from './contracts/client.ts';
import { createOutbox, createRevisions, type KeyValueStore, type Outbox } from './contracts/index.ts';
import { buildFreshPrepEvents, notePlanAfterTap, widgetTaps } from './events';

export const OUTBOX_KEY = 'freshprep-hub-outbox';
export const REVISIONS_KEY = 'freshprep-hub-revisions';

export function hubOutbox(store: KeyValueStore = localStorage): Outbox {
  return createOutbox(store, OUTBOX_KEY, { copy: phoneCopy });
}

/** What the events are made from, with a meal whose "Marked eaten" can still be undone left as not eaten. */
function snapshot() {
  const { offer } = useEatUndo.getState();
  const { recipes, preparedMeals, userPrefs, nutritionGoals, scheduledMeals, ...app } = useAppStore.getState();
  const eatenScheduledIds = app.eatenScheduledIds.filter((id) => id !== offer?.scheduledId);
  return { recipes, preparedMeals, userPrefs, nutritionGoals, scheduledMeals, eatenScheduledIds };
}

/**
 * Queues every Hub event FreshPrep can derive from what it has stored. Safe to run on every
 * launch: events already queued or already delivered are skipped. Returns how many were new.
 *
 * Run it before FreshPrep's activity log trims old entries (13 months or 6,000 entries,
 * whichever comes first); anything trimmed before it's queued can't be sent.
 *
 * A meal whose "Marked eaten" can still be undone is left as not eaten until the undo is gone,
 * because the Hub has no event that takes a meal.eaten back. The next run queues it.
 */
export function queueHubEvents(outbox: Outbox = hubOutbox(), now: Date = new Date(), revisions: KeyValueStore = localStorage): number {
  const { offer } = useEatUndo.getState();
  const events = useActivityStore.getState().events.filter((e) => e.id !== offer?.activityId);
  const snap = snapshot();
  const revise = createRevisions(revisions, REVISIONS_KEY);
  const added = outbox.enqueue(buildFreshPrepEvents(events, snap, now, revise));
  savePhoneTaps(widgetTaps(snap, now, revise));
  return added;
}

/** A meal was marked eaten on the widget at `at`, and the app has just caught up with it. */
export function noteWidgetMeal(scheduledId: string, at: number, revisions: KeyValueStore = localStorage): void {
  const snap = snapshot();
  const date = snap.scheduledMeals.find((s) => s.id === scheduledId)?.date;
  try {
    if (date) notePlanAfterTap(snap, date, at, createRevisions(revisions, REVISIONS_KEY));
  } catch {
    // Storage is full. The Hub gets the same plan twice, and nothing counts it twice.
  }
}

type AppState = ReturnType<typeof useAppStore.getState>;
/** Everything queueHubEvents reads from the app store. */
const WATCHED = ['recipes', 'preparedMeals', 'userPrefs', 'nutritionGoals', 'scheduledMeals', 'eatenScheduledIds'] as const satisfies readonly (keyof AppState)[];

/** Calls back when something the Hub is told about may have changed, including a "Marked eaten" that can no longer be undone. */
export function watchHubStores(changed: () => void): () => void {
  const unwatch = [
    useAppStore.subscribe((s, prev) => { if (WATCHED.some((k) => s[k] !== prev[k])) changed(); }),
    useActivityStore.subscribe((s, prev) => { if (s.events !== prev.events) changed(); }),
    useEatUndo.subscribe((s, prev) => { if (s.offer !== prev.offer) changed(); }),
  ];
  return () => unwatch.forEach((stop) => stop());
}
