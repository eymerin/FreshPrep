import { useEffect, useState } from 'react';
import { useAppStore } from '../store';
import type { Recipe } from '../types';
import { cleanImageUrl, formatMinutes, stepsFromText } from '../utils/recipeDetails';

/** The recipe photo. Shows a quiet placeholder when the link stops working. */
export function RecipePhoto({ url, name }: { url: string; name: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);

  if (broken) {
    return (
      <div role="img" aria-label={`Photo of ${name} unavailable`}
        className="w-full aspect-[16/9] rounded-md mb-3 bg-brand-bg border border-brand-muted/15 flex flex-col items-center justify-center gap-1 text-brand-muted/75">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="8.5" cy="10" r="1.5" />
          <path d="M21 16l-5-5-8 8" />
        </svg>
        <span className="text-xs">Photo unavailable</span>
      </div>
    );
  }

  return (
    <img src={url} alt={name} loading="lazy" onError={() => setBroken(true)}
      className="w-full aspect-[16/9] object-cover rounded-md mb-3 bg-brand-bg" />
  );
}

/** Cook time and steps, one step per line. Edits save when the field loses focus. */
export function CookingCard({ recipe }: { recipe: Recipe }) {
  const updateRecipeDetails = useAppStore((s) => s.updateRecipeDetails);
  const [stepsText, setStepsText] = useState((recipe.steps ?? []).join('\n'));
  const [minutesText, setMinutesText] = useState(recipe.minutes ? String(recipe.minutes) : '');

  // Keep the boxes in step when the recipe changes from elsewhere (e.g. an import).
  useEffect(() => setStepsText((recipe.steps ?? []).join('\n')), [recipe.steps]);
  useEffect(() => setMinutesText(recipe.minutes ? String(recipe.minutes) : ''), [recipe.minutes]);

  const steps = recipe.steps ?? [];

  return (
    <div className="bg-brand-surface rounded-lg border border-brand-muted/15 p-4 mb-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-semibold text-brand-muted/75 uppercase tracking-wide">Cooking</p>
        {recipe.minutes ? <span className="text-xs text-brand-muted/80">{formatMinutes(recipe.minutes)}</span> : null}
      </div>

      <label className="flex items-center justify-between gap-3 mb-4">
        <span>
          <span className="block text-xs font-medium text-brand-muted/80">Cook time</span>
          <span className="block text-[11px] text-brand-muted/75 mt-0.5">Total minutes, start to finish</span>
        </span>
        <span className="flex items-center gap-2">
          <input
            type="number" inputMode="numeric" min={1} step={1}
            value={minutesText}
            onChange={(e) => setMinutesText(e.target.value)}
            onBlur={() => updateRecipeDetails(recipe.id, { minutes: minutesText ? Number(minutesText) : undefined })}
            placeholder="—"
            aria-label="Cook time in minutes"
            className="w-20 min-h-[44px] bg-brand-bg border border-brand-muted/20 rounded-md px-2 text-sm text-brand-muted text-right placeholder:text-brand-muted/75 focus:outline-none focus:border-brand-accent/60"
          />
          <span className="text-xs text-brand-muted/80">min</span>
        </span>
      </label>

      <label className="block">
        <span className="text-xs font-medium text-brand-muted/80">
          Steps{steps.length ? ` · ${steps.length}` : ''}
        </span>
        <span className="block text-[11px] text-brand-muted/75 mt-0.5">One step per line</span>
        <textarea
          value={stepsText}
          onChange={(e) => setStepsText(e.target.value)}
          onBlur={() => updateRecipeDetails(recipe.id, { steps: stepsFromText(stepsText) })}
          rows={Math.min(12, Math.max(3, steps.length + 1))}
          placeholder={'Preheat the oven to 200°C\nChop the vegetables'}
          className="mt-1 w-full bg-brand-bg border border-brand-muted/20 rounded-md px-2.5 py-2 text-sm text-brand-muted leading-relaxed placeholder:text-brand-muted/75 focus:outline-none focus:border-brand-accent/60 resize-y"
        />
      </label>

      {steps.length > 0 && (
        <ol className="mt-3 space-y-2" aria-label="Steps">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3 text-sm text-brand-muted leading-snug">
              <span aria-hidden="true" className="shrink-0 w-6 h-6 rounded-full bg-brand-bg border border-brand-muted/20 text-xs font-semibold text-brand-muted/80 flex items-center justify-center">{i + 1}</span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Photo link field for the "More details" section. */
export function PhotoUrlField({ recipe }: { recipe: Recipe }) {
  const updateRecipeDetails = useAppStore((s) => s.updateRecipeDetails);
  const [text, setText] = useState(recipe.image ?? '');
  useEffect(() => setText(recipe.image ?? ''), [recipe.image]);
  const invalid = text.trim() !== '' && !cleanImageUrl(text);

  return (
    <label className="block">
      <span className="text-xs font-medium text-brand-muted/80">Photo link</span>
      <input
        type="url" inputMode="url" value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => { if (!invalid) updateRecipeDetails(recipe.id, { image: text }); }}
        placeholder="https://…"
        aria-invalid={invalid}
        aria-describedby={invalid ? `photo-url-error-${recipe.id}` : undefined}
        className="mt-1 w-full min-h-[44px] bg-brand-bg border border-brand-muted/20 rounded-md px-2.5 text-sm text-brand-muted placeholder:text-brand-muted/75 focus:outline-none focus:border-brand-accent/60"
      />
      {invalid && (
        <span id={`photo-url-error-${recipe.id}`} className="block text-[11px] text-red-400 mt-1">
          Use a full web link starting with https://
        </span>
      )}
    </label>
  );
}
