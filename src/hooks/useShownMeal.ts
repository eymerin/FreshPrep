import { useEffect } from 'react';
import { move } from '../motion/motion';
import { sameItem } from '../integrations/hub/contracts/client.ts';

/** Scrolls to today's meal with this name on Schedule and rings it for a moment. One not eaten yet comes first. */
export function useShownMeal(meal: { name: string; at: number } | null): void {
  useEffect(() => {
    if (!meal) return;
    const cards = [...document.querySelectorAll<HTMLElement>('[data-today-meal]')]
      .filter((n) => sameItem(n.dataset.todayMeal ?? '', meal.name) && n.getClientRects().length > 0);
    const card = cards.find((n) => !('eaten' in n.dataset)) ?? cards[0];
    if (!card) return;
    card.scrollIntoView({ block: 'center' });
    card.classList.add('shown-from-hub');
    void move(card, [{ scale: '.96' }, { scale: '1' }], { ms: 380 });
    const timer = setTimeout(() => card.classList.remove('shown-from-hub'), 2500);
    return () => {
      clearTimeout(timer);
      card.classList.remove('shown-from-hub');
    };
  }, [meal]);
}
