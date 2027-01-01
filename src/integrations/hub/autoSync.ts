// When to sync with the Hub, so nobody has to do it by hand. No imports: connection.ts passes in what
// a sync does and the timers, and tests pass in fakes. The same file is in FreshPrep and Brobot.
//
//   something changed    → send it about 2 seconds after the last change, if there is anything new
//   going to background  → send it now
//   open, or back again  → send and receive
//   while on screen      → look for incoming items once a minute
//   a sync failed        → try again after 30 seconds, 2 minutes, then every 10, or when the network returns
//   the sign-in is over  → stop until the app is opened or connected again
//
// On Android the phone sends what's still waiting once the app is closed (HubSendPlugin.java).

export const DEBOUNCE_MS = 2_000;
export const POLL_MS = 60_000;
export const RETRY_MS = [30_000, 120_000, 600_000];

export type Want = 'all' | 'send' | 'receive';
export type Outcome = 'ok' | 'failed' | 'signed-out';

export type AutoSyncDeps = {
  sync: (want: Want) => Promise<Outcome>;
  /** Queues what changed, and says whether anything is waiting to go. No network. */
  hasUnsent: () => boolean;
  after: (ms: number, run: () => void) => unknown;
  cancel: (timer: unknown) => void;
};

export function createAutoSync({ sync, hasUnsent, after, cancel }: AutoSyncDeps) {
  let on = false;
  let visible = true;
  let signedOut = false;
  let busy = false;
  let next: Want | null = null; // asked for during a sync: runs once, after it
  let failed = false;
  let failures = 0;
  let starts = 0;
  const timers: Partial<Record<'change' | 'poll' | 'retry', unknown>> = {};

  function clear(...names: (keyof typeof timers)[]) {
    for (const name of names) {
      if (name in timers) cancel(timers[name]);
      delete timers[name];
    }
  }
  function set(name: keyof typeof timers, ms: number, run: () => void) {
    clear(name);
    timers[name] = after(ms, () => {
      delete timers[name];
      run();
    });
  }

  async function run(want: Want): Promise<void> {
    if (!on || signedOut) return;
    if (busy) {
      if (want !== 'receive') next = next && next !== want ? 'all' : want;
      return;
    }
    busy = true;
    const mine = starts;
    let outcome: Outcome;
    try {
      outcome = await sync(want);
    } catch {
      outcome = 'failed';
    }
    busy = false;
    if (mine === starts) settle(want, outcome);
    const then = next;
    next = null;
    if (then === 'send') flush();
    else if (then) void run(then);
  }

  function settle(want: Want, outcome: Outcome) {
    if (outcome === 'signed-out') {
      signedOut = true;
      clear('change', 'poll', 'retry');
    } else if (outcome === 'failed') {
      failed = true;
      if (visible && !('retry' in timers)) {
        set('retry', RETRY_MS[Math.min(failures, RETRY_MS.length - 1)], () => void run('all'));
        failures++;
      }
    } else if (want !== 'receive') {
      failed = false;
      failures = 0;
      clear('retry');
    }
  }

  /** Sends what's waiting. Nothing new means no request. */
  function flush() {
    if (!on || signedOut) return;
    let unsent = false; // found out even during a sync: queued, it goes with the app closed too
    try {
      unsent = hasUnsent();
    } catch {
      // Storage is full or unreadable. The next full sync says so.
    }
    if (unsent || busy) void run('send');
  }

  function poll() {
    set('poll', POLL_MS, () => {
      if (!('retry' in timers)) void run('receive'); // the retry receives too
      poll();
    });
  }

  function show() {
    visible = true;
    signedOut = false;
    clear('retry'); // syncing now instead
    poll();
    void run('all');
  }

  return {
    /** Connected: on open, or just signed in. */
    start() {
      starts++;
      on = true;
      next = null;
      failed = false;
      failures = 0;
      show();
    },
    /** Disconnected, or closing. */
    stop() {
      starts++;
      on = false;
      next = null;
      clear('change', 'poll', 'retry');
    },
    /** Something the Hub cares about may have changed. */
    changed() {
      if (on && !signedOut) set('change', visible ? DEBOUNCE_MS : 0, flush);
    },
    hidden() {
      visible = false;
      clear('change', 'poll', 'retry');
      flush();
    },
    shown() {
      if (on) show();
    },
    online() {
      if (!failed) return;
      if (!visible) return flush();
      clear('retry');
      void run('all');
    },
    /** "Try again", after a failure. */
    tryNow() {
      if (on) show();
    },
  };
}
