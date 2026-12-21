export interface BrandMarkProps {
  className?: string;
}

/**
 * Original geometric brand mark for VIGORA: a sharp V representing vitality
 * integrated with balanced barbell plates and a smart precision pulse dot.
 */
export function BrandMark({ className = 'h-8 w-8' }: BrandMarkProps) {
  return (
    <span
      className={[
        'inline-flex shrink-0 items-center justify-center rounded-lg',
        'bg-emerald-900 text-white dark:bg-emerald-500 dark:text-emerald-950',
        className,
      ].join(' ')}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" fill="none" className="h-[72%] w-[72%]">
        <path
          d="M7.5 9.5L16 23.5L24.5 9.5"
          stroke="currentColor"
          strokeWidth="3.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M6.5 14.5H25.5"
          stroke="currentColor"
          strokeOpacity="0.65"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <rect x="4" y="12" width="2.2" height="5" rx="0.9" fill="currentColor" />
        <rect x="25.8" y="12" width="2.2" height="5" rx="0.9" fill="currentColor" />
        <circle cx="16" cy="8.2" r="1.8" fill="currentColor" />
      </svg>
    </span>
  );
}
