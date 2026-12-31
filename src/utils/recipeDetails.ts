import type { Recipe } from '../types';

/** Only http(s) links count as photos. Anything else (typos, data: URIs) is dropped. */
export function cleanImageUrl(value: string | undefined): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  try {
    const url = new URL(v);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** "Step 1: Chop" / "1. Chop" / "  Chop  " → "Chop". Blank lines are dropped. */
export function cleanSteps(steps: string[] | undefined): string[] | undefined {
  const out = (steps ?? [])
    .map((s) => s.replace(/^\s*(?:step\s*\d+\s*[:.)-]?|\d+\s*(?:\)|\.(?!\d)))\s*/i, '').trim())
    .filter(Boolean);
  return out.length ? out : undefined;
}

/** Splits text typed into the steps box, one step per line. */
export function stepsFromText(text: string): string[] | undefined {
  return cleanSteps(text.split(/\r?\n/));
}

export function cleanMinutes(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
}

/** Normalizes the optional cooking fields; empty ones are removed instead of stored. */
export function cleanRecipeDetails(recipe: Recipe): Recipe {
  const { steps, image, minutes, ...rest } = recipe;
  const s = cleanSteps(steps);
  const i = cleanImageUrl(image);
  const m = cleanMinutes(minutes);
  return { ...rest, ...(s ? { steps: s } : {}), ...(i ? { image: i } : {}), ...(m ? { minutes: m } : {}) };
}

/** "1 hr 15 min", "45 min". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
