// Settings → Hub: connect FreshPrep to your Hub account so recipes sent from Recipe Swipe arrive
// here and your prep and meals show up in the Hub. Hidden unless this build has Hub settings.
import { useState, type FormEvent } from 'react';
import { HUB_KEEPS, HUB_SENDS } from '../integrations/hub/sharing';
import { connectToHub, disconnectFromHub, hubConfigured, tryHubAgain, useHubStore, type LastSync } from '../integrations/hub/connection';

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

export default function HubSettings() {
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

  const input = 'w-full bg-brand-bg border border-brand-muted/20 rounded-lg px-3 py-2.5 text-sm text-brand-muted focus:outline-none focus:border-brand-accent/60';
  const button = 'min-h-[44px] px-4 rounded-lg text-sm font-medium';

  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-brand-muted/80 uppercase tracking-wide">Hub</p>
      {email ? (
        <>
          <p className="text-sm text-brand-muted">
            Connected as <span className="font-medium">{email}</span>
          </p>
          <p className="text-sm font-medium text-brand-muted">Syncs by itself</p>
          <p className="text-xs text-brand-muted/75" role="status">
            {syncing
              ? 'Syncing…'
              : lastError
                ? `Last sync failed: ${lastError.replace(/\.$/, '')}. It’ll try again by itself.`
                : lastSync
                  ? `Last synced ${new Date(lastSync.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. ${summary(lastSync)}`
                  : 'Not synced yet'}
          </p>
          <div className="flex gap-2">
            {lastError && (
              <button onClick={tryHubAgain} disabled={syncing} className={`${button} bg-brand-accent text-white disabled:opacity-50`}>
                Try again
              </button>
            )}
            <button onClick={() => void disconnectFromHub()} className={`${button} border border-brand-muted/20 text-brand-muted`}>
              Disconnect
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={connect} noValidate className="space-y-3">
          <p className="text-xs text-brand-muted/75">
            Sign in with your Hub account to receive recipes from Recipe Swipe. FreshPrep also sends the Hub:
          </p>
          <ul className="list-disc pl-4 space-y-1 text-xs text-brand-muted/75">
            {HUB_SENDS.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <p className="text-xs text-brand-muted/75">{HUB_KEEPS}</p>
          <label className="block">
            <span className="block text-xs text-brand-muted/75 mb-1">Email</span>
            <input type="email" autoComplete="username" inputMode="email" value={formEmail} onChange={(e) => setFormEmail(e.target.value)} className={input} />
          </label>
          <label className="block">
            <span className="block text-xs text-brand-muted/75 mb-1">Password</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
          </label>
          {/* lastError while signed out says why the connection ended, such as an expired sign-in. */}
          {(error ?? lastError) && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error ?? lastError}</p>}
          <button type="submit" disabled={busy} className={`${button} w-full bg-brand-accent text-white disabled:opacity-50`}>
            {busy ? 'Connecting…' : 'Connect to Hub'}
          </button>
          <p className="text-xs text-brand-muted/75">No account yet? Create one in the Hub app’s Settings.</p>
        </form>
      )}
    </div>
  );
}
