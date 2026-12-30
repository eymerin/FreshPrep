import { beforeEach, describe, expect, it } from 'vitest';
import type { Recipe } from '../types';
import { migrateStore, useAppStore } from '.';

const received = (id: string, tags: string[] = []): Recipe => ({
  id, name: id, description: '', type: 'standard', serves: 4, tags, coreIngredients: [], variants: [],
  origin: { app: 'recipe-swipe', id }, hubImport: { handoffId: `h-${id}`, importedAt: 1, fingerprint: '' },
});
const app = () => useAppStore.getState();

beforeEach(() => {
  useAppStore.setState({ recipes: [], recipesSelectedId: null, unopenedRecipeIds: [], receivedNoticeIds: [] });
  for (const id of ['a', 'b', 'c']) app().importHubRecipe(received(id), {});
});

describe('received recipes', () => {
  it('are in the notice and marked New', () => {
    expect(app().receivedNoticeIds).toEqual(['a', 'b', 'c']);
    expect(app().unopenedRecipeIds).toEqual(['a', 'b', 'c']);
  });

  it('stay marked New after the notice is dismissed, until each is opened', () => {
    app().dismissReceivedNotice();
    app().setRecipesSelectedId('b');
    app().setRecipesSelectedId(null);
    expect(app().receivedNoticeIds).toEqual([]);
    expect(app().unopenedRecipeIds).toEqual(['a', 'c']);
  });

  it('only count what arrived since the notice was dismissed', () => {
    app().dismissReceivedNotice();
    app().importHubRecipe(received('d'), {});
    expect(app().receivedNoticeIds).toEqual(['d']);
  });

  it('leave the notice when they are deleted or taken back', () => {
    app().deleteRecipe('a');
    expect(app().receivedNoticeIds).toEqual(['b', 'c']);
    expect(app().unopenedRecipeIds).toEqual(['b', 'c']);
  });
});

describe('data saved before the New mark', () => {
  it('loses the permanent New tag on received recipes, and nothing becomes new', () => {
    const own = { ...received('own', ['New']), hubImport: undefined };
    const saved = migrateStore({ recipes: [received('old', ['New', 'dinner']), own] }, 4);
    expect(saved.recipes.map((r: Recipe) => r.tags)).toEqual([['dinner'], ['New']]);
    expect(saved).not.toHaveProperty('unopenedRecipeIds');
    expect(saved).not.toHaveProperty('receivedNoticeIds');
  });

  it('leaves recipes out when none were saved, so the defaults are used', () => {
    expect(migrateStore({ onboardingComplete: true }, 4)).toEqual({ onboardingComplete: true });
  });
});
