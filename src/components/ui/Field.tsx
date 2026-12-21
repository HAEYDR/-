import type { ReactNode } from 'react';

export interface FieldProps {
  id: string;
  label: string;
  description?: string;
  error?: string | null;
  children: ReactNode;
}

export function Field({ id, label, description, error, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]"
      >
        {label}
      </label>
      {description ? (
        <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
          {description}
        </p>
      ) : null}
      <div className="pt-0.5">{children}</div>
      {error ? (
        <p
          role="alert"
          className="text-xs font-medium text-red-700 dark:text-red-400"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
