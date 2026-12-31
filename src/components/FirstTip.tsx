import type { ReactNode } from 'react';
import { Fold } from './Motion';
import { useTips, type TipId } from '../store/tips';

/** A tip for the first visit, gone after "Got it". With `after`, it waits until that tip is gone, so only one shows. */
export default function FirstTip({ id, after, className = 'mb-4', children }: {
  id: TipId; after?: TipId; className?: string; children: ReactNode;
}) {
  const show = useTips((s) => !s.seen.includes(id) && (!after || s.seen.includes(after)));
  const gotIt = useTips((s) => s.gotIt);
  return (
    <Fold open={show}>
    <div role="note" className={`pl-4 pr-1 py-1 rounded-lg border bg-brand-raised border-brand-raised flex items-center gap-1 ${className}`}>
      <p className="flex-1 min-w-0 py-2 text-sm text-brand-muted leading-snug">{children}</p>
      <button onClick={() => gotIt(id)} className="min-w-[44px] min-h-[44px] px-3 text-sm font-semibold text-brand-accent-text shrink-0">Got it</button>
    </div>
    </Fold>
  );
}
