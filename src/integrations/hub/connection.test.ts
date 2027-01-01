// The real stores, outbox and client wired to autoSync.ts, against a stand-in for the Hub's server.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEBOUNCE_MS, POLL_MS, RETRY_MS } from './autoSync';

// Both must be there before the stores load.
vi.hoisted(() => {
  const data = new Map<string, string>();
  vi.stubEnv('VITE_HUB_URL', 'https://hub.test');
  vi.stubEnv('VITE_HUB_PUBLISHABLE_KEY', 'pk');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) },
  });
});

import { useActivityStore } from '../../analytics/activity';
import { useAppStore } from '../../store';
import { useEatUndo } from '../../store/eatUndo';
import golden from './contracts/golden-exchange.json';
import { disconnectFromHub, startHubAutoSync, useHubStore } from './connection';
import { OUTBOX_KEY, REVISIONS_KEY } from './index';

type Call = { path: string; body: { action?: string; events?: { id: string; type: string }[]; results?: { id: string; outcome: string }[] } };
let calls: Call[];
let mode: 'ok' | 'offline' | 'expired';
let inbox: unknown[];
const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const win = new EventTarget();
let stop = () => {};

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const what = () => calls.map((c) => c.body.action ?? c.path.split('/').pop());
const turn = (visibilityState: 'visible' | 'hidden') => {
  page.visibilityState = visibilityState;
  page.dispatchEvent(new Event('visibilitychange'));
};
/** A meal comes off today's plan. */
const change = () => useAppStore.setState({ scheduledMeals: [] });

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 30, 12) });
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', win);
  page.visibilityState = 'visible';
  calls = [];
  mode = 'ok';
  inbox = [];
  for (const key of [OUTBOX_KEY, REVISIONS_KEY]) localStorage.setItem(key, '');
  useActivityStore.setState({ events: [] });
  useEatUndo.setState({ offer: null });
  useAppStore.setState({
    recipes: [], eatenScheduledIds: [],
    preparedMeals: [{ id: 'b1', prepEventId: 'p1', recipeId: 'r1', recipeName: 'Chili', variantName: '', servingsTotal: 4, servingsRemaining: 4, prepDate: '2026-12-29', storage: 'refrigerated' }],
    scheduledMeals: [{ id: 's1', date: '2026-12-30', mealTime: 'lunch', preparedMealId: 'b1' }],
  });
  localStorage.setItem('hub-session:freshprep', JSON.stringify({ accessToken: 't', refreshToken: 'r', expiresAt: 9_999_999_999, email: 'me@test' }));
  useHubStore.setState({ email: 'me@test', lastSync: null, lastError: null, syncing: false });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const c = { path: new URL(url).pathname, body: init.body ? JSON.parse(String(init.body)) : {} };
    calls.push(c);
    if (mode === 'offline') throw new TypeError('offline');
    if (mode === 'expired') return new Response('{}', { status: c.path.includes('/auth/') ? 400 : 401 });
    if (c.path.endsWith('/ingest-events')) return new Response(JSON.stringify({ accepted: c.body.events!.map((e: { id: string }) => e.id), rejected: [] }));
    if (c.body.action === 'inbox') return new Response(JSON.stringify({ handoffs: inbox.splice(0), undos: [] }));
    return new Response(JSON.stringify({ results: (c.body.results ?? []).map((r: { id: string; outcome: string }) => ({ id: r.id, status: r.outcome })) }));
  });
  stop = startHubAutoSync();
  await pass(DEBOUNCE_MS);
  calls = [];
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('while connected', () => {
  it('sends a change by itself, once, and then stays quiet', async () => {
    change();
    await pass(DEBOUNCE_MS);
    expect(what()).toEqual(['ingest-events']);
    expect(calls[0].body.events!.map((e) => e.type)).toContain('meals.planned');
    expect(useHubStore.getState().lastSync).toMatchObject({ at: Date.now() });
    await pass(POLL_MS - DEBOUNCE_MS * 3);
    expect(calls).toHaveLength(1);
  });

  it('sends a change on the way to the background, then goes quiet', async () => {
    change();
    turn('hidden');
    await pass(0);
    expect(what()).toEqual(['ingest-events']);
    await pass(POLL_MS * 10);
    expect(calls).toHaveLength(1);
  });

  it('an ordinary minute is one request, and nothing in the app hears about it but the sync time', async () => {
    const heard = vi.fn();
    const off = [useAppStore.subscribe(heard), useHubStore.subscribe((s, prev) => { if (s.syncing !== prev.syncing || s.email !== prev.email) heard(); })];
    await pass(POLL_MS);
    off.forEach((f) => f());
    expect(what()).toEqual(['inbox']);
    expect(heard).not.toHaveBeenCalled();
  });

  it('sends a meal marked eaten once it can no longer be undone', async () => {
    useAppStore.getState().eatScheduledMeal('s1');
    await pass(DEBOUNCE_MS);
    expect(calls).toEqual([]);
    useEatUndo.getState().setOffer(null);
    await pass(DEBOUNCE_MS);
    expect(calls.flatMap((c) => c.body.events ?? []).map((e) => e.type)).toContain('meal.eaten');
  });

  it('leaving the app settles a meal marked eaten, and sends it', async () => {
    useAppStore.getState().eatScheduledMeal('s1');
    turn('hidden');
    await pass(0);
    expect(useEatUndo.getState().offer).toBeNull();
    expect(calls.flatMap((c) => c.body.events ?? []).map((e) => e.type)).toContain('meal.eaten');
  });

  it('takes in a recipe within a minute, without setting off more requests', async () => {
    const payload = golden.recipes[0];
    inbox = [{ id: 'h1', from: 'recipe-swipe', to: 'freshprep', kind: 'recipe', originId: payload.origin.id, status: 'delivered', payload }];
    await pass(POLL_MS);
    expect(useAppStore.getState().recipes.map((r) => r.name)).toEqual([payload.name]);
    await pass(DEBOUNCE_MS * 5);
    expect(what()).toEqual(['inbox', 'ack']);
    const imported = useHubStore.getState().lastSync!.at;
    await pass(POLL_MS);
    // A later check with nothing to do moves the time and keeps what happened.
    expect(useHubStore.getState().lastSync).toMatchObject({ at: imported + POLL_MS, received: { imported: 1 } });
  });


  it('says a failure, keeps the change, and sends it when the network returns', async () => {
    mode = 'offline';
    change();
    await pass(DEBOUNCE_MS);
    expect(useHubStore.getState().lastError).toMatch(/Couldn’t reach the Hub/);
    mode = 'ok';
    calls = [];
    win.dispatchEvent(new Event('online'));
    await pass(0);
    expect(what()).toContain('ingest-events');
    expect(useHubStore.getState().lastError).toBeNull();
  });

  it('an expired sign-in is asked about once, with the reason kept', async () => {
    mode = 'expired';
    change();
    await pass(DEBOUNCE_MS);
    expect(useHubStore.getState()).toMatchObject({ email: null, syncing: false, lastError: 'Your Hub sign-in expired. Sign in again.' });
    const asked = calls.length;
    change();
    win.dispatchEvent(new Event('online'));
    await pass(RETRY_MS[2] * 2);
    expect(calls).toHaveLength(asked);
  });

  it('disconnecting stops it, even with a change waiting', async () => {
    change();
    await disconnectFromHub();
    calls = [];
    await pass(RETRY_MS[2]);
    turn('hidden');
    turn('visible');
    await pass(POLL_MS);
    expect(calls).toEqual([]);
    expect(useHubStore.getState()).toMatchObject({ email: null, lastSync: null, lastError: null });
  });
});
