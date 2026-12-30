import { registerPlugin } from '@capacitor/core';

export interface WidgetPayload {
  mealsByDateJson: string;   // buildMealsByDate()
  inventoryCount: number;
  streak: number;
}

export interface WidgetPending {
  /** Scheduled meal id → when it was tapped (epoch ms). */
  pendingEaten: Record<string, number>;
  /** Shopping item key → checked or not, as last set on the widget. */
  shoppingChanges: Record<string, boolean>;
}

export interface FreshPrepWidgetPlugin {
  updateWidgetData(data: WidgetPayload): Promise<void>;
  updateShoppingList(data: { itemsJson: string }): Promise<void>;
  /** Reads what was tapped on the widgets. It stays queued until clearApplied. */
  syncFromWidget(): Promise<WidgetPending>;
  clearApplied(applied: { eatenIds: string[]; shoppingChanges: Record<string, boolean> }): Promise<void>;
}

const FreshPrepWidget = registerPlugin<FreshPrepWidgetPlugin>('FreshPrepWidget');
export { FreshPrepWidget };
