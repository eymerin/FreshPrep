// The one "Marked eaten" that can still be undone. Kept in memory only: after a restart the
// mark simply stands.
//
// The Hub can't take back a meal.eaten event, so while a mark can be undone it is kept out of the
// Hub outbox (see queueHubEvents). That makes undo complete: nothing about it was ever sent.

import { create } from 'zustand';

export interface EatUndo {
  scheduledId: string;
  preparedMealId: string;
  mealName: string;
  /** The activity-log entry this mark added. */
  activityId: string;
  /** The local date added to mealEatenDates. */
  eatenDate: string;
  /** False when the batch was already at 0 servings, so there is none to give back. */
  tookServing: boolean;
}

interface EatUndoState {
  offer: EatUndo | null;
  setOffer: (offer: EatUndo | null) => void;
}

export const useEatUndo = create<EatUndoState>()((set) => ({
  offer: null,
  setOffer: (offer) => set({ offer }),
}));
