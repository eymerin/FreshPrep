/** The app icon's sprout in a bowl, in one color (the text color). Same shape as brand/icon.svg. */
export default function BrandMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="21 23 66 66" fill="currentColor" stroke="none" aria-hidden="true" className={className}>
      <g transform="translate(54 42) scale(.62) translate(-54 -54)">
        <path d="M54 88V62" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
        <path d="M54 68C52 51 41 44 27 45C28 59 38 69 54 68Z" />
        <path d="M54 63C52 44 64 33 81 34C82 51 72 62 54 63Z" />
      </g>
      <path d="M31 60H77A23 21 0 0 1 31 60Z" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}
