import { useAppStore } from '../store';

const APP_NAMES: Record<string, string> = { 'recipe-swipe': 'Recipe Swipe' };

/** "5 new recipes from Recipe Swipe": shown until dismissed or the recipe list was seen. */
export default function ReceivedNotice({ onView, onDismiss }: { onView: () => void; onDismiss: () => void }) {
  const recipes = useAppStore((s) => s.recipes);
  const noticeIds = useAppStore((s) => s.receivedNoticeIds);
  const received = recipes.filter((r) => noticeIds.includes(r.id));
  const apps = new Set(received.map((r) => r.origin?.app ?? ''));
  const from = apps.size === 1 ? APP_NAMES[[...apps][0]] : undefined;

  // The status region stays in the page while empty, so screen readers announce what appears in it.
  return (
    <div role="status">
      {received.length > 0 && (
        <div className="mb-4 pl-4 pr-1 py-1 rounded-lg border bg-brand-raised border-brand-raised flex items-center gap-1">
          <p className="flex-1 min-w-0 py-1.5 text-sm font-medium text-brand-muted">
            {received.length} new recipe{received.length !== 1 ? 's' : ''}{from && ` from ${from}`}
          </p>
          <button onClick={onView} aria-label="View new recipes"
            className="min-w-[44px] min-h-[44px] px-3 text-sm font-semibold text-brand-accent-text shrink-0">
            View
          </button>
          <button onClick={onDismiss} aria-label="Dismiss new recipes notice"
            className="w-11 h-11 flex items-center justify-center text-brand-muted/80 hover:text-brand-muted shrink-0">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
