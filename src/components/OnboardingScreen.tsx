import BrandMark from './BrandMark';
import { LoadOnFirstOpen } from './Backup';
import { useState } from 'react';
import { useBackClose } from '../hooks/back';
import { useAppStore } from '../store';
import { UserPrefs } from '../types';

type PrepFreq = UserPrefs['prepFrequency'];
type MealType = 'breakfast' | 'lunch' | 'snack' | 'dinner';

const MEAL_COUNTS = [3, 5, 7] as const;

const MEAL_TYPE_OPTIONS: { id: MealType; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch',     label: 'Lunch' },
  { id: 'snack',     label: 'Snack' },
  { id: 'dinner',    label: 'Dinner' },
];

function formatMealTypes(types: MealType[]): string {
  const ordered = (['breakfast', 'lunch', 'snack', 'dinner'] as MealType[]).filter((t) => types.includes(t));
  if (ordered.length === 0) return 'meals';
  if (ordered.length === 1) return ordered[0];
  if (ordered.length === 2) return `${ordered[0]} & ${ordered[1]}`;
  if (ordered.length === 3) return `${ordered[0]}, ${ordered[1]} & ${ordered[2]}`;
  return 'breakfast, lunch, snack & dinner';
}

const FREQ_OPTIONS: { id: PrepFreq; label: string; sub: string }[] = [
  { id: '1x',       label: 'Once a week',   sub: 'Sunday or weekend batch prep' },
  { id: '2x',       label: 'Twice a week',  sub: 'Two smaller prep sessions' },
  { id: 'flexible', label: 'Flexible',      sub: 'Whenever it works for me' },
];

function LeafIcon() {
  return <BrandMark size={24} />;
}

function ProgressDots({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div className="flex items-center gap-1.5 mb-10">
      {[1, 2, 3].map((s) => (
        <div
          key={s}
          className={`h-1 rounded-full transition-all ${
            s <= step ? 'bg-brand-accent flex-1' : 'bg-brand-surface flex-1'
          }`}
        />
      ))}
    </div>
  );
}

export default function OnboardingScreen() {
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  useBackClose(() => setStep((s) => (s === 3 ? 2 : 1)), step > 1);
  const [mealsPerWeek, setMealsPerWeek] = useState<number>(5);
  const [useCustom, setUseCustom] = useState(false);
  const [customMeals, setCustomMeals] = useState('');
  const [mealTypes, setMealTypes] = useState<MealType[]>(['lunch', 'dinner']);
  const [prepFrequency, setPrepFrequency] = useState<PrepFreq>('1x');

  const finalMeals = useCustom ? (parseInt(customMeals) || 5) : mealsPerWeek;
  const mealTypeLabel = formatMealTypes(mealTypes);
  const freqLabel = FREQ_OPTIONS.find((f) => f.id === prepFrequency)?.label.toLowerCase() ?? '';

  function toggleMealType(type: MealType) {
    setMealTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  }

  // The burrito is only for people who prep breakfast.
  const recipes = useAppStore((s) => s.recipes);
  const starters = recipes.filter((r) => r.id !== 'breakfast-burrito' || mealTypes.includes('breakfast'));

  function handleFinish() {
    completeOnboarding({ mealsPerWeek: finalMeals, mealTypes, prepFrequency });
    useAppStore.setState({ recipes: starters });
  }

  // ── Step 1: Welcome ─────────────────────────────────────────
  if (step === 1) {
    return (
      <div className="min-h-screen bg-brand-bg flex flex-col items-center justify-center px-8 pb-12">
        <div className="flex items-center gap-2 mb-14 text-brand-muted/75">
          <LeafIcon />
          <span className="text-xl font-semibold tracking-tight">FreshPrep</span>
        </div>

        <div className="text-center max-w-xs mb-14">
          <h1 className="text-2xl font-semibold text-brand-muted leading-snug mb-4">
            Meal prep, every week.
          </h1>
          <p className="text-brand-muted/80 text-sm leading-relaxed">
            Stay consistent with meal prep after cooking, not just before.
          </p>
        </div>

        <div className="w-full max-w-xs space-y-3">
          <button
            onClick={() => setStep(2)}
            className="w-full bg-brand-accent text-white py-3 rounded-xl text-[19px] leading-tight font-bold hover:opacity-90 transition-opacity"
          >
            Get Started
          </button>
          <button
            onClick={handleFinish}
            className="w-full text-sm text-brand-muted/75 hover:text-brand-muted transition-colors py-1"
          >
            Skip setup
          </button>
          <LoadOnFirstOpen />
        </div>
      </div>
    );
  }

  // ── Step 2: Prep style ──────────────────────────────────────
  if (step === 2) {
    return (
      <div className="min-h-screen bg-brand-bg flex flex-col px-6 pt-8 pb-10 max-w-md mx-auto">
        <ProgressDots step={2} />

        <h2 className="text-xl font-semibold text-brand-muted mb-8">Tell us about your prep style</h2>

        {/* Meals per week */}
        <div className="mb-7">
          <p className="text-sm font-medium text-brand-muted mb-3">How many meals do you usually prep weekly?</p>
          <div className="flex gap-2">
            {MEAL_COUNTS.map((n) => (
              <button
                key={n}
                onClick={() => { setMealsPerWeek(n); setUseCustom(false); }}
                className={`flex-1 py-3 rounded-lg border text-sm font-medium transition-colors ${
                  !useCustom && mealsPerWeek === n
                    ? 'bg-brand-raised text-brand-accent-text border-brand-accent font-semibold'
                    : 'bg-brand-surface text-brand-muted/80 border-brand-muted/20 hover:border-brand-accent/50'
                }`}
              >
                {n}
              </button>
            ))}
            <button
              onClick={() => setUseCustom(true)}
              className={`flex-1 py-3 rounded-lg border text-sm font-medium transition-colors ${
                useCustom
                  ? 'bg-brand-raised text-brand-accent-text border-brand-accent font-semibold'
                  : 'bg-brand-surface text-brand-muted/80 border-brand-muted/20 hover:border-brand-accent/50'
              }`}
            >
              Other
            </button>
          </div>
          {useCustom && (
            <input
              autoFocus
              type="number"
              min="1"
              max="21"
              value={customMeals}
              onChange={(e) => setCustomMeals(e.target.value)}
              placeholder="How many?"
              className="mt-2.5 w-full bg-brand-bg border border-brand-muted/20 rounded-lg px-3 py-2.5 text-sm text-brand-muted placeholder:text-brand-muted/75 focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
            />
          )}
        </div>

        {/* Meal types */}
        <div className="mb-7">
          <p className="text-sm font-medium text-brand-muted mb-1">What meals are these mostly for?</p>
          <p className="text-xs text-brand-muted/75 mb-3">Select all that apply</p>
          <div className="flex gap-2">
            {MEAL_TYPE_OPTIONS.map((opt) => {
              const selected = mealTypes.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  onClick={() => toggleMealType(opt.id)}
                  className={`flex-1 py-3 rounded-lg border text-sm font-medium transition-colors flex items-center justify-center gap-1.5 ${
                    selected
                      ? 'bg-brand-raised text-brand-accent-text border-brand-accent font-semibold'
                      : 'bg-brand-surface text-brand-muted/80 border-brand-muted/20 hover:border-brand-accent/50'
                  }`}
                >
                  {selected && <span className="text-xs">✓</span>}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Prep frequency */}
        <div className="mb-10">
          <p className="text-sm font-medium text-brand-muted mb-3">How often do you typically prep?</p>
          <div className="flex flex-col gap-2">
            {FREQ_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                onClick={() => setPrepFrequency(opt.id)}
                className={`py-3 px-4 rounded-lg border text-left transition-colors ${
                  prepFrequency === opt.id
                    ? 'bg-brand-accent/15 border-brand-accent text-brand-muted'
                    : 'bg-brand-surface text-brand-muted/80 border-brand-muted/20 hover:border-brand-accent/50'
                }`}
              >
                <p className="text-sm font-medium">{opt.label}</p>
                <p className={`text-xs mt-0.5 ${prepFrequency === opt.id ? 'text-brand-muted/80' : 'text-brand-muted/75'}`}>
                  {opt.sub}
                </p>
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={() => setStep(3)}
          disabled={mealTypes.length === 0}
          className="w-full bg-brand-accent text-white py-3 rounded-xl text-[19px] leading-tight font-bold hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Continue
        </button>
      </div>
    );
  }

  // ── Step 3: Confirmation ────────────────────────────────────
  return (
    <div className="min-h-screen bg-brand-bg flex flex-col px-6 pt-8 pb-10 max-w-md mx-auto">
      <ProgressDots step={3} />

      {/* Check */}
      <div className="w-14 h-14 rounded-full bg-brand-accent/15 border border-brand-accent/30 flex items-center justify-center mb-6">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-brand-accent-text">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </div>

      <h2 className="text-xl font-semibold text-brand-muted mb-1.5">You're all set.</h2>
      <p className="text-sm text-brand-muted/75 mb-7">Here's your prep profile.</p>

      {/* Summary */}
      <div className="bg-brand-surface rounded-xl border border-brand-muted/15 p-5 mb-7 space-y-3">
        <div className="flex items-start gap-3">
          <span className="text-brand-accent-text mt-0.5 text-xs">●</span>
          <p className="text-sm text-brand-muted">
            <span className="font-medium">{finalMeals} meals</span> per week, for {mealTypeLabel}
          </p>
        </div>
        <div className="flex items-start gap-3">
          <span className="text-brand-accent-text mt-0.5 text-xs">●</span>
          <p className="text-sm text-brand-muted">
            Prepping <span className="font-medium">{freqLabel}</span>
          </p>
        </div>
        <div className="flex items-start gap-3">
          <span className="text-brand-accent-text mt-0.5 text-xs">●</span>
          <p className="text-sm text-brand-muted">
            <span className="font-medium">{starters.length} starter recipe{starters.length !== 1 ? 's' : ''}</span> ready to explore
          </p>
        </div>
      </div>

      <button
        onClick={handleFinish}
        className="w-full bg-brand-accent text-white py-3 rounded-xl text-[19px] leading-tight font-bold hover:opacity-90 transition-opacity"
      >
        Start Using FreshPrep
      </button>
    </div>
  );
}
