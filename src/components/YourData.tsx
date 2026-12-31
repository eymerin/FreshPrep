// What FreshPrep saves and shares, and its activity history: export it or clear it.
// The words about privacy come from here and integrations/hub/sharing.ts. Keep them true to the code.

import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useActivityStore } from '../analytics/activity';
import { hubConfigured, useHubStore } from '../integrations/hub/connection';
import { EXPORT_NOTE, HUB_KEEPS, HUB_SENDS, privacyText } from '../integrations/hub/sharing';
import { format } from '../utils/dates';
import { card, errorText, quietButton } from './SettingsUI';

export default function YourData() {
  const events = useActivityStore((s) => s.events);
  const trackingSince = useActivityStore((s) => s.trackingSince);
  const clearHistory = useActivityStore((s) => s.clearHistory);
  const words = privacyText(useHubStore((s) => !!s.email));
  const [confirming, setConfirming] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  const count = events.length;
  const since = trackingSince
    ? new Date(trackingSince).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : null;

  async function exportHistory() {
    const payload = JSON.stringify({
      exportedAt: new Date().toISOString(),
      note: EXPORT_NOTE,
      trackingSince: trackingSince ? new Date(trackingSince).toISOString() : null,
      events,
    }, null, 2);
    if (!Capacitor.isNativePlatform()) {
      const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `freshprep-activity-${format(new Date())}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setExportNote('Downloaded.');
      return;
    }
    try {
      await navigator.clipboard.writeText(payload);
      setExportNote('Copied to your clipboard as JSON.');
    } catch {
      setExportNote('Couldn\'t access the clipboard on this device.');
    }
  }

  return (
    <div className="space-y-4">
      <div className={`${card} px-4 py-4 text-sm text-brand-muted/80 leading-relaxed space-y-2.5`}>
        <p className="text-base font-semibold text-brand-muted leading-snug">{words.title}</p>
        <p>
          FreshPrep records what you do in the app (preps, schedule changes, meals eaten, batches that expire) and
          calculates these insights on your phone or computer. There are no ads and no analytics service.
        </p>
        {hubConfigured && (
          <>
            <p>{words.hub}</p>
            <ul className="list-disc pl-4 space-y-1">
              {HUB_SENDS.map((line) => <li key={line}>{line}</li>)}
            </ul>
            <p>{HUB_KEEPS}</p>
          </>
        )}
        <p>
          When you tap Search USDA, the food name you typed is sent to the USDA nutrition database.
        </p>
        {Capacitor.isNativePlatform() && (
          <p>If your phone backs up apps to your Google account, FreshPrep's saved data may be in that backup.</p>
        )}
        <p>
          {count} activity record{count !== 1 ? 's' : ''}{since ? ` since ${since}` : ''}. Kept for up to 13 months.
          Uninstalling the app or clearing browser data deletes them from this device.
        </p>
      </div>

      {confirming ? (
        <div className={`${card} p-4`}>
          <p role="alert" className="text-sm text-brand-muted leading-snug">
            This clears the activity history behind Coach and Patterns. Your recipes, inventory, schedule and streak stay.
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            <button onClick={() => { clearHistory(); setConfirming(false); }} className={`${quietButton} !border-red-700/40 dark:!border-red-400/40 !text-red-700 dark:!text-red-400`}>
              Clear history
            </button>
            <button onClick={() => setConfirming(false)} className={quietButton}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void exportHistory()} disabled={count === 0} className={quietButton}>Export history</button>
          <button onClick={() => { setConfirming(true); setExportNote(null); }} disabled={count === 0} className={`min-h-[44px] px-4 font-semibold disabled:opacity-40 disabled:cursor-not-allowed ${errorText}`}>
            Clear history…
          </button>
        </div>
      )}
      <p role="status" className="text-sm text-brand-accent-text empty:hidden">{exportNote}</p>
    </div>
  );
}
