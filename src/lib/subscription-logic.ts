const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function normalizeInviteCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

export function extractInviteCodeFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const parsed = new URL(trimmed);
      const q = parsed.searchParams.get('invite');
      if (q) return normalizeInviteCode(q);
    }
  } catch {
    // not a URL
  }
  const match = /[?&]invite=([A-Za-z0-9-]+)/i.exec(trimmed);
  if (match?.[1]) return normalizeInviteCode(match[1]);
  return normalizeInviteCode(trimmed);
}

export function computeSubscriptionEndDate(startDate: Date, durationDays: number): Date {
  const safeDays = Math.max(1, Math.round(durationDays));
  return new Date(startDate.getTime() + safeDays * MS_PER_DAY);
}

export function computeDaysRemaining(endDateInput: Date | string | null | undefined, now = new Date()): number {
  if (!endDateInput) return 0;
  const endDate = typeof endDateInput === 'string' ? new Date(endDateInput) : endDateInput;
  if (Number.isNaN(endDate.getTime())) return 0;
  const diff = endDate.getTime() - now.getTime();
  if (diff <= 0) return 0;
  return Math.ceil(diff / MS_PER_DAY);
}

export function computeFreezeSnapshot(endDate: Date | null, now = new Date()): {
  remainingDaysAtFreeze: number;
  frozenAt: Date;
} {
  return {
    remainingDaysAtFreeze: computeDaysRemaining(endDate, now),
    frozenAt: now,
  };
}

export function computeUnfrozenEndDate(
  remainingDaysAtFreeze: number | null | undefined,
  previousEndDate: Date | null | undefined,
  now = new Date(),
): Date {
  if (typeof remainingDaysAtFreeze === 'number' && remainingDaysAtFreeze > 0) {
    return new Date(now.getTime() + remainingDaysAtFreeze * MS_PER_DAY);
  }
  if (previousEndDate && previousEndDate.getTime() > now.getTime()) {
    return previousEndDate;
  }
  return new Date(now.getTime() + MS_PER_DAY);
}

export function canActivatePaidSubscription(params: {
  amountIqd: number;
  hasPaymentConfirmation: boolean;
}): { allowed: boolean; reason?: string } {
  if (params.amountIqd > 0 && !params.hasPaymentConfirmation) {
    return {
      allowed: false,
      reason: 'Paid subscription cannot be activated without payment verification.',
    };
  }
  return { allowed: true };
}

export function canAccessGymResource(params: {
  actorRoleKey: string;
  actorGymId: number | null;
  targetGymId: number | null;
}): boolean {
  if (params.actorRoleKey === 'super_admin') return true;
  if (!params.actorGymId || !params.targetGymId) return false;
  return params.actorGymId === params.targetGymId;
}

export function shouldSendExpiryWarning(params: {
  status: string;
  endDate: Date | null;
  alreadySentAt: Date | null;
  now?: Date;
}): boolean {
  if (params.status !== 'active' || !params.endDate || params.alreadySentAt) return false;
  const now = params.now ?? new Date();
  const diff = params.endDate.getTime() - now.getTime();
  return diff > 0 && diff <= 3 * MS_PER_DAY;
}

export type GymAccountStatus = 'active' | 'pending_subscription' | 'suspended' | 'rejected';

export function validateGymStatusUpdate(params: {
  nextStatus: string;
  rejectionReason?: string | null;
}): { ok: true; status: GymAccountStatus; rejectionReason: string | null } | { ok: false; error: string } {
  const allowed: GymAccountStatus[] = ['active', 'pending_subscription', 'suspended', 'rejected'];
  if (!allowed.includes(params.nextStatus as GymAccountStatus)) {
    return { ok: false, error: 'Invalid gym status.' };
  }
  const cleanReason = typeof params.rejectionReason === 'string' ? params.rejectionReason.trim() : '';
  if (params.nextStatus === 'rejected' && cleanReason.length < 3) {
    return { ok: false, error: 'يرجى كتابة سبب واضح لرفض انضمام الصالة.' };
  }
  return {
    ok: true,
    status: params.nextStatus as GymAccountStatus,
    rejectionReason: params.nextStatus === 'rejected' ? cleanReason : null,
  };
}

export function classifySubscriptionExpiry(params: {
  status: string;
  endDate: Date | string | null | undefined;
  now?: Date;
}): 'expired' | 'expiring_soon' | 'active' | 'frozen' | 'other' {
  if (params.status === 'frozen') return 'frozen';
  if (params.status === 'expired') return 'expired';
  if (params.status !== 'active') return 'other';
  if (!params.endDate) return 'active';
  const end = typeof params.endDate === 'string' ? new Date(params.endDate) : params.endDate;
  if (Number.isNaN(end.getTime())) return 'active';
  const now = params.now ?? new Date();
  const diff = end.getTime() - now.getTime();
  if (diff <= 0) return 'expired';
  if (diff <= 3 * MS_PER_DAY) return 'expiring_soon';
  return 'active';
}

export function resolvePlatformPlanBilling(params: {
  planKey: string;
  monthlyPriceIqd: number;
  annualPriceIqd: number;
  customPlan?: { priceIqd: number; durationDays: number; planKey: string } | null;
}): { planType: string; amountIqd: number; durationDays: number } {
  if (params.customPlan) {
    return {
      planType: params.customPlan.planKey,
      amountIqd: Math.max(0, Math.round(params.customPlan.priceIqd)),
      durationDays: Math.max(1, Math.round(params.customPlan.durationDays)),
    };
  }
  if (params.planKey === 'annual') {
    return {
      planType: 'annual',
      amountIqd: Math.max(0, Math.round(params.annualPriceIqd)),
      durationDays: 365,
    };
  }
  return {
    planType: 'monthly',
    amountIqd: Math.max(0, Math.round(params.monthlyPriceIqd)),
    durationDays: 30,
  };
}

export function filterNotificationsByMode<T extends { isRead: boolean }>(
  items: T[],
  mode: 'all' | 'unread',
): T[] {
  if (mode === 'unread') {
    return items.filter((item) => !item.isRead);
  }
  return items;
}

export function countUnreadNotifications(items: Array<{ isRead: boolean }>): number {
  return items.reduce((acc, item) => acc + (item.isRead ? 0 : 1), 0);
}

