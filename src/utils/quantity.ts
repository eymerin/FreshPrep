// One parser for every free-text quantity in the app ("1 1/2 cups", "½ tsp", "2-3 cloves", "200g"),
// used by both shopping-list scaling and nutrition. No React imports, so it runs under plain Node tests.

const UNICODE_FRACTIONS: Record<string, string> = {
  '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5',
  '⅘': '4/5', '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8',
};

/** "1½" → "1 1/2", "½" → "1/2", "1⁄2" (fraction slash) → "1/2". Everything else is left alone. */
export function normalizeFractions(text: string): string {
  return text
    .replace(/⁄/g, '/')
    .replace(/(\d)?\s*([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, (_, whole: string | undefined, frac: string) =>
      whole ? `${whole} ${UNICODE_FRACTIONS[frac]}` : UNICODE_FRACTIONS[frac],
    );
}

// A single number: mixed "1 1/2", fraction "1/2", or decimal/integer "1.5" / ".5".
const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+)`;
const LEADING = new RegExp(String.raw`^\s*(${NUM})(?:\s*(?:-|–|to)\s*(${NUM}))?(\s*)(.*)$`, 'i');

/** "1,000 g" → "1000 g", and the comma many countries write for a decimal point: "1,5 dl" → "1.5 dl". */
const readCommas = (text: string) =>
  text.replace(/^(\s*\d{1,3}),(\d{3})(?!\d)/, '$1$2').replace(/^(\s*\d+),(\d{1,2})(?!\d)/, '$1.$2');

function numberValue(s: string): number {
  const t = s.trim();
  const mixed = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = t.match(/^(\d+)\/(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  return parseFloat(t);
}

export type ParsedQuantity = {
  value: number;
  /** Upper end of a range like "2-3". */
  valueMax?: number;
  /** Whatever follows the number, e.g. "cups", "g", "medium onions". */
  rest: string;
  /** Whitespace between the number and the rest, so "200g" stays "400g" when scaled. */
  gap: string;
};

/** Reads the leading amount of a quantity. Null when it has none ("to taste", "a pinch"). */
export function parseQuantity(quantity: string): ParsedQuantity | null {
  if (!quantity) return null;
  const m = readCommas(normalizeFractions(quantity)).match(LEADING);
  if (!m) return null;
  const value = numberValue(m[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const max = m[2] !== undefined ? numberValue(m[2]) : undefined;
  return {
    value,
    ...(max !== undefined && Number.isFinite(max) && max > value ? { valueMax: max } : {}),
    rest: m[4].trim(),
    gap: m[4] ? (m[3] || '') : '',
  };
}

/** The leading amount as a number ("1 1/2 cups" → 1.5), or null. */
export function quantityNumber(quantity: string): number | null {
  return parseQuantity(quantity)?.value ?? null;
}

// Fractions cooks actually write. Tolerance absorbs float noise from scaling (e.g. 1/3 × 2).
const FRIENDLY: [number, string][] = [
  [1 / 8, '1/8'], [1 / 4, '1/4'], [1 / 3, '1/3'], [3 / 8, '3/8'], [1 / 2, '1/2'],
  [5 / 8, '5/8'], [2 / 3, '2/3'], [3 / 4, '3/4'], [7 / 8, '7/8'],
];

/** 1.5 → "1 1/2", 0.25 → "1/4", 3 → "3", 2.37 → "2.37". */
export function formatAmount(n: number): string {
  const whole = Math.floor(n + 1e-9);
  const frac = n - whole;
  if (frac < 0.01) return String(whole);
  if (frac > 0.99) return String(whole + 1);
  const hit = FRIENDLY.find(([v]) => Math.abs(frac - v) < 0.002);
  if (hit) return whole ? `${whole} ${hit[1]}` : hit[1];
  return String(parseFloat(n.toFixed(2)));
}

// The second amount in "1 lb 4 oz", "1 tbsp + 1 tsp" or "250g/9oz".
const SECOND = new RegExp(String.raw`^((?:(?:lbs?|pounds?)\s+(?=[\d\s/.]+oz\b|[\d\s/.]+ounces?\b))|(?:kg\s+(?=[\d\s/.]+g\b))|(?:[a-z]+\.?\s*(?:\+|\/|plus\b|and\b|&)\s*))(${NUM})(\s*[a-z].*)$`, 'i');

const PART_OF = new RegExp(String.raw`^(\D*\b(?:juice|zest|rind|peel)\s+of\s+)(${NUM})(.*)$`, 'i');

/** Multiplies the leading amount, or the count in "Juice of 2"; leaves the rest ("to taste") unchanged. */
export function scaleQuantity(qty: string, factor: number): string {
  if (factor === 1 || !qty) return qty;
  const p = parseQuantity(qty);
  if (!p) {
    const of = normalizeFractions(qty).match(PART_OF);
    return of ? of[1] + formatAmount(numberValue(of[2]) * factor) + of[3] : qty;
  }
  const amount = formatAmount(p.value * factor) + (p.valueMax !== undefined ? `-${formatAmount(p.valueMax * factor)}` : '');
  const second = p.rest.match(SECOND);
  const rest = second ? second[1] + formatAmount(numberValue(second[2]) * factor) + second[3] : p.rest;
  return rest ? `${amount}${p.gap}${rest}` : amount;
}
