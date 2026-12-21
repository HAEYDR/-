import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeRevenueBreakdown,
  filterAttendanceByView,
  filterMembersByStatus,
  filterPaymentsByView,
  filterSubscriptionsByView,
  getEffectiveGymSuspensionSource,
  isSubscriptionExpiringSoon,
  resolvePlatformSubscriptionBannerState,
  resolveUnifiedGymPlatformStatus,
  shouldAutoReactivateGymOnSubscriptionApproval,
} from './ownerDashboardHelpers.ts';
import type {
  AttendanceRecord,
  GymMembershipRecord,
  GymPaymentRecord,
  GymRecord,
  GymSubscriptionRecord,
  PlatformPaymentRecord,
  PlatformSubscriptionRecord,
} from '../../types/auth';

const TODAY = '2026-12-20';

describe('OwnerDashboard interactive filter helpers', () => {
  it('filters members by all, active, pending, and suspended statuses', () => {
    const members: GymMembershipRecord[] = [
      { userId: 'm1', gymId: 'g1', displayName: 'Ali', status: 'active' },
      { userId: 'm2', gymId: 'g1', displayName: 'Sara', status: 'pending' },
      { userId: 'm3', gymId: 'g1', displayName: 'Omar', status: 'suspended' },
      { userId: 'm4', gymId: 'g1', displayName: 'Zaid', status: 'active' },
    ];
    assert.equal(filterMembersByStatus(members, 'all').length, 4);
    assert.equal(filterMembersByStatus(members, 'active').length, 2);
    assert.deepEqual(
      filterMembersByStatus(members, 'pending').map((m) => m.userId),
      ['m2']
    );
    assert.deepEqual(
      filterMembersByStatus(members, 'suspended').map((m) => m.userId),
      ['m3']
    );
  });

  it('filters subscriptions including exact 7-day expiring window', () => {
    const subs: GymSubscriptionRecord[] = [
      {
        id: 's1',
        gymId: 'g1',
        memberId: 'm1',
        memberName: 'Ali',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 30000,
        currency: 'IQD',
        startDate: '2026-12-01',
        endDate: '2027-01-10', // 21 days left
        status: 'active',
      },
      {
        id: 's2',
        gymId: 'g1',
        memberId: 'm2',
        memberName: 'Sara',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 30000,
        currency: 'IQD',
        startDate: '2026-11-27',
        endDate: '2026-12-27', // 7 days left (expiring soon boundary)
        status: 'active',
      },
      {
        id: 's3',
        gymId: 'g1',
        memberId: 'm3',
        memberName: 'Omar',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 30000,
        currency: 'IQD',
        startDate: '2026-11-20',
        endDate: '2026-12-20', // 0 days left (today)
        status: 'active',
      },
      {
        id: 's4',
        gymId: 'g1',
        memberId: 'm4',
        memberName: 'Zaid',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 30000,
        currency: 'IQD',
        startDate: '2026-11-01',
        endDate: '2026-12-19', // expired yesterday
        status: 'active',
      },
    ];

    assert.equal(isSubscriptionExpiringSoon(subs[0], TODAY), false);
    assert.equal(isSubscriptionExpiringSoon(subs[1], TODAY), true);
    assert.equal(isSubscriptionExpiringSoon(subs[2], TODAY), true);
    assert.equal(isSubscriptionExpiringSoon(subs[3], TODAY), false);

    assert.equal(filterSubscriptionsByView(subs, 'all', TODAY).length, 4);
    assert.equal(filterSubscriptionsByView(subs, 'active', TODAY).length, 3);
    assert.deepEqual(
      filterSubscriptionsByView(subs, 'expiring_soon', TODAY).map((s) => s.id),
      ['s2', 's3']
    );
    assert.deepEqual(
      filterSubscriptionsByView(subs, 'expired', TODAY).map((s) => s.id),
      ['s4']
    );
  });

  it('filters payments and computes total & current-month approved revenue accurately', () => {
    const payments: GymPaymentRecord[] = [
      {
        id: 'p1',
        gymId: 'g1',
        memberId: 'm1',
        memberName: 'Ali',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 50000,
        currency: 'IQD',
        method: 'qi_card',
        status: 'approved',
        submittedByUid: 'm1',
        reviewedAt: '2026-12-15T10:00:00Z',
      },
      {
        id: 'p2',
        gymId: 'g1',
        memberId: 'm2',
        memberName: 'Sara',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 40000,
        currency: 'IQD',
        method: 'cash',
        status: 'approved',
        submittedByUid: 'owner',
        reviewedAt: '2026-11-28T10:00:00Z',
      },
      {
        id: 'p3',
        gymId: 'g1',
        memberId: 'm3',
        memberName: 'Omar',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 35,
        currency: 'USD',
        method: 'zain_cash',
        status: 'approved',
        submittedByUid: 'm3',
        reviewedAt: { seconds: Date.UTC(2026, 11, 10) / 1000 },
      },
      {
        id: 'p4',
        gymId: 'g1',
        memberId: 'm4',
        memberName: 'Zaid',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 25000,
        currency: 'IQD',
        method: 'qi_card',
        status: 'pending',
        submittedByUid: 'm4',
      },
      {
        id: 'p5',
        gymId: 'g1',
        memberId: 'm5',
        memberName: 'Noor',
        planName: 'Monthly',
        cycle: 'monthly',
        amount: 25000,
        currency: 'IQD',
        method: 'qi_card',
        status: 'rejected',
        submittedByUid: 'm5',
      },
    ];

    assert.equal(filterPaymentsByView(payments, 'all').length, 5);
    assert.equal(filterPaymentsByView(payments, 'approved').length, 3);
    assert.equal(filterPaymentsByView(payments, 'pending').length, 1);
    assert.equal(filterPaymentsByView(payments, 'rejected').length, 1);

    const rev = computeRevenueBreakdown(payments, TODAY);
    assert.equal(rev.approvedCount, 3);
    assert.equal(rev.totalIqd, 90000);
    assert.equal(rev.totalUsd, 35);
    assert.equal(rev.currentMonthCount, 2);
    assert.equal(rev.currentMonthIqd, 50000);
    assert.equal(rev.currentMonthUsd, 35);
  });

  it('filters attendance strictly to today when today view is active', () => {
    const entries: AttendanceRecord[] = [
      { id: 'a1', gymId: 'g1', memberId: 'm1', memberName: 'Ali', dateKey: TODAY, checkInTime: '09:00', recordedByUid: 'owner' },
      { id: 'a2', gymId: 'g1', memberId: 'm2', memberName: 'Sara', dateKey: '2026-12-19', checkInTime: '18:00', recordedByUid: 'owner' },
    ];
    assert.equal(filterAttendanceByView(entries, 'all', TODAY).length, 2);
    assert.deepEqual(
      filterAttendanceByView(entries, 'today', TODAY).map((a) => a.id),
      ['a1']
    );
  });
});

describe('VIGORA platform subscription banner state machine', () => {
  const baseSub = (overrides: Partial<PlatformSubscriptionRecord>): PlatformSubscriptionRecord => ({
    gymId: 'g1',
    gymName: 'Iron Club',
    ownerId: 'owner1',
    planCycle: 'monthly',
    amount: 25000,
    currency: 'IQD',
    startDate: '2026-12-01',
    endDate: '2027-01-15',
    status: 'active',
    ...overrides,
  });

  const basePay = (overrides: Partial<PlatformPaymentRecord>): PlatformPaymentRecord => ({
    id: 'pp1',
    gymId: 'g1',
    gymName: 'Iron Club',
    ownerId: 'owner1',
    planCycle: 'monthly',
    amount: 25000,
    currency: 'IQD',
    method: 'qi_card',
    reference: '123456',
    status: 'pending',
    ...overrides,
  });

  it('returns unsubscribed when owner has no platform subscription or payments', () => {
    const state = resolvePlatformSubscriptionBannerState({
      platformSub: null,
      platformPayments: [],
      gymId: 'g1',
      todayKey: TODAY,
    });
    assert.equal(state.kind, 'unsubscribed');
    assert.equal(state.isExpired, false);
  });

  it('returns unsubscribed with isExpired=true when subscription end date has passed', () => {
    const state = resolvePlatformSubscriptionBannerState({
      platformSub: baseSub({ endDate: '2026-12-10' }),
      platformPayments: [],
      gymId: 'g1',
      todayKey: TODAY,
    });
    assert.equal(state.kind, 'unsubscribed');
    assert.equal(state.isExpired, true);
  });

  it('returns pending when payment request awaits review', () => {
    const state = resolvePlatformSubscriptionBannerState({
      platformSub: null,
      platformPayments: [basePay({ status: 'pending' })],
      gymId: 'g1',
      todayKey: TODAY,
    });
    assert.equal(state.kind, 'pending');
  });

  it('returns active when approved subscription has more than 7 days left', () => {
    const state = resolvePlatformSubscriptionBannerState({
      platformSub: baseSub({ endDate: '2027-01-15' }),
      platformPayments: [basePay({ status: 'approved' })],
      gymId: 'g1',
      todayKey: TODAY,
    });
    assert.equal(state.kind, 'active');
    assert.equal(state.daysRemaining, 26);
  });

  it('returns expiring_soon when active subscription ends within 7 days', () => {
    const state = resolvePlatformSubscriptionBannerState({
      platformSub: baseSub({ endDate: '2026-12-25' }),
      platformPayments: [],
      gymId: 'g1',
      todayKey: TODAY,
    });
    assert.equal(state.kind, 'expiring_soon');
    assert.equal(state.daysRemaining, 5);
  });

  it('switches expiring_soon to pending once renewal request is submitted', () => {
    const state = resolvePlatformSubscriptionBannerState({
      platformSub: baseSub({ endDate: '2026-12-25' }),
      platformPayments: [basePay({ status: 'pending', planCycle: 'yearly', amount: 250000 })],
      gymId: 'g1',
      todayKey: TODAY,
    });
    assert.equal(state.kind, 'pending');
    assert.equal(state.planCycle, 'yearly');
  });

  it('returns rejected with reason using newest payment timestamp and isolates gymId', () => {
    const state = resolvePlatformSubscriptionBannerState({
      platformSub: null,
      platformPayments: [
        basePay({
          id: 'pp-old',
          status: 'approved',
          createdAt: '2026-10-01T10:00:00Z',
        }),
        basePay({
          id: 'pp-new',
          status: 'rejected',
          rejectionReason: 'رقم الإيصال غير واضح',
          createdAt: '2026-12-19T12:00:00Z',
        }),
        basePay({
          id: 'pp-other-gym',
          gymId: 'g-other',
          status: 'pending',
          createdAt: '2026-12-20T12:00:00Z',
        }),
      ],
      gymId: 'g1',
      todayKey: TODAY,
    });
    assert.equal(state.kind, 'rejected');
    assert.equal(state.rejectionReason, 'رقم الإيصال غير واضح');
  });
});

describe('OwnerDashboard requirements & security invariants', () => {
  it('updates Arabic gym suspension message to reference the platform only', () => {
    const arSource = fs.readFileSync(path.resolve('src/core/i18n/locales/ar.ts'), 'utf8');
    assert.equal(
      arSource.includes(
        'هذه الصالة موقوفة حالياً من قبل المنصة. لا يمكن استقبال طلبات انضمام جديدة حتى إعادة التفعيل.'
      ),
      true
    );
    assert.equal(arSource.includes('هذه الصالة موقوفة حالياً من قبل مالك المنصة.'), false);
  });

  it('wires all 8 KPI cards as interactive buttons and gates OwnerPlatformSubBanner strictly to gym_owner', () => {
    const ownerSource = fs.readFileSync(path.resolve('src/features/dashboards/OwnerDashboard.tsx'), 'utf8');
    const memberSource = fs.readFileSync(path.resolve('src/features/dashboards/MemberDashboard.tsx'), 'utf8');
    const bannerSource = fs.readFileSync(
      path.resolve('src/components/subscriptions/OwnerPlatformSubBanner.tsx'),
      'utf8'
    );

    const kpiIds = [
      'kpi-total-members',
      'kpi-active-members',
      'kpi-pending-members',
      'kpi-active-subs',
      'kpi-expiring-soon',
      'kpi-monthly-revenue',
      'kpi-pending-payments',
      'kpi-today-attendance',
    ];
    for (const id of kpiIds) {
      assert.equal(ownerSource.includes(`testId="${id}"`), true, `missing ${id}`);
    }

    assert.match(ownerSource, /profile\?\.role === 'gym_owner'/);
    assert.equal(ownerSource.includes('id="platform-subscription-section"'), true);
    assert.equal(memberSource.includes('OwnerPlatformSubBanner'), false);
    assert.equal(bannerSource.includes('localStorage'), false);
    assert.equal(/onDismiss|setDismissed|dismissButton|aria-label="Close"/i.test(bannerSource), false);
    assert.equal(bannerSource.includes('onClick={onNavigateToSubscribe}'), true);
  });
});

describe('Unified gym operational status vs platform subscription conflict fix', () => {
  const baseGym = (overrides: Partial<GymRecord>): GymRecord => ({
    id: 'g1',
    name: 'VIGORA Test Gym',
    city: 'Baghdad',
    ownerId: 'owner1',
    inviteCode: 'VIG-1234',
    status: 'active',
    ...overrides,
  });

  const baseSub = (overrides: Partial<PlatformSubscriptionRecord>): PlatformSubscriptionRecord => ({
    gymId: 'g1',
    gymName: 'VIGORA Test Gym',
    ownerId: 'owner1',
    planCycle: 'yearly',
    amount: 250000,
    currency: 'IQD',
    startDate: '2026-12-21',
    endDate: '2027-12-21',
    status: 'active',
    ...overrides,
  });

  const basePay = (overrides: Partial<PlatformPaymentRecord>): PlatformPaymentRecord => ({
    id: 'pp1',
    gymId: 'g1',
    gymName: 'VIGORA Test Gym',
    ownerId: 'owner1',
    planCycle: 'yearly',
    amount: 250000,
    currency: 'IQD',
    method: 'qi_card',
    reference: '998877',
    status: 'approved',
    ...overrides,
  });

  it('Scenario 1: approved payment + active gym shows green active status everywhere with zero warnings', () => {
    const unified = resolveUnifiedGymPlatformStatus({
      gym: baseGym({ status: 'active' }),
      platformSub: baseSub({ endDate: '2027-12-21' }),
      platformPayments: [basePay({ status: 'approved' })],
      todayKey: TODAY,
    });
    assert.equal(unified.bannerKind, 'active');
    assert.equal(unified.gymTabNoticeKind, 'active');
    assert.equal(unified.overviewSubCardStatus, 'active');
    assert.equal(unified.suspensionSource, null);
    assert.equal(unified.hasActivePaidSubscription, true);
    assert.equal(unified.hasPaidSuspendedMismatch, false);
    assert.equal(unified.showSeparateOverviewGymNotice, false);
  });

  it('Scenario 2: expired subscription + subscription-suspended gym shows single expired state (no duplicate red notice)', () => {
    const unified = resolveUnifiedGymPlatformStatus({
      gym: baseGym({ status: 'suspended', suspensionSource: 'subscription' }),
      platformSub: baseSub({ startDate: '2025-12-01', endDate: '2026-12-01' }),
      platformPayments: [],
      todayKey: TODAY,
    });
    assert.equal(unified.bannerKind, 'expired');
    assert.equal(unified.gymTabNoticeKind, 'suspended_subscription_unpaid');
    assert.equal(unified.overviewSubCardStatus, 'expired');
    assert.equal(unified.suspensionSource, 'subscription');
    assert.equal(unified.hasActivePaidSubscription, false);
    assert.equal(unified.hasPaidSuspendedMismatch, false);
    assert.equal(unified.showSeparateOverviewGymNotice, false);
  });

  it('Scenario 3: pending payment request shows pending state without conflicting active or expired red alert', () => {
    const unified = resolveUnifiedGymPlatformStatus({
      gym: baseGym({ status: 'suspended', suspensionSource: 'subscription' }),
      platformSub: baseSub({ startDate: '2025-12-01', endDate: '2026-12-01' }),
      platformPayments: [basePay({ status: 'pending' })],
      todayKey: TODAY,
    });
    assert.equal(unified.bannerKind, 'pending');
    assert.equal(unified.gymTabNoticeKind, 'suspended_subscription_pending');
    assert.equal(unified.overviewSubCardStatus, 'pending');
    assert.equal(unified.suspensionSource, 'subscription');
    assert.equal(unified.showSeparateOverviewGymNotice, false);
  });

  it('Scenario 4: paid active subscription + independent admin suspension shows admin suspension with reason everywhere (never green active)', () => {
    const gym = baseGym({
      status: 'suspended',
      suspensionSource: 'admin',
      suspensionReason: 'مخالفة شروط الاستخدام',
    });
    const unified = resolveUnifiedGymPlatformStatus({
      gym,
      platformSub: baseSub({ endDate: '2027-12-21' }),
      platformPayments: [basePay({ status: 'approved' })],
      todayKey: TODAY,
    });
    assert.equal(unified.bannerKind, 'suspended_admin');
    assert.equal(unified.gymTabNoticeKind, 'suspended_admin');
    assert.equal(unified.overviewSubCardStatus, 'active_but_admin_suspended');
    assert.equal(unified.suspensionSource, 'admin');
    assert.equal(unified.suspensionReason, 'مخالفة شروط الاستخدام');
    assert.equal(unified.hasActivePaidSubscription, true);
    assert.equal(unified.hasPaidSuspendedMismatch, true);
    assert.equal(unified.showSeparateOverviewGymNotice, false);

    // Non-empty reason alone without explicit source must also be treated as admin hold
    assert.equal(
      getEffectiveGymSuspensionSource(
        baseGym({ status: 'suspended', suspensionReason: 'حظر إداري' })
      ),
      'admin'
    );
  });

  it('Scenario 4b: suspended gym with paid active subscription NEVER produces expired/unpaid red gymTabNoticeKind', () => {
    const legacyUnified = resolveUnifiedGymPlatformStatus({
      gym: baseGym({ status: 'suspended' }),
      platformSub: baseSub({ endDate: '2027-12-21' }),
      platformPayments: [basePay({ status: 'approved' })],
      todayKey: TODAY,
    });
    assert.equal(legacyUnified.bannerKind, 'suspended_legacy_paid');
    assert.equal(legacyUnified.gymTabNoticeKind, 'suspended_legacy_paid');
    assert.equal(legacyUnified.overviewSubCardStatus, 'active_but_legacy_suspended');
    assert.equal(legacyUnified.suspensionSource, 'unspecified');
    assert.equal(legacyUnified.hasActivePaidSubscription, true);
    assert.equal(legacyUnified.hasPaidSuspendedMismatch, true);
    assert.equal(legacyUnified.showSeparateOverviewGymNotice, false);

    // Critical regression guard for the exact reported bug:
    // suspensionSource='subscription' + paid active subscription (2027-12-21) must NOT emit 'suspended_subscription_unpaid'
    const subSuspendedButPaid = resolveUnifiedGymPlatformStatus({
      gym: baseGym({ status: 'suspended', suspensionSource: 'subscription' }),
      platformSub: baseSub({ endDate: '2027-12-21' }),
      platformPayments: [basePay({ status: 'approved' })],
      todayKey: TODAY,
    });
    assert.equal(subSuspendedButPaid.bannerKind, 'suspended_legacy_paid');
    assert.equal(subSuspendedButPaid.gymTabNoticeKind, 'suspended_subscription_paid');
    assert.notEqual(subSuspendedButPaid.gymTabNoticeKind, 'suspended_subscription_unpaid');
    assert.equal(subSuspendedButPaid.overviewSubCardStatus, 'active_but_legacy_suspended');
    assert.equal(subSuspendedButPaid.hasPaidSuspendedMismatch, true);
    assert.equal(subSuspendedButPaid.showSeparateOverviewGymNotice, false);
  });

  it('Scenario 5: payment approval auto-reactivates ONLY subscription-suspended gyms and never lifts admin/pending/rejected/legacy holds', () => {
    assert.equal(
      shouldAutoReactivateGymOnSubscriptionApproval(
        baseGym({ status: 'suspended', suspensionSource: 'subscription' })
      ),
      true
    );
    assert.equal(
      shouldAutoReactivateGymOnSubscriptionApproval(
        baseGym({ status: 'suspended', suspensionSource: 'admin', suspensionReason: 'policy' })
      ),
      false
    );
    assert.equal(
      shouldAutoReactivateGymOnSubscriptionApproval(
        baseGym({ status: 'suspended', suspensionReason: 'legacy reason' })
      ),
      false
    );
    assert.equal(
      shouldAutoReactivateGymOnSubscriptionApproval(baseGym({ status: 'suspended' })),
      false
    );
    assert.equal(
      shouldAutoReactivateGymOnSubscriptionApproval(baseGym({ status: 'pending' })),
      false
    );
    assert.equal(
      shouldAutoReactivateGymOnSubscriptionApproval(baseGym({ status: 'rejected' })),
      false
    );
    assert.equal(
      shouldAutoReactivateGymOnSubscriptionApproval(baseGym({ status: 'active' })),
      false
    );
  });

  it('enforces real-time sync, unified display switch, review panel, and strict super_admin security across codebase', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    const service = fs.readFileSync(path.resolve('src/core/services/gymService.ts'), 'utf8');
    const owner = fs.readFileSync(path.resolve('src/features/dashboards/OwnerDashboard.tsx'), 'utf8');
    const admin = fs.readFileSync(path.resolve('src/features/dashboards/AdminDashboard.tsx'), 'utf8');

    // Rules: gym_owner cannot alter status, suspensionSource, or suspensionReason
    assert.equal(rules.includes("(!('suspensionSource' in data) || data.suspensionSource in ['admin', 'subscription'])"), true);
    assert.equal(rules.includes("isOptionalString(data, 'suspensionReason', 300)"), true);
    assert.equal(
      rules.includes("isSuperAdmin() && incoming().diff(existing()).affectedKeys().hasOnly(['status', 'suspensionSource', 'suspensionReason', 'updatedAt'])"),
      true
    );
    assert.equal(
      rules.includes("incoming().diff(existing()).affectedKeys().hasOnly(['name', 'city', 'address', 'phone', 'description', 'imageUrl', 'updatedAt'])"),
      true
    );

    // Service: live onSnapshot listeners + auto-reactivation + legacy review flag
    assert.equal(service.includes('export function subscribeToGymById'), true);
    assert.equal(service.includes('export function subscribeToPlatformSubscription'), true);
    assert.equal(service.includes('export function subscribeToOwnerPlatformPayments'), true);
    assert.equal(service.includes('export function subscribeToUserNotifications'), true);
    assert.equal(service.includes('shouldAutoReactivateGymOnSubscriptionApproval'), true);
    assert.equal(service.includes("'gym.reactivated_by_subscription'"), true);
    assert.equal(service.includes('suspensionSource: deleteField()'), true);
    assert.equal(service.includes('suspensionReason: deleteField()'), true);
    assert.equal(service.includes('remainsAdminSuspended'), true);
    assert.equal(service.includes('needsLegacyReview'), true);

    // Owner dashboard: pure switch on unifiedStatus.gymTabNoticeKind + live sync + review panel
    assert.equal(owner.includes('switch (unifiedStatus.gymTabNoticeKind)'), true);
    assert.equal(owner.includes('subscribeToGymById'), true);
    assert.equal(owner.includes('subscribeToPlatformSubscription'), true);
    assert.equal(owner.includes('subscribeToOwnerPlatformPayments'), true);
    assert.equal(owner.includes('subscribeToUserNotifications'), true);
    assert.equal(owner.includes('id="gym-status-review-section"'), true);
    assert.equal(owner.includes('platformSubLoadError'), true);
    assert.equal(owner.includes('setGymStatusByAdmin'), false);

    // Admin dashboard: mismatch badge + one-click reactivation & confirm admin hold controls
    assert.equal(admin.includes('t.adminDashboard.badgePaidMismatch'), true);
    assert.equal(admin.includes('t.adminDashboard.badgeAdminSuspended'), true);
    assert.equal(admin.includes('t.adminDashboard.badgeSubSuspended'), true);
    assert.equal(admin.includes('t.adminDashboard.suspendModalTitle'), true);
    assert.equal(admin.includes('t.adminDashboard.paymentApprovedReactivated'), true);
    assert.equal(admin.includes('t.adminDashboard.paymentApprovedAdminStillSuspended'), true);
    assert.equal(admin.includes('t.adminDashboard.paymentApprovedLegacyReview'), true);
    assert.equal(admin.includes('t.adminDashboard.reactivatePaidGymButton'), true);
    assert.equal(admin.includes('t.adminDashboard.confirmAdminHoldButton'), true);
  });
});

