import type {
  AttendanceRecord,
  GymMembershipRecord,
  GymPaymentRecord,
  GymRecord,
  GymSubscriptionRecord,
  PlatformPaymentRecord,
  PlatformSubscriptionRecord,
} from '../../types/auth';
import {
  computeEffectiveSubscriptionStatus,
  getDaysRemaining,
  getTodayDateKey,
} from './metrics.ts';

export type MemberFilter = 'all' | 'active' | 'pending' | 'suspended';
export type SubscriptionFilter = 'all' | 'active' | 'expiring_soon' | 'expired';
export type PaymentFilter = 'all' | 'approved' | 'pending' | 'rejected';
export type AttendanceFilter = 'all' | 'today';

export const EXPIRING_SOON_DAYS = 7;

export function filterMembersByStatus(
  members: readonly GymMembershipRecord[],
  filter: MemberFilter
): GymMembershipRecord[] {
  if (filter === 'all') return [...members];
  return members.filter((m) => m.status === filter);
}

export function isSubscriptionExpiringSoon(
  sub: Pick<GymSubscriptionRecord, 'status' | 'endDate'>,
  todayKey: string = getTodayDateKey(),
  windowDays: number = EXPIRING_SOON_DAYS
): boolean {
  const effective = computeEffectiveSubscriptionStatus(sub, todayKey);
  if (effective !== 'active') return false;
  const days = getDaysRemaining(sub.endDate, todayKey);
  return days >= 0 && days <= windowDays;
}

export function filterSubscriptionsByView(
  subscriptions: readonly GymSubscriptionRecord[],
  filter: SubscriptionFilter,
  todayKey: string = getTodayDateKey()
): GymSubscriptionRecord[] {
  if (filter === 'all') return [...subscriptions];
  if (filter === 'active') {
    return subscriptions.filter(
      (s) => computeEffectiveSubscriptionStatus(s, todayKey) === 'active'
    );
  }
  if (filter === 'expiring_soon') {
    return subscriptions.filter((s) => isSubscriptionExpiringSoon(s, todayKey));
  }
  return subscriptions.filter(
    (s) => computeEffectiveSubscriptionStatus(s, todayKey) === 'expired'
  );
}

export function filterPaymentsByView(
  payments: readonly GymPaymentRecord[],
  filter: PaymentFilter
): GymPaymentRecord[] {
  if (filter === 'all') return [...payments];
  return payments.filter((p) => p.status === filter);
}

export function filterAttendanceByView(
  attendance: readonly AttendanceRecord[],
  filter: AttendanceFilter,
  todayKey: string = getTodayDateKey()
): AttendanceRecord[] {
  if (filter === 'all') return [...attendance];
  return attendance.filter((entry) => entry.dateKey === todayKey);
}

/**
 * Extracts epoch milliseconds from Firestore Timestamps, plain `{seconds}` objects,
 * Dates, numeric epochs, or ISO date strings without throwing.
 */
export function getRecordTimestampMillis(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'object') {
    const maybe = value as { toDate?: () => Date; seconds?: unknown; nanoseconds?: unknown };
    if (typeof maybe.toDate === 'function') {
      try {
        const ms = maybe.toDate().getTime();
        return Number.isFinite(ms) ? ms : null;
      } catch {
        return null;
      }
    }
    if (typeof maybe.seconds === 'number' && Number.isFinite(maybe.seconds)) {
      const nanos = typeof maybe.nanoseconds === 'number' ? maybe.nanoseconds : 0;
      return maybe.seconds * 1000 + Math.floor(nanos / 1_000_000);
    }
  }
  return null;
}

export interface RevenueBreakdown {
  approvedCount: number;
  totalIqd: number;
  totalUsd: number;
  currentMonthCount: number;
  currentMonthIqd: number;
  currentMonthUsd: number;
}

export function computeRevenueBreakdown(
  payments: readonly GymPaymentRecord[],
  todayKey: string = getTodayDateKey()
): RevenueBreakdown {
  const monthPrefix = todayKey.slice(0, 7); // YYYY-MM
  let approvedCount = 0;
  let totalIqd = 0;
  let totalUsd = 0;
  let currentMonthCount = 0;
  let currentMonthIqd = 0;
  let currentMonthUsd = 0;

  for (const payment of payments) {
    if (payment.status !== 'approved') continue;
    const amount = Number(payment.amount) || 0;
    approvedCount += 1;
    if (payment.currency === 'USD') {
      totalUsd += amount;
    } else {
      totalIqd += amount;
    }

    const ts = getRecordTimestampMillis(payment.reviewedAt ?? payment.createdAt);
    const key = ts !== null ? getTodayDateKey(new Date(ts)) : todayKey;
    if (key.startsWith(monthPrefix)) {
      currentMonthCount += 1;
      if (payment.currency === 'USD') {
        currentMonthUsd += amount;
      } else {
        currentMonthIqd += amount;
      }
    }
  }

  return {
    approvedCount,
    totalIqd,
    totalUsd,
    currentMonthCount,
    currentMonthIqd,
    currentMonthUsd,
  };
}

export type PlatformSubBannerKind =
  | 'unsubscribed'
  | 'pending'
  | 'active'
  | 'rejected'
  | 'expiring_soon';

export interface PlatformSubBannerState {
  kind: PlatformSubBannerKind;
  isExpired: boolean;
  daysRemaining: number | null;
  endDate: string | null;
  planCycle: 'monthly' | 'yearly' | null;
  rejectionReason: string | null;
  latestPayment: PlatformPaymentRecord | null;
}

function sortPaymentsNewestFirst(
  payments: readonly PlatformPaymentRecord[]
): PlatformPaymentRecord[] {
  return [...payments].sort((a, b) => {
    const tsA = getRecordTimestampMillis(a.updatedAt ?? a.reviewedAt ?? a.createdAt) ?? 0;
    const tsB = getRecordTimestampMillis(b.updatedAt ?? b.reviewedAt ?? b.createdAt) ?? 0;
    if (tsB !== tsA) return tsB - tsA;
    return b.id.localeCompare(a.id);
  });
}

/**
 * Derives the exact VIGORA platform subscription banner state solely from
 * real Firestore records (never localStorage or dismissible client flags).
 */
export function resolvePlatformSubscriptionBannerState(input: {
  platformSub: PlatformSubscriptionRecord | null;
  platformPayments: readonly PlatformPaymentRecord[];
  gymId?: string | null;
  todayKey?: string;
}): PlatformSubBannerState {
  const todayKey = input.todayKey ?? getTodayDateKey();
  const scopedPayments = input.gymId
    ? input.platformPayments.filter((p) => p.gymId === input.gymId)
    : input.platformPayments;
  const sortedPayments = sortPaymentsNewestFirst(scopedPayments);
  const latestPayment = sortedPayments[0] ?? null;
  const pendingPayment = sortedPayments.find((p) => p.status === 'pending') ?? null;

  const subMatchesGym =
    input.platformSub && (!input.gymId || input.platformSub.gymId === input.gymId)
      ? input.platformSub
      : null;

  const effectiveStatus = subMatchesGym
    ? computeEffectiveSubscriptionStatus(subMatchesGym, todayKey)
    : null;
  const daysRemaining = subMatchesGym
    ? getDaysRemaining(subMatchesGym.endDate, todayKey)
    : null;
  const isExpired =
    subMatchesGym !== null &&
    (effectiveStatus === 'expired' || effectiveStatus === 'cancelled');

  // If the owner has an active subscription expiring within 7 days AND hasn't sent a renewal yet:
  if (
    subMatchesGym &&
    effectiveStatus === 'active' &&
    daysRemaining !== null &&
    daysRemaining >= 0 &&
    daysRemaining <= EXPIRING_SOON_DAYS
  ) {
    if (pendingPayment) {
      return {
        kind: 'pending',
        isExpired: false,
        daysRemaining,
        endDate: subMatchesGym.endDate,
        planCycle: pendingPayment.planCycle,
        rejectionReason: null,
        latestPayment: pendingPayment,
      };
    }
    return {
      kind: 'expiring_soon',
      isExpired: false,
      daysRemaining,
      endDate: subMatchesGym.endDate,
      planCycle: subMatchesGym.planCycle,
      rejectionReason: null,
      latestPayment,
    };
  }

  // Active subscription with more than 7 days left → hide promotional CTA, show confirmation strip.
  if (subMatchesGym && effectiveStatus === 'active') {
    return {
      kind: 'active',
      isExpired: false,
      daysRemaining,
      endDate: subMatchesGym.endDate,
      planCycle: subMatchesGym.planCycle,
      rejectionReason: null,
      latestPayment,
    };
  }

  // No active subscription, but a payment request is currently pending review.
  if (pendingPayment) {
    return {
      kind: 'pending',
      isExpired,
      daysRemaining,
      endDate: subMatchesGym?.endDate ?? null,
      planCycle: pendingPayment.planCycle,
      rejectionReason: null,
      latestPayment: pendingPayment,
    };
  }

  // Latest payment request was rejected and no active/pending request supersedes it.
  if (latestPayment && latestPayment.status === 'rejected') {
    return {
      kind: 'rejected',
      isExpired,
      daysRemaining,
      endDate: subMatchesGym?.endDate ?? null,
      planCycle: latestPayment.planCycle,
      rejectionReason: latestPayment.rejectionReason?.trim() || null,
      latestPayment,
    };
  }

  // Default: no active platform subscription (either never subscribed or expired/cancelled).
  return {
    kind: 'unsubscribed',
    isExpired,
    daysRemaining,
    endDate: subMatchesGym?.endDate ?? null,
    planCycle: subMatchesGym?.planCycle ?? null,
    rejectionReason: null,
    latestPayment,
  };
}

export type EffectiveGymSuspensionSource = 'admin' | 'subscription' | 'unspecified' | null;

/**
 * Classifies a suspended gym without guessing blindly on legacy records:
 * - Explicit `'subscription'` source => subscription/billing hold
 * - Explicit `'admin'` source OR any non-empty `suspensionReason` => independent admin hold
 * - Suspended with neither field (legacy pre-field doc) => `'unspecified'`
 */
export function getEffectiveGymSuspensionSource(
  gym: Pick<GymRecord, 'status' | 'suspensionSource' | 'suspensionReason'> | null | undefined
): EffectiveGymSuspensionSource {
  if (!gym || gym.status !== 'suspended') {
    return null;
  }
  if (gym.suspensionSource === 'subscription') {
    return 'subscription';
  }
  if (
    gym.suspensionSource === 'admin' ||
    (typeof gym.suspensionReason === 'string' && gym.suspensionReason.trim().length > 0)
  ) {
    return 'admin';
  }
  return 'unspecified';
}

/**
 * Determines whether approving a valid platform subscription payment should
 * automatically reactivate the gym. Independent administrative suspensions,
 * pending approvals, rejections, and legacy unspecified holds are never
 * silently overridden.
 */
export function shouldAutoReactivateGymOnSubscriptionApproval(
  gym: Pick<GymRecord, 'status' | 'suspensionSource' | 'suspensionReason'> | null | undefined
): boolean {
  return getEffectiveGymSuspensionSource(gym) === 'subscription';
}

export type UnifiedBannerKind =
  | 'promo'
  | 'expired'
  | 'pending'
  | 'active'
  | 'rejected'
  | 'expiring_soon'
  | 'suspended_admin'
  | 'suspended_legacy_paid';

export type GymTabNoticeKind =
  | 'none'
  | 'active'
  | 'pending'
  | 'rejected'
  | 'suspended_admin'
  | 'suspended_legacy_paid'
  | 'suspended_subscription_paid'
  | 'suspended_subscription_pending'
  | 'suspended_subscription_unpaid'
  | 'suspended_unspecified';

export type OverviewSubCardStatus =
  | 'active'
  | 'expiring_soon'
  | 'active_but_admin_suspended'
  | 'active_but_legacy_suspended'
  | 'pending'
  | 'rejected'
  | 'expired'
  | 'none';

export interface UnifiedGymPlatformStatus {
  subState: PlatformSubBannerState;
  suspensionSource: EffectiveGymSuspensionSource;
  suspensionReason: string | null;
  bannerKind: UnifiedBannerKind;
  gymTabNoticeKind: GymTabNoticeKind;
  overviewSubCardStatus: OverviewSubCardStatus;
  hasActivePaidSubscription: boolean;
  /** True when gym is suspended while an active platform subscription already exists (mismatch). */
  hasPaidSuspendedMismatch: boolean;
  /** Whether the Overview tab should render a separate gym status notice (false when banner already explains it). */
  showSeparateOverviewGymNotice: boolean;
}

/**
 * Single source of truth coordinating gym operational status with VIGORA
 * platform subscription status so contradictory messages never appear together
 * across the top banner, Overview card, or Gym tab.
 */
export function resolveUnifiedGymPlatformStatus(input: {
  gym: Pick<GymRecord, 'id' | 'status' | 'suspensionSource' | 'suspensionReason'> | null;
  platformSub: PlatformSubscriptionRecord | null;
  platformPayments: readonly PlatformPaymentRecord[];
  todayKey?: string;
}): UnifiedGymPlatformStatus {
  const subState = resolvePlatformSubscriptionBannerState({
    platformSub: input.platformSub,
    platformPayments: input.platformPayments,
    gymId: input.gym?.id ?? null,
    todayKey: input.todayKey,
  });

  const suspensionSource = getEffectiveGymSuspensionSource(input.gym);
  const suspensionReason =
    input.gym && typeof input.gym.suspensionReason === 'string' && input.gym.suspensionReason.trim()
      ? input.gym.suspensionReason.trim()
      : null;

  const hasActivePaidSubscription =
    subState.kind === 'active' || subState.kind === 'expiring_soon';
  const hasPaidSuspendedMismatch =
    input.gym?.status === 'suspended' && hasActivePaidSubscription;

  const deriveOverviewSubCardStatus = (): OverviewSubCardStatus => {
    if (suspensionSource === 'admin' && hasActivePaidSubscription) {
      return 'active_but_admin_suspended';
    }
    if (
      (suspensionSource === 'unspecified' || suspensionSource === 'subscription') &&
      hasActivePaidSubscription
    ) {
      return 'active_but_legacy_suspended';
    }
    if (subState.kind === 'active') return 'active';
    if (subState.kind === 'expiring_soon') return 'expiring_soon';
    if (subState.kind === 'pending') return 'pending';
    if (subState.kind === 'rejected') return 'rejected';
    if (subState.isExpired) return 'expired';
    return 'none';
  };

  const overviewSubCardStatus = deriveOverviewSubCardStatus();

  // Independent administrative suspension ALWAYS takes precedence in the top banner
  // and must never be masked by a celebratory "all active" subscription message.
  if (suspensionSource === 'admin') {
    return {
      subState,
      suspensionSource,
      suspensionReason,
      bannerKind: 'suspended_admin',
      gymTabNoticeKind: 'suspended_admin',
      overviewSubCardStatus,
      hasActivePaidSubscription,
      hasPaidSuspendedMismatch,
      showSeparateOverviewGymNotice: false,
    };
  }

  // Legacy suspended gym (no recorded suspensionSource) that already has a paid active
  // subscription: show a single unified, honest status instead of conflicting green + red banners.
  if (suspensionSource === 'unspecified' && hasActivePaidSubscription) {
    return {
      subState,
      suspensionSource,
      suspensionReason,
      bannerKind: 'suspended_legacy_paid',
      gymTabNoticeKind: 'suspended_legacy_paid',
      overviewSubCardStatus,
      hasActivePaidSubscription,
      hasPaidSuspendedMismatch,
      showSeparateOverviewGymNotice: false,
    };
  }

  // Subscription-suspended gym: strictly distinguish paid-but-still-suspended, pending, and unpaid/expired.
  // Never emit a red "no active subscription / expired" warning when a paid active subscription exists!
  if (suspensionSource === 'subscription') {
    const mappedBanner: UnifiedBannerKind = hasActivePaidSubscription
      ? 'suspended_legacy_paid'
      : subState.kind === 'pending'
        ? 'pending'
        : subState.kind === 'rejected'
          ? 'rejected'
          : subState.isExpired
            ? 'expired'
            : 'promo';
    const gymTabNoticeKind: GymTabNoticeKind = hasActivePaidSubscription
      ? 'suspended_subscription_paid'
      : subState.kind === 'pending'
        ? 'suspended_subscription_pending'
        : 'suspended_subscription_unpaid';
    return {
      subState,
      suspensionSource,
      suspensionReason,
      bannerKind: mappedBanner,
      gymTabNoticeKind,
      overviewSubCardStatus,
      hasActivePaidSubscription,
      hasPaidSuspendedMismatch,
      showSeparateOverviewGymNotice: false,
    };
  }

  // Non-suspended gym (active / pending / rejected) or legacy suspended gym without an active subscription.
  const defaultKind: UnifiedBannerKind =
    subState.kind === 'pending'
      ? 'pending'
      : subState.kind === 'rejected'
        ? 'rejected'
        : subState.kind === 'active'
          ? 'active'
          : subState.kind === 'expiring_soon'
            ? 'expiring_soon'
            : subState.isExpired
              ? 'expired'
              : 'promo';

  const gymTabNoticeKind: GymTabNoticeKind = !input.gym
    ? 'none'
    : input.gym.status === 'active'
      ? 'active'
      : input.gym.status === 'pending'
        ? 'pending'
        : input.gym.status === 'rejected'
          ? 'rejected'
          : 'suspended_unspecified';

  return {
    subState,
    suspensionSource,
    suspensionReason,
    bannerKind: defaultKind,
    gymTabNoticeKind,
    overviewSubCardStatus,
    hasActivePaidSubscription,
    hasPaidSuspendedMismatch,
    showSeparateOverviewGymNotice: Boolean(
      input.gym && input.gym.status !== 'active' && input.gym.status !== 'suspended'
        ? true
        : input.gym?.status === 'suspended' && suspensionSource === 'unspecified'
    ),
  };
}

