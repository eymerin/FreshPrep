import { useAppStore } from '../store';
import { useBackClose } from '../hooks/back';
import type { PendingPrep } from '../types';
import { formatMinutes } from '../utils/recipeDetails';
import { mealWord } from '../utils/servings';
import { shoppingSections } from '../utils/shoppingList';
import CloseButton from './CloseButton';
import { Sheet } from './Motion';
import { StepList } from './RecipeCooking';

/** The recipe of a meal in the Prep queue, with amounts for the meals planned. */
export default function CookSheet({ pending, picks, onOpenRecipe, onClose }: {
  pending: PendingPrep; picks: Record<string, string>; onOpenRecipe: () => void; onClose: () => void;
}) {
  const recipe = useAppStore((s) => s.recipes.find((r) => r.id === pending.recipeId));
  useBackClose(onClose);
  if (!recipe) return null;

  // The same amounts as on the shopping list this came from.
  const items = shoppingSections([{
    id: pending.id, recipeId: recipe.id, servings: pending.servings,
    selectedVariantIds: pending.variantId ? [pending.variantId] : (pending.pendingVariants ?? []).map((v) => v.id),
    slotPicks: { ...pending.slotPicks, ...Object.fromEntries(Object.entries(picks).map(([slot, pick]) => [slot, [pick]])) },
  }], [recipe], 'recipe').flatMap((s) => s.items);

  return (
    <Sheet onClose={onClose} role="dialog" aria-modal="true" aria-labelledby="cook-title" className="max-h-[85vh] flex flex-col">
      <div className="px-5 py-4 border-b border-brand-raised/30 flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h3 id="cook-title" className="font-semibold text-brand-muted">{recipe.name}</h3>
          <p className="text-xs text-brand-muted/75 mt-0.5">
            For {mealWord(pending.servings)}{recipe.minutes ? ` · about ${formatMinutes(recipe.minutes)}` : ''}
          </p>
        </div>
        <CloseButton onClick={onClose} />
      </div>
      <div className="overflow-y-auto flex-1 p-5">
        {items.length > 0 && <h4 className="text-xs font-semibold text-brand-muted/75 uppercase tracking-wide mb-2">Ingredients</h4>}
        <ul className="mb-5 divide-y divide-brand-muted/10">
          {items.map((item) => item.kind === 'header' ? (
            <li key={item.key} className="pt-3 pb-1 text-xs font-semibold text-brand-muted/80">{item.label}</li>
          ) : item.kind === 'single' && (
            <li key={item.key} className="py-2 flex items-baseline justify-between gap-3 text-sm">
              <span className="text-brand-muted">{item.name}</span>
              <span className="text-brand-muted/75 text-right">{item.quantity}</span>
            </li>
          ))}
        </ul>
        <h4 className="text-xs font-semibold text-brand-muted/75 uppercase tracking-wide mb-2">Steps</h4>
        {recipe.steps?.length
          ? <StepList steps={recipe.steps} />
          : <p className="text-sm text-brand-muted/75">No steps yet. Add them on the recipe page.</p>}
        <button onClick={onOpenRecipe} className="min-h-[44px] mt-3 text-sm font-medium text-brand-accent-text">Open in Recipes →</button>
      </div>
    </Sheet>
  );
}
