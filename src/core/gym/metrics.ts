import type {
  AttendanceRecord,
  GymMembershipRecord,
  GymPaymentRecord,
  GymSubscriptionRecord,
  SubscriptionCycle,
  SubscriptionStatus,
} from '../../types/auth';

export function getTodayDateKey(reference: Date = new Date()): string {
  const year = reference.getUTCFullYear();
  const month = String(reference.getUTCMonth() + 1).padStart(2, '0');
  const day = String(reference.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentTimeHHMM(reference: Date = new Date()): string {
  const hours = String(reference.getHours()).padStart(2, '0');
  const minutes = String(reference.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function addCycleToDate(startDate: string, cycle: SubscriptionCycle): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  if (!match) {
    return startDate;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  const monthsToAdd = cycle === 'yearly' ? 12 : cycle === 'quarterly' ? 3 : 1;
  date.setUTCMonth(date.getUTCMonth() + monthsToAdd);
  return getTodayDateKey(date);
}

export function getDaysRemaining(endDate: string, todayKey: string = getTodayDateKey()): number {
  const endMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate);
  const todayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayKey);
  if (!endMatch || !todayMatch) {
    return 0;
  }
  const endMs = Date.UTC(Number(endMatch[1]), Number(endMatch[2]) - 1, Number(endMatch[3]));
  const todayMs = Date.UTC(
    Number(todayMatch[1]),
    Number(todayMatch[2]) - 1,
    Number(todayMatch[3])
  );
  return Math.round((endMs - todayMs) / (1000 * 60 * 60 * 24));
}

export function computeEffectiveSubscriptionStatus(
  sub: Pick<GymSubscriptionRecord, 'status' | 'endDate'>,
  todayKey: string = getTodayDateKey()
): SubscriptionStatus {
  if (sub.status === 'cancelled' || sub.status === 'pending' || sub.status === 'paused') {
    return sub.status;
  }
  if (getDaysRemaining(sub.endDate, todayKey) < 0) {
    return 'expired';
  }
  return 'active';
}

export interface OwnerOverviewStats {
  totalMembers: number;
  activeMembers: number;
  pendingRequests: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  pendingPayments: number;
  todayAttendance: number;
  revenueIqd: number;
  revenueUsd: number;
}

export function computeOwnerOverviewStats(input: {
  members: readonly GymMembershipRecord[];
  subscriptions: readonly GymSubscriptionRecord[];
  payments: readonly GymPaymentRecord[];
  attendance: readonly AttendanceRecord[];
  todayKey?: string;
}): OwnerOverviewStats {
  const todayKey = input.todayKey ?? getTodayDateKey();
  let activeMembers = 0;
  let pendingRequests = 0;
  for (const member of input.members) {
    if (member.status === 'active') activeMembers += 1;
    if (member.status === 'pending') pendingRequests += 1;
  }

  let activeSubscriptions = 0;
  let expiredSubscriptions = 0;
  for (const sub of input.subscriptions) {
    const status = computeEffectiveSubscriptionStatus(sub, todayKey);
    if (status === 'active') activeSubscriptions += 1;
    if (status === 'expired') expiredSubscriptions += 1;
  }

  let pendingPayments = 0;
  let revenueIqd = 0;
  let revenueUsd = 0;
  for (const payment of input.payments) {
    if (payment.status === 'pending') {
      pendingPayments += 1;
    } else if (payment.status === 'approved') {
      if (payment.currency === 'USD') {
        revenueUsd += Number(payment.amount) || 0;
      } else {
        revenueIqd += Number(payment.amount) || 0;
      }
    }
  }

  const todayAttendance = input.attendance.filter((entry) => entry.dateKey === todayKey).length;

  return {
    totalMembers: input.members.length,
    activeMembers,
    pendingRequests,
    activeSubscriptions,
    expiredSubscriptions,
    pendingPayments,
    todayAttendance,
    revenueIqd,
    revenueUsd,
  };
}

export function formatCurrencyAmount(
  amount: number,
  currency: 'IQD' | 'USD',
  locale: 'ar' | 'en'
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat(locale === 'ar' ? 'ar-IQ' : 'en-US', {
    maximumFractionDigits: currency === 'IQD' ? 0 : 2,
  }).format(safe);
  return currency === 'IQD' ? `${formatted} IQD` : `$${formatted}`;
}
