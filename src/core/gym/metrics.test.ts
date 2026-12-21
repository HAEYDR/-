import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCycleToDate,
  computeEffectiveSubscriptionStatus,
  computeOwnerOverviewStats,
  getDaysRemaining,
} from './metrics';

test('addCycleToDate calculates monthly, quarterly, and yearly renewals accurately', () => {
  assert.equal(addCycleToDate('2026-01-15', 'monthly'), '2026-02-15');
  assert.equal(addCycleToDate('2026-01-15', 'quarterly'), '2026-04-15');
  assert.equal(addCycleToDate('2026-01-15', 'yearly'), '2027-01-15');
});

test('getDaysRemaining and computeEffectiveSubscriptionStatus detect expired subscriptions', () => {
  assert.equal(getDaysRemaining('2026-05-10', '2026-05-01'), 9);
  assert.equal(getDaysRemaining('2026-04-30', '2026-05-01'), -1);

  assert.equal(
    computeEffectiveSubscriptionStatus({ status: 'active', endDate: '2026-05-10' }, '2026-05-01'),
    'active'
  );
  assert.equal(
    computeEffectiveSubscriptionStatus({ status: 'active', endDate: '2026-04-30' }, '2026-05-01'),
    'expired'
  );
  assert.equal(
    computeEffectiveSubscriptionStatus({ status: 'cancelled', endDate: '2026-05-10' }, '2026-05-01'),
    'cancelled'
  );
});

test('computeOwnerOverviewStats aggregates members, subscriptions, attendance, and dual-currency revenue', () => {
  const stats = computeOwnerOverviewStats({
    todayKey: '2026-05-01',
    members: [
      { userId: 'm1', gymId: 'g1', displayName: 'Ali', status: 'active' },
      { userId: 'm2', gymId: 'g1', displayName: 'Sara', status: 'pending' },
      { userId: 'm3', gymId: 'g1', displayName: 'Omar', status: 'suspended' },
    ],
    subscriptions: [
      {
        id: 's1',
        gymId: 'g1',
        memberId: 'm1',
        memberName: 'Ali',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 50000,
        currency: 'IQD',
        startDate: '2026-04-20',
        endDate: '2026-05-20',
        status: 'active',
      },
      {
        id: 's2',
        gymId: 'g1',
        memberId: 'm3',
        memberName: 'Omar',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 40,
        currency: 'USD',
        startDate: '2026-03-01',
        endDate: '2026-04-01',
        status: 'active',
      },
    ],
    payments: [
      {
        id: 'p1',
        gymId: 'g1',
        memberId: 'm1',
        memberName: 'Ali',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 50000,
        currency: 'IQD',
        method: 'zain_cash',
        status: 'approved',
        submittedByUid: 'm1',
      },
      {
        id: 'p2',
        gymId: 'g1',
        memberId: 'm2',
        memberName: 'Sara',
        planName: 'Quarterly',
        cycle: 'quarterly',
        amount: 100,
        currency: 'USD',
        method: 'qi_card',
        status: 'pending',
        submittedByUid: 'm2',
      },
      {
        id: 'p3',
        gymId: 'g1',
        memberId: 'm3',
        memberName: 'Omar',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 40,
        currency: 'USD',
        method: 'cash',
        status: 'approved',
        submittedByUid: 'owner',
      },
    ],
    attendance: [
      {
        id: 'a1',
        gymId: 'g1',
        memberId: 'm1',
        memberName: 'Ali',
        dateKey: '2026-05-01',
        checkInTime: '09:30',
        recordedByUid: 'owner',
      },
      {
        id: 'a2',
        gymId: 'g1',
        memberId: 'm1',
        memberName: 'Ali',
        dateKey: '2026-04-30',
        checkInTime: '18:00',
        recordedByUid: 'owner',
      },
    ],
  });

  assert.equal(stats.totalMembers, 3);
  assert.equal(stats.activeMembers, 1);
  assert.equal(stats.pendingRequests, 1);
  assert.equal(stats.activeSubscriptions, 1);
  assert.equal(stats.expiredSubscriptions, 1);
  assert.equal(stats.pendingPayments, 1);
  assert.equal(stats.todayAttendance, 1);
  assert.equal(stats.revenueIqd, 50000);
  assert.equal(stats.revenueUsd, 40);
});
