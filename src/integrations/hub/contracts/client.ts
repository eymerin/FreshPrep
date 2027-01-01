// Vendored from hub-contracts v1.2.0 (C:\dev\hub\packages\contracts\src\client.ts).
// Do not edit here. Change the source, then run: node C:\dev\hub\scripts\vendor.mjs
// The Hub client every app uses: sign in with the Hub account, send queued events, and send or
// receive handoffs. No dependencies (plain fetch against Supabase's REST endpoints), so the same
// code runs in Vite, Expo and, with types stripped, plain JavaScript.
//
// Each app keeps its own Hub session, separate from any account it already has (Recipe Swipe's
// community account, Brobot's anonymous one). The app decides when to sync: on open, after a change,
// on the way out. In the Android apps, what's still waiting after that is sent by the phone with the
// app closed (HubSendPlugin.java), from a copy of the outbox that's kept here.

import {
  CONTRACTS_VERSION, habitReminderId, localDate, validateBrobotContext, validateReminderHandoff,
  type AnyHubEvent, type AppId, type BrobotContext, type KeyValueStore, type Outbox, type OutboxCopy, type ReminderHandoff,
} from './index.ts';

export type HubConfig = {
  /** https://<ref>.supabase.co */
  url: string;
  /** The project's publishable key (never a secret key). */
  publishableKey: string;
  app: AppId;
  appVersion?: string;
  /** Where the session lives (localStorage, AsyncStorage-backed shim, ...). */
  storage: KeyValueStore;
  fetch?: typeof fetch;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
};

export type HubSession = { accessToken: string; refreshToken: string; expiresAt: number; email: string };

export type HandoffStatusName = 'pending' | 'delivered' | 'imported' | 'rejected' | 'undone';
export type HandoffSummary = {
  id: string;
  from: AppId;
  to: AppId;
  kind: 'recipe' | 'reminder';
  originId: string;
  status: HandoffStatusName;
  rejectReason: string | null;
  importedRef: string | null;
  undoRequested: boolean;
  undoOutcome: 'removed' | 'kept' | null;
  createdAt: string;
  updatedAt: string;
};
export type IncomingHandoff = HandoffSummary & { payload: Record<string, unknown> };
export type UndoRequest = { id: string; originId: string; kind: 'recipe' | 'reminder'; importedRef: string | null };

export class HubError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'HubError';
    this.status = status;
    this.code = code;
  }
}

/** True when the sender should show the item as already in the other app. */
export function isInReceiver(s: Pick<HandoffSummary, 'status' | 'undoRequested' | 'undoOutcome'> | null | undefined): boolean {
  if (!s) return false;
  if (s.status === 'pending' || s.status === 'delivered') return true;
  if (s.status === 'imported') return !s.undoRequested || s.undoOutcome === 'kept';
  return false;
}

/** Supabase Auth's error codes, in words a person can act on. */
export function hubAuthMessage(code: string, fallback: string): string {
  switch (code) {
    case 'invalid_credentials':
      return 'That email and password don’t match your Hub account.';
    case 'email_not_confirmed':
      return 'Confirm your Hub account first: open the link in the email, then sign in.';
    case 'over_request_rate_limit':
      return 'Too many attempts. Wait a few minutes and try again.';
    case 'network':
      return 'Couldn’t reach the Hub. Check your connection.';
    default:
      return fallback || 'Couldn’t sign in to the Hub.';
  }
}

export type ReceiveHandlers = {
  /**
   * Store an incoming handoff. Must be safe to call twice for the same handoff id (a lost ack
   * means it is delivered again): return the existing local id in that case.
   */
  importItem(h: IncomingHandoff): Promise<{ ref: string } | { rejected: string }> | { ref: string } | { rejected: string };
  /** The sender took it back after import. Remove it unless it has been edited here. */
  undoItem(u: UndoRequest): Promise<'removed' | 'kept'> | 'removed' | 'kept';
  /** The sender took it back while we were importing it: remove what was just stored. */
  discard(ref: string, h: IncomingHandoff): Promise<void> | void;
};

/** Where Brobot keeps the reminders that came from Hub habits. */
export type HabitReminderStore = {
  /** The originId saved with this reminder, or null when there is no such reminder. */
  originOf(reminderId: string): string | null;
  /**
   * Add the reminder, or update the one with this id: its name, days and originId change, and
   * everything else (the time, the log) stays as it is.
   */
  save(r: { id: string; originId: string; name: string; days: number[] }): void;
  remove(reminderId: string): void;
};

/**
 * What Brobot passes to receiveHandoffs(). A habit that changes arrives as a new handoff for the
 * same habit, followed by an undo of the old one, so an undo only removes the reminder when it
 * names the handoff the reminder was last saved from.
 */
export function habitReminderHandlers(store: HabitReminderStore): ReceiveHandlers {
  const removeIfFrom = (reminderId: string, originId: string) => {
    if (store.originOf(reminderId) === originId) store.remove(reminderId);
  };
  return {
    importItem(h) {
      if (h.kind !== 'reminder') return { rejected: 'Brobot only takes reminders' };
      const errors = validateReminderHandoff(h.payload);
      if (errors.length) return { rejected: `Reminder is not valid: ${errors.join('; ')}`.slice(0, 500) };
      const p = h.payload as ReminderHandoff;
      const id = habitReminderId(p.habitId);
      store.save({ id, originId: h.originId, name: p.name, days: [...p.days].sort((a, b) => a - b) });
      return { ref: id };
    },
    undoItem(u) {
      if (u.importedRef) removeIfFrom(u.importedRef, u.originId);
      return 'removed';
    },
    discard(ref, h) {
      removeIfFrom(ref, h.originId);
    },
  };
}

/**
 * How an app asks the Hub app on the same phone for its single-use connection code (Android only:
 * HubLink.java, or the hub-link module in Recipe Swipe).
 */
export type HubLink = {
  /** This app's code, or null: no Hub here, nobody signed in to it, or it didn't recognize this app. */
  claim(): Promise<string | null>;
  /** The code was spent, so the Hub can forget it. */
  done(): Promise<void>;
};

type Answer = { code?: string; item?: string; status?: number; session?: string };
type NativeBridge = { isNativePlatform?(): boolean; nativePromise?(plugin: string, method: string, options: object): Promise<Answer | undefined> };
const askPhone = async (plugin: string, method: string, options: object) => {
  const cap = (globalThis as { Capacitor?: NativeBridge }).Capacitor;
  return cap?.isNativePlatform?.() && cap.nativePromise ? cap.nativePromise(plugin, method, options) : undefined;
};
const askHub = (method: string) => askPhone('HubLink', method, {});

/** The link in the Capacitor apps, through HubLinkPlugin.java. On the web it finds nothing. */
export function capacitorHubLink(): HubLink {
  return {
    claim: async () => (await askHub('claim'))?.code ?? null,
    done: async () => void (await askHub('done')),
  };
}

/** HubSendPlugin.java. Does nothing on the web, and a failure only means the app sends it when it's next open. */
const askSender = (method: string, options: object) => askPhone('HubSend', method, options).catch(() => undefined);

/** For createOutbox: keeps the phone's copy of what's waiting the same as the page's. */
export const phoneCopy: OutboxCopy = {
  added: (events) => void askSender('added', { events }),
  sent: (ids) => void askSender('sent', { ids }),
};

/** Deletes the phone's copy and stops sending from it. Disconnecting does this by itself. */
export const stopPhone = () => void askSender('stop', {});

type Untimed = Omit<AnyHubEvent, 'id' | 'occurredAt' | 'localDate' | 'tzOffsetMin'>;
/**
 * What tapping each thing on the app's widget should send, written ahead of time so it can go with the
 * app closed. The phone only adds when it happened (HubTaps.java), so the id must be the one the app
 * will make when it opens and catches up: then the Hub keeps one of the two.
 */
export type PhoneTaps = {
  taps: Record<string, {
    event: Untimed & { id: string };
    /** It can't have happened before this... */
    from?: number;
    /** ...or at or after this, where the day it counts for ends. */
    until?: number;
    /** A payload field that gets the time of the tap. */
    stamp?: string;
    /** The meal in one of `lists` that the tap also marks eaten. */
    list?: { record: string; index: number };
  }>;
  /** By the record createRevisions knows it by. `n` is its latest revision. */
  lists?: Record<string, { n: number; event: Untimed }>;
};
/** An event without its times. */
export function untimed<E extends AnyHubEvent>(e: E): Omit<E, 'occurredAt' | 'localDate' | 'tzOffsetMin'> {
  const { occurredAt: _at, localDate: _date, tzOffsetMin: _tz, ...rest } = e;
  return rest;
}
let phoneTaps: PhoneTaps | undefined;
export function savePhoneTaps(taps: PhoneTaps): void {
  phoneTaps = taps;
  void askSender('taps', { taps });
}

/** The row that was tapped in the Hub: "workout", "reminder", "meal" or "practice", and its name. */
export type HubItem = { kind: string; name: string };

/**
 * Calls `show` with the item each time the Hub opens this app for one, the time that started it
 * included. The Hub only knows names, so `show` finds the item by name (sameItem), and it may be
 * gone. Any app can send one: only ever show something for it. Returns how to stop.
 */
export function onHubItem(show: (item: HubItem) => void): () => void {
  let on = true;
  const look = async () => {
    const sent = (await askHub('opened').catch(() => undefined))?.item;
    const [, kind, name] = /^item:([a-z]+):([^]*)$/.exec(sent ?? '') ?? [];
    if (on && kind) show({ kind, name });
  };
  const page = globalThis as unknown as Partial<Pick<EventTarget, 'addEventListener' | 'removeEventListener'>>;
  page.addEventListener?.('hubitem', look);
  void look();
  return () => {
    on = false;
    page.removeEventListener?.('hubitem', look);
  };
}

/** Whether two names are the same one, the way the Hub compares them. */
export const sameItem = (a: string, b: string) => tidy(a) === tidy(b);
const tidy = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

type Vault = { get(name: string): string | null; set(name: string, value: string): boolean; remove(name: string): boolean; changes?(): number };
type PageStorage = KeyValueStore & { removeItem(key: string): void };

/** Where createHubClient keeps an app's sign-in, for vaultStorage. */
export const hubSessionKey = (app: AppId) => SESSION_KEY(app);

/**
 * localStorage, except that the keys in `secrets` live encrypted in the Android app
 * (HubVaultPlugin.java) and out of phone backups. A sign-in saved in localStorage by an older version
 * moves over the first time it's read, and the old copy goes only once the new one reads back the
 * same. If the phone's encryption fails, or on the web, it all stays in localStorage: losing the
 * sign-in would be worse. A copy still in localStorage is therefore always the newest, and the only
 * one. The phone renews the sign-in by itself too, so what's remembered here lasts until the vault changes.
 */
export function vaultStorage(local: PageStorage, secrets: readonly string[]): PageStorage {
  const vault = (globalThis as { HubVault?: Vault }).HubVault;
  if (!vault) return local;
  const known = new Map<string, { value: string; at: number }>(); // opening one takes a moment, and it's read often
  const changes = () => {
    try {
      return vault.changes?.() ?? 0;
    } catch {
      return 0;
    }
  };
  const keep = (key: string, value: string): boolean => {
    try {
      if (vault.set(key, value) && vault.get(key) === value) return true;
      vault.remove(key); // an older one left there would be renewed by the phone, and that ends the newer one
    } catch { /* the page keeps it */ }
    return false;
  };
  const forget = (key: string) => {
    known.delete(key);
    local.removeItem(key);
    try {
      vault.remove(key);
    } catch { /* nothing was kept there */ }
  };
  return {
    getItem(key) {
      if (!secrets.includes(key)) return local.getItem(key);
      const at = changes(); // first: a change while this reads means reading again
      const cached = known.get(key);
      if (cached?.at === at) return cached.value;
      const old = local.getItem(key);
      if (old && keep(key, old)) local.removeItem(key);
      let value: string | null = old || null;
      try {
        value ??= vault.get(key) ?? null;
      } catch { /* the same as nothing saved */ }
      if (value) known.set(key, { value, at });
      return value ?? cached?.value ?? null; // only this page deletes one, so with none the phone just didn't open it
    },
    setItem(key, value) {
      if (!secrets.includes(key)) return local.setItem(key, value);
      if (!value) return forget(key);
      if (keep(key, value)) local.removeItem(key);
      else local.setItem(key, value);
      known.delete(key);
    },
    removeItem(key) {
      if (secrets.includes(key)) forget(key);
      else local.removeItem(key);
    },
  };
}

export type ReceiveResult = { imported: number; rejected: number; undone: number; kept: number };
export type EventSyncResult = { sent: number; rejected: number; remaining: number };

const SESSION_KEY = (app: string) => `hub-session:${app}`;
// Set when someone disconnects the app themselves, so it doesn't reconnect behind their back.
const OFF_KEY = (app: string) => `hub-session:${app}:off`;
const REFRESH_MARGIN_S = 60;
const CONNECT_RETRIES_MS = [2_000, 10_000];

export function createHubClient(cfg: HubConfig) {
  const doFetch = cfg.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = cfg.now ?? (() => Date.now());
  const wait = cfg.wait ?? ((ms: number) => new Promise<void>((done) => { setTimeout(done, ms); }));
  const base = cfg.url.replace(/\/+$/, '');

  const read = (): HubSession | null => {
    try {
      const raw = cfg.storage.getItem(SESSION_KEY(cfg.app));
      return raw ? (JSON.parse(raw) as HubSession) : null;
    } catch {
      return null;
    }
  };
  const write = (s: HubSession | null) => {
    cfg.storage.setItem(SESSION_KEY(cfg.app), s ? JSON.stringify(s) : '');
    if (!s) stopPhone();
  };
  const phoneConfig = { url: base, key: cfg.publishableKey, app: cfg.app, version: cfg.appVersion ?? '', contracts: CONTRACTS_VERSION, session: SESSION_KEY(cfg.app) };

  async function request(path: string, init: { method: string; body?: unknown; token?: string; prefer?: string }): Promise<{ status: number; data: Record<string, unknown> }> {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method: init.method,
        headers: {
          apikey: cfg.publishableKey,
          'Content-Type': 'application/json',
          ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
          ...(init.prefer ? { Prefer: init.prefer } : {}),
          ...(path.startsWith('/functions/') ? { 'x-app-version': cfg.appVersion ?? '', 'x-contracts-version': CONTRACTS_VERSION } : {}),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
    } catch {
      throw new HubError('Couldn’t reach the Hub. Check your connection.', 0, 'network');
    }
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = { error: text.slice(0, 200) };
    }
    return { status: res.status, data };
  }

  function sessionFrom(data: Record<string, unknown>, fallbackEmail: string): HubSession {
    const user = (data.user ?? {}) as { email?: string; is_anonymous?: boolean };
    if (user.is_anonymous) throw new HubError('The Hub needs an email account.', 403, 'anonymous');
    const expiresIn = Number(data.expires_in) || 3600;
    return {
      accessToken: String(data.access_token),
      refreshToken: String(data.refresh_token),
      expiresAt: Number(data.expires_at) || Math.floor(now() / 1000) + expiresIn,
      email: user.email ?? fallbackEmail,
    };
  }

  /**
   * Makes the phone's copy of what's waiting exactly this, if the app is connected. Every sync does it,
   * because the phone keeps nothing until the first one.
   * Call it after changing the saved outbox directly, like undoing an import.
   */
  function copyToPhone(outbox: Outbox): void {
    if (read()) void askSender('start', { config: phoneConfig, events: outbox.pending(Infinity), taps: phoneTaps });
  }

  let refreshing: Promise<HubSession> | null = null;
  /**
   * One at a time: a refresh token works once, so two renewals at once could end the sign-in. In the
   * Android apps the phone does it, for the page and for itself, so those two never overlap either.
   */
  function refresh(s: HubSession): Promise<HubSession> {
    refreshing ??= refreshOnce(s).finally(() => { refreshing = null; });
    return refreshing;
  }
  async function refreshOnce(s: HubSession): Promise<HubSession> {
    const phone = await askSender('renew', { config: phoneConfig, spent: s.refreshToken });
    if (phone?.status === 200 && phone.session) {
      const saved = read();
      if (!saved) throw new HubError('Sign in to the Hub first.', 401, 'signed_out');
      if (saved.refreshToken !== s.refreshToken) return saved;
      const renewed = JSON.parse(phone.session) as HubSession; // the phone couldn't save it
      write(renewed);
      return renewed;
    }
    if (phone?.status === 0) throw new HubError('Couldn’t reach the Hub. Check your connection.', 0, 'network');
    const { status, data } = phone?.status !== undefined ? { status: phone.status, data: {} }
      : await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refreshToken } });
    const same = read()?.refreshToken === s.refreshToken; // or they signed out, or in again, meanwhile
    if (status === 400 || status === 401 || status === 403) {
      if (same) write(null); // the refresh token is spent or revoked: sign in again
      throw new HubError('Your Hub sign-in expired. Sign in again.', 401, 'session_expired');
    }
    // The server is having trouble: keep the sign-in, and the next sync tries again.
    if (status !== 200) throw new HubError('The Hub isn’t answering right now.', status, 'hub_error');
    if (!same) throw new HubError('Sign in to the Hub first.', 401, 'signed_out');
    const next = sessionFrom(data, s.email);
    write(next);
    return next;
  }

  /** `refused` is the one the Hub just turned down. */
  async function token(refused?: string): Promise<string> {
    const s = read();
    if (!s) throw new HubError('Sign in to the Hub first.', 401, 'signed_out');
    if (s.accessToken === refused || s.expiresAt - REFRESH_MARGIN_S <= now() / 1000) return (await refresh(s)).accessToken;
    return s.accessToken;
  }

  /** POST to an edge function, refreshing the session once if the token was rejected. */
  async function fn(name: string, body: unknown): Promise<Record<string, unknown>> {
    const first = await token();
    let res = await request(`/functions/v1/${name}`, { method: 'POST', body, token: first });
    if (res.status === 401) res = await request(`/functions/v1/${name}`, { method: 'POST', body, token: await token(first) });
    if (res.status >= 200 && res.status < 300) return res.data;
    const message = typeof res.data.error === 'string' ? res.data.error : `The Hub answered ${res.status}`;
    throw new HubError(message, res.status, res.status === 401 ? 'signed_out' : 'hub_error');
  }

  /**
   * Marks this app as connected on the Hub's Connections screen. ingest-events does it whenever
   * events arrive; this covers an app with none to send. Leaves last_error alone. Only an expired
   * sign-in is thrown: the status is a nicety, and must not fail a sync that had nothing to do.
   */
  async function reportConnected(): Promise<void> {
    const body = { app: cfg.app, last_sync_at: new Date(now()).toISOString(), app_version: cfg.appVersion ?? null, contracts_version: CONTRACTS_VERSION };
    const send = (by: string) => request('/rest/v1/app_connections?on_conflict=user_id,app', {
      method: 'POST', body, token: by, prefer: 'resolution=merge-duplicates,return=minimal',
    });
    try {
      const first = await token();
      if ((await send(first)).status === 401) await send(await token(first));
    } catch (e) {
      if (e instanceof HubError && e.status === 401) throw e;
    }
  }

  let connecting: Promise<HubSession | null> | null = null;
  async function connectOnce(link: HubLink): Promise<HubSession | null> {
    if (read() || cfg.storage.getItem(OFF_KEY(cfg.app))) return null;
    const code = await link.claim().catch(() => null);
    if (!code) return null;
    const trade = () => request('/functions/v1/connect-app', { method: 'POST', body: { app: cfg.app, code } }).catch(() => ({ status: 0, data: {} }));
    let { status, data } = await trade();
    // The first open after an install can be a moment before the network is ready.
    for (const ms of CONNECT_RETRIES_MS) {
      if (status !== 0 && status < 500) break;
      await wait(ms);
      if (read() || cfg.storage.getItem(OFF_KEY(cfg.app))) return null;
      ({ status, data } = await trade());
    }
    if (status === 200) {
      await link.done().catch(() => undefined);
      if (read() || cfg.storage.getItem(OFF_KEY(cfg.app))) return null; // signed in by hand, or disconnected, meanwhile
      const s = sessionFrom(data, '');
      write(s);
      return s;
    }
    if (status === 400 || status === 410) await link.done().catch(() => undefined); // no good: the Hub makes a new one
    return null;
  }

  const handoffs = (body: Record<string, unknown>) => fn('handoffs', { app: cfg.app, ...body });

  async function inbox(): Promise<{ handoffs: IncomingHandoff[]; undos: UndoRequest[] }> {
    const data = await handoffs({ action: 'inbox' });
    return { handoffs: (data.handoffs as IncomingHandoff[]) ?? [], undos: (data.undos as UndoRequest[]) ?? [] };
  }

  return {
    app: cfg.app,

    session: read,
    isSignedIn: () => read() !== null,

    async signIn(email: string, password: string): Promise<HubSession> {
      const { status, data } = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email.trim(), password } });
      if (status !== 200) {
        const code = String(data.error_code ?? data.code ?? data.error ?? 'sign_in_failed');
        const msg = String(data.msg ?? data.error_description ?? data.message ?? '');
        throw new HubError(hubAuthMessage(code, msg), status, code);
      }
      const s = sessionFrom(data, email.trim());
      write(s);
      cfg.storage.setItem(OFF_KEY(cfg.app), '');
      return s;
    },

    /**
     * Signs in with the Hub app's help, with nothing to type. The new session, or null when there's
     * nothing to do (already signed in, disconnected on purpose, no Hub on this phone). Never
     * throws, so call it on every open and whenever the app comes back to the front.
     */
    connectFromHub(link: HubLink): Promise<HubSession | null> {
      connecting ??= connectOnce(link).catch(() => null).finally(() => { connecting = null; });
      return connecting;
    },

    reportConnected,
    copyToPhone,

    async signOut(): Promise<void> {
      const s = read();
      write(null);
      cfg.storage.setItem(OFF_KEY(cfg.app), '1');
      if (s) await request('/auth/v1/logout?scope=local', { method: 'POST', token: s.accessToken }).catch(() => undefined);
    },

    /**
     * Sends everything queued in the outbox, oldest first, in batches. Delivered and rejected
     * events are both acknowledged (rejections show on the Hub's Connections screen, and a bad
     * event must never block the queue). Stops at the first failure and leaves the rest queued.
     */
    async syncEvents(outbox: Outbox, opts: { batchSize?: number; maxBatches?: number } = {}): Promise<EventSyncResult> {
      const size = Math.min(opts.batchSize ?? 100, 500);
      let sent = 0;
      let rejected = 0;
      copyToPhone(outbox); // from here on the phone finishes the job if the app is closed before this does
      if (!outbox.size()) await reportConnected();
      for (let i = 0; i < (opts.maxBatches ?? 50); i++) {
        const batch = outbox.pending(size);
        if (!batch.length) break;
        const data = await fn('ingest-events', { events: batch });
        const accepted = (data.accepted as string[]) ?? [];
        const bad = ((data.rejected as { id?: string }[]) ?? []).map((r) => r.id).filter((id): id is string => !!id);
        outbox.ack([...accepted, ...bad]);
        sent += accepted.length;
        rejected += bad.length;
        if (accepted.length + bad.length === 0) break; // nothing acknowledged: don't spin
      }
      return { sent, rejected, remaining: outbox.size() };
    },

    /**
     * Brobot only: the small summary of the other apps for today (see BrobotContext). Null when
     * the Hub doesn't offer it yet or answers with something this version can't read. Throws
     * like every other call when signed out or offline; chat should carry on without it.
     */
    async brobotContext(today: string = localDate(new Date(now()))): Promise<BrobotContext | null> {
      try {
        const { context } = await fn('brobot-context', { app: cfg.app, today });
        return validateBrobotContext(context).length ? null : (context as BrobotContext);
      } catch (e) {
        if (e instanceof HubError && e.status === 404) return null; // not deployed
        throw e;
      }
    },

    // ── Sending ────────────────────────────────────────────────────────────────
    async sendHandoff(h: { to: AppId; kind: 'recipe' | 'reminder'; originId: string; payload: unknown }) {
      const data = await handoffs({ action: 'create', to: h.to, kind: h.kind, originId: h.originId, payload: h.payload });
      return { handoff: data.handoff as HandoffSummary, duplicate: data.duplicate === true };
    },
    async undoHandoff(h: { to: AppId; originId: string }): Promise<HandoffSummary | null> {
      return ((await handoffs({ action: 'undo', to: h.to, originId: h.originId })).handoff as HandoffSummary | null) ?? null;
    },
    async handoffStatuses(h: { to: AppId; originIds: string[] }): Promise<Record<string, HandoffSummary>> {
      const out: Record<string, HandoffSummary> = {};
      for (let i = 0; i < h.originIds.length; i += 500) {
        const data = await handoffs({ action: 'status', to: h.to, originIds: h.originIds.slice(i, i + 500) });
        Object.assign(out, data.statuses as Record<string, HandoffSummary>);
      }
      return out;
    },

    // ── Receiving ──────────────────────────────────────────────────────────────
    inbox,

    /** Pulls the inbox, imports or rejects each item, answers undos, and acknowledges it all. */
    async receiveHandoffs(handlers: ReceiveHandlers): Promise<ReceiveResult> {
      const result: ReceiveResult = { imported: 0, rejected: 0, undone: 0, kept: 0 };
      const { handoffs: items, undos } = await inbox();

      const acks: { id: string; outcome: 'imported' | 'rejected'; ref?: string; reason?: string }[] = [];
      const refs = new Map<string, { ref: string; h: IncomingHandoff }>();
      for (const h of items) {
        let r: { ref: string } | { rejected: string };
        try {
          r = await handlers.importItem(h);
        } catch (e) {
          r = { rejected: `Couldn’t import: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) };
        }
        if ('ref' in r) {
          acks.push({ id: h.id, outcome: 'imported', ref: r.ref });
          refs.set(h.id, { ref: r.ref, h });
        } else {
          acks.push({ id: h.id, outcome: 'rejected', reason: r.rejected.slice(0, 500) || 'Rejected' });
        }
      }
      for (let i = 0; i < acks.length; i += 200) {
        const data = await handoffs({ action: 'ack', results: acks.slice(i, i + 200) });
        for (const r of (data.results as { id: string; status: string }[]) ?? []) {
          const mine = refs.get(r.id);
          if (r.status === 'undone' && mine) {
            await handlers.discard(mine.ref, mine.h); // taken back while we imported it
            result.undone++;
          } else if (r.status === 'imported') result.imported++;
          else if (r.status === 'rejected') result.rejected++;
        }
      }

      const answers: { id: string; outcome: 'removed' | 'kept' }[] = [];
      for (const u of undos) answers.push({ id: u.id, outcome: await handlers.undoItem(u) });
      for (let i = 0; i < answers.length; i += 200) await handoffs({ action: 'undo_ack', results: answers.slice(i, i + 200) });
      for (const a of answers) {
        if (a.outcome === 'removed') result.undone++;
        else result.kept++;
      }
      return result;
    },
  };
}

export type HubClient = ReturnType<typeof createHubClient>;
