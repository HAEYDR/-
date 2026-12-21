import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type {
  AttendanceRecord,
  GymClassRecord,
  GymExpenseRecord,
  GymMembershipRecord,
  GymPaymentRecord,
  GymSubscriptionRecord,
} from '../../types/auth.ts';
import {
  addDaysToDateKey,
  computeAttendanceStats,
  computeFinancialReport,
  computeNextRenewalDates,
  computeSubscriptionBreakdown,
  filterMembersBySearchAndStatus,
  getMemberProfileSummary,
  groupClassesByDayOfWeek,
  hasOverlappingActiveSubscription,
  hasSameDayAttendance,
  normalizePhoneDigits,
} from './managementHelpers.ts';

const TODAY = '2026-12-20';

const MEMBERS: GymMembershipRecord[] = [
  { userId: 'm1', gymId: 'g1', displayName: 'أحمد علي حسن', phone: '0770 123 4567', status: 'active' },
  { userId: 'm2', gymId: 'g1', displayName: 'سارة محمد', phone: '+9647809998888', notes: 'تفضل الحصص الصباحية', status: 'pending' },
  { userId: 'm3', gymId: 'g1', displayName: 'Omar Tariq', phone: '٠٧٥٠١١١٢٢٢٢', status: 'suspended' },
];

const SUBS: GymSubscriptionRecord[] = [
  {
    id: 's1',
    gymId: 'g1',
    memberId: 'm1',
    memberName: 'أحمد علي حسن',
    planName: 'شهري VIP',
    cycle: 'monthly',
    amount: 45000,
    currency: 'IQD',
    startDate: '2026-12-01',
    endDate: '2026-12-25',
    status: 'active',
  },
  {
    id: 's2',
    gymId: 'g1',
    memberId: 'm3',
    memberName: 'Omar Tariq',
    planName: 'ربع سنوي',
    cycle: 'quarterly',
    amount: 100000,
    currency: 'IQD',
    startDate: '2026-08-01',
    endDate: '2026-11-01',
    status: 'active', // effective expired because endDate < TODAY
  },
  {
    id: 's3',
    gymId: 'g1',
    memberId: 'm2',
    memberName: 'سارة محمد',
    planName: 'شهري',
    cycle: 'monthly',
    amount: 40,
    currency: 'USD',
    startDate: '2026-11-01',
    endDate: '2026-12-01',
    status: 'cancelled',
  },
];

const PAYMENTS: GymPaymentRecord[] = [
  {
    id: 'p1',
    gymId: 'g1',
    memberId: 'm1',
    memberName: 'أحمد علي حسن',
    subscriptionId: 's1',
    planName: 'شهري VIP',
    cycle: 'monthly',
    amount: 45000,
    currency: 'IQD',
    method: 'cash',
    status: 'approved',
    submittedByUid: 'owner1',
    reviewedAt: '2026-12-20T09:00:00Z',
    createdAt: '2026-12-20T09:00:00Z',
  },
  {
    id: 'p2',
    gymId: 'g1',
    memberId: 'm2',
    memberName: 'سارة محمد',
    planName: 'شهري',
    cycle: 'monthly',
    amount: 50,
    currency: 'USD',
    method: 'zain_cash',
    reference: 'ZC-1234',
    status: 'approved',
    submittedByUid: 'm2',
    reviewedAt: '2026-12-10T10:00:00Z',
    createdAt: '2026-12-09T10:00:00Z',
  },
  {
    id: 'p3',
    gymId: 'g1',
    memberId: 'm1',
    memberName: 'أحمد علي حسن',
    planName: 'تجديد شهري',
    cycle: 'monthly',
    amount: 45000,
    currency: 'IQD',
    method: 'qi_card',
    reference: 'QI-9999',
    status: 'pending',
    submittedByUid: 'm1',
    createdAt: '2026-12-20T12:00:00Z',
  },
];

const EXPENSES: GymExpenseRecord[] = [
  {
    id: 'e1',
    gymId: 'g1',
    title: 'كهرباء المولدة',
    category: 'utilities',
    amount: 15000,
    currency: 'IQD',
    dateKey: '2026-12-20',
    recordedByUid: 'owner1',
  },
  {
    id: 'e2',
    gymId: 'g1',
    title: 'صيانة أجهزة',
    category: 'maintenance',
    amount: 10,
    currency: 'USD',
    dateKey: '2026-12-15',
    recordedByUid: 'owner1',
  },
  {
    id: 'e3',
    gymId: 'g1',
    title: 'إيجار الشهر السابق',
    category: 'rent',
    amount: 500000,
    currency: 'IQD',
    dateKey: '2026-11-01',
    recordedByUid: 'owner1',
  },
];

const ATTENDANCE: AttendanceRecord[] = [
  { id: 'a1', gymId: 'g1', memberId: 'm1', memberName: 'أحمد علي حسن', dateKey: '2026-12-20', checkInTime: '08:00', recordedByUid: 'owner1' },
  { id: 'a2', gymId: 'g1', memberId: 'm1', memberName: 'أحمد علي حسن', dateKey: '2026-12-19', checkInTime: '09:00', checkOutTime: '10:30', recordedByUid: 'owner1' },
  { id: 'a3', gymId: 'g1', memberId: 'm2', memberName: 'سارة محمد', dateKey: '2026-12-18', checkInTime: '17:00', checkOutTime: '18:15', recordedByUid: 'owner1' },
  { id: 'a4', gymId: 'g1', memberId: 'm1', memberName: 'أحمد علي حسن', dateKey: '2026-11-28', checkInTime: '18:00', recordedByUid: 'owner1' },
];

test('normalizePhoneDigits handles Arabic-Indic digits and formatting', () => {
  assert.equal(normalizePhoneDigits('٠٧٥٠-١١١-٢٢٢٢'), '07501112222');
  assert.equal(normalizePhoneDigits('+964 (770) 123 4567'), '9647701234567');
});

test('filterMembersBySearchAndStatus matches Arabic name, normalized Alef, and phone', () => {
  assert.equal(filterMembersBySearchAndStatus(MEMBERS, 'احمد', 'all').length, 1);
  assert.equal(filterMembersBySearchAndStatus(MEMBERS, '0770123', 'active')[0]?.userId, 'm1');
  assert.equal(filterMembersBySearchAndStatus(MEMBERS, '0750111', 'suspended')[0]?.userId, 'm3');
  assert.equal(filterMembersBySearchAndStatus(MEMBERS, 'الصباحيه', 'pending')[0]?.userId, 'm2');
  assert.equal(filterMembersBySearchAndStatus(MEMBERS, '0750111', 'active').length, 0);
});

test('getMemberProfileSummary aggregates active sub, expiring soon, paid totals, and visits', () => {
  const summary = getMemberProfileSummary(MEMBERS[0]!, SUBS, PAYMENTS, ATTENDANCE, TODAY);
  assert.equal(summary.activeSubscription?.id, 's1');
  assert.equal(summary.effectiveSubStatus, 'active');
  assert.equal(summary.isExpiringSoon, true);
  assert.equal(summary.paidIQD, 45000);
  assert.equal(summary.paidUSD, 0);
  assert.equal(summary.totalVisits, 3);
  assert.equal(summary.lastAttendanceDate, '2026-12-20');
});

test('hasOverlappingActiveSubscription prevents duplicate overlapping active subscriptions', () => {
  const conflict = hasOverlappingActiveSubscription(SUBS, 'm1', '2026-12-20', '2027-01-20', TODAY);
  assert.equal(conflict?.id, 's1');

  // Non-overlapping future renewal is allowed
  const okFuture = hasOverlappingActiveSubscription(SUBS, 'm1', '2026-12-26', '2027-01-26', TODAY);
  assert.equal(okFuture, null);

  // Expired subscription does not block creating a new one
  const okExpired = hasOverlappingActiveSubscription(SUBS, 'm3', '2026-12-20', '2027-01-20', TODAY);
  assert.equal(okExpired, null);
});

test('computeNextRenewalDates chains from day after active endDate without losing days', () => {
  const next = computeNextRenewalDates(SUBS[0], 'monthly', TODAY);
  assert.equal(next.startDate, '2026-12-26');
  assert.equal(next.endDate, '2027-01-26');

  const fresh = computeNextRenewalDates(SUBS[1], 'yearly', TODAY);
  assert.equal(fresh.startDate, '2026-12-20');
  assert.equal(fresh.endDate, '2027-12-20');
});

test('addDaysToDateKey crosses month/year boundaries cleanly', () => {
  assert.equal(addDaysToDateKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToDateKey('2026-01-01', -1), '2025-12-31');
});

test('hasSameDayAttendance catches duplicate check-in on same dateKey', () => {
  assert.equal(hasSameDayAttendance(ATTENDANCE, 'm1', '2026-12-20')?.id, 'a1');
  assert.equal(hasSameDayAttendance(ATTENDANCE, 'm2', '2026-12-20'), null);
});

test('computeAttendanceStats computes today, month, open check-ins, and 7-day trend', () => {
  const stats = computeAttendanceStats(ATTENDANCE, TODAY);
  assert.equal(stats.todayCount, 1);
  assert.equal(stats.monthCount, 3);
  assert.equal(stats.uniqueTodayCount, 1);
  assert.equal(stats.uniqueMonthCount, 2);
  assert.equal(stats.openCheckInsToday, 1);
  assert.equal(stats.last7Days.length, 7);
  assert.equal(stats.last7Days[6]?.dateKey, TODAY);
  assert.equal(stats.last7Days[6]?.count, 1);
});

test('groupClassesByDayOfWeek sorts Sat->Fri and orders by startTime', () => {
  const classes: GymClassRecord[] = [
    { id: 'c1', gymId: 'g1', title: 'لياقة', coach: 'سامر', dayOfWeek: 'fri', startTime: '18:00', endTime: '19:00', capacity: 15, active: true },
    { id: 'c2', gymId: 'g1', title: 'حديد مسائي', coach: 'علي', dayOfWeek: 'sat', startTime: '19:00', endTime: '20:00', capacity: 20, active: true },
    { id: 'c3', gymId: 'g1', title: 'كارديو صباحي', coach: 'ريم', dayOfWeek: 'sat', startTime: '08:00', endTime: '09:00', capacity: 12, active: false },
  ];
  const all = groupClassesByDayOfWeek(classes);
  assert.equal(all[0]?.day, 'sat');
  assert.deepEqual(all[0]?.classes.map((c) => c.id), ['c3', 'c2']);
  assert.equal(all[6]?.day, 'fri');

  const activeOnly = groupClassesByDayOfWeek(classes, true);
  assert.deepEqual(activeOnly[0]?.classes.map((c) => c.id), ['c2']);
});

test('computeSubscriptionBreakdown separates active, expiringSoon, expired, cancelled', () => {
  const b = computeSubscriptionBreakdown(SUBS, TODAY);
  assert.equal(b.active, 1);
  assert.equal(b.expiringSoon, 1);
  assert.equal(b.expired, 1);
  assert.equal(b.cancelled, 1);
  assert.equal(b.pending, 0);
  assert.equal(b.total, 3);
});

test('computeFinancialReport separates currencies and excludes pending/rejected from revenue', () => {
  const report = computeFinancialReport(PAYMENTS, EXPENSES, TODAY);
  assert.equal(report.today.revenueIQD, 45000);
  assert.equal(report.today.expensesIQD, 15000);
  assert.equal(report.today.netIQD, 30000);
  assert.equal(report.month.revenueIQD, 45000);
  assert.equal(report.month.expensesIQD, 15000);
  assert.equal(report.month.revenueUSD, 50);
  assert.equal(report.month.expensesUSD, 10);
  assert.equal(report.month.netUSD, 40);
  assert.equal(report.total.expensesIQD, 515000);
  assert.equal(report.total.netIQD, -470000);
  assert.equal(report.approvedCount, 2);
  assert.equal(report.pendingCount, 1);
  assert.equal(report.monthlySeries.length, 6);
  assert.equal(report.monthlySeries[5]?.monthKey, '2026-12');
  assert.equal(report.expenseByCategoryIQD.utilities, 15000);
  assert.equal(report.expenseByCategoryUSD.maintenance, 10);
});

test('firestore.rules protects expenses, enrollments, and attendance check-out', () => {
  const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.match(rules, /match \/expenses\/\{expenseId\}/);
  assert.match(rules, /match \/enrollments\/\{memberUid\}/);
  assert.match(rules, /checkOutTime/);
  assert.match(rules, /'expense'/);
  assert.match(rules, /'class_enrollment'/);
  assert.match(rules, /isActiveGymMemberDoc/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['enrolledCount', 'updatedAt'\]\)/);
});
