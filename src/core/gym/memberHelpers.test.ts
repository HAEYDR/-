import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type {
  AttendanceRecord,
  GymClassRecord,
  GymSubscriptionRecord,
} from '../../types/auth.ts';
import {
  buildSubscriptionExpiryReminder,
  computeMemberMonthAttendanceStats,
  doTimeRangesOverlap,
  extractMemberPlanHistory,
  findTimeConflictClass,
  hasClassScheduleChanged,
} from './memberHelpers.ts';

const TODAY = '2026-12-21';

const ATTENDANCE: AttendanceRecord[] = [
  { id: 'a1', gymId: 'g1', memberId: 'u1', memberName: 'Ali', dateKey: '2026-12-21', checkInTime: '08:00', recordedByUid: 'owner1' },
  { id: 'a2', gymId: 'g1', memberId: 'u1', memberName: 'Ali', dateKey: '2026-12-21', checkInTime: '17:00', checkOutTime: '18:30', recordedByUid: 'owner1' },
  { id: 'a3', gymId: 'g1', memberId: 'u1', memberName: 'Ali', dateKey: '2026-12-18', checkInTime: '16:00', checkOutTime: '17:15', recordedByUid: 'owner1' },
  { id: 'a4', gymId: 'g1', memberId: 'u1', memberName: 'Ali', dateKey: '2026-11-30', checkInTime: '19:00', checkOutTime: '20:00', recordedByUid: 'owner1' },
];

const CLASSES: GymClassRecord[] = [
  { id: 'c1', gymId: 'g1', title: 'حديد مسائي', coach: 'أحمد', dayOfWeek: 'mon', startTime: '18:00', endTime: '19:30', capacity: 20, enrolledCount: 5, active: true },
  { id: 'c2', gymId: 'g1', title: 'كارديو', coach: 'سارة', dayOfWeek: 'mon', startTime: '19:00', endTime: '20:00', capacity: 15, enrolledCount: 4, active: true },
  { id: 'c3', gymId: 'g1', title: 'يوغا', coach: 'ريم', dayOfWeek: 'mon', startTime: '19:30', endTime: '20:30', capacity: 10, enrolledCount: 2, active: true },
  { id: 'c4', gymId: 'g1', title: 'بوكسنج خاص', coach: 'كرار', dayOfWeek: 'mon', sessionDate: '2026-12-28', startTime: '18:00', endTime: '19:00', capacity: 8, enrolledCount: 1, active: true },
  { id: 'c5', gymId: 'g1', title: 'بوكسنج أسبوع آخر', coach: 'كرار', dayOfWeek: 'mon', sessionDate: '2027-01-04', startTime: '18:00', endTime: '19:00', capacity: 8, enrolledCount: 1, active: true },
  { id: 'c6', gymId: 'g1', title: 'ملغاة', coach: 'سامر', dayOfWeek: 'mon', startTime: '18:00', endTime: '19:00', capacity: 10, enrolledCount: 0, active: false },
];

test('computeMemberMonthAttendanceStats counts unique days and total check-ins in current month', () => {
  const stats = computeMemberMonthAttendanceStats(ATTENDANCE, TODAY);
  assert.equal(stats.daysAttendedThisMonth, 2);
  assert.equal(stats.totalCheckInsThisMonth, 3);
  assert.equal(stats.totalVisits, 4);
  assert.equal(stats.lastCheckInDate, '2026-12-21');
  assert.equal(stats.openCheckInToday, true);
});

test('doTimeRangesOverlap treats touching boundaries as non-overlapping', () => {
  assert.equal(doTimeRangesOverlap('18:00', '19:30', '19:00', '20:00'), true);
  assert.equal(doTimeRangesOverlap('18:00', '19:30', '19:30', '20:30'), false);
  assert.equal(doTimeRangesOverlap('08:00', '09:00', '10:00', '11:00'), false);
});

test('findTimeConflictClass catches overlapping active classes and respects specific sessionDate', () => {
  assert.equal(findTimeConflictClass(CLASSES[1]!, CLASSES, ['c1'])?.id, 'c1');
  assert.equal(findTimeConflictClass(CLASSES[2]!, CLASSES, ['c1']), null);
  assert.equal(findTimeConflictClass(CLASSES[1]!, CLASSES, ['c6']), null);
  assert.equal(findTimeConflictClass(CLASSES[4]!, CLASSES, ['c4']), null);
  assert.equal(findTimeConflictClass(CLASSES[3]!, CLASSES, ['c1'])?.id, 'c1');
  assert.equal(findTimeConflictClass(CLASSES[0]!, CLASSES, ['c1']), null);
});

test('extractMemberPlanHistory deduplicates real subscriptions sorted by newest endDate', () => {
  const subs: GymSubscriptionRecord[] = [
    { id: 's1', gymId: 'g1', memberId: 'u1', memberName: 'Ali', planName: 'شهري عادي', cycle: 'monthly', amount: 35000, currency: 'IQD', startDate: '2026-10-01', endDate: '2026-11-01', status: 'expired' },
    { id: 's2', gymId: 'g1', memberId: 'u1', memberName: 'Ali', planName: 'شهري عادي', cycle: 'monthly', amount: 35000, currency: 'IQD', startDate: '2026-11-01', endDate: '2026-12-01', status: 'expired' },
    { id: 's3', gymId: 'g1', memberId: 'u1', memberName: 'Ali', planName: 'ربع سنوي VIP', cycle: 'quarterly', amount: 90000, currency: 'IQD', startDate: '2026-12-01', endDate: '2027-03-01', status: 'active' },
  ];
  const plans = extractMemberPlanHistory(subs);
  assert.equal(plans.length, 2);
  assert.equal(plans[0]?.planName, 'ربع سنوي VIP');
  assert.equal(plans[1]?.planName, 'شهري عادي');
});

test('buildSubscriptionExpiryReminder distinguishes expiring soon, expired, and healthy active', () => {
  const expiring = buildSubscriptionExpiryReminder(
    { status: 'active', endDate: '2026-12-25', planName: 'شهري' },
    TODAY
  );
  assert.equal(expiring?.kind, 'expiring_soon');
  assert.equal(expiring?.daysRemaining, 4);

  const expired = buildSubscriptionExpiryReminder(
    { status: 'active', endDate: '2026-12-19', planName: 'شهري' },
    TODAY
  );
  assert.equal(expired?.kind, 'expired');
  assert.equal(expired?.daysRemaining, -2);

  const healthy = buildSubscriptionExpiryReminder(
    { status: 'active', endDate: '2027-02-01', planName: 'سنوي' },
    TODAY
  );
  assert.equal(healthy, null);

  assert.equal(
    buildSubscriptionExpiryReminder(
      { status: 'cancelled', endDate: '2026-12-22', planName: 'شهري' },
      TODAY
    ),
    null
  );
});

test('hasClassScheduleChanged detects day, time, date, coach, or title changes', () => {
  const base = CLASSES[0]!;
  assert.equal(hasClassScheduleChanged(base, { ...base }), false);
  assert.equal(hasClassScheduleChanged(base, { ...base, startTime: '18:30' }), true);
  assert.equal(hasClassScheduleChanged(base, { ...base, dayOfWeek: 'tue' }), true);
  assert.equal(hasClassScheduleChanged(base, { ...base, sessionDate: '2026-12-28' }), true);
  assert.equal(hasClassScheduleChanged(base, { ...base, coach: 'علي' }), true);
});

test('firestore.rules enforces member isolation, no self-approval, and scoped class notifications', () => {
  const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.match(rules, /'class_created'/);
  assert.match(rules, /'class_updated'/);
  assert.match(rules, /'class_enrolled'/);
  assert.match(rules, /'class_cancelled'/);
  assert.match(rules, /'subscription_expiring'/);
  // Members cannot self-approve payments or create subscriptions
  assert.match(rules, /incoming\(\)\.status == 'pending'/);
  assert.match(rules, /incoming\(\)\.type in \['class_enrolled', 'class_cancelled'\]/);
  // Member cannot read another member's attendance/payments/subscriptions/users
  assert.match(rules, /existing\(\)\.memberId == request\.auth\.uid/);
});
