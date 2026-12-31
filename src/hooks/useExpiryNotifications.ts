import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useAppStore } from '../store';
import { buildExpiryNotifications, isExpiryNotification } from '../utils/expiryNotifications';

/** Asked only when the person turns the phone notification on. */
export async function allowNotifications(): Promise<boolean> {
  try {
    return (await LocalNotifications.requestPermissions()).display === 'granted';
  } catch { return false; }
}

export async function notificationsAllowed(): Promise<boolean> {
  try {
    return (await LocalNotifications.checkPermissions()).display === 'granted';
  } catch { return false; }
}

async function schedule() {
  const { preparedMeals, notificationSettings } = useAppStore.getState();
  const pending = (await LocalNotifications.getPending()).notifications.filter((n) => isExpiryNotification(n.id));
  if (pending.length > 0) await LocalNotifications.cancel({ notifications: pending.map(({ id }) => ({ id })) });
  const next = buildExpiryNotifications(preparedMeals, notificationSettings, new Date());
  if (next.length === 0 || !(await notificationsAllowed())) return;
  await LocalNotifications.schedule({
    // The default is an exact time, which opens the phone's settings to ask for permission.
    notifications: next.map(({ at, ...n }) => ({ ...n, schedule: { at, allowWhileIdle: true }, isExactNotification: false })),
  });
}

/** Keeps the phone's own scheduled notifications in step with the food. They fire with the app closed. */
export function useExpiryNotifications(onOpen: () => void) {
  const open = useRef(onOpen);
  open.current = onOpen;

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One at a time, so a slow run can't bring back what a later one cancelled.
    let queue = Promise.resolve();
    const run = () => { queue = queue.then(schedule).catch(() => {}); };

    run();
    const unsubscribe = useAppStore.subscribe((s, before) => {
      if (s.preparedMeals === before.preparedMeals && s.notificationSettings === before.notificationSettings) return;
      clearTimeout(timer);
      timer = setTimeout(run, 500);
    });
    const listeners = [
      // Permission may have changed in the phone's settings meanwhile.
      App.addListener('appStateChange', ({ isActive }) => { if (isActive) run(); }),
      LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
        if (isExpiryNotification(notification.id)) open.current();
      }),
    ];
    return () => {
      clearTimeout(timer);
      unsubscribe();
      for (const l of listeners) void l.then((h) => h.remove());
    };
  }, []);
}
