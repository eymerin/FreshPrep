import type { Recipe } from '../types';

/** Recipes whose name, description, tags or ingredients contain the text. */
export function searchRecipes(recipes: Recipe[], query: string): Recipe[] {
  const q = query.toLowerCase().trim();
  if (!q) return recipes;
  return recipes.filter(r => {
    if (r.name.toLowerCase().includes(q)) return true;
    if (r.description.toLowerCase().includes(q)) return true;
    if (r.tags?.some(t => t.toLowerCase().includes(q))) return true;
    if (r.coreIngredients.some(i => i.name.toLowerCase().includes(q))) return true;
    if (r.variants.some(v => v.additionalIngredients.some(i => i.name.toLowerCase().includes(q)))) return true;
    if (r.slots?.some(s => s.options.some(o => o.name.toLowerCase().includes(q)))) return true;
    return false;
  });
}
