// Settings → Your data: back up, load a backup, undo that, and erase.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { hubConfigured, useHubStore } from '../integrations/hub/connection';
import { changedSinceLoading, eraseEverything, here, loadBackup, pickBackup, saveBackup, somethingToLose, undoLoad, useImportUndo } from '../store/myData';
import { compare, PROBLEMS, type Backup as BackupFile } from '../utils/backup';
import { useBackClose } from '../hooks/back';
import { card, errorText, Group, quietButton } from './SettingsUI';

export const dangerButton = `${quietButton} !border-red-700/40 dark:!border-red-400/40 !text-red-700 dark:!text-red-400`;
const place = () => (Capacitor.isNativePlatform() ? 'on this phone' : 'in this browser');

function ActionRow({ title, note, onClick, danger = false }: { title: string; note: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className="w-full min-h-[60px] px-4 py-2.5 text-left hover:bg-brand-muted/5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-accent-text">
      <span className={`block text-sm font-medium ${danger ? 'text-red-700 dark:text-red-400' : 'text-brand-muted'}`}>{title}</span>
      <span className="block text-xs text-brand-muted/80 mt-0.5">{note}</span>
    </button>
  );
}

/** A question in place of the rows, so nothing else can be tapped by mistake. Back answers no. */
function Ask({ title, children, yes, onYes, onNo }: { title: string; children: ReactNode; yes: string; onYes: () => void; onNo: () => void }) {
  useBackClose(onNo);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    heading.current?.parentElement?.scrollIntoView({ block: 'nearest' }); // with its buttons
  }, []);
  return (
    <div role="group" aria-label={title} className={`${card} scroll-my-24 p-4 text-sm text-brand-muted leading-snug space-y-3`}>
      <h3 ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">{title}</h3>
      {children}
      <div className="flex flex-wrap gap-2">
        <button onClick={onYes} className={dangerButton}>{yes}</button>
        <button onClick={onNo} className={quietButton}>Cancel</button>
      </div>
    </div>
  );
}

function Compare({ file }: { file: BackupFile }) {
  const cell = 'py-1.5 text-right tabular-nums';
  return (
    <table className="w-full">
      <thead>
        <tr className="text-xs text-brand-muted/80">
          <td />
          <th scope="col" className={`${cell} font-medium`}>Here now</th>
          <th scope="col" className={`${cell} font-medium`}>In the backup</th>
        </tr>
      </thead>
      <tbody>
        {compare(here(), file).map((row) => (
          <tr key={row.label} className="border-t border-brand-muted/10">
            <th scope="row" className="py-1.5 text-left font-normal">{row.label}</th>
            <td className={cell}>{row.here.toLocaleString('en-US')}</td>
            <td className={cell}>{row.file.toLocaleString('en-US')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Said = { text: string; bad?: boolean } | null;
type Asking = { load: BackupFile } | 'undo' | 'erase' | null;

export default function Backup() {
  const [said, setSaid] = useState<Said>(null);
  const line = useRef<HTMLParagraphElement>(null);
  return (
    <div className="space-y-2">
      <Actions tell={setSaid} toLine={() => line.current?.focus()} />
      {/* Stays in the page while empty, so screen readers announce what appears in it. */}
      <p ref={line} tabIndex={-1} role="status" className={`px-1 outline-none empty:p-0 ${said?.bad ? errorText : 'text-sm text-brand-accent-text'}`}>{said?.text}</p>
    </div>
  );
}

function Actions({ tell, toLine }: { tell: (said: Said) => void; toLine: () => void }) {
  const connected = useHubStore((s) => hubConfigured && !!s.email);
  const canUndo = useImportUndo((s) => !!s.before);
  const [asking, setAsking] = useState<Asking>(null);
  const [erasing, setErasing] = useState(false);
  const say = (text: string, bad = false) => { setAsking(null); tell({ text, bad }); };
  // The button that had the focus is gone after a question is answered.
  const asked = useRef(false);
  const focusLine = useRef(toLine);
  useEffect(() => {
    if (asked.current && !asking) focusLine.current();
    asked.current = !!asking;
  }, [asking]);

  async function save() {
    tell(null);
    try {
      if (await saveBackup()) say(Capacitor.isNativePlatform() ? 'Backup saved.' : 'Backup downloaded.');
    } catch {
      say('The backup couldn’t be saved. Try another place.', true);
    }
  }
  async function pick() {
    tell(null);
    const file = await pickBackup();
    if (!file) return;
    if ('error' in file) return say(file.error, true);
    if (somethingToLose()) setAsking({ load: file });
    else load(file);
  }
  function load(file: BackupFile) {
    if (loadBackup(file)) say('Backup loaded.');
    else say(PROBLEMS.noRoom, true);
  }
  function undo() {
    if (undoLoad()) say('Back to what was here before.');
    else say('There isn’t enough space to undo that. Nothing was changed.', true);
  }

  if (erasing) return <p role="status" className={`${card} p-4 text-sm text-brand-muted`}>Erasing…</p>;
  if (asking === 'erase') {
    return (
      <Ask title="Erase everything?" yes="Erase everything" onNo={() => setAsking(null)}
        onYes={() => { setErasing(true); void eraseEverything(); }}>
        <p>This deletes your recipes, plan, meals, goals, settings and history {place()}. It can’t be undone. To keep a copy, save a backup first.</p>
        {connected && <p>FreshPrep also disconnects from the Hub. What the Hub already has stays there.</p>}
      </Ask>
    );
  }
  if (asking === 'undo') {
    return (
      <Ask title="Undo loading the backup?" yes="Undo" onNo={() => setAsking(null)} onYes={undo}>
        <p>This brings back what was here before. What you’ve added or changed since then goes away.</p>
      </Ask>
    );
  }
  if (asking) {
    const saved = new Date(asking.load.savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return (
      <Ask title="Replace what’s here?" yes="Replace" onNo={() => setAsking(null)} onYes={() => load(asking.load)}>
        <p>This backup is from {saved}. It takes the place of everything {place()}, including your settings.</p>
        <Compare file={asking.load} />
        <p>
          You can undo this until you close FreshPrep.
          {connected && ' Preps and meals your Hub doesn’t have yet will be sent to it, and stay there if you undo.'}
        </p>
      </Ask>
    );
  }
  return (
    <Group>
      <ActionRow title="Save a backup" note="Recipes, plan, meals, goals and history in one file" onClick={() => void save()} />
      <ActionRow title="Load a backup" note={`Takes the place of what’s ${place()}`} onClick={() => void pick()} />
      {canUndo && <ActionRow title="Undo loading the backup" note="Brings back what was here before" onClick={() => (changedSinceLoading() ? setAsking('undo') : undo())} />}
      <ActionRow title="Erase everything" note="Starts FreshPrep over, as if just installed" danger onClick={() => { tell(null); setAsking('erase'); }} />
    </Group>
  );
}

/** On the first page of a new install, where there is nothing to replace. */
export function LoadOnFirstOpen() {
  const [problem, setProblem] = useState('');
  async function pick() {
    setProblem('');
    const file = await pickBackup();
    if (!file) return;
    if ('error' in file) setProblem(file.error);
    else if (!loadBackup(file)) setProblem(PROBLEMS.noRoom);
  }
  return (
    <>
      <button onClick={() => void pick()} className="w-full min-h-[44px] text-sm font-medium text-brand-accent-text">Load a backup</button>
      <p role="alert" className={`text-center empty:hidden ${errorText}`}>{problem}</p>
    </>
  );
}
