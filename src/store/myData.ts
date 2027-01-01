// Settings → Your data: a backup of everything, loading one, and erasing.
//
// The Hub: an event's id comes from the prep or meal it's about, so loading a backup never counts
// anything twice there, on this phone or another.

import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { create } from 'zustand';
import { useAppStore } from '.';
import { useActivityStore } from '../analytics/activity';
import { SEED_RECIPES } from '../data/seed';
import { hubSessionKey, stopPhone, vaultStorage } from '../integrations/hub/contracts/client.ts';
import { disconnectFromHub, hubClient, hubConfigured, useHubStore } from '../integrations/hub/connection';
import { hubOutbox, OUTBOX_KEY } from '../integrations/hub';
import { activityOf, buildBackup, dataOf, MAX_FILE_BYTES, PROBLEMS, readBackup, type Backup, type BackupActivity, type BackupData } from '../utils/backup';
import { useEatUndo } from './eatUndo';
import { useShoppingDone } from './shoppingDone';
import { useTips } from './tips';
import { useUndo } from './undo';

const files = registerPlugin<{ save(o: { name: string; text: string }): Promise<{ saved: boolean }> }>('FreshPrepFiles');

/** Android asks where to put it; a browser downloads it. False when they backed out. */
export async function saveBackup(): Promise<boolean> {
  const { name, text } = buildBackup(useAppStore.getState(), useActivityStore.getState());
  if (Capacitor.isNativePlatform()) return (await files.save({ name, text })).saved;
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Asks for a file and reads it. Null when they backed out. */
export function pickBackup(): Promise<Backup | { error: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    // Phones often call a saved .json file an octet-stream.
    input.accept = '.json,application/json,application/octet-stream';
    input.addEventListener('cancel', () => resolve(null));
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      if (file.size > MAX_FILE_BYTES) return resolve({ error: PROBLEMS.tooBig });
      file.text().then((text) => resolve(readBackup(text)), () => resolve({ error: PROBLEMS.unreadable }));
    });
    input.click();
  });
}

export const here = () => ({ data: dataOf(useAppStore.getState()), activity: activityOf(useActivityStore.getState()) });

/** False on a fresh install, where a backup replaces nothing anyone made. */
export function somethingToLose(): boolean {
  const s = useAppStore.getState();
  const starters = new Set(SEED_RECIPES.map((r) => JSON.stringify(r)));
  return [s.preparedMeals, s.scheduledMeals, s.planEntries, s.pendingPreps].some((l) => l.length > 0)
    || s.mealsEatenAllTime > 0 || s.prepSessionsLogged > 0 || s.userProfile.name !== ''
    || Object.values(s.nutritionGoals).some((g) => g !== null)
    || s.recipes.some((r) => !starters.has(JSON.stringify(r)));
}

// ── Loading a backup ──

type Contents = { data: BackupData; activity: BackupActivity };
/** What was here before the last backup was loaded. In memory only: it's offered until FreshPrep closes. */
export const useImportUndo = create<{ before: (Contents & { queue: string | null }) | null; loaded: string }>()(() => ({ before: null, loaded: '' }));

/** Replaces everything, or, when there's no room, changes nothing and says so with false. */
function replaceAll({ data, activity }: Contents): boolean {
  const app = { ...useAppStore.getInitialState(), ...data };
  const log = { ...useActivityStore.getInitialState(), ...activity };
  // Saved first: if the phone is out of room, what's on screen and what's saved are both still the old.
  const saves = [[useAppStore, app], [useActivityStore, log]].map(([store, state]) => {
    const { name, version } = (store as typeof useAppStore).persist.getOptions();
    return { key: name!, text: JSON.stringify({ state, version }), old: localStorage.getItem(name!) };
  });
  try {
    for (const { key } of saves) localStorage.removeItem(key);
    for (const { key, text } of saves) localStorage.setItem(key, text);
  } catch {
    for (const { key } of saves) localStorage.removeItem(key);
    for (const { key, old } of saves) if (old !== null) localStorage.setItem(key, old);
    return false;
  }
  // These undos belong to what was just replaced.
  useUndo.getState().clear();
  useEatUndo.getState().setOffer(null);
  useShoppingDone.getState().clear();
  useActivityStore.setState(log, true);
  useAppStore.setState(app, true);
  return true;
}

const contents = () => JSON.stringify(here());

export function loadBackup(backup: Backup): boolean {
  const before = { ...here(), queue: localStorage.getItem(OUTBOX_KEY) };
  // Loading it counts as being set up, so the first-run questions don't come after it.
  if (!replaceAll({ data: { ...backup.data, onboardingComplete: true }, activity: backup.activity })) return false;
  useImportUndo.setState({ before, loaded: contents() });
  return true;
}

/** Whether undoing the backup would also lose something done since. */
export const changedSinceLoading = () => useImportUndo.getState().loaded !== contents();

export function undoLoad(): boolean {
  const { before } = useImportUndo.getState();
  if (!before) return true;
  if (!replaceAll(before)) return false;
  // What the backup put in the Hub's queue goes. What was already sent stays noted as sent.
  const parse = (saved: string | null): { queue?: { id: string }[]; sent?: string[] } => {
    try { return JSON.parse(saved ?? '{}') ?? {}; } catch { return {}; }
  };
  const now = parse(localStorage.getItem(OUTBOX_KEY));
  const had = new Set((parse(before.queue).queue ?? []).map((e) => e.id));
  if (now.queue?.length) localStorage.setItem(OUTBOX_KEY, JSON.stringify({ ...now, queue: now.queue.filter((e) => had.has(e.id)) }));
  if (hubConfigured) hubClient().copyToPhone(hubOutbox());
  useImportUndo.setState({ before: null, loaded: '' });
  return true;
}

// ── Erasing ──

const SESSION = hubSessionKey('freshprep');
/** Set when they disconnect from the Hub. Kept, so FreshPrep doesn't connect again by itself after an erase. */
const HUB_OFF = `${SESSION}:off`;

/**
 * Deletes everything FreshPrep has on this device, then starts over as if just installed. The Hub
 * and the phone's notifications are tried first but never in the way: offline, what's saved still goes.
 */
export async function eraseEverything(restart: () => void = () => location.reload()): Promise<void> {
  const soon = new Promise<void>((resolve) => { setTimeout(resolve, 3000); });
  await Promise.race([Promise.allSettled([
    hubConfigured && useHubStore.getState().email ? disconnectFromHub() : null,
    Capacitor.isNativePlatform() ? LocalNotifications.removeAllDeliveredNotifications() : null,
  ]), soon]);
  useHubStore.setState({ email: null });
  await new Promise((resolve) => { setTimeout(resolve, 0); }); // the app stops syncing once it sees that

  // Nothing late may save the old state again. The empty state also clears the widgets.
  const nowhere = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  useAppStore.persist.setOptions({ storage: nowhere });
  useActivityStore.persist.setOptions({ storage: nowhere });
  useHubStore.persist.setOptions({ storage: nowhere });
  useTips.persist.setOptions({ storage: nowhere });
  useImportUndo.setState({ before: null, loaded: '' });
  useActivityStore.setState(useActivityStore.getInitialState(), true);
  useAppStore.setState(useAppStore.getInitialState(), true);

  vaultStorage(localStorage, [SESSION]).removeItem(SESSION);
  stopPhone();
  const ours = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)
    .filter((key) => (key.startsWith('freshprep') || key.startsWith(SESSION)) && key !== HUB_OFF);
  for (const key of ours) localStorage.removeItem(key);
  restart();
}
