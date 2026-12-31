// The alert for recipes that arrive through the Hub. Recipes that come in before it is read share one alert.
import type { AppNotification, Recipe } from '../types';

const APP_NAMES: Record<string, string> = { 'recipe-swipe': 'Recipe Swipe' };

export const isNewRecipes = (n: AppNotification) => n.type === 'recipes' && !n.read;

function describe(recipes: Recipe[]): Pick<AppNotification, 'title' | 'body' | 'recipeIds'> {
  const apps = new Set(recipes.map((r) => r.origin?.app ?? ''));
  const from = apps.size === 1 ? APP_NAMES[[...apps][0]] : undefined;
  const more = recipes.length - 2;
  return {
    recipeIds: recipes.map((r) => r.id),
    title: `${recipes.length} new recipe${recipes.length !== 1 ? 's' : ''}${from ? ` from ${from}` : ''}`,
    body: recipes.slice(0, 2).map((r) => r.name).join(', ') + (more > 0 ? ` and ${more} more` : ''),
  };
}
const about = (n: AppNotification, recipes: Recipe[]) =>
  (n.recipeIds ?? []).map((id) => recipes.find((r) => r.id === id)).filter((r): r is Recipe => !!r);

export function alertsWith(recipe: Recipe, alerts: AppNotification[], recipes: Recipe[]): AppNotification[] {
  const open = alerts.find(isNewRecipes);
  const alert: AppNotification = {
    id: open?.id ?? `recipes-${recipe.id}`, type: 'recipes', timestamp: Date.now(), read: false,
    ...describe([...(open ? about(open, recipes) : []), recipe]),
  };
  return [alert, ...alerts.filter((n) => n !== open)].slice(0, 50);
}

/** Deleted here, or taken back by the app that sent it. `recipes` still has it. */
export function alertsWithout(id: string, alerts: AppNotification[], recipes: Recipe[]): AppNotification[] {
  return alerts.flatMap((n) => {
    if (!n.recipeIds?.includes(id)) return [n];
    const left = about(n, recipes).filter((r) => r.id !== id);
    return left.length ? [{ ...n, ...describe(left) }] : [];
  });
}
