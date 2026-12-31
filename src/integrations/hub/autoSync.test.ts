import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutoSync, DEBOUNCE_MS, POLL_MS, RETRY_MS, type Outcome, type Want } from './autoSync';

let calls: Want[];
let unsent: boolean;
/** What each sync answers. */
let answer: (want: Want) => Outcome | Promise<Outcome>;
let auto: ReturnType<typeof createAutoSync>;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  unsent = false;
  answer = () => 'ok';
  auto = createAutoSync({
    sync: async (want) => {
      calls.push(want);
      const outcome = await answer(want);
      if (outcome === 'ok' && want !== 'receive') unsent = false;
      return outcome;
    },
    hasUnsent: () => unsent,
    after: (ms, run) => setTimeout(run, ms),
    cancel: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  });
});
afterEach(() => {
  auto.stop();
  vi.useRealTimers();
});

/** Started, with the first sync done and forgotten. */
async function started() {
  auto.start();
  await pass(0);
  expect(calls).toEqual(['all']);
  calls = [];
}
function change() {
  unsent = true;
  auto.changed();
}
/** The next sync waits until the returned function is called. */
function hold() {
  let finish!: (o: Outcome) => void;
  answer = () => new Promise<Outcome>((resolve) => (finish = resolve));
  return async (o: Outcome = 'ok') => {
    answer = () => 'ok';
    finish(o);
    await pass(0);
  };
}

describe('a change', () => {
  it('is sent once, 2 seconds after the last one', async () => {
    await started();
    change();
    await pass(DEBOUNCE_MS - 1);
    change();
    await pass(DEBOUNCE_MS - 1);
    expect(calls).toEqual([]);
    await pass(1);
    expect(calls).toEqual(['send']);
  });

  it('makes no request when there is nothing new to send', async () => {
    await started();
    auto.changed();
    await pass(DEBOUNCE_MS);
    expect(calls).toEqual([]);
  });

  it('during a sync runs one more after it, however many there were', async () => {
    await started();
    const finish = hold();
    auto.shown();
    for (let i = 0; i < 3; i++) {
      change();
      await pass(DEBOUNCE_MS);
    }
    expect(calls).toEqual(['all']);
    await finish('failed'); // so the changes are still waiting
    expect(calls).toEqual(['all', 'send']);
    await pass(RETRY_MS[0] - 1);
    expect(calls).toEqual(['all', 'send']);
  });

  it('that the running sync already sent is not sent again', async () => {
    await started();
    const finish = hold();
    auto.shown();
    change();
    await pass(DEBOUNCE_MS);
    await finish();
    expect(calls).toEqual(['all']);
  });

  it('made by the sync itself does not start a loop', async () => {
    answer = () => {
      auto.changed();
      return 'ok';
    };
    auto.start();
    await pass(POLL_MS - 1);
    expect(calls).toEqual(['all']);
  });
});

describe('going to the background', () => {
  it('sends right away, once', async () => {
    await started();
    change();
    auto.hidden();
    await pass(0);
    expect(calls).toEqual(['send']);
    await pass(DEBOUNCE_MS);
    expect(calls).toEqual(['send']);
  });

  it('makes no request with nothing new, and stops looking for incoming items', async () => {
    await started();
    auto.hidden();
    await pass(POLL_MS * 5);
    expect(calls).toEqual([]);
  });

  it('during a sync, sends after it', async () => {
    await started();
    const finish = hold();
    auto.shown();
    unsent = true;
    auto.hidden();
    await finish('failed');
    expect(calls).toEqual(['all', 'send']);
  });

  it('does not retry until it is back', async () => {
    await started();
    answer = () => 'failed';
    change();
    auto.hidden();
    await pass(RETRY_MS[2] * 2);
    expect(calls).toEqual(['send']);
    auto.shown();
    await pass(0);
    expect(calls).toEqual(['send', 'all']);
  });
});

describe('while on screen', () => {
  it('looks for incoming items once a minute, and syncs both ways on coming back', async () => {
    await started();
    await pass(POLL_MS * 3);
    expect(calls).toEqual(['receive', 'receive', 'receive']);
    auto.hidden();
    auto.shown();
    await pass(0);
    expect(calls.slice(3)).toEqual(['all']);
  });
});

describe('a failure', () => {
  it('is retried after 30 seconds, 2 minutes, then every 10, until one works', async () => {
    answer = () => 'failed';
    auto.start();
    await pass(0);
    for (const [i, ms] of [...RETRY_MS, RETRY_MS[2]].entries()) {
      await pass(ms - 1);
      expect(calls).toHaveLength(i + 1);
      if (i === 3) answer = () => 'ok';
      await pass(1);
      expect(calls).toHaveLength(i + 2);
    }
    expect(new Set(calls)).toEqual(new Set(['all']));
    calls = [];
    answer = () => 'failed';
    change();
    await pass(DEBOUNCE_MS);
    await pass(RETRY_MS[0]); // starts over from 30 seconds
    expect(calls).toEqual(['send', 'all']);
  });

  it('is retried as soon as the network returns, and only then', async () => {
    await started();
    auto.online();
    await pass(0);
    expect(calls).toEqual([]);
    answer = () => 'failed';
    change();
    await pass(DEBOUNCE_MS);
    answer = () => 'ok';
    auto.online();
    await pass(RETRY_MS[0]);
    expect(calls).toEqual(['send', 'all']);
  });

  it('a sync that throws counts as one', async () => {
    answer = () => Promise.reject(new Error('no'));
    auto.start();
    await pass(RETRY_MS[0]);
    expect(calls).toEqual(['all', 'all']);
  });
});

describe('signed out', () => {
  it('stops everything until the app is back in front', async () => {
    answer = () => 'signed-out';
    auto.start();
    await pass(0);
    change();
    auto.online();
    await pass(RETRY_MS[2] * 2);
    auto.hidden();
    await pass(0);
    expect(calls).toEqual(['all']);
    auto.shown();
    await pass(0);
    expect(calls).toEqual(['all', 'all']);
    auto.tryNow();
    await pass(0);
    expect(calls).toEqual(['all', 'all', 'all']);
  });

  it('nothing runs before it starts or after it stops, even mid-sync', async () => {
    const poke = async () => {
      change();
      auto.hidden();
      auto.shown();
      auto.online();
      auto.tryNow();
      await pass(RETRY_MS[2]);
    };
    await poke();
    expect(calls).toEqual([]);
    const finish = hold();
    auto.start();
    auto.stop();
    await finish('failed');
    await poke();
    expect(calls).toEqual(['all']);
  });

  it('connecting again during the old sync starts fresh after it', async () => {
    const finish = hold();
    auto.start();
    auto.stop();
    auto.start();
    await finish('signed-out');
    expect(calls).toEqual(['all', 'all']);
    await pass(POLL_MS);
    expect(calls).toEqual(['all', 'all', 'receive']);
  });
});
