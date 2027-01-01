// What's on the shopping list: every ingredient the plan needs, by recipe or by store section.

import type { PlanEntry, Recipe } from '../types';
import { categorizeIngredient, categorizeSlotLabel, CATEGORY_ORDER } from './categorize';
import { scaleQuantity } from './scale';

export type ShoppingItem =
  | { kind: 'single'; key: string; name: string; quantity?: string; category?: string }
  | { kind: 'merged'; mergedKeys: string[]; name: string; quantity?: string; sources: string[] }
  | { kind: 'group';  groupKey: string; label: string; options: string[] }
  | { kind: 'header'; key: string; label: string };
export type ShoppingSection = { title: string; items: (ShoppingItem & { recipeLabel?: string })[] };

export function shoppingItemDone(item: ShoppingItem, ticked: Set<string>, chosen: Record<string, string>): boolean {
  if (item.kind === 'single') return ticked.has(item.key);
  if (item.kind === 'merged') return item.mergedKeys.every((k) => ticked.has(k));
  return item.kind === 'group' && !!chosen[item.groupKey];
}

/** How many rows there are to tick, and how many are. */
export function countShopping(sections: ShoppingSection[], ticked: Set<string>, chosen: Record<string, string>): { total: number; done: number } {
  const rows = sections.flatMap((s) => s.items).filter((i) => i.kind !== 'header');
  return { total: rows.length, done: rows.filter((i) => shoppingItemDone(i, ticked, chosen)).length };
}

function consolidateQuantities(quantities: string[]): string {
  if (quantities.length === 0) return '';
  if (quantities.length === 1) return quantities[0] ?? '';
  const parsed = quantities.map((q) => {
    if (!q) return null;
    const m = q.match(/^(\d+\/\d+|\d*\.?\d+)\s*(.*)/);
    if (!m) return null;
    const numStr = m[1].trim();
    const unit = m[2].trim();
    const num = numStr.includes('/')
      ? (() => { const [a, b] = numStr.split('/').map(Number); return a / b; })()
      : parseFloat(numStr);
    return { num, unit };
  });
  if (parsed.every((p) => p !== null)) {
    const units = parsed.map((p) => p!.unit);
    if (units.every((u) => u === units[0])) {
      const total = parsed.reduce((s, p) => s + p!.num, 0);
      const fmt = Number.isInteger(total) ? total.toString() : parseFloat(total.toFixed(2)).toString();
      return units[0] ? `${fmt} ${units[0]}` : fmt;
    }
  }
  return quantities.filter(Boolean).join(' + ');
}

export function shoppingSections(planEntries: PlanEntry[], recipes: Recipe[], sortMode: 'recipe' | 'category'): ShoppingSection[] {
  const sections: ShoppingSection[] = [];

  const recipeCounts: Record<string, number> = {};
  for (const e of planEntries) {
    recipeCounts[e.recipeId] = (recipeCounts[e.recipeId] || 0) + 1;
  }
  const recipeSeen: Record<string, number> = {};

  for (const entry of planEntries) {
    const recipe = recipes.find((r) => r.id === entry.recipeId);
    if (!recipe) continue;

    recipeSeen[entry.recipeId] = (recipeSeen[entry.recipeId] || 0) + 1;
    const mealNum = recipeSeen[entry.recipeId];
    const base = recipeCounts[entry.recipeId] > 1 ? `${recipe.name} — Meal ${mealNum}` : recipe.name;
    const title = entry.servings > 1 ? `${base} (×${entry.servings})` : base;

    // Scale quantities so shopping list shows what you actually need for the planned servings.
    // e.g. Bolognese (serves 6) planned at 6 → scale ×1. Planned at 12 → scale ×2.
    const scaleFactor = entry.servings / Math.max(1, recipe.serves ?? 1);
    const scale = (q: string) => scaleQuantity(q, scaleFactor);
    const items: ShoppingItem[] = [];

    if (recipe.type === 'composed' && recipe.slots) {
      for (const slot of recipe.slots) {
        const picks = entry.slotPicks[slot.id] || [];
        if (picks.length === 0) continue;
        // Look up quantity for each picked option name
        const getQty = (name: string) => {
          const opt = slot.options.find((o) => o.name === name);
          return opt ? scale(opt.quantity) : undefined;
        };
        if (picks.length === 1) {
          const slotOpt = slot.options.find((o) => o.name === picks[0]);
          items.push({ kind: 'single', key: `${entry.id}-${slot.id}-${picks[0]}`, name: picks[0], quantity: getQty(picks[0]), category: slotOpt?.category });
        } else {
          // Multiple picks for this slot — show ALL as individual checkable items.
          // Same pattern as multi-variant: a header for context, individual checkboxes underneath.
          items.push({ kind: 'header', key: `${entry.id}::slot-header::${slot.id}`, label: slot.label });
          for (const name of picks) {
            const slotOpt = slot.options.find((o) => o.name === name);
            items.push({ kind: 'single', key: `${entry.id}-${slot.id}-${name}`, name, quantity: getQty(name), category: slotOpt?.category });
          }
        }
      }
    } else {
      for (const ing of recipe.coreIngredients) {
        items.push({ kind: 'single', key: `${entry.id}-core-${ing.id}`, name: ing.name, quantity: scale(ing.quantity), category: ing.category });
      }
      const selectedVariants = recipe.variants.filter((v) => entry.selectedVariantIds.includes(v.id));
      if (selectedVariants.length === 1) {
        for (const ing of selectedVariants[0].additionalIngredients) {
          items.push({ kind: 'single', key: `${entry.id}-${selectedVariants[0].id}-${ing.id}`, name: ing.name, quantity: scale(ing.quantity), category: ing.category });
        }
      } else if (selectedVariants.length > 1) {
        // Each variant needs ALL its ingredients — show a non-interactive header
        // per variant followed by individual checkable items, not a pick-one group.
        selectedVariants.forEach((variant) => {
          items.push({ kind: 'header', key: `${entry.id}::variant-header::${variant.id}`, label: variant.name });
          for (const ing of variant.additionalIngredients) {
            items.push({ kind: 'single', key: `${entry.id}-${variant.id}-${ing.id}`, name: ing.name, quantity: scale(ing.quantity), category: ing.category });
          }
        });
      }
    }

    if (items.length > 0) sections.push({ title, items });
  }

  // ── Build category-grouped view ───────────────────────────
  type CatItem = ShoppingItem & { recipeLabel: string };
  const categoryMap: Record<string, CatItem[]> = {};

  for (const section of sections) {
    for (const item of section.items) {
      if (item.kind === 'header') continue;
      const cat = item.kind === 'single'
        ? (item.category || categorizeIngredient(item.name))
        : categorizeSlotLabel((item as { label: string }).label);
      if (!categoryMap[cat]) categoryMap[cat] = [];
      categoryMap[cat].push({ ...item, recipeLabel: section.title } as CatItem);
    }
  }

  const categorySections = CATEGORY_ORDER
    .filter((cat) => categoryMap[cat]?.length)
    .map((cat) => {
      const catItems = categoryMap[cat];
      // Consolidate single items that share the same ingredient name
      const singlesByName = new Map<string, CatItem[]>();
      const nonSingles: (ShoppingItem & { recipeLabel?: string })[] = [];
      for (const item of catItems) {
        if (item.kind !== 'single') { nonSingles.push(item); continue; }
        const k = (item as { name: string }).name.toLowerCase().trim();
        if (!singlesByName.has(k)) singlesByName.set(k, []);
        singlesByName.get(k)!.push(item as CatItem & { kind: 'single'; key: string; name: string; quantity?: string });
      }
      const consolidated: (ShoppingItem & { recipeLabel?: string })[] = [...nonSingles];
      for (const [, group] of singlesByName) {
        if (group.length === 1) {
          consolidated.push(group[0]);
        } else {
          const qtys = group.map((i) => (i as { quantity?: string }).quantity).filter((q): q is string => !!q);
          consolidated.push({
            kind: 'merged',
            mergedKeys: group.map((i) => (i as { key: string }).key),
            name: (group[0] as { name: string }).name,
            quantity: qtys.length ? consolidateQuantities(qtys) : undefined,
            sources: group.map((i) => (i as { recipeLabel: string }).recipeLabel),
          });
        }
      }
      return { title: cat, items: consolidated };
    });

  return sortMode === 'category' ? categorySections : sections;
}
