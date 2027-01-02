// Settings → Hub: connect FreshPrep to your Hub account so recipes sent from Recipe Swipe arrive
// here and your prep and meals show up in the Hub. Hidden unless this build has Hub settings.
import { useState, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { HUB_SENDS, hubKeeps } from '../integrations/hub/sharing';
import { connectToHub, disconnectFromHub, hubConfigured, tryHubAgain, useHubStore, type LastSync } from '../integrations/hub/connection';
import { card, errorText, LinkRow, mainButton, quietButton, SHIELD } from './SettingsUI';

function summary(s: LastSync): string {
  const r = s.received;
  const parts: string[] = [];
  if (r.imported) parts.push(`${r.imported} recipe${r.imported === 1 ? '' : 's'} added`);
  if (r.undone) parts.push(`${r.undone} removed (undone in the other app)`);
  if (r.kept) parts.push(`${r.kept} kept because you’d changed or planned ${r.kept === 1 ? 'it' : 'them'}`);
  if (r.rejected) parts.push(`${r.rejected} couldn’t be imported (see the Hub’s Apps tab)`);
  if (s.sent) parts.push(`${s.sent} update${s.sent === 1 ? '' : 's'} sent`);
  return parts.length ? `Latest: ${parts.join(' · ')}` : 'Everything’s up to date';
}

export default function HubSettings({ onOpenData }: { onOpenData: () => void }) {
  const { email, syncing, lastSync, lastError } = useHubStore();
  const [formEmail, setFormEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!hubConfigured) return null;

  async function connect(e: FormEvent) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(formEmail.trim())) return setError('Enter the email of your Hub account');
    if (!password) return setError('Enter your Hub password');
    setBusy(true);
    setError(null);
    try {
      await connectToHub(formEmail, password);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t connect');
    } finally {
      setBusy(false);
    }
  }

  const input = 'w-full min-h-[48px] bg-brand-bg border border-brand-muted/20 rounded-lg px-3 text-base text-brand-muted focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent';

  if (email) {
    return (
      <div className="space-y-4">
        <div className={`${card} p-4`}>
          <p className="text-sm text-brand-muted break-words">
            Connected as <span className="font-semibold">{email}</span>
          </p>
          <p className="mt-3 text-sm font-medium text-brand-muted">Syncs by itself</p>
          <p className="mt-0.5 text-sm text-brand-muted/80 leading-snug" role="status">
            {syncing
              ? 'Syncing…'
              : lastError
                ? `Last sync failed: ${lastError.replace(/\.$/, '')}. It’ll try again by itself.`
                : lastSync
                  ? `Last synced ${new Date(lastSync.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. ${summary(lastSync)}`
                  : 'Not synced yet'}
          </p>
        </div>
        <div className={`${card} overflow-hidden`}>
          <LinkRow icon={SHIELD} title="Your data" value="What’s saved and shared" opens="data" onClick={onOpenData} />
        </div>
        <div className="flex flex-wrap gap-2">
          {lastError && <button onClick={tryHubAgain} disabled={syncing} className={mainButton}>Try again</button>}
          <button onClick={() => void disconnectFromHub()} className={quietButton}>Disconnect</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={connect} noValidate className="space-y-4">
      <div className={`${card} px-4 py-4 text-sm text-brand-muted/80 leading-relaxed space-y-2.5`}>
        <p>
          Sign in with your Hub account to receive recipes from Recipe Swipe. FreshPrep also sends the Hub:
        </p>
        <ul className="list-disc pl-4 space-y-1">
          {HUB_SENDS.map((line) => <li key={line}>{line}</li>)}
        </ul>
        <p>{hubKeeps(Capacitor.isNativePlatform())}</p>
      </div>
      <div className={`${card} p-4 space-y-4`}>
        <label className="block">
          <span className="block text-sm font-medium text-brand-muted mb-1.5">Email</span>
          <input type="email" autoComplete="username" inputMode="email" value={formEmail} onChange={(e) => setFormEmail(e.target.value)} className={input} />
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-brand-muted mb-1.5">Password</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        </label>
        {/* lastError while signed out says why the connection ended, such as an expired sign-in. */}
        {(error ?? lastError) && <p role="alert" className={errorText}>{error ?? lastError}</p>}
        <button type="submit" disabled={busy} className={`${mainButton} w-full`}>{busy ? 'Connecting…' : 'Connect to Hub'}</button>
        <p className="text-xs text-brand-muted/80">No account yet? Create one in the Hub app’s Settings.</p>
      </div>
    </form>
  );
}
