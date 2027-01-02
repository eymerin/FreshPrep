/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // Only for the FreshPrep name and the big numbers on Ready and Profile.
      fontFamily: { display: ['"Bricolage Grotesque"', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        brand: {
          bg:      'rgb(var(--brand-bg) / <alpha-value>)',
          surface: 'rgb(var(--brand-surface) / <alpha-value>)',
          raised:  'rgb(var(--brand-raised) / <alpha-value>)',
          accent:  'rgb(var(--brand-accent) / <alpha-value>)',
          // Green and slate behind white text. `accent` and `slate` stay for everything without text on it.
          fill:    'rgb(var(--brand-fill) / <alpha-value>)',
          'fill-hover': 'rgb(var(--brand-fill-hover) / <alpha-value>)',
          'slate-fill': 'rgb(var(--brand-slate-fill) / <alpha-value>)',
          warm:    'rgb(var(--brand-warm) / <alpha-value>)',
          'warm-text': 'rgb(var(--brand-warm-text) / <alpha-value>)',
          'accent-text': 'rgb(var(--brand-accent-text) / <alpha-value>)',
          slate:   'rgb(var(--brand-slate) / <alpha-value>)',
          'slate-text': 'rgb(var(--brand-slate-text) / <alpha-value>)',
          muted:   'rgb(var(--brand-muted) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
}
