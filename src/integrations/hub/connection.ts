// FreshPrep's live connection to the Hub: sign-in, then one sync that sends FreshPrep's events
// and receives recipes sent from other apps (Recipe Swipe's "Send to FreshPrep").
//
// The Hub account is separate from anything else in FreshPrep and entirely optional: signed
// out, nothing here touches the network.

import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useAppStore } from '../../store';
import { capacitorHubLink, createHubClient, HubError, type HubClient, type IncomingHandoff, type ReceiveResult, type UndoRequest } from './contracts/client.ts';
import { hubOutbox, queueHubEvents } from './index';
import { exchangeToRecipe, isEditedSinceImport } from './receive';

// Set in .env.local (see .env.example). Without them the Hub connection is hidden, so builds that
// don't set them (like the public web deploy) never show a sign-in for the personal backend.
const HUB_URL = import.meta.env.VITE_HUB_URL as string | undefined;
const HUB_KEY = import.meta.env.VITE_HUB_PUBLISHABLE_KEY as string | undefined;
export const hubConfigured = !!(HUB_URL && HUB_KEY);
const APP_VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? 'web';

let client: HubClient | null = null;
export function hubClient(): HubClient {
  if (!HUB_URL || !HUB_KEY) throw new HubError('The Hub isn’t set up in this build.', 0, 'not_configured');
  client ??= createHubClient({ url: HUB_URL, publishableKey: HUB_KEY, app: 'freshprep', appVersion: APP_VERSION, storage: localStorage });
  return client;
}

export type LastSync = {
  at: number;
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
    store.deleteRecipe(recipe.id);
    return 'removed';
  },
  discard(ref: string) {
    const store = useAppStore.getState();
    if (store.recipes.some((r) => r.id === ref) && !inUse(ref)) store.deleteRecipe(ref);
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

let running: Promise<void> | null = null;

/** Sends queued events, then receives recipes. Does nothing while signed out. */
export function syncWithHub(): Promise<void> {
  if (!hubConfigured || !hubClient().isSignedIn()) return Promise.resolve();
  running ??= (async () => {
    const hub = useHubStore.getState();
    hub.setSyncing(true);
    try {
      const outbox = hubOutbox();
      queueHubEvents(outbox);
      const events = await hubClient().syncEvents(outbox);
      const received = await hubClient().receiveHandoffs(receiveHandlers);
      hub.finish({ lastSync: { at: Date.now(), sent: events.sent, rejectedEvents: events.rejected, received } });
    } catch (e) {
      if (e instanceof HubError && e.code === 'session_expired') useHubStore.getState().setEmail(null);
      hub.finish({ error: e instanceof Error ? e.message : 'Sync failed' });
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Connect through the Hub app if possible. While connected: sync when FreshPrep opens and whenever it comes back to the foreground. */
export function useHubAutoSync(): void {
  const email = useHubStore((s) => s.email);
  useEffect(() => {
    if (!hubConfigured) return;
    if (!email) {
      void connectThroughHubApp();
      const onReturn = () => {
        if (document.visibilityState === 'visible') void connectThroughHubApp();
      };
      document.addEventListener('visibilitychange', onReturn);
      return () => document.removeEventListener('visibilitychange', onReturn);
    }
    void syncWithHub();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncWithHub();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [email]);
}
