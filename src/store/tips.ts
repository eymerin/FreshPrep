// Tips shown the first time a page is opened, until "Got it". Kept on this device, on their own.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type TipId = 'prep' | 'recipe-saves' | 'recipe-variants' | 'recipe-slots' | 'schedule-slots';

export const useTips = create<{ seen: TipId[]; gotIt: (id: TipId) => void; showAgain: () => void }>()(
  persist(
    (set) => ({
      seen: [],
      gotIt: (id) => set((s) => (s.seen.includes(id) ? s : { seen: [...s.seen, id] })),
      showAgain: () => set({ seen: [] }),
    }),
    { name: 'freshprep-tips' },
  ),
);
