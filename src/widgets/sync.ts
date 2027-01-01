// Applies what was tapped on the widgets while the app was closed or in the background.

import { noteWidgetMeal } from '../integrations/hub';
import { useAppStore } from '../store';
import type { FreshPrepWidgetPlugin } from '../plugins/widgetPlugin';
import { applyShoppingChanges } from './widgetData';

type Queue = Pick<FreshPrepWidgetPlugin, 'syncFromWidget' | 'clearApplied'>;

/**
 * The widget keeps its queue until clearApplied, so a crash part way through replays it.
 * Replaying is safe: a meal already eaten is skipped, and shopping changes are final states.
 */
export async function applyWidgetInteractions(plugin: Queue): Promise<void> {
  const { pendingEaten, shoppingChanges } = await plugin.syncFromWidget();
  const eatenIds = Object.keys(pendingEaten).sort((a, b) => pendingEaten[a] - pendingEaten[b]); // as they were tapped
  const changedKeys = Object.keys(shoppingChanges);
  if (eatenIds.length === 0 && changedKeys.length === 0) return;

  for (const id of eatenIds) {
    useAppStore.getState().eatScheduledMeal(id, 'widget', pendingEaten[id]);
    noteWidgetMeal(id, pendingEaten[id]);
  }
  if (changedKeys.length > 0) {
    const { shoppingGrabbed, setShoppingGrabbed } = useAppStore.getState();
    setShoppingGrabbed(applyShoppingChanges(shoppingGrabbed, shoppingChanges));
  }

  await plugin.clearApplied({ eatenIds, shoppingChanges });
}
