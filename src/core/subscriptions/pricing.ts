import { addCycleToDate } from '../gym/metrics.ts';

export type PlatformPlanCycle = 'monthly' | 'yearly';

export const PLATFORM_CURRENCY = 'IQD' as const;
export const PLATFORM_MONTHLY_PRICE_IQD = 25_000;
export const PLATFORM_YEARLY_PRICE_IQD = 250_000;
export const PLATFORM_YEARLY_ORIGINAL_PRICE_IQD = PLATFORM_MONTHLY_PRICE_IQD * 12; // 300,000
export const PLATFORM_YEARLY_SAVINGS_IQD =
  PLATFORM_YEARLY_ORIGINAL_PRICE_IQD - PLATFORM_YEARLY_PRICE_IQD; // 50,000

export interface PlatformPlanSpec {
  cycle: PlatformPlanCycle;
  durationMonths: 1 | 12;
  priceIqd: number;
  originalPriceIqd: number | null;
  savingsIqd: number;
  currency: typeof PLATFORM_CURRENCY;
}

export function computeYearlySavings(
  monthlyPrice: number,
  yearlyPrice: number
): { originalYearlyPrice: number; savings: number } {
  const safeMonthly = Number.isFinite(monthlyPrice) && monthlyPrice > 0 ? monthlyPrice : 0;
  const safeYearly = Number.isFinite(yearlyPrice) && yearlyPrice > 0 ? yearlyPrice : 0;
  const originalYearlyPrice = safeMonthly * 12;
  const savings = Math.max(0, originalYearlyPrice - safeYearly);
  return { originalYearlyPrice, savings };
}

const { originalYearlyPrice, savings } = computeYearlySavings(
  PLATFORM_MONTHLY_PRICE_IQD,
  PLATFORM_YEARLY_PRICE_IQD
);

export const PLATFORM_PLANS: Record<PlatformPlanCycle, PlatformPlanSpec> = {
  monthly: {
    cycle: 'monthly',
    durationMonths: 1,
    priceIqd: PLATFORM_MONTHLY_PRICE_IQD,
    originalPriceIqd: null,
    savingsIqd: 0,
    currency: PLATFORM_CURRENCY,
  },
  yearly: {
    cycle: 'yearly',
    durationMonths: 12,
    priceIqd: PLATFORM_YEARLY_PRICE_IQD,
    originalPriceIqd: originalYearlyPrice,
    savingsIqd: savings,
    currency: PLATFORM_CURRENCY,
  },
};

export function getPlatformPlanSpec(cycle: PlatformPlanCycle): PlatformPlanSpec {
  return cycle === 'yearly' ? PLATFORM_PLANS.yearly : PLATFORM_PLANS.monthly;
}

export function getPlatformPlans(): readonly PlatformPlanSpec[] {
  return [PLATFORM_PLANS.monthly, PLATFORM_PLANS.yearly];
}

export function calculatePlatformEndDate(startDate: string, cycle: PlatformPlanCycle): string {
  return addCycleToDate(startDate, cycle);
}

export function isOfficialPlatformPrice(
  cycle: PlatformPlanCycle,
  amount: number,
  currency: string
): boolean {
  if (currency !== PLATFORM_CURRENCY) {
    return false;
  }
  const spec = getPlatformPlanSpec(cycle);
  return Number.isFinite(amount) && amount === spec.priceIqd;
}

export function formatIqdNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(safe);
}

export function formatIqdPrice(amount: number, locale: 'ar' | 'en'): string {
  const formatted = formatIqdNumber(amount);
  return locale === 'ar' ? `${formatted} دينار عراقي` : `${formatted} IQD`;
}
