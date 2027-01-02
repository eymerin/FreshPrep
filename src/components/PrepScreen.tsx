import React, { useRef, useState } from 'react';
import { useAppStore } from '../store';
import CloseButton from './CloseButton';
import CookSheet from './CookSheet';
import FirstTip from './FirstTip';
import ServingNutrition from './ServingNutrition';
import { servesOf, servingOf } from '../utils/nutrition';
import { SteamingBowl } from './FoodArt';
import { Fold } from './Motion';
import { reflow } from '../hooks/motion';
import { buzz } from '../motion/motion';
import { PendingPrep, PrepEvent, StorageType } from '../types';
import { computeWeekStreak, format } from '../utils/dates';
import { coverage, mealsReady, mealWord } from '../utils/servings';

function uid() { return Math.random().toString(36).slice(2, 10); }

// ── Pending prep card (from Plan) ─────────────────────────────
function PendingCard({ pending, onPrepped, onRemove, onNavigate }: { pending: PendingPrep; onPrepped: (name: string) => void; onRemove: () => void; onNavigate: (tab: string) => void }) {
  const recipes = useAppStore((s) => s.recipes);
  const markPrepComplete = useAppStore((s) => s.markPrepComplete);
  const openRecipe = useAppStore((s) => s.setRecipesSelectedId);
  const [cooking, setCooking] = useState(false);

  const recipe = recipes.find((r) => r.id === pending.recipeId);
  const [storage, setStorage] = useState<StorageType>('refrigerated');
  const [resolvedSlots, setResolvedSlots] = useState<Record<string, string>>(() => {
    // Pre-fill single picks
    const init: Record<string, string> = {};
    if (pending.slotPicks) {
      for (const [slotId, picks] of Object.entries(pending.slotPicks)) {
        if (picks.length === 1) init[slotId] = picks[0];
      }
    }
    return init;
  });

  // Several picks need an answer. A part left open in the plan can be filled in here, or left out.
  const openSlots = recipe?.type === 'composed' ? (recipe.slots || []).filter((s) => (pending.slotPicks?.[s.id] || []).length !== 1) : [];
  const canComplete = openSlots.every((s) => resolvedSlots[s.id] || !pending.slotPicks?.[s.id]?.length);

  // Build display label
  let displayName = '';
  if (recipe?.type === 'composed') {
    const parts = (recipe.slots || []).map((s) => resolvedSlots[s.id] || (pending.slotPicks?.[s.id]?.[0]));
    displayName = parts.filter(Boolean).join(' · ');
  } else {
    displayName = pending.variantName ?? '';
  }

  return (
    <div data-row className="bg-brand-surface rounded-lg border border-brand-muted/15 overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3">
        <button disabled={!recipe} onClick={() => setCooking(true)} className="flex-1 min-w-0 text-left">
          <p className="text-sm font-medium text-brand-muted">{pending.recipeName}</p>
          {displayName && displayName !== pending.recipeName && (
            <p className="text-xs text-brand-muted/75 mt-0.5">{displayName}</p>
          )}
          <p className="text-xs text-brand-muted/75 mt-0.5">{pending.servings} serving{pending.servings !== 1 ? 's' : ''}</p>
          {recipe && <ServingNutrition {...servingOf(recipe, {
            variantIds: pending.variantId ? [pending.variantId] : pending.pendingVariants?.map((v) => v.id),
            slotPicks: { ...pending.slotPicks, ...Object.fromEntries(Object.entries(resolvedSlots).map(([slot, pick]) => [slot, [pick]])) },
          })} className="mt-1" />}
          {recipe && <p className="text-sm font-medium text-brand-accent-text mt-2">View recipe →</p>}
        </button>
        <CloseButton danger label={`Remove ${pending.recipeName} from Prep`} onClick={onRemove} />
      </div>
      {cooking && recipe && (
        <CookSheet pending={pending} picks={resolvedSlots} onClose={() => setCooking(false)}
          onOpenRecipe={() => { openRecipe(recipe.id); onNavigate('recipes'); }} />
      )}

      {/* Resolve flexible slots (composed recipes only) */}
      {openSlots.map((slot) => {
        const picks = pending.slotPicks?.[slot.id] || [];
        const optional = picks.length === 0;
        const choices = optional ? slot.options.map((o) => o.name) : picks;
        if (choices.length === 0) return null;
        return (
          <div key={slot.id} role="group" aria-label={slot.label} className="px-4 pb-3">
            <p className="text-xs text-brand-muted/75 mb-2">Which {slot.label.toLowerCase()} did you use?{optional && ' (optional)'}</p>
            <div className="flex flex-wrap gap-x-2 gap-y-3.5">
              {choices.map((opt) => (
                <button
                  key={opt}
                  aria-pressed={resolvedSlots[slot.id] === opt}
                  onClick={() => setResolvedSlots((prev) => {
                    if (!optional || prev[slot.id] !== opt) return { ...prev, [slot.id]: opt };
                    return Object.fromEntries(Object.entries(prev).filter(([id]) => id !== slot.id));
                  })}
                  className={`tap px-3 py-1.5 rounded-lg border text-xs transition-colors ${
                    resolvedSlots[slot.id] === opt
                      ? 'bg-brand-fill text-white border-brand-fill'
                      : 'bg-brand-bg text-brand-muted/80 border-brand-muted/20 hover:border-brand-accent/50'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {/* Storage + complete */}
      <div className="px-4 pb-4 space-y-3 border-t border-brand-muted/10 pt-3">
        <div className="flex gap-2">
          {(['refrigerated', 'frozen'] as StorageType[]).map((type) => (
            <button
              key={type}
              onClick={() => setStorage(type)}
              className={`flex-1 min-h-[44px] rounded-lg border text-xs font-medium transition-colors ${
                storage === type
                  ? 'bg-brand-slate-fill text-white border-brand-slate-fill'
                  : 'bg-brand-bg text-brand-muted/75 border-brand-muted/20 hover:border-brand-slate/50'
              }`}
            >
              {type === 'refrigerated' ? '❄️ Refrigerated' : '🧊 Frozen'}
            </button>
          ))}
        </div>
        <button
          disabled={!canComplete}
          onClick={() => { markPrepComplete(pending.id, storage, resolvedSlots, pending.variantId || undefined); onPrepped(pending.recipeName); }}
          className="w-full min-h-[44px] rounded-lg bg-brand-fill text-white text-sm font-medium hover:bg-brand-fill-hover disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          ✓ Mark as Prepped
        </button>
      </div>
    </div>
  );
}

// ── Success card (shared between mobile and desktop) ──────────
function SuccessCard({ prepped, onDismiss, onNavigate }: { prepped: string; onDismiss: () => void; onNavigate: (tab: string) => void }) {
  const preparedMeals      = useAppStore((s) => s.preparedMeals);
  const prepSessionsLogged = useAppStore((s) => s.prepSessionsLogged);
  const mealEatenDates     = useAppStore((s) => s.mealEatenDates);
  const userPrefs          = useAppStore((s) => s.userPrefs);
  const showWeek           = useAppStore((s) => s.setCalendarSubTab);

  const available = mealsReady(preparedMeals);
  const streak    = computeWeekStreak(mealEatenDates);

  const covered = coverage(preparedMeals, userPrefs?.mealsPerWeek ?? 7);
  const coverageLine = covered.setForWeek
    ? "You're set for the week."
    : covered.through
    ? `Covered through ${covered.through}.`
    : null;

  return (
    <div role="status" className="m-rise mb-5 bg-brand-surface rounded-xl border border-brand-accent/25 p-4">
      <div className="flex items-center gap-4 mb-3">
        <SteamingBowl moment={`prepped-${prepSessionsLogged}`} />
        <div className="min-w-0">
          <p className="text-base font-semibold text-brand-muted leading-snug">
            {prepped} prepped.
          </p>
          <p className="text-sm text-brand-muted/75 mt-0.5">
            {mealWord(available)} ready.{coverageLine ? ` ${coverageLine}` : ''}
          </p>
        </div>
      </div>
      <div className="flex gap-2 mb-3">
        <div className="flex-1 bg-brand-bg rounded-lg px-3 py-2.5">
          <p className="text-[11px] text-brand-muted/75 mb-1">In inventory</p>
          <p className="text-sm font-semibold text-brand-muted leading-none">{available}</p>
        </div>
        {streak > 0 && (
          <div className="flex-1 bg-brand-bg rounded-lg px-3 py-2.5">
            <p className="text-[11px] text-brand-muted/75 mb-1">Streak</p>
            <p className="text-sm font-semibold text-brand-muted leading-none">{streak} wk{streak !== 1 ? 's' : ''}</p>
          </div>
        )}
        <div className="flex-1 bg-brand-bg rounded-lg px-3 py-2.5">
          <p className="text-[11px] text-brand-muted/75 mb-1">Session</p>
          <p className="text-sm font-semibold text-brand-muted leading-none">#{prepSessionsLogged}</p>
        </div>
      </div>
      {/* Primary CTA — schedule these meals */}
      <button
        onClick={() => { showWeek('weekly'); onNavigate('schedule'); }}
        className="w-full min-h-[44px] bg-brand-fill text-white rounded-lg text-sm font-semibold hover:bg-brand-fill-hover transition-colors mb-2"
      >
        Schedule these meals →
      </button>
      <button onClick={onDismiss} className="tap w-full py-1.5 text-xs text-brand-muted/75 hover:text-brand-muted transition-colors">
        Dismiss
      </button>
      {streak >= 2 && <p className="text-xs text-brand-accent-text mt-1 text-center">{streak}-week consistency streak.</p>}
    </div>
  );
}

// ── Desktop right col: Just Prepped + recent sessions ─────────
function JustPreppedRail() {
  const preparedMeals = useAppStore((s) => s.preparedMeals);
  const { formatDisplay } = { formatDisplay: (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };

  const recent = [...preparedMeals]
    .sort((a, b) => new Date(b.prepDate).getTime() - new Date(a.prepDate).getTime())
    .slice(0, 3);

  return (
    <div className="hidden lg:block sticky top-6">
      <div className="bg-brand-surface rounded-xl border border-brand-muted/15 overflow-hidden">
        <div className="px-4 py-3 border-b border-brand-muted/10">
          <p className="text-xs font-semibold text-brand-muted/80 uppercase tracking-wide">Just Prepped</p>
        </div>
        {recent.length === 0 ? (
          <div className="px-4 py-6 text-center">
            <p className="text-sm text-brand-muted/75">No sessions yet</p>
            <p className="text-xs text-brand-muted/75 mt-1">Log your first prep session</p>
          </div>
        ) : (
          <div className="divide-y divide-brand-muted/10">
            {recent.map((meal) => (
              <div key={meal.id} className="px-4 py-3">
                <p className="text-sm font-medium text-brand-muted leading-tight truncate">{meal.recipeName}</p>
                {meal.variantName && meal.variantName !== meal.recipeName && (
                  <p className="text-xs text-brand-muted/75 truncate">{meal.variantName}</p>
                )}
                <div className="flex items-center justify-between mt-1">
                  <p className="text-xs text-brand-muted/75">{formatDisplay(meal.prepDate)}</p>
                  <p className="text-xs text-brand-muted/75">{meal.servingsRemaining} left</p>
                </div>
                <ServingNutrition n={meal.nutrientsPerServing} className="mt-1" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Manual log form ───────────────────────────────────────────
export default function PrepScreen({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const recipes            = useAppStore((s) => s.recipes);
  const logPrepEvent       = useAppStore((s) => s.logPrepEvent);
  const pendingPreps       = useAppStore((s) => s.pendingPreps);
  const markPrepComplete   = useAppStore((s) => s.markPrepComplete);
  const prepSessionsLogged = useAppStore((s) => s.prepSessionsLogged);

  const removePendingPrep  = useAppStore((s) => s.removePendingPrep);
  const root = useRef<HTMLDivElement>(null);

  const [recipeId, setRecipeId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [slotPicks, setSlotPicks] = useState<Record<string, string>>({});
  const [servings, setServings] = useState(4);
  const [prepDate, setPrepDate] = useState(format(new Date()));
  const [storage, setStorage] = useState<StorageType>('refrigerated');
  // What was just marked as prepped. Stays until dismissed or the page is left, so its button isn't missed.
  const [prepped, setPrepped] = useState<string | null>(null);
  function showPrepped(name: string) {
    setPrepped(name);
    buzz('tick');
    window.scrollTo(0, 0);
  }
  const [logDrawerOpen, setLogDrawerOpen] = useState(false);

  const recipe = recipes.find((r) => r.id === recipeId);
  const isComposed = recipe?.type === 'composed';
  const allSlotsPicked = isComposed ? (recipe?.slots || []).every((s) => slotPicks[s.id]) : !!variantId;
  const canSubmit = !!recipeId && (isComposed ? allSlotsPicked : (allSlotsPicked || recipe?.variants.length === 0));

  const inputClass = 'w-full bg-brand-bg border border-brand-muted/20 rounded-lg px-3 py-2 text-sm text-brand-muted focus:outline-none focus:ring-2 focus:ring-brand-accent/50 focus:border-transparent';

  function handleRecipeChange(id: string) {
    setRecipeId(id); setVariantId(''); setSlotPicks({});
    const picked = recipes.find((r) => r.id === id);
    if (picked) setServings(servesOf(picked)); // a whole batch, until you say otherwise
  }
  function pickSlot(slotId: string, option: string) { setSlotPicks((prev) => ({ ...prev, [slotId]: option })); }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    const event: PrepEvent = isComposed
      ? { id: uid(), recipeId, slotPicks, servings, prepDate, storage }
      : { id: uid(), recipeId, variantId: variantId || undefined, servings, prepDate, storage };
    logPrepEvent(event);
    showPrepped(recipe?.name ?? 'Meal');
    setRecipeId(''); setVariantId(''); setSlotPicks({}); setServings(4);
    setPrepDate(format(new Date())); setStorage('refrigerated');
  }

  const totalPendingServings = pendingPreps.reduce((sum, p) => sum + p.servings, 0);

  const manualForm = (
    <form onSubmit={handleSubmit} className="bg-brand-surface rounded-lg border border-brand-muted/15 p-6 space-y-5">
      <div>
        <label className="block text-sm font-medium text-brand-muted/80 mb-1.5">Recipe</label>
        <select aria-label="Recipe" value={recipeId} onChange={(e) => handleRecipeChange(e.target.value)} required className={inputClass}>
          <option value="">Select a recipe...</option>
          {recipes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>

      {recipe && isComposed && recipe.slots?.map((slot) => (
        <div key={slot.id}>
          <label className="block text-sm font-medium text-brand-muted/80 mb-2">{slot.label}</label>
          <div className="flex flex-wrap gap-x-2 gap-y-2.5">
            {slot.options.map((opt) => (
              <button key={opt.name} type="button" onClick={() => pickSlot(slot.id, opt.name)}
                className={`tap px-3 py-1.5 rounded-lg border text-sm transition-colors ${slotPicks[slot.id] === opt.name ? 'bg-brand-fill text-white border-brand-fill' : 'bg-brand-bg text-brand-muted/80 border-brand-muted/20 hover:border-brand-accent/50'}`}>
                {opt.name}
              </button>
            ))}
          </div>
        </div>
      ))}

      {recipe && !isComposed && recipe.variants.length > 0 && (
        <div>
          <label className="block text-sm font-medium text-brand-muted/80 mb-1.5">Variant</label>
          <select aria-label="Variant" value={variantId} onChange={(e) => setVariantId(e.target.value)} required className={inputClass}>
            <option value="">Select a variant...</option>
            {recipe.variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
      )}

      {recipe && isComposed && allSlotsPicked && (
        <div className="px-3 py-2 bg-brand-bg rounded-lg border border-brand-muted/10">
          <p className="text-xs text-brand-muted/75 mb-1">Your plate</p>
          <p className="text-sm text-brand-muted/80">{(recipe.slots || []).map((s) => slotPicks[s.id]).filter(Boolean).join(' · ')}</p>
        </div>
      )}

      {recipe && <ServingNutrition {...servingOf(recipe, {
        variantIds: variantId ? [variantId] : undefined,
        slotPicks: Object.fromEntries(Object.entries(slotPicks).map(([slot, pick]) => [slot, [pick]])),
      })} />}

      <div>
        <label className="block text-sm font-medium text-brand-muted/80 mb-1.5">Servings</label>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setServings((s) => Math.max(1, s - 1))} className="tap w-8 h-8 rounded-full border border-brand-muted/20 text-brand-muted/80 hover:border-brand-accent hover:text-brand-accent-text flex items-center justify-center text-lg font-light transition-colors">−</button>
          <span className="text-lg font-semibold text-brand-muted w-8 text-center">{servings}</span>
          <button type="button" onClick={() => setServings((s) => s + 1)} className="tap w-8 h-8 rounded-full border border-brand-muted/20 text-brand-muted/80 hover:border-brand-accent hover:text-brand-accent-text flex items-center justify-center text-lg font-light transition-colors">+</button>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-muted/80 mb-1.5">Prep Date</label>
        <input type="date" aria-label="Prep date" value={prepDate} onChange={(e) => setPrepDate(e.target.value)} required className={inputClass} />
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-muted/80 mb-2">Storage</label>
        <div className="flex gap-3">
          {(['refrigerated', 'frozen'] as StorageType[]).map((type) => (
            <button key={type} type="button" onClick={() => setStorage(type)}
              className={`tap flex-1 py-2.5 rounded-lg border text-sm font-medium transition-colors ${storage === type ? 'bg-brand-slate-fill text-white border-brand-slate-fill' : 'bg-brand-bg text-brand-muted/80 border-brand-muted/20 hover:border-brand-slate/50'}`}>
              {type === 'refrigerated' ? 'Refrigerated' : 'Frozen'}
            </button>
          ))}
        </div>
        <p className="text-xs text-brand-muted/75 mt-2">{storage === 'refrigerated' ? 'Fresh for 4 days' : 'Fresh for 90 days'}</p>
      </div>

      <button type="submit" disabled={!canSubmit} className="tap w-full bg-brand-fill text-white py-2.5 rounded-lg text-sm font-medium hover:bg-brand-fill-hover disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
        Log Prep Session
      </button>
    </form>
  );

  return (
    <div ref={root}>
      {/* Screen heading (always visible) */}
      <div className="mb-5">
        <h2 className="text-xl font-semibold text-brand-muted">Log Prep</h2>
        {pendingPreps.length > 0 && (
          <p className="text-sm text-brand-muted/75 mt-1">
            {mealWord(totalPendingServings)} from your plan ready to confirm.
          </p>
        )}
      </div>
      <FirstTip id="prep">Log what you cook here to track it all week. Meals from Plan show up here once you finish the shopping list.</FirstTip>

      {/* ── Mobile layout ─────────────────────────────────────── */}
      <div className="lg:hidden">
        {prepped && <SuccessCard key={prepSessionsLogged} prepped={prepped} onDismiss={() => setPrepped(null)} onNavigate={onNavigate} />}
        {pendingPreps.length > 0 && (
          <div className="mb-6">
            <p className="text-xs font-semibold text-brand-muted/80 uppercase tracking-wide mb-3">From Your Plan</p>
            <div className="space-y-3">
              {pendingPreps.map((p) => <PendingCard key={p.id} pending={p} onNavigate={onNavigate} onPrepped={showPrepped} onRemove={() => reflow(root.current, () => removePendingPrep(p.id))} />)}
            </div>
          </div>
        )}
        {pendingPreps.length === 0 && prepSessionsLogged === 0 && !prepped && (
          <div className="mb-6 px-4 py-5 bg-brand-surface rounded-xl border border-brand-muted/10 text-center">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="text-brand-muted/25 mx-auto mb-3">
              <path d="M6 10h12v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7Z" />
              <line x1="5" y1="10" x2="19" y2="10" />
              <path d="M9 10V8.5C9 7.7 10.3 7 12 7s3 .7 3 1.5V10" />
            </svg>
            <p className="text-sm font-medium text-brand-muted/80 mb-1">Nothing in your prep queue</p>
            <button onClick={() => onNavigate('plan')} className="min-h-[44px] -mb-3 px-4 text-sm font-medium text-brand-accent-text">Go to Plan →</button>
          </div>
        )}

        {/* Manual log — collapsible drawer on mobile when queue exists */}
        {pendingPreps.length > 0 ? (
          <div data-row className="mt-2">
            <button
              onClick={() => setLogDrawerOpen(o => !o)}
              className="w-full flex items-center justify-between px-4 py-3 bg-brand-surface border border-brand-muted/15 rounded-xl text-sm text-brand-muted/80 hover:text-brand-muted transition-colors"
            >
              <span>Log a different meal</span>
              <svg
                width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round"
                className={`transition-transform ${logDrawerOpen ? 'rotate-180' : ''}`}
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            <Fold open={logDrawerOpen}><div className="mt-2">{manualForm}</div></Fold>
          </div>
        ) : (
          manualForm
        )}
      </div>

      {/* ── Desktop layout: 2 columns ─────────────────────────── */}
      <div className="hidden lg:grid lg:grid-cols-[1fr_clamp(280px,24vw,320px)] lg:gap-8 lg:items-start">

        {/* Left col: queue + collapsible log drawer */}
        <div>
          {/* Batch action banner */}
          {pendingPreps.length > 0 && (
            <div className="bg-brand-accent/15 border border-brand-accent/25 rounded-xl p-4 flex items-center justify-between mb-5">
              <div>
                <p className="text-sm font-semibold text-brand-muted">
                  {mealWord(totalPendingServings)} ready to confirm
                </p>
                <p className="text-xs text-brand-muted/75 mt-0.5">{pendingPreps.length} batch{pendingPreps.length !== 1 ? 'es' : ''}</p>
              </div>
              <button
                onClick={() => {
                  pendingPreps.forEach(p => {
                    markPrepComplete(p.id, 'refrigerated', {}, p.variantId || undefined);
                  });
                  showPrepped(pendingPreps.length === 1 ? pendingPreps[0].recipeName : mealWord(totalPendingServings));
                }}
                className="px-4 min-h-[44px] bg-brand-fill text-white rounded-lg text-sm font-semibold hover:bg-brand-fill-hover transition-colors shrink-0"
              >
                ✓ Mark all as prepped
              </button>
            </div>
          )}

          {/* Pending queue */}
          {pendingPreps.length > 0 ? (
            <div>
              <p className="text-xs font-semibold text-brand-muted/80 uppercase tracking-wide mb-3">From Your Plan</p>
              <div className="lg:grid lg:grid-cols-2 lg:gap-3">
                {pendingPreps.map((p) => <PendingCard key={p.id} pending={p} onNavigate={onNavigate} onPrepped={showPrepped} onRemove={() => reflow(root.current, () => removePendingPrep(p.id))} />)}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="text-brand-muted/20 mb-3">
                <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                <rect x="9" y="3" width="6" height="4" rx="1" />
              </svg>
              <p className="text-sm text-brand-muted/75">No pending prep</p>
              <p className="text-xs text-brand-muted/75 mt-1">Add meals to your plan first</p>
            </div>
          )}

          {/* Collapsible manual log drawer */}
          <div className="mt-6">
            <button
              onClick={() => setLogDrawerOpen(o => !o)}
              className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-brand-muted/15 text-sm text-brand-muted/80 hover:text-brand-muted hover:border-brand-muted/30 transition-colors"
            >
              <span>Log a different meal</span>
              <span className="text-brand-muted/75">{logDrawerOpen ? '▲' : '▼'}</span>
            </button>
            <Fold open={logDrawerOpen}>
              <div className="mt-3">
                {prepped && <SuccessCard key={prepSessionsLogged} prepped={prepped} onDismiss={() => setPrepped(null)} onNavigate={onNavigate} />}
                {manualForm}
              </div>
            </Fold>
          </div>
        </div>

        {/* Right col: success card + recent sessions */}
        <div className="hidden lg:block sticky top-6">
          {prepped && <SuccessCard key={prepSessionsLogged} prepped={prepped} onDismiss={() => setPrepped(null)} onNavigate={onNavigate} />}
          <JustPreppedRail />
        </div>
      </div>
    </div>
  );
}
