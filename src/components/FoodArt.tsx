// FreshPrep's motion graphics, drawn from the app icon (brand/icon.svg): the bowl and the sprout.
// Each plays once, at the moment it is about, and then stays as a still picture.

import type { ReactNode } from 'react';
import { useOnce } from '../hooks/motion';
import './foodArt.css';

const BOWL = 'M31 60H77A23 21 0 0 1 31 60Z';

/** The icon's own colors on its own green, so it looks the same in light and dark. */
function Tile({ size, play, children }: { size: number; play: boolean; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" aria-hidden="true" className={`food-art shrink-0 rounded-2xl ${play ? 'play' : ''}`}>
      <rect width="72" height="72" fill="#193B2D" />
      <g transform="translate(-18 -18)">
        {children}
        <g transform="translate(54 81)"><g className="bowl"><path transform="translate(-54 -81)" d={BOWL} fill="#ECEEED" stroke="#ECEEED" strokeWidth="3" strokeLinejoin="round" /></g></g>
      </g>
    </svg>
  );
}

/** The logo's sprout grows out of its bowl: the week is planned, or the shopping is done. */
export function GrowingSprout({ moment, size = 72 }: { moment: string; size?: number }) {
  return (
    <Tile size={size} play={useOnce(moment)}>
      <g transform="translate(54 42) scale(.62) translate(-54 -54)" fill="#3DD68C">
        <g transform="translate(54 88)"><g className="sway">
          <path className="stem" pathLength={1} d="M0 0V-26" stroke="#3DD68C" strokeWidth="7" strokeLinecap="round" />
          <g transform="translate(0 -20)"><g className="leaf left"><path transform="translate(-54 -68)" d="M54 68C52 51 41 44 27 45C28 59 38 69 54 68Z" /></g></g>
          <g transform="translate(0 -25)"><g className="leaf right"><path transform="translate(-54 -63)" d="M54 63C52 44 64 33 81 34C82 51 72 62 54 63Z" /></g></g>
        </g></g>
      </g>
    </Tile>
  );
}

/** A bowl fills up and steams: a meal was cooked. */
export function SteamingBowl({ moment, size = 72 }: { moment: string; size?: number }) {
  return (
    <Tile size={size} play={useOnce(moment, 2200)}>
      <g fill="none" stroke="#ECEEED" strokeWidth="3" strokeLinecap="round">
        <path className="steam" pathLength={1} d="M43 45C39 41 47 38 43 34S46 29 44 27" />
        <path className="steam two" pathLength={1} d="M54 42C50 38 58 34 54 30S57 25 55 23" />
        <path className="steam three" pathLength={1} d="M65 45C61 41 69 38 65 34S68 29 66 27" />
      </g>
      <g transform="translate(54 60)"><g className="food">
        <path transform="translate(-54 -60)" fill="#3DD68C" d="M35 60C36 53 42 53 45 54C48 49 57 48 61 53C66 51 72 54 73 60Z" />
      </g></g>
    </Tile>
  );
}

/** The food goes down in the bowl and a check draws on it: eaten. `moment` is null when it was eaten earlier. */
export function EatenMark({ moment, className = 'text-xs' }: { moment: string | null; className?: string }) {
  const play = useOnce(moment, 900);
  return (
    <span data-eaten-mark className={`inline-flex items-center gap-1.5 text-brand-accent-text font-medium ${className}`}>
      <svg width="20" height="17" viewBox="28 44 52 42" aria-hidden="true" className={`food-art shrink-0 overflow-hidden ${play ? 'play' : ''}`}>
        {/* A window that ends at the rim, so the food sinks out of sight. */}
        {play && (
          <svg x="28" y="44" width="52" height="17" viewBox="28 44 52 17">
            <path className="eaten-food" fill="currentColor" d="M35 61C36 50 46 47 54 47S72 50 73 61Z" />
          </svg>
        )}
        <path d={BOWL} fill="currentColor" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
        <path className="eaten-check" pathLength={1} d="M45 68l6 6 12-10" fill="none" stroke="rgb(var(--brand-surface))" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Eaten
    </span>
  );
}
