import { Fragment } from 'react';
import { servingWords } from '../utils/nutrition';
import type { NutrientInfo } from '../types';

/** One serving's calories, protein, carbs and fat in a line. Nothing when they aren't known. */
export default function ServingNutrition({ n, max, className = '' }: { n?: NutrientInfo | null; max?: NutrientInfo | null; className?: string }) {
  if (!n) return null;
  const words = servingWords(n, max);
  return (
    <p data-serving className={`text-xs text-brand-muted/75 ${className}`}>
      Per serving:{' '}
      {words.map((w, i) => (
        // Each number stays with its word, so a narrow row breaks between them.
        <Fragment key={w.label}>
          {i > 0 && ' · '}
          <span className="whitespace-nowrap"><span className="font-semibold text-brand-muted">{w.value}</span> {w.label}</span>
        </Fragment>
      ))}
    </p>
  );
}
