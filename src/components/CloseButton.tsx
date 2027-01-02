/** The × of a sheet or a card: a full-size target that takes no more room than the sign itself. */
export default function CloseButton({ label = 'Close', onClick, danger, className = '' }: {
  label?: string; onClick: () => void; danger?: boolean; className?: string;
}) {
  return (
    <button onClick={onClick} aria-label={label}
      className={`w-11 h-11 -m-2.5 flex items-center justify-center shrink-0 text-xl leading-none text-brand-muted/75 transition-colors ${danger ? 'hover:text-red-700 dark:hover:text-red-400' : 'hover:text-brand-muted'} ${className}`}>×</button>
  );
}
