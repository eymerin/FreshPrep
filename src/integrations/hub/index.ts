// FreshPrep's connection to the Hub.
//
// Layout (the same in every connected app):
//   contracts/  vendored from C:\dev\hub (never edit here)
//   events.ts   FreshPrep records → Hub events (pure)
//   index.ts    the outbox, and queueing FreshPrep's history into it
//
// App code never calls the Hub directly; it only goes through this folder. Nothing here
// touches the network yet: the Hub client that drains the outbox comes with Hub phase 1,
// along with a "Connect to Hub" setting. Until then nothing calls queueHubEvents().

import { useActivityStore } from '../../analytics/activity';
import { useAppStore } from '../../store';
import { createOutbox, type KeyValueStore, type Outbox } from './contracts/index.ts';
import { buildFreshPrepEvents } from './events';

export const OUTBOX_KEY = 'freshprep-hub-outbox';

export function hubOutbox(store: KeyValueStore = localStorage): Outbox {
  return createOutbox(store, OUTBOX_KEY);
}

/**
 * Queues every Hub event FreshPrep can derive from what it has stored. Safe to run on every
 * launch: events already queued or already delivered are skipped. Returns how many were new.
 *
 * Run it before FreshPrep's activity log trims old entries (13 months or 6,000 entries,
 * whichever comes first); anything trimmed before it's queued can't be sent.
 */
export function queueHubEvents(outbox: Outbox = hubOutbox()): number {
  const { events } = useActivityStore.getState();
  const { recipes, preparedMeals, userPrefs, nutritionGoals } = useAppStore.getState();
  return outbox.enqueue(buildFreshPrepEvents(events, { recipes, preparedMeals, userPrefs, nutritionGoals }));
}
