import type {
  AttendanceRecord,
  GymClassRecord,
  GymSubscriptionRecord,
  SubscriptionCycle,
} from '../../types/auth.ts';
import { computeEffectiveSubscriptionStatus, getDaysRemaining } from './metrics.ts';

export interface MemberMonthAttendanceStats {
  daysAttendedThisMonth: number;
  totalCheckInsThisMonth: number;
  totalVisits: number;
  lastCheckInDate: string | null;
  openCheckInToday: boolean;
}

export function computeMemberMonthAttendanceStats(
  attendance: readonly AttendanceRecord[],
  todayKey: string,
): MemberMonthAttendanceStats {
  const monthPrefix = todayKey.slice(0, 7);
  const monthUniqueDays = new Set<string>();
  let totalCheckInsThisMonth = 0;
  let openCheckInToday = false;
  let lastCheckInDate: string | null = null;

  for (const entry of attendance) {
    if (!lastCheckInDate || entry.dateKey > lastCheckInDate) {
      lastCheckInDate = entry.dateKey;
    }
    if (entry.dateKey.startsWith(monthPrefix)) {
      totalCheckInsThisMonth += 1;
      monthUniqueDays.add(entry.dateKey);
    }
    if (entry.dateKey === todayKey && !entry.checkOutTime) {
      openCheckInToday = true;
    }
  }

  return {
    daysAttendedThisMonth: monthUniqueDays.size,
    totalCheckInsThisMonth,
    totalVisits: attendance.length,
    lastCheckInDate,
    openCheckInToday,
  };
}

export function doTimeRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  if (!startA || !endA || !startB || !endB) return false;
  return startA < endB && endA > startB;
}

export function findTimeConflictClass(
  target: Pick<GymClassRecord, 'id' | 'dayOfWeek' | 'sessionDate' | 'startTime' | 'endTime'>,
  allClasses: readonly GymClassRecord[],
  enrolledClassIds: readonly string[],
): GymClassRecord | null {
  if (enrolledClassIds.length === 0) return null;
  const enrolledSet = new Set(enrolledClassIds);

  for (const other of allClasses) {
    if (other.id === target.id) continue;
    if (!enrolledSet.has(other.id)) continue;
    if (!other.active) continue;
    if (other.dayOfWeek !== target.dayOfWeek) continue;

    // If both classes target a specific date and those dates differ, they don't collide.
    if (target.sessionDate && other.sessionDate && target.sessionDate !== other.sessionDate) {
      continue;
    }

    if (doTimeRangesOverlap(target.startTime, target.endTime, other.startTime, other.endTime)) {
      return other;
    }
  }

  return null;
}

export interface MemberPlanTemplate {
  key: string;
  planName: string;
  cycle: SubscriptionCycle;
  amount: number;
  currency: 'IQD' | 'USD';
}

export function extractMemberPlanHistory(
  subscriptions: readonly GymSubscriptionRecord[],
): MemberPlanTemplate[] {
  const seen = new Set<string>();
  const templates: MemberPlanTemplate[] = [];
  const sorted = [...subscriptions].sort((a, b) => b.endDate.localeCompare(a.endDate));

  for (const sub of sorted) {
    const planName = sub.planName.trim();
    if (!planName) continue;
    const key = `${planName.toLowerCase()}__${sub.cycle}__${sub.amount}__${sub.currency}`;
    if (seen.has(key)) continue;
    seen.add(key);
    templates.push({
      key,
      planName,
      cycle: sub.cycle,
      amount: sub.amount,
      currency: sub.currency,
    });
  }

  return templates;
}

export interface SubscriptionExpiryReminder {
  kind: 'expiring_soon' | 'expired';
  daysRemaining: number;
  endDate: string;
  planName: string;
}

export function buildSubscriptionExpiryReminder(
  subscription: Pick<GymSubscriptionRecord, 'status' | 'endDate' | 'planName'> | null | undefined,
  todayKey: string,
  warningDays = 7,
): SubscriptionExpiryReminder | null {
  if (!subscription) return null;
  const effective = computeEffectiveSubscriptionStatus(subscription, todayKey);
  const daysRemaining = getDaysRemaining(subscription.endDate, todayKey);

  if (effective === 'active' && daysRemaining >= 0 && daysRemaining <= warningDays) {
    return {
      kind: 'expiring_soon',
      daysRemaining,
      endDate: subscription.endDate,
      planName: subscription.planName,
    };
  }
  if (effective === 'expired') {
    return {
      kind: 'expired',
      daysRemaining,
      endDate: subscription.endDate,
      planName: subscription.planName,
    };
  }
  return null;
}

export function hasClassScheduleChanged(
  previous: Pick<GymClassRecord, 'dayOfWeek' | 'sessionDate' | 'startTime' | 'endTime' | 'coach' | 'title'>,
  next: Pick<GymClassRecord, 'dayOfWeek' | 'sessionDate' | 'startTime' | 'endTime' | 'coach' | 'title'>,
): boolean {
  return (
    previous.dayOfWeek !== next.dayOfWeek ||
    (previous.sessionDate ?? '') !== (next.sessionDate ?? '') ||
    previous.startTime !== next.startTime ||
    previous.endTime !== next.endTime ||
    previous.coach.trim() !== next.coach.trim() ||
    previous.title.trim() !== next.title.trim()
  );
}
