// What the last "Finish Shopping" did, so the page can say where the meals went and take it back.
// In memory only: after a restart the meals simply stay in Prep.

import { create } from 'zustand';
import type { PendingPrep, PlanEntry } from '../types';

export interface ShoppingDone {
  /** The meals now waiting in Prep. */
  moved: PendingPrep[];
  /** Names of meals left in the plan because no variant or build was picked yet. */
  kept: string[];
  /** What to put back on undo. */
  before: { planEntries: PlanEntry[]; grabbed: string[]; chosen: Record<string, string>; collapsed: Record<string, boolean>; collapsedEntries: Record<string, boolean> };
  /** The activity-log entry it added. */
  activityId: string;
}

export const useShoppingDone = create<{ done: ShoppingDone | null; clear: () => void }>()((set) => ({
  done: null,
  clear: () => set({ done: null }),
}));
