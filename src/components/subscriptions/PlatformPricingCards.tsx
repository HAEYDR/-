import { Check, Lock } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import {
  formatIqdNumber,
  getPlatformPlans,
  type PlatformPlanCycle,
} from '../../core/subscriptions/pricing';

export interface PlatformPricingCardsProps {
  selectedCycle?: PlatformPlanCycle;
  onSelectCycle?: (cycle: PlatformPlanCycle) => void;
  readOnly?: boolean;
  disabled?: boolean;
  compact?: boolean;
}

export function PlatformPricingCards({
  selectedCycle,
  onSelectCycle,
  readOnly = false,
  disabled = false,
  compact = false,
}: PlatformPricingCardsProps) {
  const { t, locale } = useApp();
  const plans = getPlatformPlans();
  const interactive = !readOnly && typeof onSelectCycle === 'function';

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {plans.map((plan) => {
          const isYearly = plan.cycle === 'yearly';
          const isSelected = interactive && selectedCycle === plan.cycle;
          const title = isYearly ? t.pricing.yearlyTitle : t.pricing.monthlyTitle;
          const duration = isYearly ? t.pricing.yearlyDuration : t.pricing.monthlyDuration;
          const description = isYearly ? t.pricing.yearlyDescription : t.pricing.monthlyDescription;
          const savingsText = t.pricing.savingsBadge.replace(
            '{amount}',
            formatIqdNumber(plan.savingsIqd)
          );

          const cardClassName = [
            'relative flex flex-col gap-3 rounded-2xl border p-5 text-start transition-colors',
            isSelected
              ? 'border-[#064E3B] bg-[#064E3B]/[0.04] ring-1 ring-[#064E3B] dark:border-emerald-400 dark:bg-emerald-500/[0.08] dark:ring-emerald-400'
              : isYearly
                ? 'border-[#064E3B]/35 bg-white dark:border-emerald-500/35 dark:bg-[#121916]'
                : 'border-[#E3E6E8] bg-white dark:border-[#232F29] dark:bg-[#121916]',
            interactive && !disabled ? 'cursor-pointer hover:border-[#064E3B] dark:hover:border-emerald-400' : '',
            disabled ? 'opacity-65 cursor-not-allowed' : '',
          ].join(' ');

          const body = (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {title}
                  </h3>
                  <p className="text-xs font-medium text-[#596460] dark:text-[#9CA8A3]">
                    {duration}
                  </p>
                </div>

                {isYearly ? (
                  <span className="rounded-lg bg-[#064E3B] px-2.5 py-1 text-[11px] font-bold text-white dark:bg-emerald-500 dark:text-[#0B120F]">
                    {savingsText}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-1">
                <div className="flex items-baseline gap-1.5">
                  <span
                    dir="ltr"
                    className="font-mono-tabular text-3xl font-extrabold tracking-tight text-[#064E3B] dark:text-emerald-400"
                  >
                    {formatIqdNumber(plan.priceIqd)}
                  </span>
                  <span className="text-sm font-semibold text-[#3F4A46] dark:text-[#C7D0CC]">
                    {t.pricing.currencyUnit}
                  </span>
                </div>

                {plan.originalPriceIqd ? (
                  <div className="flex items-baseline gap-1 text-sm text-[#596460] dark:text-[#9CA8A3]">
                    <span className="sr-only">{t.pricing.originalPriceLabel}:</span>
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-semibold line-through decoration-red-600/80 dark:decoration-red-400/80"
                    >
                      {formatIqdNumber(plan.originalPriceIqd)}
                    </span>
                    <span className="text-xs line-through decoration-red-600/80 dark:decoration-red-400/80">
                      {locale === 'ar' ? 'دينار' : 'IQD'}
                    </span>
                  </div>
                ) : null}
              </div>

              <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
                {description}
              </p>

              {isYearly ? (
                <p className="text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
                  {t.pricing.yearlyComparisonLine
                    .replace('{original}', formatIqdNumber(plan.originalPriceIqd ?? 0))
                    .replace('{savings}', formatIqdNumber(plan.savingsIqd))}
                </p>
              ) : null}

              {interactive ? (
                <div className="mt-auto flex items-center gap-1.5 border-t border-[#E3E6E8] pt-3 text-xs font-semibold dark:border-[#232F29]">
                  {isSelected ? (
                    <span className="inline-flex items-center gap-1.5 text-[#064E3B] dark:text-emerald-400">
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t.pricing.selectedPlanAction}</span>
                    </span>
                  ) : (
                    <span className="text-[#596460] dark:text-[#9CA8A3]">
                      {t.pricing.selectPlanAction}
                    </span>
                  )}
                </div>
              ) : null}
            </>
          );

          if (interactive) {
            return (
              <button
                key={plan.cycle}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                onClick={() => onSelectCycle(plan.cycle)}
                className={cardClassName}
              >
                {body}
              </button>
            );
          }

          return (
            <article key={plan.cycle} className={cardClassName}>
              {body}
            </article>
          );
        })}
      </div>

      {!compact ? (
        <p className="flex items-center gap-1.5 text-xs text-[#596460] dark:text-[#9CA8A3]">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.pricing.officialPricesNote}</span>
        </p>
      ) : null}
    </div>
  );
}
