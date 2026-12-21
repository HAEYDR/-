import type {
  GymSubscriptionRecord,
  NotificationRecord,
} from '../../types/auth.ts';
import { getDaysRemaining, getTodayDateKey } from './metrics.ts';

/**
 * Approved alert window for member subscriptions: notify both member and gym owner
 * when 3 days or fewer remain, and when the subscription expires.
 */
export const MEMBER_SUB_EXPIRING_ALERT_DAYS = 3;

export type MemberSubDisplayStatus =
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'paused'
  | 'cancelled'
  | 'pending';

export type MemberSubFilter = 'all' | 'active' | 'expiring_soon' | 'expired' | 'paused';

export interface MemberSubscriptionState {
  status: MemberSubDisplayStatus;
  labelAr: string;
  labelEn: string;
  remainingDays: number;
  tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
}

const LABELS: Record<
  MemberSubDisplayStatus,
  { ar: string; en: string; tone: MemberSubscriptionState['tone'] }
> = {
  active: { ar: 'نشط', en: 'Active', tone: 'success' },
  expiring_soon: { ar: 'قريب الانتهاء', en: 'Expiring Soon', tone: 'warning' },
  expired: { ar: 'منتهي', en: 'Expired', tone: 'danger' },
  paused: { ar: 'موقوف مؤقتاً', en: 'Paused', tone: 'info' },
  cancelled: { ar: 'ملغي', en: 'Cancelled', tone: 'neutral' },
  pending: { ar: 'قيد المراجعة', en: 'Pending', tone: 'neutral' },
};

export function addDaysToDateKey(dateKey: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  date.setUTCDate(date.getUTCDate() + Math.round(days));
  return getTodayDateKey(date);
}

/**
 * Resolves the exact display status and remaining days for a gym member subscription.
 * Supports: نشط (active), قريب الانتهاء (<= 3 days), منتهي (expired), موقوف مؤقتاً (paused).
 */
export function resolveMemberSubscriptionState(
  sub: Pick<GymSubscriptionRecord, 'status' | 'endDate' | 'pausedRemainingDays'>,
  todayKey: string = getTodayDateKey()
): MemberSubscriptionState {
  if (sub.status === 'paused') {
    const frozen =
      typeof sub.pausedRemainingDays === 'number' && sub.pausedRemainingDays >= 0
        ? Math.floor(sub.pausedRemainingDays)
        : Math.max(0, getDaysRemaining(sub.endDate, todayKey));
    const meta = LABELS.paused;
    return {
      status: 'paused',
      labelAr: meta.ar,
      labelEn: meta.en,
      remainingDays: frozen,
      tone: meta.tone,
    };
  }

  if (sub.status === 'cancelled' || sub.status === 'pending') {
    const meta = LABELS[sub.status];
    return {
      status: sub.status,
      labelAr: meta.ar,
      labelEn: meta.en,
      remainingDays: getDaysRemaining(sub.endDate, todayKey),
      tone: meta.tone,
    };
  }

  const remainingDays = getDaysRemaining(sub.endDate, todayKey);
  if (sub.status === 'expired' || remainingDays < 0) {
    const meta = LABELS.expired;
    return {
      status: 'expired',
      labelAr: meta.ar,
      labelEn: meta.en,
      remainingDays,
      tone: meta.tone,
    };
  }

  if (remainingDays <= MEMBER_SUB_EXPIRING_ALERT_DAYS) {
    const meta = LABELS.expiring_soon;
    return {
      status: 'expiring_soon',
      labelAr: meta.ar,
      labelEn: meta.en,
      remainingDays,
      tone: meta.tone,
    };
  }

  const meta = LABELS.active;
  return {
    status: 'active',
    labelAr: meta.ar,
    labelEn: meta.en,
    remainingDays,
    tone: meta.tone,
  };
}

export function formatRemainingDaysLabel(
  state: Pick<MemberSubscriptionState, 'status' | 'remainingDays'>,
  locale: 'ar' | 'en'
): string {
  if (state.status === 'paused') {
    return locale === 'ar'
      ? `مجمّد (${state.remainingDays} يوم متبقٍ)`
      : `Frozen (${state.remainingDays} days left)`;
  }
  if (state.status === 'cancelled') {
    return locale === 'ar' ? 'ملغي' : 'Cancelled';
  }
  if (state.status === 'pending') {
    return locale === 'ar' ? 'بانتظار الاعتماد' : 'Pending';
  }
  if (state.remainingDays < 0) {
    const days = Math.abs(state.remainingDays);
    return locale === 'ar' ? `منتهي منذ ${days} يوم` : `Expired ${days}d ago`;
  }
  if (state.remainingDays === 0) {
    return locale === 'ar' ? 'ينتهي اليوم' : 'Expires today';
  }
  return locale === 'ar'
    ? `متبقٍ ${state.remainingDays} يوم`
    : `${state.remainingDays} days left`;
}

export function computePausePatch(
  sub: Pick<GymSubscriptionRecord, 'endDate'>,
  todayKey: string = getTodayDateKey()
): { status: 'paused'; pausedAt: string; pausedRemainingDays: number } {
  const remaining = Math.max(0, getDaysRemaining(sub.endDate, todayKey));
  return {
    status: 'paused',
    pausedAt: todayKey,
    pausedRemainingDays: remaining,
  };
}

export function computeResumePatch(
  sub: Pick<GymSubscriptionRecord, 'endDate' | 'pausedRemainingDays'>,
  todayKey: string = getTodayDateKey()
): { status: 'active'; endDate: string } {
  const daysToRestore =
    typeof sub.pausedRemainingDays === 'number' && sub.pausedRemainingDays >= 0
      ? Math.floor(sub.pausedRemainingDays)
      : Math.max(0, getDaysRemaining(sub.endDate, todayKey));
  return {
    status: 'active',
    endDate: addDaysToDateKey(todayKey, daysToRestore),
  };
}

export interface MemberSubscriptionCounts {
  total: number;
  active: number;
  expiringSoon: number;
  expired: number;
  paused: number;
}

export function computeMemberSubscriptionCounts(
  subscriptions: readonly GymSubscriptionRecord[],
  todayKey: string = getTodayDateKey()
): MemberSubscriptionCounts {
  let active = 0;
  let expiringSoon = 0;
  let expired = 0;
  let paused = 0;
  for (const sub of subscriptions) {
    const state = resolveMemberSubscriptionState(sub, todayKey);
    if (state.status === 'active') active += 1;
    else if (state.status === 'expiring_soon') expiringSoon += 1;
    else if (state.status === 'expired') expired += 1;
    else if (state.status === 'paused') paused += 1;
  }
  return {
    total: subscriptions.length,
    active,
    expiringSoon,
    expired,
    paused,
  };
}

export function filterMemberSubscriptions(
  subscriptions: readonly GymSubscriptionRecord[],
  filter: MemberSubFilter,
  todayKey: string = getTodayDateKey()
): GymSubscriptionRecord[] {
  if (filter === 'all') return [...subscriptions];
  return subscriptions.filter(
    (sub) => resolveMemberSubscriptionState(sub, todayKey).status === filter
  );
}

export function sortMemberSubscriptionsNewestFirst(
  subscriptions: readonly GymSubscriptionRecord[]
): GymSubscriptionRecord[] {
  return [...subscriptions].sort((a, b) => {
    const endCmp = (b.endDate || '').localeCompare(a.endDate || '');
    if (endCmp !== 0) return endCmp;
    const startCmp = (b.startDate || '').localeCompare(a.startDate || '');
    if (startCmp !== 0) return startCmp;
    return (b.id || '').localeCompare(a.id || '');
  });
}

export interface PendingSubscriptionNotification {
  id: string;
  recipientUid: string;
  gymId: string;
  type: Extract<NotificationRecord['type'], 'subscription_expiring' | 'subscription_expired'>;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  relatedId: string;
}

/**
 * Generates deterministic, deduplicated notifications for BOTH member (if linked account)
 * and gym owner: 3 days before expiry (`0..3` days left) and upon expiry (`< 0` days left).
 * Skips paused/cancelled/pending subscriptions and ignores superseded expired subscriptions
 * when the member already has a newer active/expiring_soon/paused subscription.
 */
export function buildPendingExpiryNotifications(params: {
  gymId: string;
  gymName: string;
  ownerUid: string;
  subscriptions: readonly GymSubscriptionRecord[];
  existingNotifIds: ReadonlySet<string>;
  todayKey?: string;
}): PendingSubscriptionNotification[] {
  const { gymId, gymName, ownerUid, subscriptions, existingNotifIds } = params;
  const todayKey = params.todayKey ?? getTodayDateKey();
  const out: PendingSubscriptionNotification[] = [];

  // Group by member so we only alert on each member's latest relevant subscription
  const byMember = new Map<string, GymSubscriptionRecord[]>();
  for (const sub of subscriptions) {
    if (sub.status === 'cancelled' || sub.status === 'pending') continue;
    const list = byMember.get(sub.memberId) ?? [];
    list.push(sub);
    byMember.set(sub.memberId, list);
  }

  for (const [memberId, list] of byMember.entries()) {
    const latest = sortMemberSubscriptionsNewestFirst(list)[0];
    if (!latest) continue;
    const state = resolveMemberSubscriptionState(latest, todayKey);
    if (state.status !== 'expiring_soon' && state.status !== 'expired') continue;

    const isOnlineMember = Boolean(memberId && !memberId.startsWith('mem_'));
    const kind = state.status === 'expired' ? 'expired' : 'expiring';
    const prefix = kind === 'expired' ? 'subended' : 'subexp3';
    const type: PendingSubscriptionNotification['type'] =
      kind === 'expired' ? 'subscription_expired' : 'subscription_expiring';

    // Owner notification
    const ownerNotifId = `${prefix}_${latest.id}_${ownerUid}`;
    if (ownerUid && !existingNotifIds.has(ownerNotifId)) {
      out.push({
        id: ownerNotifId,
        recipientUid: ownerUid,
        gymId,
        type,
        titleAr:
          kind === 'expired'
            ? `انتهى اشتراك العضو ${latest.memberName}`
            : `قرب انتهاء اشتراك ${latest.memberName}`,
        titleEn:
          kind === 'expired'
            ? `Subscription expired: ${latest.memberName}`
            : `Subscription expiring soon: ${latest.memberName}`,
        bodyAr:
          kind === 'expired'
            ? `انتهى اشتراك "${latest.planName}" للعضو ${latest.memberName} بتاريخ ${latest.endDate}.`
            : `يتبقى ${state.remainingDays} يوم على انتهاء اشتراك "${latest.planName}" للعضو ${latest.memberName} (${latest.endDate}).`,
        bodyEn:
          kind === 'expired'
            ? `${latest.memberName}'s "${latest.planName}" subscription ended on ${latest.endDate}.`
            : `${state.remainingDays} day(s) left on ${latest.memberName}'s "${latest.planName}" subscription (${latest.endDate}).`,
        relatedId: latest.id,
      });
    }

    // Member notification (only for real linked accounts)
    if (isOnlineMember) {
      const memberNotifId = `${prefix}_${latest.id}_${memberId}`;
      if (!existingNotifIds.has(memberNotifId)) {
        out.push({
          id: memberNotifId,
          recipientUid: memberId,
          gymId,
          type,
          titleAr:
            kind === 'expired'
              ? `انتهى اشتراكك في ${gymName}`
              : `اشتراكك في ${gymName} قريب الانتهاء`,
          titleEn:
            kind === 'expired'
              ? `Your ${gymName} subscription expired`
              : `Your ${gymName} subscription is expiring soon`,
          bodyAr:
            kind === 'expired'
              ? `انتهى اشتراك "${latest.planName}" بتاريخ ${latest.endDate}. يرجى مراجعة إدارة الصالة للتجديد.`
              : `يتبقى ${state.remainingDays} يوم على انتهاء اشتراك "${latest.planName}" (${latest.endDate}). يرجى التواصل مع الإدارة للتجديد.`,
          bodyEn:
            kind === 'expired'
              ? `Your "${latest.planName}" subscription ended on ${latest.endDate}. Please contact gym management to renew.`
              : `${state.remainingDays} day(s) left on your "${latest.planName}" subscription (${latest.endDate}). Please contact management to renew.`,
          relatedId: latest.id,
        });
      }
    }
  }

  return out;
}
