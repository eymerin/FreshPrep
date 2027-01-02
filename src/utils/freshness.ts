import { mealWord as meals } from './servings';

/** The Schedule page's line about food that is past its date or close to it. null when there is none. */
export function freshnessMessage(expired: number, expiring: number): string | null {
  if (expired > 0 && expiring > 0) {
    return `${meals(expired)} expired: check and toss. ${meals(expiring)} expiring soon: eat ${expiring !== 1 ? 'these' : 'this'} first.`;
  }
  if (expired > 0) return `${meals(expired)} ${expired !== 1 ? 'have' : 'has'} expired. Check ${expired !== 1 ? 'them' : 'it'}, then toss what's gone bad.`;
  if (expiring > 0) return `${meals(expiring)} expiring soon. Eat ${expiring !== 1 ? 'these' : 'this'} first.`;
  return null;
}
