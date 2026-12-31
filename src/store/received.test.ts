import { beforeEach, describe, expect, it } from 'vitest';
import type { Recipe } from '../types';
import { migrateStore, useAppStore } from '.';

const received = (id: string, tags: string[] = []): Recipe => ({
  id, name: id, description: '', type: 'standard', serves: 4, tags, coreIngredients: [], variants: [],
  origin: { app: 'recipe-swipe', id }, hubImport: { handoffId: `h-${id}`, importedAt: 1, fingerprint: '' },
});
const app = () => useAppStore.getState();

beforeEach(() => {
  useAppStore.setState({ recipes: [], recipesSelectedId: null, unopenedRecipeIds: [], appNotifications: [] });
  for (const id of ['a', 'b', 'c']) app().importHubRecipe(received(id), {});
});

const alerts = () => app().appNotifications.map((n) => [n.title, n.body, n.read]);

describe('received recipes', () => {
  it('share one alert and are marked New', () => {
    expect(alerts()).toEqual([['3 new recipes from Recipe Swipe', 'a, b and 1 more', false]]);
    expect(app().unopenedRecipeIds).toEqual(['a', 'b', 'c']);
  });

  it('stay marked New after the list was seen, until each is opened', () => {
    app().markReceivedSeen();
    app().setRecipesSelectedId('b');
    app().setRecipesSelectedId(null);
    expect(alerts()[0][2]).toBe(true);
    expect(app().unopenedRecipeIds).toEqual(['a', 'c']);
  });

  it('get a new alert once the last one was read', () => {
    app().markReceivedSeen();
    app().importHubRecipe(received('d'), {});
    expect(alerts().map((n) => n[0])).toEqual(['1 new recipe from Recipe Swipe', '3 new recipes from Recipe Swipe']);
  });

  it('leave the alert when they are deleted or taken back, and an empty one goes', () => {
    app().deleteRecipe('a');
    expect(alerts()).toEqual([['2 new recipes from Recipe Swipe', 'b, c', false]]);
    expect(app().unopenedRecipeIds).toEqual(['b', 'c']);
    app().deleteRecipe('b');
    app().deleteRecipe('c');
    expect(alerts()).toEqual([]);
  });

  it('make no alert while alerts are off, but are still marked New', () => {
    app().clearNotifications();
    app().updateNotificationSettings({ enabled: false });
    app().importHubRecipe(received('d'), {});
    app().updateNotificationSettings({ enabled: true });
    expect(alerts()).toEqual([]);
    expect(app().unopenedRecipeIds).toContain('d');
  });
});

describe('data saved before the New mark', () => {
  it('loses the permanent New tag on received recipes, and nothing becomes new', () => {
    const own = { ...received('own', ['New']), hubImport: undefined };
    const saved = migrateStore({ recipes: [received('old', ['New', 'dinner']), own] }, 4);
    expect(saved.recipes.map((r: Recipe) => r.tags)).toEqual([['dinner'], ['New']]);
    expect(saved).not.toHaveProperty('unopenedRecipeIds');
  });

  it('leaves recipes out when none were saved, so the defaults are used', () => {
    expect(migrateStore({ onboardingComplete: true }, 4)).toEqual({ onboardingComplete: true });
  });
});
