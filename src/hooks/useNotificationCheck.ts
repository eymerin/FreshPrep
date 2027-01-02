import { useEffect } from 'react';
import { useAppStore } from '../store';
import { countMeals, mealWord, readyBatches } from '../utils/servings';

/** Adds to the in-app Alerts list. What the phone shows with the app closed is useExpiryNotifications. */
export function checkAlerts() {
  const { notificationSettings: settings, preparedMeals, prepSessionsLogged, lastNotifiedAt,
          addAppNotification, setLastNotifiedAt, getDaysRemaining } = useAppStore.getState();
  if (!settings.enabled) return;

  const now = Date.now();
  const due = (type: 'expiry' | 'inventory') =>
    !lastNotifiedAt[type] || now - lastNotifiedAt[type]! > settings.minIntervalHours * 3_600_000;

  // Expired food is neither something to eat soon nor something to count on.
  const available = readyBatches(preparedMeals);

  if (settings.expiryEnabled && due('expiry')) {
    const expiring = available.filter((m) => getDaysRemaining(m) <= settings.expiryThresholdDays);
    if (expiring.length > 0) {
      const days = getDaysRemaining(expiring[0]);
      addAppNotification(expiring.length === 1 ? {
        type: 'expiry',
        title: `${expiring[0].recipeName} expiring soon`,
        body: `${days} day${days !== 1 ? 's' : ''} left — eat it before it goes to waste.`,
      } : {
        type: 'expiry',
        title: `${countMeals(expiring)} meals expiring soon`,
        body: `Use them within ${settings.expiryThresholdDays} day${settings.expiryThresholdDays > 1 ? 's' : ''} to avoid waste.`,
      });
      setLastNotifiedAt('expiry', now);
    }
  }

  // Before the first prep there is nothing to run out of.
  if (settings.inventoryEnabled && prepSessionsLogged > 0 && due('inventory')) {
    const count = countMeals(available);
    if (count <= settings.inventoryThreshold) {
      addAppNotification({
        type: 'inventory',
        title: count === 0 ? 'No meals left' : 'Running low on meals',
        body: count === 0
          ? 'Your inventory is empty. Time to prep!'
          : `Only ${mealWord(count)} left. Consider prepping more soon.`,
      });
      setLastNotifiedAt('inventory', now);
    }
  }
}

export function useNotificationCheck() {
  useEffect(checkAlerts, []);
}
