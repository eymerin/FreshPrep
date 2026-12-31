// The last action that can be taken back from the bar at the bottom of the screen. In memory only:
// after a restart the action simply stands. "Marked eaten" has its own offer (eatUndo.ts), because
// the Hub has to wait for it. Only one of the two is ever on offer.

import { create } from 'zustand';
import { useEatUndo } from './eatUndo';

export interface UndoOffer {
  text: string;
  /** Read out after the undo. */
  undone: string;
  run: () => void;
  /** How long it is offered, in ms. */
  ms: number;
}

export const useUndo = create<{ offer: UndoOffer | null; clear: () => void }>()((set) => ({
  offer: null,
  clear: () => set({ offer: null }),
}));

export function offerUndo(offer: Omit<UndoOffer, 'ms'> & { ms?: number }) {
  useEatUndo.getState().setOffer(null);
  useUndo.setState({ offer: { ms: 6000, ...offer } });
}

useEatUndo.subscribe((s) => { if (s.offer) useUndo.getState().clear(); });
