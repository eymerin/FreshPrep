// FreshPrep's live connection to the Hub: sign-in, then one sync that sends FreshPrep's events
// and receives recipes sent from other apps (Recipe Swipe's "Send to FreshPrep").
//
// The Hub account is separate from anything else in FreshPrep and entirely optional: signed
// out, nothing here touches the network.

import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useAppStore } from '../../store';
import { useEatUndo } from '../../store/eatUndo';
import { createAutoSync, type Outcome, type Want } from './autoSync';
import { capacitorHubLink, createHubClient, HubError, hubSessionKey, vaultStorage, type HubClient, type IncomingHandoff, type ReceiveResult, type UndoRequest } from './contracts/client.ts';
import { hubOutbox, queueHubEvents, watchHubStores } from './index';
import { exchangeToRecipe, isEditedSinceImport } from './receive';

// Set in .env.local (see .env.example). Without them the Hub connection is hidden, so builds that
// don't set them (like the public web deploy) never show a sign-in for the personal backend.
const HUB_URL = import.meta.env.VITE_HUB_URL as string | undefined;
const HUB_KEY = import.meta.env.VITE_HUB_PUBLISHABLE_KEY as string | undefined;
export const hubConfigured = !!(HUB_URL && HUB_KEY);
const APP_VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? 'web';

/** A request that never answers would hold up every later sync, so it counts as offline after this long. */
const REQUEST_MS = 30_000;
const timedFetch: typeof fetch = (url, init) => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_MS);
  return fetch(url, { ...init, signal: abort.signal }).finally(() => clearTimeout(timer));
};

let client: HubClient | null = null;
export function hubClient(): HubClient {
  if (!HUB_URL || !HUB_KEY) throw new HubError('The Hub isn’t set up in this build.', 0, 'not_configured');
  client ??= createHubClient({ url: HUB_URL, publishableKey: HUB_KEY, app: 'freshprep', appVersion: APP_VERSION, storage: vaultStorage(localStorage, [hubSessionKey('freshprep')]), fetch: timedFetch });
  return client;
}

export type LastSync = {
  at: number;
  /** What the last sync that did something did. Syncs with nothing to do only move `at`. */
  sent: number;
  rejectedEvents: number;
  received: ReceiveResult;
};

type HubState = {
  email: string | null;
  syncing: boolean;
  lastSync: LastSync | null;
  lastError: string | null;
  setEmail: (email: string | null) => void;
  setSyncing: (v: boolean) => void;
  finish: (r: { lastSync?: LastSync; error?: string | null }) => void;
};

export const useHubStore = create<HubState>()(
  persist(
    (set) => ({
      email: null,
      syncing: false,
      lastSync: null,
      lastError: null,
      setEmail: (email) => set({ email }),
      setSyncing: (syncing) => set({ syncing }),
      finish: ({ lastSync, error }) => set((s) => ({ syncing: false, lastSync: lastSync ?? s.lastSync, lastError: error ?? null })),
    }),
    { name: 'freshprep-hub', partialize: (s) => ({ email: s.email, lastSync: s.lastSync, lastError: s.lastError }) },
  ),
);

/** Recipes in a plan, waiting to be prepped, prepped, or scheduled are in use: an undo never removes those. */
function inUse(recipeId: string): boolean {
  const s = useAppStore.getState();
  return [s.planEntries, s.pendingPreps, s.preparedMeals].some((list) => list.some((x) => x.recipeId === recipeId));
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

/** How FreshPrep stores, undoes and discards incoming recipes. Exported for tests. */
export const receiveHandlers = {
  importItem(h: IncomingHandoff) {
    if (h.kind !== 'recipe') return { rejected: `FreshPrep doesn’t take ${h.kind} handoffs` };
    const store = useAppStore.getState();
    // Delivered again after a lost acknowledgement, or the same recipe arriving twice: keep one.
    const existing = store.recipes.find(
      (r) => r.hubImport?.handoffId === h.id || (r.origin?.app === h.from && r.origin?.id === h.originId),
    );
    if (existing) return { ref: existing.id };
    const result = exchangeToRecipe(h.payload, { library: store.ingredientLibrary, handoffId: h.id, newId: uid, now: Date.now() });
    if (!result.ok) return { rejected: result.reason };
    store.importHubRecipe(result.recipe, result.libraryAdds);
    return { ref: result.recipe.id };
  },
  undoItem(u: UndoRequest): 'removed' | 'kept' {
    const store = useAppStore.getState();
    const recipe = store.recipes.find((r) => r.id === u.importedRef);
    if (!recipe) return 'removed'; // already gone
    if (isEditedSinceImport(recipe) || inUse(recipe.id)) return 'kept';
    store.deleteRecipe(recipe.id, true);
    return 'removed';
  },
  discard(ref: string) {
    const store = useAppStore.getState();
    if (store.recipes.some((r) => r.id === ref) && !inUse(ref)) store.deleteRecipe(ref, true);
  },
};

export async function connectToHub(email: string, password: string): Promise<void> {
  const session = await hubClient().signIn(email, password);
  useHubStore.getState().setEmail(session.email);
  await syncWithHub();
}

/** Signs in through the Hub app when it's on this phone and signed in. Setting the email starts the first sync. */
async function connectThroughHubApp(): Promise<void> {
  const session = await hubClient().connectFromHub(capacitorHubLink());
  if (session) useHubStore.setState({ email: session.email, lastError: null });
}

export async function disconnectFromHub(): Promise<void> {
  await hubClient().signOut();
  useHubStore.setState({ email: null, lastSync: null, lastError: null });
}

let running: Promise<Outcome> | null = null;

/**
 * Sends queued events, then receives recipes, or does just one of those. Does nothing while signed
 * out. Looking for recipes alone is quiet: it says nothing on screen if it fails.
 */
export function syncWithHub(want: Want = 'all'): Promise<Outcome> {
  if (!hubConfigured || !hubClient().isSignedIn()) return Promise.resolve('signed-out');
  running ??= runSync(want).finally(() => { running = null; });
  return running;
}

const NOTHING: ReceiveResult = { imported: 0, rejected: 0, undone: 0, kept: 0 };

async function runSync(want: Want): Promise<Outcome> {
  const hub = useHubStore.getState();
  const quiet = want === 'receive';
  if (!quiet) hub.setSyncing(true);
  try {
    let events = { sent: 0, rejected: 0 };
    if (!quiet) {
      const outbox = hubOutbox();
      queueHubEvents(outbox);
      events = await hubClient().syncEvents(outbox);
    }
    const received = want === 'send' ? NOTHING : await hubClient().receiveHandoffs(receiveHandlers);
    if (!hubClient().isSignedIn()) return disconnectedMeanwhile();
    const { lastSync, lastError } = useHubStore.getState();
    const didSomething = !lastSync || [events.sent, events.rejected, ...Object.values(received)].some((n) => n > 0);
    hub.finish({
      lastSync: didSomething ? { at: Date.now(), sent: events.sent, rejectedEvents: events.rejected, received } : { ...lastSync, at: Date.now() },
      error: quiet ? lastError : null,
    });
    return 'ok';
  } catch (e) {
    const expired = e instanceof HubError && e.code === 'session_expired';
    if (!expired && !hubClient().isSignedIn()) return disconnectedMeanwhile();
    const refused = e instanceof HubError && e.status === 401;
    if (!quiet || refused) hub.finish({ error: e instanceof Error ? e.message : 'Sync failed' });
    if (expired) hub.setEmail(null);
    return refused ? 'signed-out' : 'failed';
  }
}

/** They disconnected during the sync: leave nothing on screen about it. */
function disconnectedMeanwhile(): Outcome {
  useHubStore.getState().setSyncing(false);
  return 'signed-out';
}

const autoSync = createAutoSync({
  sync: syncWithHub,
  hasUnsent: () => {
    const outbox = hubOutbox();
    return queueHubEvents(outbox) > 0 || outbox.size() > 0;
  },
  after: (ms, run) => setTimeout(run, ms),
  cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
});

/** "Try again" in Settings → Hub, after a failure. */
export const tryHubAgain = () => autoSync.tryNow();

/** Keeps FreshPrep and the Hub in step while connected (see autoSync.ts for when). Returns how to stop. */
export function startHubAutoSync(): () => void {
  const onVisibility = () => {
    if (document.visibilityState === 'visible') return autoSync.shown();
    // Leaving settles a "Marked eaten": if the app is closed now, nothing here runs again to send it.
    useEatUndo.getState().setOffer(null);
    autoSync.hidden();
  };
  const unwatch = watchHubStores(autoSync.changed);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', autoSync.online);
  autoSync.start();
  return () => {
    autoSync.stop();
    unwatch();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('online', autoSync.online);
  };
}

/** While connected, syncs by itself. Otherwise tries to connect through the Hub app on open and on coming back to the foreground. */
export function useHubAutoSync(): void {
  const email = useHubStore((s) => s.email);
  useEffect(() => {
    if (!hubConfigured) return;
    // Restored from a backup, which leaves sign-ins out: connect again instead of looking connected.
    if (email && !hubClient().isSignedIn()) {
      useHubStore.setState({ email: null });
      return;
    }
    if (email) return startHubAutoSync();
    void connectThroughHubApp();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void connectThroughHubApp();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [email]);
}
