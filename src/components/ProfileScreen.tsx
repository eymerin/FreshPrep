// Profile: who you are, Settings, and Insights. On phones it covers the app and Settings is a page
// of its own; on desktop the settings list sits beside whatever is open.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAppStore } from '../store';
import { useBackClose } from '../hooks/back';
import { useLeaving, useStep } from '../hooks/motion';
import type { CoachAction } from '../analytics/coach';
import InsightsContent from './InsightsContent';
import { PAGE_TITLES, SettingsDetail, SettingsList, type SettingsPage } from './SettingsPages';
import { card, Icon, LinkRow } from './SettingsUI';

type View = 'profile' | 'settings' | SettingsPage;
const TITLES: Record<View, string> = { profile: 'Profile', settings: 'Settings', ...PAGE_TITLES };
const GEAR = 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-2.88 1.2V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-2.9-1.2l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0-1.2-2.88H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.2-2.9l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 2.88-1.2V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 2.88 1.2l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0 1.2 2.88H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z';
const BARS = 'M6 20v-6M12 20V4M18 20V10';

function BackIcon() {
  return <Icon d="m15 18-6-6 6-6" size={24} />;
}

function Identity() {
  const profile = useAppStore((s) => s.userProfile);
  const update = useAppStore((s) => s.updateUserProfile);
  const mealsEaten = useAppStore((s) => s.mealsEatenAllTime);
  const [name, setName] = useState(profile.name);

  const initials = name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';
  const joined = new Date(profile.joinedAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  function save() {
    const trimmed = name.trim();
    if (trimmed !== profile.name) update({ name: trimmed });
  }
  return (
    <div className={`${card} flex items-center gap-4 px-4 py-4`}>
      <div aria-hidden="true" className="w-16 h-16 rounded-full bg-brand-accent flex items-center justify-center text-2xl font-semibold text-white shrink-0">{initials}</div>
      <div className="flex-1 min-w-0">
        <div className="relative -mt-2">
          <input value={name} onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            aria-label="Your name" placeholder="Add your name" autoComplete="name"
            className="peer w-full min-h-[44px] pr-7 bg-transparent text-lg font-semibold text-brand-muted placeholder:text-brand-muted/75 truncate focus:outline-none border-b-2 border-transparent focus:border-brand-accent" />
          <Icon d="m16.9 4.5 2.6 2.6M4 20l1-4L16.2 4.8a1.8 1.8 0 0 1 2.6 0l.4.4a1.8 1.8 0 0 1 0 2.6L8 19l-4 1Z" size={16}
            className="absolute right-1 top-1/2 -translate-y-1/2 text-brand-muted/75 pointer-events-none peer-focus:hidden" />
        </div>
        <p className="text-xs text-brand-muted/80">Member since {joined}</p>
        <p className="mt-1.5 text-sm text-brand-muted/80">
          <span className="text-[22px] leading-none font-display font-extrabold tracking-tight text-brand-muted">{mealsEaten.toLocaleString('en-US')}</span> meals eaten
        </p>
      </div>
    </div>
  );
}

export default function ProfileScreen({ onClose, pageMode, onNavigate }: { onClose: () => void; pageMode?: boolean; onNavigate?: (tab: string) => void }) {
  // What is open, the last on top, with how far each page was scrolled when it was left.
  const [stack, setStack] = useState<{ view: View; scroll: number }[]>([{ view: 'profile', scroll: 0 }]);
  const view = stack[stack.length - 1].view;
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const cameFrom = useRef<View | null>(null);

  const page = () => scroller.current ?? document.scrollingElement!;

  function open(next: View) {
    if (next === view) return;
    const here = { view, scroll: page().scrollTop };
    cameFrom.current = null;
    // On desktop the list stays in sight, so pages replace each other instead of piling up.
    if (pageMode) setStack(next === 'profile' ? [{ view: next, scroll: 0 }] : [stack[0], { view: next, scroll: 0 }]);
    else setStack([...stack.slice(0, -1), here, { view: next, scroll: 0 }]);
  }
  function back() {
    cameFrom.current = view;
    setStack((s) => s.slice(0, -1));
  }
  const nested = stack.length > 1;
  const slide = useStep(stack.length);
  useLeaving(root, !pageMode); // on phones it covers the app, and slides away
  useBackClose(onClose, !pageMode);
  useBackClose(back, nested);

  // Each page opens at its top with its title focused. Going back returns to the same spot and row.
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    page().scrollTop = stack[stack.length - 1].scroll;
    const row = cameFrom.current && root.current?.querySelector<HTMLElement>(`[data-opens="${cameFrom.current}"]`);
    (row || (pageMode && nested ? detailTitle.current : title.current))?.focus({ preventScroll: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // The phone version covers the app: nothing behind it scrolls or takes focus.
  useEffect(() => {
    if (pageMode || !root.current) return;
    const opener = document.activeElement as HTMLElement | null;
    const behind = [...root.current.parentElement!.children].filter((el): el is HTMLElement => el !== root.current && !(el as HTMLElement).inert);
    document.body.style.overflow = 'hidden';
    behind.forEach((el) => { el.inert = true; });
    title.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = '';
      behind.forEach((el) => { el.inert = false; });
      opener?.focus({ preventScroll: true });
    };
  }, [pageMode]);

  // Coach actions open the setting they are about, or another tab.
  function onCoach(action: CoachAction) {
    if (action.tab === 'settings') open(action.page ?? 'settings');
    else onNavigate?.(action.tab);
  }
  const insights = <InsightsContent onAction={onCoach} onOpenData={() => open('data')} />;
  const detail = view !== 'profile' && view !== 'settings' ? <SettingsDetail key={view} page={view} open={open} /> : null;

  if (pageMode) {
    return (
      <div ref={root}>
        <h2 ref={title} tabIndex={-1} className="mb-5 text-xl font-semibold text-brand-muted focus:outline-none">Profile</h2>
        <div className="lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-8 lg:items-start">
          <div className={`space-y-6 mb-6 ${detail ? 'hidden lg:block' : ''}`}>
            <Identity />
            <div className={`${card} overflow-hidden hidden lg:block`}>
              <LinkRow icon={BARS} title="Insights" value="How your week and habits are going" current={!detail} opens="profile" onClick={() => open('profile')} />
            </div>
            <SettingsList current={detail ? (view as SettingsPage) : undefined} open={open} />
          </div>
          <div className={detail ? 'max-w-xl' : 'max-w-3xl'}>
            {detail ? (
              <>
                <div className="flex items-center gap-1 mb-3">
                  <button onClick={back} aria-label="Back" className="lg:hidden w-12 h-12 -ml-3 flex items-center justify-center text-brand-accent-text"><BackIcon /></button>
                  <h3 ref={detailTitle} tabIndex={-1} className="text-lg font-semibold text-brand-muted focus:outline-none">{TITLES[view]}</h3>
                </div>
                <div key={view} className="m-tab">{detail}</div>
              </>
            ) : insights}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={root} role="dialog" aria-modal="true" aria-labelledby="profile-title" data-leave="back" className="m-deeper fixed inset-0 bg-brand-bg z-50 flex flex-col">
      <div className="flex items-center gap-1 pl-1 pr-4 py-2 bg-brand-accent dark:bg-brand-raised border-b border-brand-muted/15 shrink-0">
        <button onClick={nested ? back : onClose} aria-label="Back" className="w-12 h-12 flex items-center justify-center text-white shrink-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"><BackIcon /></button>
        <h2 id="profile-title" ref={title} tabIndex={-1} className="text-xl font-bold text-white truncate focus:outline-none">{TITLES[view]}</h2>
      </div>
      <div ref={scroller} className="flex-1 overflow-y-auto overflow-x-hidden overscroll-none">
        <div key={view} className={`${slide} max-w-2xl mx-auto px-4 pt-4 pb-10 min-[380px]:px-6 min-[380px]:pt-6`}>
          {view === 'profile' && (
            <div className="space-y-6">
              <Identity />
              <div className={`${card} overflow-hidden`}>
                <LinkRow icon={GEAR} title="Settings" value="Goals, alerts, units and your data" opens="settings" onClick={() => open('settings')} />
              </div>
              {insights}
            </div>
          )}
          {view === 'settings' && <SettingsList open={open} />}
          {detail}
        </div>
      </div>
    </div>
  );
}
