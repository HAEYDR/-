import type { ReactNode } from 'react';
import { ArrowUpLeft, ArrowUpRight } from 'lucide-react';
import { useApp } from '../../app/AppContext';

export const inputClassName =
  'min-h-[42px] w-full rounded-lg border border-[#D4D9DC] bg-white px-3.5 py-2 text-sm text-[#0B120F] placeholder:text-[#84908C] ' +
  'focus:border-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] ' +
  'dark:border-[#2A3831] dark:bg-[#0B100E] dark:text-[#F4F7F5] dark:placeholder:text-[#66746F] dark:focus:border-emerald-400 dark:focus-visible:outline-emerald-400';

export const selectClassName =
  'min-h-[42px] w-full rounded-lg border border-[#D4D9DC] bg-white px-3 py-2 text-sm text-[#0B120F] ' +
  'focus:border-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] ' +
  'dark:border-[#2A3831] dark:bg-[#0B100E] dark:text-[#F4F7F5] dark:focus:border-emerald-400 dark:focus-visible:outline-emerald-400';

export interface TabOption<TId extends string> {
  id: TId;
  label: string;
  count?: number;
}

export function DashboardTabs<TId extends string>({
  tabs,
  activeId,
  onChange,
  ariaLabel,
}: {
  tabs: readonly TabOption<TId>[];
  activeId: TId;
  onChange: (id: TId) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex items-center gap-1 overflow-x-auto border-b border-[#E3E6E8] pb-0 dark:border-[#232F29]"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={[
              'relative inline-flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap px-3.5 text-sm font-medium transition-colors cursor-pointer',
              'border-b-2 -mb-px',
              isActive
                ? 'border-[#064E3B] text-[#064E3B] dark:border-emerald-400 dark:text-emerald-300'
                : 'border-transparent text-[#596460] hover:text-[#0B120F] dark:text-[#9CA8A3] dark:hover:text-[#F4F7F5]',
            ].join(' ')}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && tab.count > 0 ? (
              <span className="font-mono-tabular text-[11px] font-semibold text-[#064E3B] dark:text-emerald-400">
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function FilterPills<TId extends string>({
  options,
  activeId,
  onChange,
  ariaLabel,
}: {
  options: readonly TabOption<TId>[];
  activeId: TId;
  onChange: (id: TId) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-2"
    >
      {options.map((opt) => {
        const isActive = opt.id === activeId;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(opt.id)}
            className={[
              'inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
              isActive
                ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-[#0B120F]'
                : 'border-[#D4D9DC] bg-white text-[#3F4A46] hover:border-[#064E3B]/40 hover:bg-[#F6F7F8] dark:border-[#2A3831] dark:bg-[#0B100E] dark:text-[#C7D0CC] dark:hover:border-emerald-400/40 dark:hover:bg-[#18211D]',
            ].join(' ')}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' ? (
              <span
                className={[
                  'font-mono-tabular text-[11px]',
                  isActive
                    ? 'text-white/90 dark:text-[#0B120F]/80'
                    : 'text-[#596460] dark:text-[#9CA8A3]',
                ].join(' ')}
              >
                ({opt.count})
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  tone = 'default',
  hint,
  onClick,
  ctaLabel,
  testId,
}: {
  label: string;
  value: string | number;
  tone?: 'default' | 'accent' | 'warning' | 'danger';
  hint?: string;
  onClick?: () => void;
  ctaLabel?: string;
  testId?: string;
}) {
  const { dir } = useApp();
  const valueClass =
    tone === 'accent'
      ? 'text-[#064E3B] dark:text-emerald-400'
      : tone === 'warning'
        ? 'text-amber-700 dark:text-amber-400'
        : tone === 'danger'
          ? 'text-red-700 dark:text-red-400'
          : 'text-[#0B120F] dark:text-[#F4F7F5]';

  const ArrowIcon = dir === 'rtl' ? ArrowUpLeft : ArrowUpRight;

  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-[#596460] dark:text-[#9CA8A3]">{label}</p>
        {onClick ? (
          <ArrowIcon
            className="h-4 w-4 shrink-0 text-[#84908C] transition-transform duration-150 group-hover:text-[#064E3B] group-hover:-translate-y-0.5 dark:text-[#66746F] dark:group-hover:text-emerald-400"
            aria-hidden="true"
          />
        ) : null}
      </div>
      <p className={`font-mono-tabular text-2xl sm:text-3xl font-bold tracking-tight ${valueClass}`}>
        {value}
      </p>
      {hint ? <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">{hint}</p> : null}
      {onClick && ctaLabel ? (
        <p className="pt-0.5 text-[11px] font-semibold text-[#064E3B] opacity-80 transition-opacity group-hover:opacity-100 dark:text-emerald-400">
          {ctaLabel}
        </p>
      ) : null}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        className={[
          'group flex w-full flex-col justify-between rounded-xl border bg-white p-4 sm:p-5 text-start space-y-1.5 cursor-pointer',
          'transition-all duration-150 ease-out active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2',
          tone === 'warning'
            ? 'border-amber-300/70 hover:border-amber-500 hover:shadow-md hover:-translate-y-0.5 focus-visible:outline-amber-600 dark:border-amber-500/30 dark:bg-[#121916] dark:hover:border-amber-400'
            : tone === 'danger'
              ? 'border-red-300/70 hover:border-red-500 hover:shadow-md hover:-translate-y-0.5 focus-visible:outline-red-600 dark:border-red-500/30 dark:bg-[#121916] dark:hover:border-red-400'
              : 'border-[#E3E6E8] hover:border-[#064E3B]/55 hover:shadow-md hover:-translate-y-0.5 focus-visible:outline-[#064E3B] dark:border-[#232F29] dark:bg-[#121916] dark:hover:border-emerald-400/55 dark:focus-visible:outline-emerald-400',
        ].join(' ')}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      data-testid={testId}
      className="rounded-xl border border-[#E3E6E8] bg-white p-4 sm:p-5 dark:border-[#232F29] dark:bg-[#121916] space-y-1"
    >
      {content}
    </div>
  );
}

export function StatusText({
  status,
}: {
  status:
    | 'active'
    | 'pending'
    | 'suspended'
    | 'rejected'
    | 'expired'
    | 'cancelled'
    | 'approved'
    | 'paused'
    | 'expiring_soon';
}) {
  const { t, locale } = useApp();
  const colorClass =
    status === 'active' || status === 'approved'
      ? 'text-[#064E3B] dark:text-emerald-400'
      : status === 'pending' || status === 'expiring_soon'
        ? 'text-amber-700 dark:text-amber-400'
        : status === 'paused'
          ? 'text-sky-700 dark:text-sky-400'
          : status === 'suspended' || status === 'rejected' || status === 'expired'
            ? 'text-red-700 dark:text-red-400'
            : 'text-[#596460] dark:text-[#9CA8A3]';

  const label =
    status === 'expiring_soon'
      ? locale === 'ar'
        ? 'قريب الانتهاء'
        : 'Expiring Soon'
      : t.statuses[status];

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${colorClass}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function FeedbackBanner({
  feedback,
}: {
  feedback: { type: 'ok' | 'err' | 'info'; text: string } | null;
}) {
  if (!feedback) return null;
  const classes =
    feedback.type === 'ok'
      ? 'border-emerald-300/80 bg-emerald-50/90 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300'
      : feedback.type === 'err'
        ? 'border-red-300/80 bg-red-50/90 text-red-800 dark:border-red-500/30 dark:bg-red-950/35 dark:text-red-300'
        : 'border-amber-300/80 bg-amber-50/90 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-200';

  return (
    <div
      role={feedback.type === 'err' ? 'alert' : 'status'}
      className={`rounded-xl border p-3.5 text-xs font-medium leading-relaxed ${classes}`}
    >
      {feedback.text}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-[#D4D9DC] bg-[#F6F7F8]/60 px-5 py-8 text-center space-y-2 dark:border-[#2A3831] dark:bg-[#0B100E]/50">
      <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">{title}</p>
      {description ? (
        <p className="mx-auto max-w-md text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
          {description}
        </p>
      ) : null}
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}
