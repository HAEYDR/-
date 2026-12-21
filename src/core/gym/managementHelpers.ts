import type {
  AttendanceRecord,
  ClassDayOfWeek,
  GymClassRecord,
  GymExpenseCategory,
  GymExpenseRecord,
  GymMembershipRecord,
  GymPaymentRecord,
  GymSubscriptionRecord,
  MembershipStatus,
  SubscriptionCycle,
} from '../../types/auth.ts';
import { addCycleToDate, computeEffectiveSubscriptionStatus, getDaysRemaining } from './metrics.ts';
import { isCashPaymentMethod } from './cashPayments.ts';

export const IRAQ_WEEK_ORDER: readonly ClassDayOfWeek[] = [
  'sat',
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
];

export const EXPENSE_CATEGORIES: readonly GymExpenseCategory[] = [
  'rent',
  'utilities',
  'salaries',
  'equipment',
  'maintenance',
  'marketing',
  'other',
];

const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function normalizeDigits(value?: string | null): string {
  if (!value) return '';
  return value.replace(/[٠-٩]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch);
}

export function normalizePhoneDigits(value?: string | null): string {
  return normalizeDigits(value).replace(/\D/g, '');
}

export function normalizeSearchText(value?: string | null): string {
  if (!value) return '';
  return normalizeDigits(value)
    .toLowerCase()
    .trim()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map((v) => Number.parseInt(v, 10));
  if (!y || !m || !d) return dateKey;
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function toDateKeyFromUnknown(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
      return value.slice(0, 10);
    }
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}-${String(parsed.getUTCDate()).padStart(2, '0')}`;
    }
    return null;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
  }
  if (typeof value === 'object') {
    const record = value as { toDate?: () => Date; seconds?: number };
    if (typeof record.toDate === 'function') {
      const d = record.toDate();
      if (d instanceof Date && !Number.isNaN(d.getTime())) {
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      }
    }
    if (typeof record.seconds === 'number' && Number.isFinite(record.seconds)) {
      const d = new Date(record.seconds * 1000);
      if (!Number.isNaN(d.getTime())) {
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      }
    }
  }
  return null;
}

export function filterMembersBySearchAndStatus(
  members: readonly GymMembershipRecord[],
  query: string,
  statusFilter: 'all' | MembershipStatus,
): GymMembershipRecord[] {
  const normalizedQuery = normalizeSearchText(query);
  const queryDigits = normalizePhoneDigits(query);

  return members.filter((member) => {
    if (statusFilter !== 'all' && member.status !== statusFilter) {
      return false;
    }
    if (!normalizedQuery) return true;

    const nameMatch = normalizeSearchText(member.displayName).includes(normalizedQuery);
    const notesMatch = normalizeSearchText(member.notes).includes(normalizedQuery);
    const phoneDigits = normalizePhoneDigits(member.phone);
    const phoneMatch = queryDigits.length >= 2 && phoneDigits.includes(queryDigits);

    return nameMatch || notesMatch || phoneMatch;
  });
}

export interface MemberProfileSummary {
  member: GymMembershipRecord;
  subscriptions: GymSubscriptionRecord[];
  activeSubscription: GymSubscriptionRecord | null;
  latestSubscription: GymSubscriptionRecord | null;
  effectiveSubStatus: 'active' | 'expired' | 'paused' | 'pending' | 'cancelled' | 'none';
  daysRemaining: number | null;
  isExpiringSoon: boolean;
  payments: GymPaymentRecord[];
  attendance: AttendanceRecord[];
  paidIQD: number;
  paidUSD: number;
  lastAttendanceDate: string | null;
  totalVisits: number;
}

export function getMemberProfileSummary(
  member: GymMembershipRecord,
  allSubscriptions: readonly GymSubscriptionRecord[],
  allPayments: readonly GymPaymentRecord[],
  allAttendance: readonly AttendanceRecord[],
  todayKey: string,
  expiringSoonDays: number = 7,
): MemberProfileSummary {
  const subscriptions = allSubscriptions
    .filter((sub) => sub.memberId === member.userId)
    .sort((a, b) => b.endDate.localeCompare(a.endDate));

  const activeSubscription =
    subscriptions.find((sub) => computeEffectiveSubscriptionStatus(sub, todayKey) === 'active') ??
    null;

  const latestSubscription = activeSubscription ?? subscriptions[0] ?? null;

  let effectiveSubStatus: MemberProfileSummary['effectiveSubStatus'] = 'none';
  let daysRemaining: number | null = null;
  let isExpiringSoon = false;

  if (latestSubscription) {
    effectiveSubStatus = computeEffectiveSubscriptionStatus(latestSubscription, todayKey);
    if (effectiveSubStatus === 'active') {
      const rem = getDaysRemaining(latestSubscription.endDate, todayKey);
      daysRemaining = rem;
      isExpiringSoon = rem >= 0 && rem <= expiringSoonDays;
    } else if (effectiveSubStatus === 'paused') {
      daysRemaining =
        typeof latestSubscription.pausedRemainingDays === 'number'
          ? latestSubscription.pausedRemainingDays
          : Math.max(0, getDaysRemaining(latestSubscription.endDate, todayKey));
    } else if (effectiveSubStatus === 'expired') {
      daysRemaining = getDaysRemaining(latestSubscription.endDate, todayKey);
    }
  }

  const payments = allPayments
    .filter((p) => p.memberId === member.userId)
    .sort((a, b) => (toDateKeyFromUnknown(b.createdAt) ?? '').localeCompare(toDateKeyFromUnknown(a.createdAt) ?? ''));

  let paidIQD = 0;
  let paidUSD = 0;
  for (const p of payments) {
    if (p.status !== 'approved') continue;
    if (p.currency === 'USD') paidUSD += p.amount;
    else paidIQD += p.amount;
  }

  const attendance = allAttendance
    .filter((a) => a.memberId === member.userId)
    .sort((a, b) => {
      const dateCmp = b.dateKey.localeCompare(a.dateKey);
      return dateCmp !== 0 ? dateCmp : b.checkInTime.localeCompare(a.checkInTime);
    });

  return {
    member,
    subscriptions,
    activeSubscription,
    latestSubscription,
    effectiveSubStatus,
    daysRemaining,
    isExpiringSoon,
    payments,
    attendance,
    paidIQD,
    paidUSD,
    lastAttendanceDate: attendance[0]?.dateKey ?? null,
    totalVisits: attendance.length,
  };
}

export function hasOverlappingActiveSubscription(
  subscriptions: readonly GymSubscriptionRecord[],
  memberId: string,
  startDate: string,
  endDate: string,
  todayKey: string,
  excludeSubId?: string,
): GymSubscriptionRecord | null {
  for (const sub of subscriptions) {
    if (sub.memberId !== memberId) continue;
    if (excludeSubId && sub.id === excludeSubId) continue;
    const effective = computeEffectiveSubscriptionStatus(sub, todayKey);
    if (effective !== 'active') continue;
    const overlaps = startDate <= sub.endDate && endDate >= sub.startDate;
    if (overlaps) return sub;
  }
  return null;
}

export function cycleToMonths(cycle: SubscriptionCycle): number {
  if (cycle === 'yearly') return 12;
  if (cycle === 'quarterly') return 3;
  return 1;
}

export function computeNextRenewalDates(
  currentSub: Pick<GymSubscriptionRecord, 'status' | 'endDate'> | null | undefined,
  cycle: SubscriptionCycle,
  todayKey: string,
): { startDate: string; endDate: string } {
  if (currentSub) {
    const effective = computeEffectiveSubscriptionStatus(currentSub, todayKey);
    if (effective === 'active' && currentSub.endDate >= todayKey) {
      const startDate = addDaysToDateKey(currentSub.endDate, 1);
      return { startDate, endDate: addCycleToDate(startDate, cycle) };
    }
  }
  return { startDate: todayKey, endDate: addCycleToDate(todayKey, cycle) };
}

export function hasSameDayAttendance(
  attendance: readonly AttendanceRecord[],
  memberId: string,
  dateKey: string,
): AttendanceRecord | null {
  return attendance.find((a) => a.memberId === memberId && a.dateKey === dateKey) ?? null;
}

export interface DailyAttendancePoint {
  dateKey: string;
  count: number;
}

export interface AttendanceStats {
  todayCount: number;
  monthCount: number;
  uniqueTodayCount: number;
  uniqueMonthCount: number;
  openCheckInsToday: number;
  last7Days: DailyAttendancePoint[];
}

export function computeAttendanceStats(
  attendance: readonly AttendanceRecord[],
  todayKey: string,
): AttendanceStats {
  const monthPrefix = todayKey.slice(0, 7);
  const uniqueToday = new Set<string>();
  const uniqueMonth = new Set<string>();
  let todayCount = 0;
  let monthCount = 0;
  let openCheckInsToday = 0;

  const dayCounts = new Map<string, number>();

  for (const entry of attendance) {
    dayCounts.set(entry.dateKey, (dayCounts.get(entry.dateKey) ?? 0) + 1);
    if (entry.dateKey === todayKey) {
      todayCount += 1;
      uniqueToday.add(entry.memberId);
      if (!entry.checkOutTime) openCheckInsToday += 1;
    }
    if (entry.dateKey.startsWith(monthPrefix)) {
      monthCount += 1;
      uniqueMonth.add(entry.memberId);
    }
  }

  const last7Days: DailyAttendancePoint[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const dk = addDaysToDateKey(todayKey, offset);
    last7Days.push({ dateKey: dk, count: dayCounts.get(dk) ?? 0 });
  }

  return {
    todayCount,
    monthCount,
    uniqueTodayCount: uniqueToday.size,
    uniqueMonthCount: uniqueMonth.size,
    openCheckInsToday,
    last7Days,
  };
}

export interface GroupedClassDay {
  day: ClassDayOfWeek;
  classes: GymClassRecord[];
}

export function groupClassesByDayOfWeek(
  classes: readonly GymClassRecord[],
  onlyActive = false,
): GroupedClassDay[] {
  const buckets = new Map<ClassDayOfWeek, GymClassRecord[]>();
  for (const day of IRAQ_WEEK_ORDER) {
    buckets.set(day, []);
  }
  for (const cls of classes) {
    if (onlyActive && !cls.active) continue;
    const list = buckets.get(cls.dayOfWeek);
    if (list) list.push(cls);
  }
  return IRAQ_WEEK_ORDER.map((day) => ({
    day,
    classes: (buckets.get(day) ?? []).sort((a, b) => a.startTime.localeCompare(b.startTime)),
  }));
}

export interface SubscriptionBreakdown {
  active: number;
  expiringSoon: number;
  expired: number;
  cancelled: number;
  pending: number;
  total: number;
}

export function computeSubscriptionBreakdown(
  subscriptions: readonly GymSubscriptionRecord[],
  todayKey: string,
): SubscriptionBreakdown {
  let active = 0;
  let expiringSoon = 0;
  let expired = 0;
  let cancelled = 0;
  let pending = 0;

  for (const sub of subscriptions) {
    const effective = computeEffectiveSubscriptionStatus(sub, todayKey);
    if (effective === 'active') {
      active += 1;
      const daysLeft = getDaysRemaining(sub.endDate, todayKey);
      if (daysLeft >= 0 && daysLeft <= 7) {
        expiringSoon += 1;
      }
    } else if (effective === 'expired') {
      expired += 1;
    } else if (effective === 'cancelled') {
      cancelled += 1;
    } else if (effective === 'pending') {
      pending += 1;
    }
  }

  return {
    active,
    expiringSoon,
    expired,
    cancelled,
    pending,
    total: subscriptions.length,
  };
}

export interface CurrencyTotals {
  revenueIQD: number;
  cashRevenueIQD: number;
  electronicRevenueIQD: number;
  expensesIQD: number;
  netIQD: number;
  revenueUSD: number;
  cashRevenueUSD: number;
  electronicRevenueUSD: number;
  expensesUSD: number;
  netUSD: number;
}

export interface MonthlyFinancialPoint extends CurrencyTotals {
  monthKey: string;
}

export interface FinancialReport {
  today: CurrencyTotals;
  month: CurrencyTotals;
  total: CurrencyTotals;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  expenseCount: number;
  expenseByCategoryIQD: Record<GymExpenseCategory, number>;
  expenseByCategoryUSD: Record<GymExpenseCategory, number>;
  monthlySeries: MonthlyFinancialPoint[];
}

function emptyCurrencyTotals(): CurrencyTotals {
  return {
    revenueIQD: 0,
    cashRevenueIQD: 0,
    electronicRevenueIQD: 0,
    expensesIQD: 0,
    netIQD: 0,
    revenueUSD: 0,
    cashRevenueUSD: 0,
    electronicRevenueUSD: 0,
    expensesUSD: 0,
    netUSD: 0,
  };
}

function emptyCategoryMap(): Record<GymExpenseCategory, number> {
  return {
    rent: 0,
    utilities: 0,
    salaries: 0,
    equipment: 0,
    maintenance: 0,
    marketing: 0,
    other: 0,
  };
}

function getPreviousMonthKey(yearMonth: string, offsetBack: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number.parseInt(yStr ?? '2026', 10);
  const m = Number.parseInt(mStr ?? '1', 10);
  const d = new Date(Date.UTC(y, m - 1 - offsetBack, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function computeFinancialReport(
  payments: readonly GymPaymentRecord[],
  expenses: readonly GymExpenseRecord[],
  todayKey: string,
): FinancialReport {
  const monthPrefix = todayKey.slice(0, 7);
  const today = emptyCurrencyTotals();
  const month = emptyCurrencyTotals();
  const total = emptyCurrencyTotals();

  const monthKeys: string[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    monthKeys.push(getPreviousMonthKey(monthPrefix, i));
  }
  const seriesMap = new Map<string, MonthlyFinancialPoint>();
  for (const mk of monthKeys) {
    seriesMap.set(mk, { monthKey: mk, ...emptyCurrencyTotals() });
  }

  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;

  for (const p of payments) {
    if (p.status === 'pending') {
      pendingCount += 1;
      continue;
    }
    if (p.status === 'rejected') {
      rejectedCount += 1;
      continue;
    }
    if (p.status !== 'approved') continue;
    approvedCount += 1;

    const dk = toDateKeyFromUnknown(p.reviewedAt) ?? toDateKeyFromUnknown(p.createdAt) ?? '';
    const mk = dk.slice(0, 7);
    const isUSD = p.currency === 'USD';
    const isCash = isCashPaymentMethod(p.method);

    const addRevenue = (target: CurrencyTotals) => {
      if (isUSD) {
        target.revenueUSD += p.amount;
        if (isCash) target.cashRevenueUSD += p.amount;
        else target.electronicRevenueUSD += p.amount;
      } else {
        target.revenueIQD += p.amount;
        if (isCash) target.cashRevenueIQD += p.amount;
        else target.electronicRevenueIQD += p.amount;
      }
    };

    addRevenue(total);

    if (dk === todayKey) {
      addRevenue(today);
    }
    if (mk === monthPrefix) {
      addRevenue(month);
    }
    const bucket = seriesMap.get(mk);
    if (bucket) {
      addRevenue(bucket);
    }
  }

  const expenseByCategoryIQD = emptyCategoryMap();
  const expenseByCategoryUSD = emptyCategoryMap();

  for (const exp of expenses) {
    const dk = exp.dateKey;
    const mk = dk.slice(0, 7);
    const isUSD = exp.currency === 'USD';

    if (isUSD) {
      total.expensesUSD += exp.amount;
      if (mk === monthPrefix) expenseByCategoryUSD[exp.category] += exp.amount;
    } else {
      total.expensesIQD += exp.amount;
      if (mk === monthPrefix) expenseByCategoryIQD[exp.category] += exp.amount;
    }

    if (dk === todayKey) {
      if (isUSD) today.expensesUSD += exp.amount;
      else today.expensesIQD += exp.amount;
    }
    if (mk === monthPrefix) {
      if (isUSD) month.expensesUSD += exp.amount;
      else month.expensesIQD += exp.amount;
    }
    const bucket = seriesMap.get(mk);
    if (bucket) {
      if (isUSD) bucket.expensesUSD += exp.amount;
      else bucket.expensesIQD += exp.amount;
    }
  }

  today.netIQD = today.revenueIQD - today.expensesIQD;
  today.netUSD = today.revenueUSD - today.expensesUSD;
  month.netIQD = month.revenueIQD - month.expensesIQD;
  month.netUSD = month.revenueUSD - month.expensesUSD;
  total.netIQD = total.revenueIQD - total.expensesIQD;
  total.netUSD = total.revenueUSD - total.expensesUSD;

  const monthlySeries = monthKeys.map((mk) => {
    const pt = seriesMap.get(mk)!;
    pt.netIQD = pt.revenueIQD - pt.expensesIQD;
    pt.netUSD = pt.revenueUSD - pt.expensesUSD;
    return pt;
  });

  return {
    today,
    month,
    total,
    approvedCount,
    pendingCount,
    rejectedCount,
    expenseCount: expenses.length,
    expenseByCategoryIQD,
    expenseByCategoryUSD,
    monthlySeries,
  };
}
