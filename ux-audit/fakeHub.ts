// A stand-in for the Hub: answers the requests contracts/client.ts makes, by request interception.
import type { Page, Route } from '@playwright/test';
import fs from 'node:fs';

export const FAKE_HUB_URL = 'https://hub.ux-audit.test';
export const FAKE_HUB_KEY = 'made-up-key-for-the-ux-audit';
const IMAGE_URL = 'https://images.ux-audit.test/meal.svg';
export const EMAIL = 'cook@example.com';

type Json = Record<string, unknown>;
const golden = JSON.parse(fs.readFileSync(
  new URL('../src/integrations/hub/contracts/golden-exchange.json', import.meta.url), 'utf8')) as { recipes: Json[] };

/** A recipe as Recipe Swipe sends it (servings estimated, with food data), waiting in the inbox. */
export const SENT_NAME = golden.recipes[0].name as string;
const sent = {
  id: 'handoff-1', from: 'recipe-swipe', to: 'freshprep', kind: 'recipe',
  originId: (golden.recipes[0].origin as { id: string }).id, status: 'delivered',
  payload: { ...golden.recipes[0], image: IMAGE_URL },
};

export class FakeHub {
  /** 'ok'; 'wrong-password' (sign-in refused); 'down' (no answer); 'expired' (session refused). */
  mode: 'ok' | 'wrong-password' | 'down' | 'expired' = 'ok';
  inbox: Json[] = [];
  undos: Json[] = [];
  acks: Json[] = [];
  undoAcks: Json[] = [];
  eventsReceived = 0;
  /** The type of every event received, in order. */
  eventTypes: string[] = [];
  /** Requests to anything but localhost and the made-up addresses. Should stay empty. */
  strays: string[] = [];

  async attach(page: Page) {
    page.on('request', (r) => {
      const { protocol, hostname } = new URL(r.url());
      if (/^(https?|wss?):$/.test(protocol) && hostname !== 'localhost' && !hostname.endsWith('.ux-audit.test')) this.strays.push(r.url());
    });
    await page.route(IMAGE_URL, (r) => r.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><rect width="16" height="9" fill="#8a5a2b"/></svg>' }));
    await page.route(`${FAKE_HUB_URL}/**`, (r) => this.answer(r));
  }

  /** The recipe arrives at the next sync, with others after it when `count` is more than 1. */
  send(count = 1) {
    this.inbox.push(sent, ...golden.recipes.slice(1, count).map((payload, i) => ({
      ...sent, id: `handoff-${i + 2}`, originId: (payload.origin as { id: string }).id, payload: { ...payload, image: IMAGE_URL },
    })));
  }

  private answer(route: Route) {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const reply = (status: number, json: unknown) => route.fulfill({ status, headers, json });
    const url = new URL(route.request().url());
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (this.mode === 'down') return route.abort('connectionrefused');
    const body = (route.request().postDataJSON() ?? {}) as Json;

    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers });
    if (url.pathname === '/auth/v1/token') {
      if (this.mode === 'wrong-password') return reply(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      if (this.mode === 'expired') return reply(400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
      return reply(200, { access_token: 'made-up', refresh_token: 'made-up', expires_in: 3600, user: { email: EMAIL } });
    }
    if (this.mode === 'expired') return reply(401, { error: 'Sign in again' });

    if (url.pathname === '/functions/v1/ingest-events') {
      const ids = (body.events as { id: string }[]).map((e) => e.id);
      this.eventsReceived += ids.length;
      this.eventTypes.push(...(body.events as { type: string }[]).map((e) => e.type));
      return reply(200, { accepted: ids, rejected: [] });
    }
    if (url.pathname === '/functions/v1/handoffs') {
      const results = (body.results ?? []) as { id: string; outcome: string }[];
      if (body.action === 'inbox') return reply(200, { handoffs: this.inbox.splice(0), undos: this.undos.splice(0) });
      if (body.action === 'ack') {
        this.acks.push(...results);
        return reply(200, { results: results.map((r) => ({ id: r.id, status: r.outcome })) });
      }
      if (body.action === 'undo_ack') { this.undoAcks.push(...results); return reply(200, {}); }
    }
    return reply(404, { error: `The fake Hub has no answer for ${url.pathname}` });
  }
}

/** localStorage for someone already connected. */
export const connected = (email = EMAIL): Json => ({
  'hub-session:freshprep': { accessToken: 'made-up', refreshToken: 'made-up', expiresAt: Math.floor(Date.now() / 1000) + 3600, email },
  'freshprep-hub': { state: { email, lastSync: null, lastError: null }, version: 0 },
});
