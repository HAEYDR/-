import type { HTMLAttributes, ReactNode } from 'react';

export interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padded?: boolean;
}

export function Surface({
  children,
  padded = true,
  className = '',
  ...rest
}: SurfaceProps) {
  return (
    <div
      className={[
        'rounded-xl border border-neutral-200 bg-white dark:border-[#232f29] dark:bg-[#121916]',
        padded ? 'p-5 sm:p-6' : '',
        className,
      ].join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}
