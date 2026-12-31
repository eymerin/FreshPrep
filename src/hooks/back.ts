// The phone's Back button: it closes what is open on top, then returns to Schedule (the first
// page), then leaves the app.

import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';

/** What is open, the newest last. */
const open: { current: () => void }[] = [];

/** While `active`, Back calls `close` instead of leaving the page. For sheets, dialogs and detail pages. */
export function useBackClose(close: () => void, active = true) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!active) return;
    open.push(latest);
    return () => { open.splice(open.indexOf(latest), 1); };
  }, [active]);
}

export function goBack(page: { isFirst: boolean; toFirst: () => void; exit: () => void }) {
  const top = open[open.length - 1];
  // A field being typed in saves when it loses focus.
  if (typeof document !== 'undefined') (document.activeElement as HTMLElement | null)?.blur?.();
  if (top) top.current();
  else if (!page.isFirst) page.toFirst();
  else page.exit();
}

export function useAndroidBack(isFirst: boolean, toFirst: () => void) {
  const page = useRef({ isFirst, toFirst });
  page.current = { isFirst, toFirst };
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = NativeApp.addListener('backButton', () => {
      goBack({ ...page.current, exit: () => void NativeApp.exitApp() });
    });
    return () => { void listener.then((l) => l.remove()); };
  }, []);
}
