// Hub Phase 2 "done when": 20 golden TheMealDB recipes, converted by Recipe Swipe exactly as it
// sends them (contracts/golden-exchange.json), import into FreshPrep with no cleanup; shopping
// amounts are right at 1×, 2× and 3×; macros are within ~5% of Recipe Swipe's; and sending
// twice doesn't duplicate. Runs FreshPrep's real store, importer and nutrition math.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Recipe } from '../../types';
import golden from './contracts/golden-exchange.json';
import type { ExchangeRecipe } from './contracts/index.ts';
import type { IncomingHandoff } from './contracts/client.ts';
import { useUndo } from '../../store/undo';

// The store persists to localStorage; give it an in-memory one before it loads.
const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: (i: number) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size;
  },
} as Storage });

let store: typeof import('../../store').useAppStore;
let handlers: typeof import('./connection').receiveHandlers;
let nutrition: typeof import('../../utils/nutrition');
let quantity: typeof import('../../utils/quantity');
let CATEGORY_ORDER: readonly string[];

beforeAll(async () => {
  store = (await import('../../store')).useAppStore;
  handlers = (await import('./connection')).receiveHandlers;
  nutrition = await import('../../utils/nutrition');
  quantity = await import('../../utils/quantity');
  CATEGORY_ORDER = (await import('../../utils/categorize')).CATEGORY_ORDER;
});

const recipes = (golden as { recipes: ExchangeRecipe[] }).recipes;

const handoff = (x: ExchangeRecipe, id = `h-${x.origin.id}`): IncomingHandoff => ({
  id, from: 'recipe-swipe', to: 'freshprep', kind: 'recipe', originId: x.origin.id, status: 'delivered',
  rejectReason: null, importedRef: null, undoRequested: false, undoOutcome: null,
  createdAt: '2026-12-20T12:00:00Z', updatedAt: '2026-12-20T12:00:00Z', payload: x as unknown as Record<string, unknown>,
});

function importAll(): Recipe[] {
  return recipes.map((x) => {
    const r = handlers.importItem(handoff(x));
    if (!('ref' in r)) throw new Error(`${x.name} was rejected: ${r.rejected}`);
    return store.getState().recipes.find((rec) => rec.id === r.ref)!;
  });
}

beforeEach(() => {
  // A clean FreshPrep with an empty ingredient library, so macros come from the sender alone.
  store.setState({ recipes: [], ingredientLibrary: {}, planEntries: [], pendingPreps: [], preparedMeals: [], unopenedRecipeIds: [], appNotifications: [] });
});

describe('20 golden recipes from Recipe Swipe', () => {
  it('import cleanly: standard, marked New, nothing lost', () => {
    expect(recipes).toHaveLength(20);
    const imported = importAll();
    imported.forEach((r, i) => {
      const x = recipes[i];
      expect(r.type).toBe('standard');
      expect(r.variants).toEqual([]);
      expect(r.name).toBe(x.name);
      expect(store.getState().unopenedRecipeIds).toContain(r.id);
      expect(r.serves).toBe(x.servings.count);
      expect(!!r.servesEstimated).toBe(x.servings.estimated);
      expect(r.origin).toMatchObject({ app: 'recipe-swipe', id: x.origin.id });
      expect(r.steps).toEqual(x.steps.length ? x.steps : undefined);
      expect(r.coreIngredients.map((c) => c.name)).toEqual(x.ingredients.map((g) => g.name));
      for (const c of r.coreIngredients) expect(CATEGORY_ORDER).toContain(c.category);
    });
  });

  it.each([1, 2, 3])('shopping amounts are right at %i×', (factor) => {
    const imported = importAll();
    imported.forEach((r, i) => {
      r.coreIngredients.forEach((ing, j) => {
        const sent = recipes[i].ingredients[j];
        const scaled = quantity.scaleQuantity(ing.quantity, factor);
        const before = quantity.parseQuantity(ing.quantity);
        if (!before) {
          // "Juice of 1" needs more fruit; "to taste" and the rest stay as written.
          const fruit = ing.quantity.match(/^(.*\b(?:juice|zest) of )(\d+)$/i);
          expect(scaled, `${r.name}: ${ing.name}`).toBe(fruit ? fruit[1] + Number(fruit[2]) * factor : ing.quantity);
          return;
        }
        const after = quantity.parseQuantity(scaled)!;
        expect(after.rest, `${r.name}: ${ing.name} keeps its unit`).toBe(before.rest);
        // Friendly fractions round to the nearest 1/8 or 2 decimals; allow that and no more.
        expect(Math.abs(after.value - before.value * factor), `${r.name}: ${ing.name} "${ing.quantity}" × ${factor} = "${scaled}"`).toBeLessThan(0.0051 * Math.max(1, before.value * factor));
        if (sent.amount && sent.amount.value === before.value) {
          expect(after.value).toBeCloseTo(sent.amount.value * factor, 1);
        }
      });
    });
  });

  it('macros per serving are within 5% of Recipe Swipe’s', () => {
    const imported = importAll();
    const off: string[] = [];
    imported.forEach((r, i) => {
      const sent = recipes[i].nutritionSummary;
      if (!sent) return;
      const got = nutrition.computeRecipeNutrientsPerServing(r, r.serves)!;
      expect(got, r.name).not.toBeNull();
      const pairs: [string, number, number][] = [
        ['kcal', got.calories, sent.perServing.kcal],
        ['protein', got.protein, sent.perServing.protein],
        ['carbs', got.carbs, sent.perServing.carbs],
        ['fat', got.fat, sent.perServing.fat],
      ];
      for (const [k, mine, theirs] of pairs) {
        // Recipe Swipe rounds each value to a whole number, so small values get ±0.5 of slack.
        if (Math.abs(mine - theirs) > Math.max(0.05 * theirs, 0.5)) off.push(`${r.name} ${k}: FreshPrep ${mine.toFixed(1)} vs Recipe Swipe ${theirs}`);
      }
    });
    expect(off).toEqual([]);
  });

  it('sending twice, or redelivering after a lost acknowledgement, never duplicates', () => {
    importAll();
    const first = recipes.map((x) => handlers.importItem(handoff(x)));
    const resent = recipes.map((x) => handlers.importItem(handoff(x, `h-resent-${x.origin.id}`)));
    expect(store.getState().recipes).toHaveLength(20);
    expect(resent).toEqual(first);
  });
});

describe('import rules', () => {
  const sample = recipes.find((r) => r.ingredients.some((i) => i.food))!;
  const withFood = sample.ingredients.find((i) => i.food)!;

  it('the ingredient library wins over the sender’s food, and new foods are added to it', () => {
    const mine = { fdcId: 1, foodDescription: 'My own entry', per100g: { calories: 1, protein: 2, carbs: 3, fat: 4 } };
    store.setState({ ingredientLibrary: { [withFood.name.toLowerCase().trim()]: mine } });
    const r = handlers.importItem(handoff(sample));
    const rec = store.getState().recipes.find((x) => x.id === ('ref' in r ? r.ref : ''))!;
    expect(rec.coreIngredients.find((c) => c.name === withFood.name)!.nutrition!.per100g).toEqual(mine.per100g);
    const lib = store.getState().ingredientLibrary;
    expect(lib[withFood.name.toLowerCase().trim()]).toEqual(mine); // never overwritten
    const other = sample.ingredients.find((i) => i.food && i.name !== withFood.name);
    if (other) expect(lib[other.name.toLowerCase().trim()].fdcId).toBe(other.food!.fdcId);
  });

  it('undo removes an untouched import but keeps one you edited or planned', () => {
    const [a, b, c] = recipes;
    const ref = (x: ExchangeRecipe) => {
      const r = handlers.importItem(handoff(x));
      return ('ref' in r && r.ref) || '';
    };
    const [ra, rb, rc]: string[] = [ref(a!), ref(b!), ref(c!)];
    // Opening it or changing its tags is not an edit.
    store.getState().setRecipesSelectedId(ra);
    store.getState().updateRecipeTags(ra, ['quick']);
    // Changing an amount is.
    const ing = store.getState().recipes.find((r) => r.id === rb)!.coreIngredients[0];
    store.getState().updateCoreIngredient(rb, ing.id, ing.name, '999 g');
    store.getState().addPlanEntry(rc);

    const undo = (id: string) => handlers.undoItem({ id: `u-${id}`, originId: id, kind: 'recipe', importedRef: id });
    useUndo.getState().clear();
    expect(undo(ra)).toBe('removed');
    expect(useUndo.getState().offer, 'nothing to undo here: the other app took it back').toBeNull();
    expect(undo(rb)).toBe('kept');
    expect(undo(rc)).toBe('kept');
    expect(undo('already-gone')).toBe('removed');
    expect(store.getState().recipes.map((r) => r.id).sort()).toEqual([rb, rc].sort());
  });

  it('undo keeps a recipe waiting in the prep queue', () => {
    const r = handlers.importItem(handoff(recipes[0]));
    const id = ('ref' in r && r.ref) || '';
    // Finishing the shopping list clears the plan and queues the recipe to be prepped.
    store.getState().addPendingPreps([{ id: 'pp', recipeId: id, recipeName: recipes[0].name, servings: 4 }]);
    expect(handlers.undoItem({ id: 'u', originId: recipes[0].origin.id, kind: 'recipe', importedRef: id })).toBe('kept');
    expect(store.getState().recipes.map((x) => x.id)).toEqual([id]);
  });

  it('drops a sender’s own New tag, which would never go away', () => {
    const r = handlers.importItem(handoff({ ...recipes[0], tags: ['a', 'b', 'New', 'c'] }));
    expect(store.getState().recipes.find((x) => 'ref' in r && x.id === r.ref)!.tags).toEqual(['a', 'b', 'c']);
  });

  it('rejects what it can’t use, with a reason', () => {
    const r = handlers.importItem(handoff({ ...sample, ingredients: [] }, 'h-empty'));
    expect(r).toEqual({ rejected: expect.stringContaining('at least one ingredient is required') });
    const blank = handlers.importItem(handoff({ ...sample, origin: { app: 'recipe-swipe', id: 'blank' }, ingredients: [{ ...withFood, name: '  ' }] }, 'h-blank'));
    expect('rejected' in blank).toBe(true);
    expect(store.getState().recipes).toHaveLength(0);
  });
});
