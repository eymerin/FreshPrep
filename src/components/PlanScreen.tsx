import { useState, useEffect, useRef } from 'react';
import { canUndoShopping, useAppStore } from '../store';
import { useShoppingDone } from '../store/shoppingDone';
import { useBackClose } from '../hooks/back';
import { searchRecipes } from '../utils/searchRecipes';
import { PlanEntry, Recipe } from '../types';
import { scaleQuantity } from '../utils/scale';
import { categorizeIngredient, categorizeSlotLabel, CATEGORY_ORDER } from '../utils/categorize';


// ── Helpers ───────────────────────────────────────────────────
function getEntrySummary(entry: PlanEntry, recipe: Recipe): string {
  if (recipe.type === 'composed' && recipe.slots) {
    const parts = recipe.slots
      .map((slot) => {
        const picks = entry.slotPicks[slot.id] || [];
        if (picks.length === 0) return null;
        return picks.length === 1 ? picks[0] : picks.join(' or ');
      })
      .filter(Boolean) as string[];
    if (parts.length === 0) return 'Nothing configured yet';
    if (parts.length < recipe.slots.length) return `${parts.length} of ${recipe.slots.length} components set`;
    return parts.join(' · ');
  } else {
    const selected = entry.selectedVariantIds;
    if (recipe.variants.length === 0 || selected.length === 0) return '';
    const names = recipe.variants.filter((v) => selected.includes(v.id)).map((v) => v.name);
    return names[0] ?? '';
  }
}

// ── Recipe picker modal ───────────────────────────────────────
function RecipePicker({ onSelect, onClose, onNavigate }: {
  onSelect: (id: string) => void;
  onClose: () => void;
  onNavigate: (tab: string) => void;
}) {
  const recipes = useAppStore((s) => s.recipes);
  const [query, setQuery] = useState('');
  const shown = searchRecipes(recipes, query);
  useBackClose(onClose);
  return (
    <div className="fixed inset-0 bg-black/70 flex items-end sm:items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-brand-surface border border-brand-muted/15 rounded-xl w-full max-w-sm shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-brand-muted/10 flex items-center justify-between">
          <h3 className="font-semibold text-brand-muted">Add to Plan</h3>
          <button onClick={onClose} aria-label="Close" className="min-w-[44px] min-h-[44px] -m-2.5 flex items-center justify-center text-brand-muted/75 hover:text-brand-muted text-lg leading-none">×</button>
        </div>
        {recipes.length > 10 && (
          <div className="px-4 pt-4">
            <input value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Search recipes, ingredients…" aria-label="Search recipes"
              className="w-full bg-brand-bg border border-brand-muted/20 rounded-lg px-3 py-2.5 text-sm text-brand-muted placeholder:text-brand-muted/75 focus:outline-none focus:border-brand-accent/60" />
          </div>
        )}
        <div className="p-4 space-y-2 max-h-80 overflow-y-auto">
          {recipes.length > 0 && shown.length === 0 && <p className="py-4 text-center text-sm text-brand-muted/75">No recipes match your search.</p>}
          {recipes.length === 0 ? (
            <div className="py-6 text-center space-y-3">
              <p className="text-sm text-brand-muted/80">No recipes yet.</p>
              <p className="text-xs text-brand-muted/75">Build your first recipe, then come back to plan your week.</p>
              <button
                onClick={() => { onClose(); onNavigate('recipes'); }}
                className="mt-1 text-sm text-brand-accent-text font-medium"
              >
                Go to Recipes →
              </button>
            </div>
          ) : (
            shown.map((r) => (
              <button
                key={r.id}
                onClick={() => { onSelect(r.id); onClose(); }}
                className="w-full text-left px-3 py-3 rounded-lg border border-brand-muted/15 hover:border-brand-accent hover:bg-brand-accent/10 transition-colors"
              >
                <p className="text-sm font-medium text-brand-muted">{r.name}</p>
                <p className="text-xs text-brand-muted/75 mt-0.5">
                  {r.type === 'composed'
                    ? '1 meal per build'
                    : `Makes ${r.serves ?? 4} meals`}
                </p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ── Collapsible plan entry card ───────────────────────────────
function EntryCard({ entry, recipe, entryNumber }: { entry: PlanEntry; recipe: Recipe; entryNumber: number }) {
  const collapsed = useAppStore((s) => !!s.collapsedEntries[entry.id]);
  const toggleCollapsed = useAppStore((s) => s.toggleEntryCollapsed);
  const toggleVariant = useAppStore((s) => s.togglePlanVariant);
  const toggleSlot = useAppStore((s) => s.togglePlanSlotOption);
  const removeEntry = useAppStore((s) => s.removePlanEntry);
  const sameRecipeCount = useAppStore((s) => s.planEntries.filter((e) => e.recipeId === entry.recipeId).length);
  const updateServings = useAppStore((s) => s.updatePlanServings);
  const hasContent = recipe.type === 'composed' ? (recipe.slots?.length ?? 0) > 0 : recipe.variants.length > 0;
  const summary = getEntrySummary(entry, recipe);

  return (
    <div className="bg-brand-surface rounded-lg border border-brand-muted/15 overflow-hidden">
      {/* Header — always visible */}
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          onClick={() => hasContent && toggleCollapsed(entry.id)}
          className={`flex-1 text-left min-w-0 ${!hasContent ? 'cursor-default' : ''}`}
        >
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-brand-muted">
              {recipe.name}{sameRecipeCount > 1 ? ` — Meal ${entryNumber}` : ''}
            </p>
            {hasContent && (
              <span className="text-brand-muted/75 text-xs">{collapsed ? '▼' : '▲'}</span>
            )}
          </div>
          {hasContent && collapsed && summary && (
            <p className="text-xs text-brand-muted/75 mt-0.5 truncate">{summary}</p>
          )}
        </button>

        {/* Serving counter */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => updateServings(entry.id, Math.max(1, entry.servings - 1))}
            className="w-11 h-11 rounded border border-brand-muted/20 text-brand-muted/75 hover:border-brand-accent hover:text-brand-accent-text flex items-center justify-center text-sm leading-none transition-colors"
          >−</button>
          <span className="text-sm font-medium text-brand-muted w-5 text-center">{entry.servings}</span>
          <button
            onClick={() => updateServings(entry.id, entry.servings + 1)}
            className="w-11 h-11 rounded border border-brand-muted/20 text-brand-muted/75 hover:border-brand-accent hover:text-brand-accent-text flex items-center justify-center text-sm leading-none transition-colors"
          >+</button>
          <span className="text-xs text-brand-muted/75 ml-0.5">meals</span>
        </div>

        <button onClick={() => removeEntry(entry.id)} aria-label="Remove from plan" className="min-w-[44px] min-h-[44px] -m-2.5 flex items-center justify-center text-brand-muted/75 hover:text-red-400 transition-colors text-xl leading-none shrink-0">×</button>
      </div>

      {/* Body — only shown when there is content and not collapsed */}
      {hasContent && !collapsed && (
        <div className="border-t border-brand-muted/10 px-4 py-3 space-y-4">
          {recipe.type === 'composed' && recipe.slots ? (
            <>
              {recipe.slots.map((slot) => {
                const picked = entry.slotPicks[slot.id] || [];
                return (
                  <div key={slot.id}>
                    <p className="text-xs font-semibold text-brand-muted/75 uppercase tracking-wide mb-2">{slot.label}</p>
                    <div className="flex flex-wrap gap-2">
                      {slot.options.map((opt) => (
                        <button
                          key={opt.name}
                          onClick={() => toggleSlot(entry.id, slot.id, opt.name)}
                          className={`px-3 py-1.5 rounded-lg border text-xs transition-colors ${
                            picked.includes(opt.name)
                              ? 'bg-brand-accent text-white border-brand-accent'
                              : 'bg-brand-bg text-brand-muted/80 border-brand-muted/20 hover:border-brand-accent/50'
                          }`}
                        >
                          {opt.name}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </>
          ) : recipe.variants.length > 0 ? (
            <div>
              <p className="text-[11px] text-brand-muted/75 uppercase tracking-wide mb-2">Choose a variant</p>
              <div className="flex flex-wrap gap-2">
                {recipe.variants.map((variant) => {
                  const isSelected = entry.selectedVariantIds.includes(variant.id);
                  return (
                    <button
                      key={variant.id}
                      onClick={() => toggleVariant(entry.id, variant.id)}
                      className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors text-left ${
                        isSelected
                          ? 'border-brand-accent bg-brand-accent text-white'
                          : 'border-brand-muted/20 bg-brand-bg text-brand-muted/80 hover:border-brand-accent/50 hover:text-brand-muted'
                      }`}
                    >
                      {variant.name}
                    </button>
                  );
                })}
              </div>
              {entry.selectedVariantIds.length === 0 && (
                <p className="text-xs text-brand-muted/75 mt-2">Pick one to include its ingredients in the shopping list.</p>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

// ── Shopping list ─────────────────────────────────────────────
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

/** Asked when something isn't ticked: it may be at home already, or out of stock. */
function FinishAnyway({ missing, onFinish, onClose }: { missing: string[]; onFinish: () => void; onClose: () => void }) {
  useBackClose(onClose);
  return (
    <div className="fixed inset-0 bg-black/70 flex items-end sm:items-center justify-center z-50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="finish-title"
        className="bg-brand-surface border border-brand-muted/15 rounded-xl w-full max-w-sm shadow-2xl p-5" onClick={(e) => e.stopPropagation()}>
        <h3 id="finish-title" className="font-semibold text-brand-muted">
          {missing.length} item{missing.length !== 1 ? 's' : ''} not ticked
        </h3>
        <p className="text-sm text-brand-muted/80 mt-1.5">Finish if you already have {missing.length !== 1 ? 'them' : 'it'} or can cook without.</p>
        <ul className="mt-3 max-h-48 overflow-y-auto rounded-lg border border-brand-muted/15 divide-y divide-brand-muted/10">
          {missing.map((name, i) => <li key={i} className="px-3 py-2 text-sm text-brand-muted">{name}</li>)}
        </ul>
        <div className="flex gap-2 mt-4">
          <button autoFocus onClick={onClose}
            className="flex-1 min-h-[44px] rounded-lg border border-brand-muted/20 text-sm font-semibold text-brand-muted/80 hover:text-brand-muted transition-colors">Keep shopping</button>
          <button onClick={onFinish}
            className="flex-1 min-h-[44px] rounded-lg bg-brand-accent text-white text-sm font-semibold hover:bg-brand-accent/80 transition-colors">Finish anyway</button>
        </div>
      </div>
    </div>
  );
}

/** After Finish Shopping: where the meals went, the way there, and undo. */
function ShoppingDoneCard({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const done = useShoppingDone((s) => s.done);
  const clear = useShoppingDone((s) => s.clear);
  const undo = useAppStore((s) => s.undoFinishShopping);
  const setSubTab = useAppStore((s) => s.setPlanSubTab);
  if (!done) return null;
  const n = done.moved.length;
  if (n === 0) return (
    <div role="status" className="mb-5 bg-brand-surface rounded-xl border border-brand-warm/40 p-4">
      <p className="text-base font-semibold text-brand-muted">Nothing moved to Prep yet</p>
      <p className="text-sm text-brand-muted/80 mt-1">Pick a variant or build first for {done.kept.join(', ')}.</p>
      <button onClick={() => { clear(); setSubTab('picks'); }}
        className="mt-3 w-full min-h-[44px] bg-brand-accent text-white rounded-lg text-sm font-semibold hover:bg-brand-accent/80 transition-colors">Pick now</button>
    </div>
  );
  return (
    <div role="status" className="mb-5 bg-brand-surface rounded-xl border border-brand-accent/25 p-4">
      <p className="text-base font-semibold text-brand-muted">{n} meal{n !== 1 ? 's' : ''} moved to Prep</p>
      <p className="text-sm text-brand-muted/80 mt-1">{done.moved.map((m) => m.recipeName).join(', ')}. Mark {n !== 1 ? 'them' : 'it'} as prepped there once you've cooked.</p>
      {done.kept.length > 0 && (
        <p className="text-sm text-brand-muted/80 mt-1">Still in your plan: {done.kept.join(', ')}. Pick a variant or build first.</p>
      )}
      <div className="flex gap-2 mt-3">
        <button onClick={() => { clear(); onNavigate('prep'); }}
          className="flex-1 min-h-[44px] bg-brand-accent text-white rounded-lg text-sm font-semibold hover:bg-brand-accent/80 transition-colors">Go to Prep →</button>
        <button onClick={undo}
          className="px-5 min-h-[44px] rounded-lg border border-brand-muted/20 text-sm font-semibold text-brand-accent-text">Undo</button>
      </div>
    </div>
  );
}

function ShoppingTab({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const planEntries = useAppStore((s) => s.planEntries);
  const recipes = useAppStore((s) => s.recipes);
  const finishShopping = useAppStore((s) => s.finishShopping);
  const lastDone = useShoppingDone((s) => s.done);
  // Gone once one of the meals was prepped: the message is old by then, and undo no longer possible.
  const done = useAppStore((s) => !!lastDone && canUndoShopping(s, lastDone));
  const [confirming, setConfirming] = useState(false);
  const shoppingGrabbed = useAppStore((s) => s.shoppingGrabbed);
  const shoppingChosen = useAppStore((s) => s.shoppingChosen);
  const shoppingCollapsed = useAppStore((s) => s.shoppingCollapsed);
  const setShoppingGrabbed = useAppStore((s) => s.setShoppingGrabbed);
  const setShoppingChosen = useAppStore((s) => s.setShoppingChosen);
  const setShoppingCollapsed = useAppStore((s) => s.setShoppingCollapsed);

  const sortMode = useAppStore((s) => s.shoppingSortMode);
  const setSortMode = useAppStore((s) => s.setShoppingSortMode);

  // Derive a Set for O(1) lookups
  const grabbed = new Set(shoppingGrabbed);
  const chosen = shoppingChosen;
  const collapsedSections = shoppingCollapsed;

  const grabbedRef = useRef(grabbed);
  const chosenRef = useRef(chosen);
  // Tracks sections the user manually expanded after completion — exempt from auto-collapse
  const userExpandedRef = useRef<Set<string>>(new Set());
  grabbedRef.current = grabbed;
  chosenRef.current = chosen;

  function toggleGrabbed(key: string) {
    const next = new Set(shoppingGrabbed);
    next.has(key) ? next.delete(key) : next.add(key);
    setShoppingGrabbed([...next]);
  }

  function toggleMergedGrabbed(keys: string[]) {
    const next = new Set(shoppingGrabbed);
    const allIn = keys.every((k) => next.has(k));
    if (allIn) { keys.forEach((k) => next.delete(k)); }
    else { keys.forEach((k) => next.add(k)); }
    setShoppingGrabbed([...next]);
  }

  function chooseOption(groupKey: string, option: string) {
    setShoppingChosen({
      ...chosen,
      [groupKey]: chosen[groupKey] === option ? '' : option,
    });
  }

  function setCollapsedSections(val: Record<string, boolean> | ((prev: Record<string, boolean>) => Record<string, boolean>)) {
    if (typeof val === 'function') {
      setShoppingCollapsed(val(shoppingCollapsed));
    } else {
      setShoppingCollapsed(val);
    }
  }

  // Build sections
  type ShoppingItem =
    | { kind: 'single'; key: string; name: string; quantity?: string; category?: string }
    | { kind: 'merged'; mergedKeys: string[]; name: string; quantity?: string; sources: string[] }
    | { kind: 'group';  groupKey: string; label: string; options: string[] }
    | { kind: 'header'; key: string; label: string };

  type Section = { title: string; items: ShoppingItem[] };
  const sections: Section[] = [];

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

  const displaySections = sortMode === 'category' ? categorySections : sections;

  // Auto-collapse sections when all items are complete
  useEffect(() => {
    setCollapsedSections((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const section of displaySections) {
        const checkableItems = section.items.filter(i => i.kind !== 'header');
        const allDone = checkableItems.length > 0 && checkableItems.every((item) => {
          if (item.kind === 'single') return grabbedRef.current.has(item.key);
          if (item.kind === 'merged') return (item as { mergedKeys: string[] }).mergedKeys.every((k) => grabbedRef.current.has(k));
          return !!(chosenRef.current as Record<string, string>)[(item as { groupKey: string }).groupKey];
        });
        if (allDone && !next[section.title] && !userExpandedRef.current.has(section.title)) {
          next[section.title] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [grabbed, chosen]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggleSection(title: string) {
    setCollapsedSections((prev) => {
      const isCurrentlyCollapsed = !!prev[title];
      if (isCurrentlyCollapsed) {
        // User is manually expanding — protect from auto-collapse
        userExpandedRef.current.add(title);
      } else {
        // User is manually collapsing — remove protection
        userExpandedRef.current.delete(title);
      }
      return { ...prev, [title]: !prev[title] };
    });
  }

  const totalItems = displaySections.reduce((n, s) => n + s.items.filter(i => i.kind !== 'header').length, 0);
  const checkedItems = displaySections.reduce((n, s) =>
    n + s.items.filter(i => i.kind !== 'header').filter((item) => {
      if (item.kind === 'single') return grabbed.has(item.key);
      if (item.kind === 'merged') return (item as { mergedKeys: string[] }).mergedKeys.every((k) => grabbed.has(k));
      return !!(chosen as Record<string, string>)[(item as { groupKey: string }).groupKey];
    }).length, 0);
  const allChecked = totalItems > 0 && checkedItems === totalItems;

  const itemDone = (item: ShoppingItem) => {
    if (item.kind === 'single') return grabbed.has(item.key);
    if (item.kind === 'merged') return item.mergedKeys.every((k) => grabbed.has(k));
    return item.kind === 'group' && !!chosen[item.groupKey];
  };
  const missing = displaySections.flatMap((s) => s.items).flatMap((item) =>
    item.kind === 'header' || itemDone(item) ? [] : [item.kind === 'group' ? item.label : item.name]);

  function finish() {
    setConfirming(false);
    finishShopping();
    window.scrollTo(0, 0);
  }

  if (sections.length === 0 && done) return <ShoppingDoneCard onNavigate={onNavigate} />;
  if (sections.length === 0) {
    return (
      <div className="text-center py-16">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="text-brand-muted/20 mx-auto mb-4">
          <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
        <p className="font-medium text-brand-muted/80">No items yet</p>
        <p className="text-sm mt-1.5 text-brand-muted/75">Add meals in the Plan tab first.</p>
      </div>
    );
  }

  const grabCount = checkedItems;

  return (
    <div className="pb-20">
      {done && <ShoppingDoneCard onNavigate={onNavigate} />}
      {/* Sort toggle + status */}
      <div className="flex items-center justify-between mb-4">
        <p className="text-xs text-brand-muted/75">{grabCount} of {totalItems} checked</p>
        <div className="flex items-center gap-3">
          <div className="flex bg-brand-surface rounded-md border border-brand-muted/15 p-0.5">
            <button onClick={() => setSortMode('category')}
              className={`px-2.5 py-1 text-xs rounded font-medium transition-colors ${sortMode === 'category' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'}`}>
              By Category
            </button>
            <button onClick={() => setSortMode('recipe')}
              className={`px-2.5 py-1 text-xs rounded font-medium transition-colors ${sortMode === 'recipe' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'}`}>
              By Recipe
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {displaySections.map((section) => {
          const isCollapsed = !!collapsedSections[section.title];
          const checkable = section.items.filter(i => i.kind !== 'header');
          const sectionDone = checkable.length > 0 && checkable.every(itemDone);
          return (
          <div key={section.title}>
            {/* Section header — always visible, clickable */}
            <button
              onClick={() => toggleSection(section.title)}
              className="w-full flex items-center justify-between mb-2 group"
            >
              <p className={`text-xs font-semibold uppercase tracking-wide transition-colors ${sectionDone ? 'text-brand-accent-text' : 'text-brand-muted/75'}`}>
                {section.title}{sectionDone ? ' ✓' : ''}
              </p>
              <span className="text-brand-muted/75 text-xs group-hover:text-brand-muted transition-colors">
                {isCollapsed ? '▼' : '▲'}
              </span>
            </button>

            {!isCollapsed && (
            <div className="bg-brand-surface rounded-lg border border-brand-muted/15 overflow-hidden divide-y divide-brand-muted/10">
              {section.items.map((item) => {
                const recipeLabel = sortMode === 'category' ? (item as { recipeLabel?: string }).recipeLabel : undefined;
                // Variant section header — non-interactive label
                if (item.kind === 'header') {
                  return (
                    <div key={item.key} className="px-4 pt-3 pb-1 bg-brand-raised/30">
                      <p className="text-[11px] font-semibold text-brand-muted/75 uppercase tracking-wide">{item.label}</p>
                    </div>
                  );
                }

                if (item.kind === 'single') {
                  const isGrabbed = grabbed.has(item.key);
                  return (
                    <button
                      key={item.key}
                      role="checkbox"
                      aria-checked={isGrabbed}
                      onClick={() => toggleGrabbed(item.key)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-brand-muted/5 transition-colors"
                    >
                      <div className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        isGrabbed ? 'bg-brand-accent border-brand-accent' : 'border-brand-muted/60'
                      }`}>
                        {isGrabbed && <span aria-hidden="true" className="text-white text-xs font-bold">✓</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className={`text-sm transition-colors ${isGrabbed ? 'text-brand-muted/75 line-through' : 'text-brand-muted'}`}>
                          {item.name}
                        </span>
                        {recipeLabel && (
                          <span className="ml-2 text-xs text-brand-muted/75">{recipeLabel}</span>
                        )}
                      </div>
                      {item.quantity && (
                        <span className={`text-xs shrink-0 text-brand-muted/75`}>
                          {item.quantity}
                        </span>
                      )}
                    </button>
                  );
                }

                if (item.kind === 'merged') {
                  const mItem = item as { kind: 'merged'; mergedKeys: string[]; name: string; quantity?: string; sources: string[] };
                  const allGrabbed = mItem.mergedKeys.every((k) => grabbed.has(k));
                  return (
                    <button
                      key={mItem.mergedKeys.join('::')}
                      role="checkbox"
                      aria-checked={allGrabbed}
                      onClick={() => toggleMergedGrabbed(mItem.mergedKeys)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-brand-muted/5 transition-colors"
                    >
                      <div className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        allGrabbed ? 'bg-brand-accent border-brand-accent' : 'border-brand-muted/60'
                      }`}>
                        {allGrabbed && <span aria-hidden="true" className="text-white text-xs font-bold">✓</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className={`text-sm transition-colors ${allGrabbed ? 'text-brand-muted/75 line-through' : 'text-brand-muted'}`}>
                          {mItem.name}
                        </span>
                      </div>
                      {mItem.quantity && (
                        <span className={`text-xs shrink-0 text-brand-muted/75`}>
                          {mItem.quantity}
                        </span>
                      )}
                    </button>
                  );
                }

                // Flexible group
                const pickedOption = chosen[item.groupKey] || '';

                // Collapsed: selection made — show as a single regular row
                if (pickedOption) {
                  return (
                    <button
                      key={item.groupKey}
                      onClick={() => chooseOption(item.groupKey, pickedOption)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-brand-muted/5 transition-colors"
                    >
                      <div className="w-5 h-5 rounded border bg-brand-accent border-brand-accent flex items-center justify-center shrink-0">
                        <span className="text-brand-muted text-xs font-bold">✓</span>
                      </div>
                      <span className="flex-1 text-sm text-brand-muted">{pickedOption}</span>
                    </button>
                  );
                }

                // Expanded: no selection yet — show all options with indent
                return (
                  <div key={item.groupKey} className="px-4 py-3">
                    <p className="text-xs text-brand-muted/75 mb-2">Select a {item.label}</p>
                    <div className="space-y-1.5 pl-3 border-l border-brand-muted/15">
                      {item.options.map((opt) => (
                        <button
                          key={opt}
                          onClick={() => chooseOption(item.groupKey, opt)}
                          className="w-full flex items-center gap-3 py-2 text-left hover:bg-brand-muted/5 transition-colors rounded-md px-2"
                        >
                          <div className="w-5 h-5 rounded border border-brand-muted/60 flex items-center justify-center shrink-0" />
                          <span className="text-sm text-brand-muted">{opt}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>
          );
        })}
      </div>

      {/* Floating CTA — positioned above tab bar with iOS safe area clearance */}
      <div
        className="fixed left-0 right-0 px-6 pointer-events-none"
        style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="max-w-4xl mx-auto pointer-events-auto">
          <button
            onClick={() => (allChecked ? finish() : setConfirming(true))}
            className={`w-full py-3 rounded-xl text-sm font-semibold shadow-lg transition-all ${
              allChecked
                ? 'bg-brand-accent text-white shadow-brand-accent/20'
                : 'bg-brand-surface text-brand-muted/80 border border-brand-muted/20 hover:text-brand-muted'
            }`}
          >
            Finish Shopping
          </button>
        </div>
      </div>
      {confirming && <FinishAnyway missing={missing} onFinish={finish} onClose={() => setConfirming(false)} />}
    </div>
  );
}

// ── Root ──────────────────────────────────────────────────────
export default function PlanScreen({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const subTab = useAppStore((s) => s.planSubTab);
  const setSubTab = useAppStore((s) => s.setPlanSubTab);
  const [showPicker, setShowPicker] = useState(false);
  const planEntries = useAppStore((s) => s.planEntries);
  const addPlanEntry = useAppStore((s) => s.addPlanEntry);
  const recipes = useAppStore((s) => s.recipes);

  const totalShoppingItems = planEntries.reduce((total, entry) => {
    const recipe = recipes.find((r) => r.id === entry.recipeId);
    if (!recipe) return total;
    if (recipe.type === 'composed') {
      return total + (recipe.slots || []).filter((s) => (entry.slotPicks[s.id] || []).length > 0).length;
    }
    return total + recipe.coreIngredients.length +
      recipe.variants.filter((v) => entry.selectedVariantIds.includes(v.id))
        .reduce((n, v) => n + v.additionalIngredients.length, 0);
  }, 0);

  const entryNumbers: Record<string, number> = {};
  const entryNumberMap: Record<string, number> = {};
  for (const entry of planEntries) {
    entryNumbers[entry.recipeId] = (entryNumbers[entry.recipeId] || 0) + 1;
    entryNumberMap[entry.id] = entryNumbers[entry.recipeId];
  }

  const planContent = (
    <div>
      {/* Total meals counter */}
      {planEntries.length > 0 && (() => {
        const totalMeals = planEntries.reduce((sum, e) => sum + e.servings, 0);
        return (
          <div className="flex items-center justify-between mb-4 px-3 py-2.5 bg-brand-surface rounded-lg border border-brand-muted/15">
            <p className="text-sm font-medium text-brand-muted">{totalMeals} meals planned</p>
            <p className="text-xs text-brand-muted/75">{planEntries.length} recipe{planEntries.length !== 1 ? 's' : ''}</p>
          </div>
        );
      })()}

      <button
        onClick={() => setShowPicker(true)}
        className="w-full mb-4 py-2.5 rounded-lg border border-dashed border-brand-muted/25 text-sm text-brand-muted/75 hover:border-brand-accent/50 hover:text-brand-accent-text transition-colors"
      >
        + Add a meal to this week's plan
      </button>

      {planEntries.length === 0 && (
        <div className="text-center py-12">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="text-brand-muted/20 mx-auto mb-4">
            <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
            <rect x="9" y="3" width="6" height="4" rx="1" />
            <line x1="9" y1="12" x2="15" y2="12" />
            <line x1="9" y1="16" x2="12" y2="16" />
          </svg>
          {recipes.length === 0 ? (
            <>
              <p className="font-medium text-brand-muted/80">No recipes yet</p>
              <p className="text-sm mt-1.5 text-brand-muted/75 max-w-xs mx-auto">
                Build your first recipe before planning your week.
              </p>
              <button
                onClick={() => onNavigate('recipes')}
                className="mt-4 text-sm font-medium text-brand-accent-text hover:text-brand-accent-text transition-colors"
              >
                Go to Recipes →
              </button>
            </>
          ) : (
            <>
              <p className="font-medium text-brand-muted/80">Nothing planned yet</p>
            </>
          )}
        </div>
      )}

      <div className="space-y-3">
        {planEntries.map((entry) => {
          const recipe = recipes.find((r) => r.id === entry.recipeId);
          if (!recipe) return null;
          return (
            <EntryCard
              key={entry.id}
              entry={entry}
              recipe={recipe}
              entryNumber={entryNumberMap[entry.id]}
            />
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="lg:grid lg:grid-cols-[1fr_420px] lg:gap-8 lg:items-start">
      {/* Left column: plan entries */}
      <div>
        {/* Mobile toggle — hidden on desktop */}
        <div className="lg:hidden flex bg-brand-surface rounded-lg border border-brand-muted/15 p-1 mb-5">
          <button
            onClick={() => setSubTab('picks')}
            className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
              subTab === 'picks' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'
            }`}
          >
            What to Prep
          </button>
          <button
            onClick={() => setSubTab('shopping')}
            className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
              subTab === 'shopping' ? 'bg-brand-raised text-brand-muted' : 'text-brand-muted/75 hover:text-brand-muted'
            }`}
          >
            Shopping List
            {totalShoppingItems > 0 && (
              <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 text-xs bg-brand-warm text-brand-muted dark:text-brand-bg rounded-full font-semibold">
                {totalShoppingItems}
              </span>
            )}
          </button>
        </div>

        {/* On mobile: show picks or shopping per subTab. On desktop: always show plan entries */}
        <div className="lg:block">
          {/* Desktop always shows plan; mobile shows plan only when subTab === 'picks' */}
          <div className={subTab === 'picks' ? 'block' : 'hidden lg:block'}>
            {planContent}
          </div>
          {/* Mobile-only shopping tab */}
          <div className={subTab === 'shopping' ? 'block lg:hidden' : 'hidden'}>
            <ShoppingTab onNavigate={onNavigate} />
          </div>
        </div>
      </div>

      {/* Right column: desktop always-visible shopping list */}
      <div className="hidden lg:block sticky top-6">
        <div className="bg-brand-surface rounded-xl border border-brand-muted/15 overflow-hidden">
          <div className="px-4 py-3 border-b border-brand-muted/10 flex items-center justify-between">
            <p className="text-sm font-semibold text-brand-muted">Shopping List</p>
            {totalShoppingItems > 0 && (
              <span className="text-xs font-semibold text-brand-warm-text">{totalShoppingItems} items</span>
            )}
          </div>
          <div className="max-h-[calc(100vh-12rem)] overflow-y-auto">
            <ShoppingTab onNavigate={onNavigate} />
          </div>
        </div>
      </div>

      {showPicker && (
        <RecipePicker
          onSelect={(id) => addPlanEntry(id)}
          onClose={() => setShowPicker(false)}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}
