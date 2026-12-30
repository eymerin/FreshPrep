// Incoming recipe handoffs → FreshPrep recipes (pure; the store and the Hub client do the rest).
//
// Rules from the plan (ECOSYSTEM_PLAN.md §5.1):
// - Every import is a `standard` recipe with no variants, with "est." shown when the sender
//   estimated the servings. The store marks it New until it's opened (unopenedRecipeIds).
// - Ingredient library precedence: when FreshPrep's library already knows an ingredient, its
//   per-100 g values win; otherwise the sender's food is used and added to the library.
// - Undo after import removes the recipe only if it hasn't been edited (and isn't in use).

import type { FoodRecord, Ingredient, IngredientNutrition, Recipe } from '../../types';
import { categorizeIngredient, CATEGORY_ORDER } from '../../utils/categorize';
import { cleanRecipeDetails } from '../../utils/recipeDetails';
import { formatAmount, parseQuantity } from '../../utils/quantity';
import { validateExchangeRecipe, type ExchangeIngredient, type ExchangeRecipe } from './contracts/index.ts';

export type ImportContext = {
  library: Record<string, FoodRecord>;
  handoffId: string;
  newId: () => string;
  now: number;
};

export type ImportResult =
  | { ok: true; recipe: Recipe; libraryAdds: Record<string, FoodRecord> }
  | { ok: false; reason: string };

const normName = (name: string) => name.toLowerCase().trim();

/** The quantity FreshPrep stores: as written when it reads cleanly, else the normalized amount. */
export function quantityFor(ing: ExchangeIngredient): string {
  const text = ing.quantityText.trim();
  if (ing.negligible || parseQuantity(text) || !ing.amount) return text;
  return [formatAmount(ing.amount.value), ing.amount.unit].filter(Boolean).join(' ');
}

function nutritionFor(
  ing: ExchangeIngredient,
  quantity: string,
  library: Record<string, FoodRecord>,
  libraryAdds: Record<string, FoodRecord>,
): IngredientNutrition | undefined {
  if (!ing.food || ing.negligible || !(ing.grams! > 0)) return undefined;
  const key = normName(ing.name);
  const known = library[key] ?? libraryAdds[key];
  const record: FoodRecord = known ?? {
    fdcId: ing.food.fdcId,
    foodDescription: ing.food.description,
    per100g: {
      calories: ing.food.per100g.kcal,
      protein: ing.food.per100g.protein,
      carbs: ing.food.per100g.carbs,
      fat: ing.food.per100g.fat,
    },
  };
  if (!known) libraryAdds[key] = record;
  // FreshPrep computes grams as (leading amount × gramsPerUnit), unless the quantity is itself a
  // weight ("200 g"). Choose gramsPerUnit so FreshPrep's grams equal the sender's.
  const count = parseQuantity(quantity)?.value ?? 1;
  return {
    fdcId: record.fdcId,
    foodDescription: record.foodDescription,
    source: 'usda',
    per100g: record.per100g,
    gramsPerUnit: Math.round((ing.grams! / count) * 1000) / 1000,
    portionLabel: ing.amount?.unit || 'each',
  };
}

export function exchangeToRecipe(payload: unknown, ctx: ImportContext): ImportResult {
  const errors = validateExchangeRecipe(payload);
  if (errors.length) return { ok: false, reason: `Not a recipe FreshPrep can read: ${errors.slice(0, 3).join('; ')}` };
  const x = payload as ExchangeRecipe;

  const libraryAdds: Record<string, FoodRecord> = {};
  const coreIngredients: Ingredient[] = [];
  for (const ing of x.ingredients) {
    const name = ing.name.trim();
    if (!name) continue;
    const quantity = quantityFor(ing);
    const category = (CATEGORY_ORDER as readonly string[]).includes(ing.category) ? ing.category : categorizeIngredient(name);
    const nutrition = nutritionFor(ing, quantity, ctx.library, libraryAdds);
    coreIngredients.push({ id: ctx.newId(), name, quantity, category, ...(nutrition ? { nutrition } : {}) });
  }
  if (!coreIngredients.length) return { ok: false, reason: 'The recipe has no ingredients FreshPrep can use' };

  // A "New" tag would stay forever and look like the New mark, which goes away once opened.
  const tags = [...new Set(x.tags.map((t) => t.trim()).filter((t) => t && t !== 'New'))];
  const recipe = cleanRecipeDetails({
    id: ctx.newId(),
    name: x.name.trim(),
    description: x.description.trim(),
    type: 'standard',
    serves: Math.max(1, Math.round(x.servings.count)),
    ...(x.servings.estimated ? { servesEstimated: true } : {}),
    tags,
    steps: x.steps,
    image: x.image,
    minutes: x.minutes,
    origin: { app: x.origin.app, id: x.origin.id, ...(x.origin.url ? { url: x.origin.url } : {}) },
    coreIngredients,
    variants: [],
  });
  const withImport: Recipe = { ...recipe, hubImport: { handoffId: ctx.handoffId, importedAt: ctx.now, fingerprint: '' } };
  withImport.hubImport!.fingerprint = recipeFingerprint(withImport);
  return { ok: true, recipe: withImport, libraryAdds };
}

/**
 * What counts as "edited": name, description, servings, ingredients, variants and cooking details.
 * Tags don't count, so adding or removing one isn't an edit.
 */
export function recipeFingerprint(r: Recipe): string {
  return JSON.stringify([
    r.name, r.description, r.serves, r.steps ?? [], r.image ?? '', r.minutes ?? 0,
    r.coreIngredients.map((i) => [i.name, i.quantity, i.category ?? '', i.nutrition?.fdcId ?? 0, i.nutrition?.gramsPerUnit ?? 0]),
    r.variants.map((v) => [v.name, v.additionalIngredients.map((i) => [i.name, i.quantity])]),
  ]);
}

export function isEditedSinceImport(r: Recipe): boolean {
  return !!r.hubImport && recipeFingerprint(r) !== r.hubImport.fingerprint;
}
