import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { useAppStore } from '../store';
import { FreshPrepWidget } from '../plugins/widgetPlugin';
import { computeWeekStreak } from '../utils/dates';
import { mealsReady } from '../utils/servings';
import { applyWidgetInteractions } from '../widgets/sync';
import { createWidgetSender } from '../widgets/sender';
import { buildMealsByDate, buildShoppingItems } from '../widgets/widgetData';

export function useWidgetSync() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const send = createWidgetSender(FreshPrepWidget);
    const syncAll = () => {
      const state = useAppStore.getState();
      send({
        mealsByDateJson: JSON.stringify(buildMealsByDate(state, new Date())),
        inventoryCount: mealsReady(state.preparedMeals),
        streak: computeWeekStreak(state.mealEatenDates),
      }, JSON.stringify(buildShoppingItems(state)));
    };

    // Taps first, so the data sent next already has them. The app works without the widgets,
    // and an unfinished queue is tried again next time.
    const refresh = () => applyWidgetInteractions(FreshPrepWidget).catch(() => {}).then(syncAll);

    refresh();
    // The date may have changed since the app was last in front, so this also resends the days.
    const listener = App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) refresh();
    });
    const unsubscribe = useAppStore.subscribe(syncAll);
    return () => {
      listener.then(handle => handle.remove());
      unsubscribe();
    };
  }, []);
}
