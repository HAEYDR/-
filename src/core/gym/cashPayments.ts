import type { GymPaymentRecord, PaymentStatus } from '../../types/auth.ts';

export const CASH_IN_GYM_METHOD_ID = 'cash_in_gym' as const;

export function isCashInGymMethod(method?: string | null): boolean {
  return (method ?? '').trim().toLowerCase() === CASH_IN_GYM_METHOD_ID;
}

export function isCashPaymentMethod(method?: string | null): boolean {
  const normalized = (method ?? '').trim().toLowerCase();
  return normalized === 'cash' || normalized === CASH_IN_GYM_METHOD_ID;
}

export function filterPendingCashRequests(
  payments: readonly GymPaymentRecord[],
): GymPaymentRecord[] {
  return payments.filter((p) => p.status === 'pending' && isCashPaymentMethod(p.method));
}

export function getGymPaymentMethodDisplayLabel(
  payment: Pick<GymPaymentRecord, 'method' | 'methodLabel'>,
  locale: 'ar' | 'en',
): string {
  if (isCashInGymMethod(payment.method)) {
    return locale === 'ar' ? 'نقداً داخل الصالة' : 'Cash at gym';
  }
  if (payment.methodLabel && payment.methodLabel.trim().length > 0) {
    return payment.methodLabel.trim();
  }
  if (payment.method === 'cash') {
    return locale === 'ar' ? 'نقداً داخل الصالة' : 'Cash at gym';
  }
  if (payment.method === 'qi_card') {
    return locale === 'ar' ? 'كي كارد (Qi Card)' : 'Qi Card';
  }
  if (payment.method === 'zain_cash') {
    return locale === 'ar' ? 'زين كاش (Zain Cash)' : 'Zain Cash';
  }
  if (payment.method === 'qr') {
    return locale === 'ar' ? 'رمز QR' : 'QR Code';
  }
  return payment.method;
}

export function getGymPaymentStatusLabel(
  status: PaymentStatus,
  method: string | null | undefined,
  locale: 'ar' | 'en',
): string {
  if (status === 'pending' && isCashPaymentMethod(method)) {
    return locale === 'ar' ? 'بانتظار الدفع في الصالة' : 'Awaiting cash at gym';
  }
  if (status === 'pending') {
    return locale === 'ar' ? 'بانتظار المراجعة' : 'Pending review';
  }
  if (status === 'approved') {
    return locale === 'ar' ? 'مدفوع' : 'Paid';
  }
  return locale === 'ar' ? 'مرفوض' : 'Rejected';
}

export function requiresTransferReference(method?: string | null): boolean {
  return !isCashInGymMethod(method);
}

export function formatPaymentChannelLabel(method: string | null | undefined, locale: 'ar' | 'en'): string {
  if (isCashPaymentMethod(method)) {
    return locale === 'ar' ? 'دفع نقدي' : 'Cash';
  }
  return locale === 'ar' ? 'تحويل إلكتروني' : 'Electronic transfer';
}
