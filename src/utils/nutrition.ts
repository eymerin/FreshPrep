import { NutrientInfo, IngredientNutrition, Recipe } from '../types';
import { parseQuantity, quantityNumber } from './quantity';

/** The leading amount of a quantity ("1 1/2 cups" → 1.5, "½ tsp" → 0.5), or null. */
export function parseQtyNumber(quantity: string): number | null {
  return quantityNumber(quantity);
}

const WEIGHT_UNIT_GRAMS: Record<string, number> = {
  g: 1, gram: 1, grams: 1,
  oz: 28.3495, ounce: 28.3495, ounces: 28.3495,
  lb: 453.592, lbs: 453.592, pound: 453.592, pounds: 453.592,
  kg: 1000, kilogram: 1000, kilograms: 1000,
};

// When a quantity string contains a weight unit (e.g. "6 oz", "200g", "0.5 lb"),
// compute grams directly from it instead of using the qty × gramsPerUnit model.
// That model is designed for unit-based quantities ("1 breast", "2 cups") where
// gramsPerUnit encodes the weight of one piece. Multiplying "6 oz" × gramsPerUnit
// would treat 6 as a count of servings rather than an amount in ounces.
export function quantityToGrams(quantity: string, gramsPerUnit: number): number {
  const p = parseQuantity(quantity);
  // Only when the whole remainder is a weight unit ("6 oz", "200g"), as before.
  const unitGrams = p ? WEIGHT_UNIT_GRAMS[p.rest.toLowerCase().replace(/\.$/, '')] : undefined;
  // The middle of a range ("4-5 lb"), as Recipe Swipe counts it.
  if (p && unitGrams != null) return ((p.value + (p.valueMax ?? p.value)) / 2) * unitGrams;
  return (p?.value ?? 1) * gramsPerUnit;
}

function ingredientMacros(quantity: string, nutrition: IngredientNutrition): NutrientInfo {
  const grams = quantityToGrams(quantity, nutrition.gramsPerUnit);
  const f = grams / 100;
  return {
    calories: nutrition.per100g.calories * f,
    protein:  nutrition.per100g.protein  * f,
    carbs:    nutrition.per100g.carbs    * f,
    fat:      nutrition.per100g.fat      * f,
  };
}

export function sumNutrients(items: NutrientInfo[]): NutrientInfo {
  return items.reduce(
    (acc, n) => ({ calories: acc.calories + n.calories, protein: acc.protein + n.protein, carbs: acc.carbs + n.carbs, fat: acc.fat + n.fat }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
}

export function scaleNutrients(n: NutrientInfo, factor: number): NutrientInfo {
  return { calories: n.calories * factor, protein: n.protein * factor, carbs: n.carbs * factor, fat: n.fat * factor };
}

/** How many servings a recipe's amounts make. */
export const servesOf = (recipe: Recipe): number => Math.max(1, recipe.serves ?? (recipe.type === 'composed' ? 1 : 4));

/** "520 cal", "32g protein"…, or from one to another ("450–700 cal") when it depends on the picks. */
export function servingWords(n: NutrientInfo, max?: NutrientInfo | null): { value: string; label: string }[] {
  const between = (k: keyof NutrientInfo, unit: string) => {
    const [a, b] = [Math.round(n[k]), Math.round(max?.[k] ?? n[k])];
    return a === b ? `${a}${unit}` : `${a}–${b}${unit}`;
  };
  return [
    { value: between('calories', ''), label: 'cal' },
    { value: between('protein', 'g'), label: 'protein' },
    { value: between('carbs', 'g'), label: 'carbs' },
    { value: between('fat', 'g'), label: 'fat' },
  ];
}

const KEYS = ['calories', 'protein', 'carbs', 'fat'] as const;
const each = (of: (k: keyof NutrientInfo) => number) => Object.fromEntries(KEYS.map((k) => [k, of(k)])) as unknown as NutrientInfo;

/**
 * One serving of a recipe before it's cooked. `max` is there when it depends on a choice still open:
 * which variant, or what goes in each slot. Null when none of its ingredients has nutrition.
 */
export function servingOf(recipe: Recipe, chosen: { variantIds?: string[]; slotPicks?: Record<string, string[]> } = {}): { n: NutrientInfo; max?: NutrientInfo } | null {
  const known = (ings: { quantity: string; nutrition?: IngredientNutrition }[]) => ings.flatMap((i) => (i.nutrition ? [ingredientMacros(i.quantity, i.nutrition)] : []));
  // Each list holds the choices for one part of the meal.
  const parts: NutrientInfo[][] = [];
  if (recipe.type === 'composed') {
    for (const slot of recipe.slots ?? []) {
      const picks = chosen.slotPicks?.[slot.id] ?? [];
      const options = known(slot.options.filter((o) => picks.length === 0 || picks.includes(o.name)));
      if (options.length > 0) parts.push(options);
    }
  } else {
    const ids = chosen.variantIds ?? [];
    const variants = recipe.variants.filter((v) => ids.length === 0 || ids.includes(v.id)).map((v) => known(v.additionalIngredients));
    const core = known(recipe.coreIngredients);
    if (core.length > 0) parts.push([sumNutrients(core)]);
    if (variants.some((v) => v.length > 0)) parts.push(variants.map(sumNutrients));
  }
  if (parts.length === 0) return null;
  const end = (pick: (...v: number[]) => number) => each((k) => parts.reduce((sum, options) => sum + pick(...options.map((o) => o[k])), 0) / servesOf(recipe));
  const n = end(Math.min), max = end(Math.max);
  return KEYS.some((k) => max[k] !== n[k]) ? { n, max } : { n };
}

/**
 * Computes per-serving macros for a recipe at log time.
 * Returns null if no ingredients have nutrition data linked.
 * slotPicks is a resolved single-option map (slotId → optionName) for composed recipes.
 */
export function computeRecipeNutrientsPerServing(
  recipe: Recipe,
  servings: number,
  variantId?: string,
  slotPicks?: Record<string, string>,
): NutrientInfo | null {
  if (servings <= 0) return null;
  const parts: NutrientInfo[] = [];

  if (recipe.type === 'standard') {
    for (const ing of recipe.coreIngredients) {
      if (ing.nutrition) parts.push(ingredientMacros(ing.quantity, ing.nutrition));
    }
    if (variantId) {
      const variant = recipe.variants.find((v) => v.id === variantId);
      if (variant) {
        for (const ing of variant.additionalIngredients) {
          if (ing.nutrition) parts.push(ingredientMacros(ing.quantity, ing.nutrition));
        }
      }
    }
  } else if (recipe.type === 'composed' && slotPicks) {
    for (const slot of recipe.slots ?? []) {
      const picked = slotPicks[slot.id];
      if (!picked) continue;
      const opt = slot.options.find((o) => o.name === picked);
      if (opt?.nutrition) parts.push(ingredientMacros(opt.quantity, opt.nutrition));
    }
  }

  if (parts.length === 0) return null;
  return scaleNutrients(sumNutrients(parts), 1 / servings);
}

/**
 * Counts how many ingredients (core + variant-specific) in a standard recipe have nutrition linked.
 */
export function ingredientNutritionCoverage(recipe: Recipe, variantId?: string): { linked: number; total: number } {
  if (recipe.type !== 'standard') return { linked: 0, total: 0 };
  const allIngs = [
    ...recipe.coreIngredients,
    ...(variantId ? (recipe.variants.find((v) => v.id === variantId)?.additionalIngredients ?? []) : []),
  ];
  return { linked: allIngs.filter((i) => !!i.nutrition).length, total: allIngs.length };
}
