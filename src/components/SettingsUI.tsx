// The pieces Profile, Insights and Settings are built from, in the look of the main pages.

import { useId, type ReactNode } from 'react';

export const card = 'bg-brand-surface rounded-xl border border-brand-muted/15';
export const quietButton = 'min-h-[44px] px-4 inline-flex items-center gap-2 rounded-lg border border-brand-muted/20 text-sm font-semibold text-brand-muted hover:border-brand-accent/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors';
/** White on the green fill needs large text (19px bold) to be readable enough: WCAG 1.4.3. */
export const mainButton = 'min-h-[48px] px-5 rounded-lg bg-brand-accent text-white text-[19px] leading-tight font-bold hover:opacity-90 disabled:opacity-50 transition-opacity';
export const errorText = 'text-sm text-red-700 dark:text-red-400';
const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent-text';
const peerFocusRing = 'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-accent-text';

export function Icon({ d, size = 20, className = '' }: { d: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export const SHIELD = 'M9 12.75 11.25 15 15 9.75M12 2.7A12 12 0 0 1 3.6 6 12 12 0 0 0 3 9.75c0 5.6 3.8 10.3 9 11.6 5.2-1.3 9-6 9-11.6 0-1.3-.2-2.6-.6-3.75A12 12 0 0 1 12 2.7Z';

export function SectionLabel({ label, right }: { label: string; right?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-3">
      <h3 className="text-xs font-semibold text-brand-muted/80 uppercase tracking-widest shrink-0">{label}</h3>
      {right && <p className="text-xs text-brand-muted/75 text-right">{right}</p>}
    </div>
  );
}

/** One card of rows, with an optional short header above it. */
export function Group({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <section>
      {label && <SectionLabel label={label} />}
      <div className={`${card} overflow-hidden divide-y divide-brand-muted/10`}>{children}</div>
    </section>
  );
}

/** Opens another page. Its current value is under the title, and read out as the description, not the name. */
export function LinkRow({ icon, title, value, current = false, opens, onClick }: {
  icon: string; title: string; value?: string; current?: boolean; opens: string; onClick: () => void;
}) {
  const id = useId();
  return (
    <button onClick={onClick} data-opens={opens} aria-current={current ? 'page' : undefined}
      aria-describedby={value ? id : undefined}
      className={`w-full min-h-[60px] flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${focusRing} focus-visible:-outline-offset-2 ${current ? 'bg-brand-accent/10' : 'hover:bg-brand-muted/5'}`}>
      <span className="w-9 h-9 rounded-xl bg-brand-accent/15 text-brand-accent-text flex items-center justify-center shrink-0"><Icon d={icon} /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-brand-muted">{title}</span>
        {value && <span id={id} aria-hidden="true" className="block text-xs text-brand-muted/80 mt-0.5 break-words">{value}</span>}
      </span>
      <Icon d="m9 6 6 6-6 6" size={18} className="text-brand-muted/75 shrink-0" />
    </button>
  );
}

/** The whole row is the switch. */
export function SwitchRow({ label, note, checked, onChange }: {
  label: string; note?: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <button role="switch" aria-checked={checked} aria-describedby={note ? id : undefined} onClick={() => onChange(!checked)}
      className={`w-full min-h-[56px] flex items-center gap-4 px-4 py-2.5 text-left hover:bg-brand-muted/5 transition-colors ${focusRing} focus-visible:-outline-offset-2`}>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-brand-muted">{label}</span>
        {note && <span id={id} aria-hidden="true" className="block text-xs text-brand-muted/80 mt-0.5">{note}</span>}
      </span>
      <span aria-hidden="true" className={`relative w-12 h-7 rounded-full border-2 transition-colors shrink-0 ${checked ? 'bg-brand-accent border-brand-accent' : 'border-brand-muted/60'}`}>
        <span className={`absolute top-1/2 -translate-y-1/2 rounded-full transition-all duration-200 ${checked ? 'left-[22px] w-5 h-5 bg-white' : 'left-1 w-4 h-4 bg-brand-muted/75'}`} />
      </span>
    </button>
  );
}

type Option<T> = { v: T; label: string };

/** Pick one (or, with `value` as a list, any number). Real radio buttons and checkboxes, drawn as chips. */
export function Choices<T extends string | number>({ label, options, value, onChange, joined = false }: {
  label: string; options: Option<T>[]; value: T | T[]; onChange: (v: T) => void; joined?: boolean;
}) {
  const name = useId();
  const many = Array.isArray(value);
  return (
    <fieldset className="px-4 py-3.5 min-w-0">
      <legend className="float-left w-full mb-2.5 text-sm font-medium text-brand-muted">{label}</legend>
      <div className={`clear-both flex ${joined ? 'rounded-lg border border-brand-muted/20 p-0.5' : 'flex-wrap gap-2'}`}>
        {options.map((o) => {
          const on = many ? value.includes(o.v) : value === o.v;
          return (
            <label key={String(o.v)} className={`relative cursor-pointer ${joined ? 'flex-1' : ''}`}>
              <input type={many ? 'checkbox' : 'radio'} name={name} checked={on} onChange={() => onChange(o.v)}
                className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
              <span className={`min-w-[44px] min-h-[44px] px-3.5 flex items-center justify-center gap-1.5 rounded-lg text-sm transition-colors ${peerFocusRing} ${joined ? '' : 'border'} ${
                on ? 'border-brand-accent bg-brand-raised text-brand-accent-text font-semibold'
                  : 'border-brand-muted/20 text-brand-muted/80 font-medium'
              }`}>
                {many && on && <Icon d="m5 12.5 4.5 4.5L19 7.5" size={16} />}
                {o.label}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function NumberRow({ label, unit, value, onChange }: {
  label: string; unit: string; value: number | null; onChange: (v: number | null) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 px-4 py-2">
      <label htmlFor={id} className="flex-1 min-w-0 min-h-[48px] flex items-center text-sm font-medium text-brand-muted">{label}</label>
      <input id={id} type="number" inputMode="numeric" min="0" step="1" value={value ?? ''} placeholder="Optional" aria-describedby={`${id}u`}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        className="w-28 min-h-[48px] bg-brand-bg border border-brand-muted/20 rounded-lg px-3 text-base text-right text-brand-muted placeholder:text-brand-muted/75 focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent" />
      <span id={`${id}u`} className="w-8 text-sm text-brand-muted/80">{unit}</span>
    </div>
  );
}
