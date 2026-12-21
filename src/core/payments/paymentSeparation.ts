import { getPlatformPlanSpec } from '../subscriptions/pricing.ts';
import type { PlatformPaymentRecord, PlatformSubscriptionRecord } from '../../types/auth.ts';
import { isSafeQrImageDataUrl, isSafeQrImageSrc } from './qrImage.ts';

export type OwnerPaymentSection = 'platform' | 'members';

export type PlatformSubDisplayKey =
  | 'active'
  | 'expired'
  | 'awaiting_payment'
  | 'under_review';

export interface PlatformSubDisplayState {
  key: PlatformSubDisplayKey;
  labelAr: string;
  labelEn: string;
  tone: 'success' | 'danger' | 'warning' | 'info';
  hasPendingRenewal: boolean;
  pendingPayment: PlatformPaymentRecord | null;
  planCycle: 'monthly' | 'yearly' | null;
  amountIqd: number;
  startDate: string | null;
  endDate: string | null;
}

const LABELS: Record<PlatformSubDisplayKey, { ar: string; en: string; tone: PlatformSubDisplayState['tone'] }> = {
  active: { ar: 'نشط', en: 'Active', tone: 'success' },
  expired: { ar: 'منتهي', en: 'Expired', tone: 'danger' },
  awaiting_payment: { ar: 'بانتظار الدفع', en: 'Awaiting Payment', tone: 'warning' },
  under_review: { ar: 'قيد المراجعة', en: 'Under Review', tone: 'info' },
};

/**
 * Resolves the clear, conflict-free display state for a gym owner's VIGORA platform subscription.
 * Platform subscription records are strictly independent from gym member subscriptions/payments.
 */
export function resolvePlatformSubscriptionDisplayState(params: {
  platformSub: PlatformSubscriptionRecord | null;
  platformPayments: readonly PlatformPaymentRecord[];
  todayKey: string;
  selectedCycle?: 'monthly' | 'yearly';
}): PlatformSubDisplayState {
  const { platformSub, platformPayments, todayKey, selectedCycle = 'monthly' } = params;
  const pendingPayment = platformPayments.find((p) => p.status === 'pending') ?? null;
  const hasPendingRenewal = Boolean(pendingPayment);

  const isDateActive = Boolean(
    platformSub &&
      platformSub.status === 'active' &&
      platformSub.endDate &&
      platformSub.endDate >= todayKey
  );

  const isExpired = Boolean(
    platformSub &&
      (platformSub.status === 'expired' ||
        (platformSub.status === 'active' && platformSub.endDate && platformSub.endDate < todayKey))
  );

  let key: PlatformSubDisplayKey;
  if (isDateActive) {
    key = 'active';
  } else if (hasPendingRenewal) {
    key = 'under_review';
  } else if (isExpired) {
    key = 'expired';
  } else {
    key = 'awaiting_payment';
  }

  const planCycle = platformSub?.planCycle ?? pendingPayment?.planCycle ?? null;
  const fallbackSpec = getPlatformPlanSpec(planCycle ?? selectedCycle);
  const amountIqd =
    platformSub?.amount && platformSub.amount > 0
      ? platformSub.amount
      : pendingPayment?.amount && pendingPayment.amount > 0
        ? pendingPayment.amount
        : fallbackSpec.priceIqd;

  const meta = LABELS[key];
  return {
    key,
    labelAr: meta.ar,
    labelEn: meta.en,
    tone: meta.tone,
    hasPendingRenewal,
    pendingPayment,
    planCycle,
    amountIqd,
    startDate: platformSub?.startDate ?? null,
    endDate: platformSub?.endDate ?? null,
  };
}

/**
 * Safely returns the displayable receipt image source for a platform payment record,
 * supporting both direct Firestore-stored Base64 Data URLs and safe HTTPS URLs.
 */
export function getPlatformPaymentReceiptSrc(
  payment: Pick<PlatformPaymentRecord, 'receiptImageDataUrl' | 'receiptUrl'>
): string | null {
  if (payment.receiptImageDataUrl && isSafeQrImageDataUrl(payment.receiptImageDataUrl)) {
    return payment.receiptImageDataUrl;
  }
  if (payment.receiptUrl && isSafeQrImageSrc(payment.receiptUrl)) {
    return payment.receiptUrl;
  }
  return null;
}

/**
 * Returns the readable label for a payment section switcher tab inside OwnerDashboard.
 */
export function getOwnerPaymentSectionTitle(section: OwnerPaymentSection, locale: 'ar' | 'en'): string {
  if (section === 'platform') {
    return locale === 'ar' ? 'اشتراكي في منصة VIGORA' : 'My VIGORA Platform Subscription';
  }
  return locale === 'ar' ? 'مدفوعات أعضاء الصالة' : 'Gym Member Payments';
}
