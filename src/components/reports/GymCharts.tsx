import type { DailyAttendancePoint, MonthlyFinancialPoint, SubscriptionBreakdown } from '../../core/gym/managementHelpers';
import { formatCurrencyAmount } from '../../core/gym/metrics';
import type { Locale } from '../../types/app';

interface RevenueExpensesChartProps {
  series: readonly MonthlyFinancialPoint[];
  currency: 'IQD' | 'USD';
  locale: Locale;
}

export function RevenueExpensesChart({ series, currency, locale }: RevenueExpensesChartProps) {
  const isAr = locale === 'ar';
  const points = series.map((pt) => ({
    label: pt.monthKey.slice(5),
    fullLabel: pt.monthKey,
    revenue: currency === 'USD' ? pt.revenueUSD : pt.revenueIQD,
    expenses: currency === 'USD' ? pt.expensesUSD : pt.expensesIQD,
    net: currency === 'USD' ? pt.netUSD : pt.netIQD,
  }));
  const maxVal = Math.max(
    1,
    ...points.flatMap((p) => [p.revenue, p.expenses])
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#596460] dark:text-[#9CA8A3]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#064E3B] dark:bg-[#10B981]" />
            {isAr ? 'الإيرادات' : 'Revenue'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-500 dark:bg-amber-400" />
            {isAr ? 'المصاريف' : 'Expenses'}
          </span>
        </div>
        <span className="font-mono-tabular font-semibold">{currency}</span>
      </div>

      <div className="grid grid-cols-6 gap-2 sm:gap-3">
        {points.map((pt) => {
          const revPct = Math.round((pt.revenue / maxVal) * 100);
          const expPct = Math.round((pt.expenses / maxVal) * 100);
          return (
            <div key={pt.fullLabel} className="flex flex-col items-center gap-2">
              <div
                className="flex h-36 w-full items-end justify-center gap-1 rounded-lg bg-[#F6F7F8] px-1 pb-1 pt-3 dark:bg-[#0B100E]"
                title={`${pt.fullLabel}\n${isAr ? 'إيرادات' : 'Revenue'}: ${formatCurrencyAmount(pt.revenue, currency, locale)}\n${isAr ? 'مصاريف' : 'Expenses'}: ${formatCurrencyAmount(pt.expenses, currency, locale)}\n${isAr ? 'الصافي' : 'Net'}: ${formatCurrencyAmount(pt.net, currency, locale)}`}
              >
                <div
                  className="w-2.5 rounded-t-xs bg-[#064E3B] transition-all sm:w-4 dark:bg-[#10B981]"
                  style={{ height: `${pt.revenue > 0 ? Math.max(revPct, 4) : 0}%` }}
                />
                <div
                  className="w-2.5 rounded-t-xs bg-amber-500 transition-all sm:w-4 dark:bg-amber-400"
                  style={{ height: `${pt.expenses > 0 ? Math.max(expPct, 4) : 0}%` }}
                />
              </div>
              <span className="font-mono-tabular text-[11px] text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                {pt.fullLabel}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface AttendanceTrendChartProps {
  points: readonly DailyAttendancePoint[];
  locale: Locale;
}

export function AttendanceTrendChart({ points, locale }: AttendanceTrendChartProps) {
  const isAr = locale === 'ar';
  const maxVal = Math.max(1, ...points.map((p) => p.count));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-7 gap-2">
        {points.map((pt) => {
          const pct = Math.round((pt.count / maxVal) * 100);
          return (
            <div key={pt.dateKey} className="flex flex-col items-center gap-1.5">
              <span className="font-mono-tabular text-[11px] font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {pt.count}
              </span>
              <div
                className="flex h-28 w-full items-end justify-center rounded-lg bg-[#F6F7F8] p-1 dark:bg-[#0B100E]"
                title={`${pt.dateKey}: ${pt.count} ${isAr ? 'حضور' : 'check-ins'}`}
              >
                <div
                  className="w-full max-w-[26px] rounded-t-xs bg-[#0D7357] transition-all dark:bg-[#34D399]"
                  style={{ height: `${pt.count > 0 ? Math.max(pct, 6) : 0}%` }}
                />
              </div>
              <span className="font-mono-tabular text-[10px] text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                {pt.dateKey.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface SubscriptionDistributionBarProps {
  breakdown: SubscriptionBreakdown;
  locale: Locale;
}

export function SubscriptionDistributionBar({ breakdown, locale }: SubscriptionDistributionBarProps) {
  const isAr = locale === 'ar';
  const total = Math.max(1, breakdown.total);
  const items = [
    {
      key: 'active',
      label: isAr ? 'نشط' : 'Active',
      count: breakdown.active,
      colorClass: 'bg-[#064E3B] dark:bg-[#10B981]',
    },
    {
      key: 'expiring',
      label: isAr ? 'تنتهي خلال 7 أيام' : 'Expiring ≤ 7d',
      count: breakdown.expiringSoon,
      colorClass: 'bg-amber-500 dark:bg-amber-400',
    },
    {
      key: 'expired',
      label: isAr ? 'منتهي' : 'Expired',
      count: breakdown.expired,
      colorClass: 'bg-red-500 dark:bg-red-400',
    },
    {
      key: 'cancelled',
      label: isAr ? 'ملغي' : 'Cancelled',
      count: breakdown.cancelled,
      colorClass: 'bg-[#9CA8A3] dark:bg-[#4B5852]',
    },
  ];

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.round((item.count / total) * 100);
        return (
          <div key={item.key} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#3D4642] dark:text-[#C7D0CC]">{item.label}</span>
              <span className="font-mono-tabular font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                {item.count} ({pct}%)
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEFEF] dark:bg-[#1A2621]">
              <div
                className={`h-full rounded-full transition-all ${item.colorClass}`}
                style={{ width: `${item.count > 0 ? Math.max(pct, 3) : 0}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
