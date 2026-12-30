// FreshPrep's connection to the Hub.
//
// Layout (the same in every connected app):
//   contracts/  vendored from C:\dev\hub (never edit here)
//   events.ts   FreshPrep records → Hub events (pure)
//   index.ts    the outbox, and queueing FreshPrep's history into it
//
// App code never calls the Hub directly; it only goes through this folder. Only
// connection.ts touches the network (sign-in, sync, receiving recipes, all opt-in),
// and receive.ts turns incoming recipes into FreshPrep recipes.

import { useActivityStore } from '../../analytics/activity';
import { useAppStore } from '../../store';
import { useEatUndo } from '../../store/eatUndo';
import { createOutbox, createRevisions, type KeyValueStore, type Outbox } from './contracts/index.ts';
import { buildFreshPrepEvents } from './events';

export const OUTBOX_KEY = 'freshprep-hub-outbox';
export const REVISIONS_KEY = 'freshprep-hub-revisions';

export function hubOutbox(store: KeyValueStore = localStorage): Outbox {
  return createOutbox(store, OUTBOX_KEY);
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
  const { recipes, preparedMeals, userPrefs, nutritionGoals, scheduledMeals, ...app } = useAppStore.getState();
  const eatenScheduledIds = app.eatenScheduledIds.filter((id) => id !== offer?.scheduledId);
  const snap = { recipes, preparedMeals, userPrefs, nutritionGoals, scheduledMeals, eatenScheduledIds };
  return outbox.enqueue(buildFreshPrepEvents(events, snap, now, createRevisions(revisions, REVISIONS_KEY)));
}
