import { beforeEach, describe, expect, it, vi } from 'vitest';

// Both must be there before the stores load.
const phone = vi.hoisted(() => {
  const data = new Map<string, string>();
  const limit = { chars: Infinity };
  vi.stubEnv('VITE_HUB_URL', 'https://hub.test');
  vi.stubEnv('VITE_HUB_PUBLISHABLE_KEY', 'pk');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() { return data.size; },
      key: (i: number) => [...data.keys()][i] ?? null,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        const used = [...data].reduce((n, [key, x]) => n + (key === k ? 0 : x.length), 0);
        if (used + v.length > limit.chars) throw new DOMException('full', 'QuotaExceededError');
        data.set(k, v);
      },
      removeItem: (k: string) => void data.delete(k),
    },
  });
  vi.stubGlobal('window', globalThis); // where the stores look for localStorage
  return { data, limit };
});

import { useAppStore } from '.';
import { useActivityStore } from '../analytics/activity';
import { useHubStore } from '../integrations/hub/connection';
import { hubOutbox, OUTBOX_KEY, queueHubEvents } from '../integrations/hub';
import { buildBackup, compare, dataOf, LEFT_OUT, MAX_FILE_BYTES, PROBLEMS, readBackup, type Backup } from '../utils/backup';
import { format } from '../utils/dates';
import { changedSinceLoading, eraseEverything, here, loadBackup, somethingToLose, undoLoad, useImportUndo } from './myData';
import { useEatUndo } from './eatUndo';
import { useUndo } from './undo';

const app = () => useAppStore.getState();
const file = () => buildBackup(app(), useActivityStore.getState()).text;
const parsed = (text = file()) => JSON.parse(text);
const good = (text = file()): Backup => {
  const b = readBackup(text);
  if ('error' in b) throw new Error(b.error);
  return b;
};
const reset = () => {
  phone.limit.chars = Infinity;
  phone.data.clear();
  useImportUndo.setState({ before: null, loaded: '' });
  useActivityStore.setState(useActivityStore.getInitialState(), true);
  useAppStore.setState(useAppStore.getInitialState(), true);
  useUndo.getState().clear();
};
const saved = () => JSON.parse(phone.data.get('freshprep-store')!).state;

/** A week of real use, made with the app's own actions. */
function use() {
  const today = format(new Date());
  app().completeOnboarding({ mealsPerWeek: 7, mealTypes: ['lunch', 'dinner'], prepFrequency: '2x' });
  app().updateUserProfile({ name: 'Sam' });
  app().updateNutritionGoals({ calories: 2200 });
  const id = app().addRecipe('Chili', 'Hot', 'standard', 4);
  app().addCoreIngredient(id, 'Beans', '2 cups', 'Canned & Dry Goods', app().recipes[0].coreIngredients.find((i) => i.nutrition)?.nutrition);
  app().updateRecipeDetails(id, { steps: ['Chop'], image: 'https://example.com/chili.jpg', minutes: 40 });
  app().addVariantIngredient(id, app().addVariant(id, 'Mild'), 'Yogurt', '1 cup');
  const plate = app().addRecipe('Plate', '', 'composed');
  app().addSlot(plate, 'Protein');
  app().addSlotOption(plate, app().recipes.find((r) => r.id === plate)!.slots![0].id, 'Tofu', '200 g');
  app().addPlanEntry(id);
  app().addPlanEntry(plate);
  app().setShoppingGrabbed(['beans']);
  app().importHubRecipe({
    id: 'sent', name: 'Pad Thai', description: '', type: 'standard', serves: 2, coreIngredients: [], variants: [],
    origin: { app: 'recipe-swipe', id: 'x', url: 'https://example.com/' }, servesEstimated: true, hubImport: { handoffId: 'h', importedAt: 5, fingerprint: 'f' },
  }, {});
  app().logPrepEvent({ id: 'p1', recipeId: id, variantId: app().recipes.find((r) => r.id === id)!.variants[0].id, servings: 4, prepDate: today, storage: 'refrigerated' });
  app().scheduleMeal(today, 'dinner', app().preparedMeals[0].id);
  app().scheduleMeal(today, 'lunch', app().preparedMeals[0].id);
  app().eatScheduledMeal(app().scheduledMeals[0].id);
  app().finishShopping();
  app().setLastNotifiedAt('expiry', Date.now());
  useActivityStore.getState().dismissTip('tip', 3);
}

beforeEach(reset);

describe('the backup file', () => {
  it('brings back everything after a reinstall', () => {
    use();
    const text = file();
    const before = here();
    reset();
    expect(somethingToLose()).toBe(false);
    expect(loadBackup(good(text))).toBe(true);
    expect(JSON.parse(JSON.stringify(here()))).toEqual(JSON.parse(JSON.stringify(before)));
    expect(saved().recipes).toEqual(JSON.parse(JSON.stringify(app().recipes)));
    // The app still works on it.
    app().addPlanEntry('sent');
    expect(app().planEntries.some((e) => e.recipeId === 'sent')).toBe(true);
  });

  it('has every saved field, or says it is left out', () => {
    const fields = Object.entries(app()).filter(([, v]) => typeof v !== 'function').map(([k]) => k);
    const log = Object.entries(useActivityStore.getState()).filter(([, v]) => typeof v !== 'function').map(([k]) => k);
    const back = good();
    expect([...Object.keys(back.data), ...LEFT_OUT].sort()).toEqual(fields.sort());
    expect(Object.keys(back.activity).sort()).toEqual(log.sort());
  });

  it('has nothing about the Hub sign-in or queue', () => {
    use();
    phone.data.set('hub-session:freshprep', '{"accessToken":"secret-token"}');
    queueHubEvents();
    expect(file()).not.toMatch(/secret-token|"queue"|revisions/);
    expect(Object.keys(parsed())).toEqual(['app', 'format', 'storeVersion', 'savedAt', 'note', 'data', 'activity']);
  });

  it('says what is wrong with a file it can’t use', () => {
    use();
    const why = (text: string) => (readBackup(text) as { error: string }).error;
    const change = (edit: (f: ReturnType<typeof parsed>) => void) => { const f = parsed(); edit(f); return why(JSON.stringify(f)); };
    for (const text of ['', 'hello', 'null', '[]', '{}', '{"app":"MakePerfect","version":"1.0.0"}', file().slice(0, 500)]) expect(why(text)).toBe(PROBLEMS.notOurs);
    expect(why(' '.repeat(MAX_FILE_BYTES + 1))).toBe(PROBLEMS.tooBig);
    expect(change((f) => { f.format = 2; })).toBe(PROBLEMS.newer);
    expect(change((f) => { f.storeVersion = 99; })).toBe(PROBLEMS.newer);
    const broken: ((f: ReturnType<typeof parsed>) => void)[] = [
      (f) => { delete f.data; }, (f) => { f.data = []; }, (f) => { delete f.data.recipes; }, (f) => { f.data.recipes = {}; },
      (f) => { f.data.recipes[0].name = { evil: 1 }; }, (f) => { f.data.recipes.push(f.data.recipes[0]); }, (f) => { f.data.recipes[0] = null; },
      (f) => { f.data.preparedMeals[0].prepDate = '2026-02-31'; }, (f) => { f.data.preparedMeals[0].servingsRemaining = '4'; },
      (f) => { f.data.scheduledMeals[0].mealTime = 'brunch'; }, (f) => { f.data.mealEatenDates = ['yesterday']; },
      (f) => { f.data.notificationSettings.preferredHour = 99; }, (f) => { f.activity.events[0].k = 'constructor'; },
      (f) => { f.activity.events[0].t = -1; }, (f) => { f.savedAt = 'soon'; }, (f) => { delete f.activity; },
    ];
    broken.forEach((edit, i) => expect(change(edit), `case ${i}`).toBe(PROBLEMS.damaged));
  });

  it('takes in only fields it knows, and only web links', () => {
    use();
    const f = parsed();
    f.data.recipes[0].image = 'javascript:alert(1)';
    f.data.recipes[0].onClick = 'x';
    f.data.addRecipe = 'x';
    f.data.recipesSelectedId = 'x';
    f.hub = { email: 'x' };
    f.data.planEntries.push({ id: 'gone', recipeId: 'nowhere', servings: 1, selectedVariantIds: [], slotPicks: {} });
    const back = good(JSON.stringify(f).replace('"data":{', '"data":{"__proto__":{"polluted":true},'));
    expect(back.data.recipes[0]).not.toHaveProperty('image');
    expect(back.data.recipes[0]).not.toHaveProperty('onClick');
    expect(back.data).not.toHaveProperty('addRecipe');
    expect(back.data).not.toHaveProperty('recipesSelectedId');
    expect(back.data.planEntries.some((e) => e.id === 'gone')).toBe(false);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    loadBackup(back);
    expect(typeof app().addRecipe).toBe('function');
  });

  it('compares what is here with the file', () => {
    use();
    const b = good();
    reset();
    expect(compare(here(), b).map((r) => [r.label, r.here > 0, r.file > 0])).toEqual([['Recipes', true, true], ['Meals ready', false, true], ['Meals eaten', false, true], ['Activity records', false, true]]);
  });
});

describe('loading a backup', () => {
  it('replaces what was here, and can be undone', () => {
    use();
    const b = good();
    reset();
    app().addRecipe('Mine', '');
    app().deleteRecipe(app().recipes[0].id);
    const mine = JSON.stringify(here());
    expect(somethingToLose()).toBe(true);
    loadBackup(b);
    expect(useUndo.getState().offer).toBeNull();
    expect(app().recipes.some((r) => r.name === 'Mine')).toBe(false);
    expect(changedSinceLoading()).toBe(false);
    app().setMeasurementUnit('metric');
    expect(changedSinceLoading()).toBe(true);
    expect(undoLoad()).toBe(true);
    expect(JSON.stringify(here())).toBe(mine);
    expect(saved().recipes.at(-1).name).toBe('Mine');
    expect(useImportUndo.getState().before).toBeNull();
  });

  it('changes nothing when there is no room', () => {
    use();
    const f = parsed();
    f.data.recipes[0].description = 'x'.repeat(200_000);
    const b = good(JSON.stringify(f));
    reset();
    app().addRecipe('Mine', '');
    useActivityStore.getState().log({ k: 'app_open' });
    const [mine, stored] = [JSON.stringify(here()), new Map(phone.data)];
    phone.limit.chars = 150_000;
    expect(loadBackup(b)).toBe(false);
    expect(JSON.stringify(here())).toBe(mine);
    expect(new Map(phone.data)).toEqual(stored);
    expect(useImportUndo.getState().before).toBeNull();
  });

  it('never queues for the Hub what it already has, and takes back what an undo undoes', () => {
    use();
    useEatUndo.getState().setOffer(null); // until then the Hub isn't told
    queueHubEvents();
    const outbox = hubOutbox();
    const preps = (s = outbox.pending(1000)) => s.filter((e) => e.type === 'prep.completed' || e.type === 'meal.eaten');
    expect(preps().length).toBeGreaterThan(0);
    outbox.ack(outbox.pending(1000).map((e) => e.id));
    const b = good();
    loadBackup(b);
    queueHubEvents();
    expect(preps()).toEqual([]);
    undoLoad();

    // Another phone's backup, with nothing of it in this queue yet.
    reset();
    app().completeOnboarding({ mealsPerWeek: 3, mealTypes: ['lunch'], prepFrequency: '1x' });
    queueHubEvents();
    const waiting = outbox.pending(1000).map((e) => e.id);
    loadBackup(b);
    queueHubEvents();
    expect(preps().length).toBeGreaterThan(0);
    undoLoad();
    expect(outbox.pending(1000).map((e) => e.id)).toEqual(waiting);
  });
});

describe('erasing everything', () => {
  it('leaves nothing but the choice to stay disconnected, even offline, and nothing late comes back', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    use();
    queueHubEvents();
    phone.data.set('hub-session:freshprep', JSON.stringify({ accessToken: 'a', refreshToken: 'r', expiresAt: 9e12, email: 'sam@example.com' }));
    phone.data.set('freshprep-usda-portions', '{}');
    phone.data.set('another-app', 'stays');
    useHubStore.setState({ email: 'sam@example.com' });
    let restarted = 0;
    await eraseEverything(() => { restarted++; });
    expect(restarted).toBe(1);
    app().addRecipe('Late', '');
    useActivityStore.getState().log({ k: 'app_open' });
    useHubStore.getState().setEmail(null);
    expect([...phone.data.keys()].sort()).toEqual(['another-app', 'hub-session:freshprep:off']);
    expect(phone.data.has(OUTBOX_KEY)).toBe(false);
    expect(dataOf(app()).preparedMeals).toEqual([]);
  });
});

it('still reads a backup holding a nameless old meal and a sum that went wrong', () => {
  reset();
  use();
  const f = parsed();
  delete f.data.preparedMeals[0].variantName;
  f.data.preparedMeals[0].nutrientsPerServing = { calories: null, protein: 1, carbs: 1, fat: 1 };
  const [meal] = good(JSON.stringify(f)).data.preparedMeals;
  expect(meal.variantName).toBe('');
  expect(meal.nutrientsPerServing?.calories).toBe(0);
});
