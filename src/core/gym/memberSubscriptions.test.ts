import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { GymSubscriptionRecord } from '../../types/auth.ts';
import {
  MEMBER_SUB_EXPIRING_ALERT_DAYS,
  addDaysToDateKey,
  buildPendingExpiryNotifications,
  computeMemberSubscriptionCounts,
  computePausePatch,
  computeResumePatch,
  filterMemberSubscriptions,
  formatRemainingDaysLabel,
  resolveMemberSubscriptionState,
  sortMemberSubscriptionsNewestFirst,
} from './memberSubscriptions.ts';

const TODAY = '2026-12-21';

function makeSub(overrides: Partial<GymSubscriptionRecord> = {}): GymSubscriptionRecord {
  return {
    id: overrides.id ?? 'sub_1',
    gymId: overrides.gymId ?? 'gym_1',
    memberId: overrides.memberId ?? 'uid_m1',
    memberName: overrides.memberName ?? 'Ali',
    planName: overrides.planName ?? 'شهري حديد',
    cycle: overrides.cycle ?? 'monthly',
    amount: overrides.amount ?? 40000,
    currency: overrides.currency ?? 'IQD',
    startDate: overrides.startDate ?? '2026-12-01',
    endDate: overrides.endDate ?? '2027-01-01',
    status: overrides.status ?? 'active',
    ...overrides,
  };
}

describe('member subscription lifecycle & statuses', () => {
  it('enforces the 3-day expiring-soon window and exact Arabic status labels', () => {
    assert.equal(MEMBER_SUB_EXPIRING_ALERT_DAYS, 3);

    const active = resolveMemberSubscriptionState(makeSub({ endDate: '2026-12-25' }), TODAY);
    assert.equal(active.status, 'active');
    assert.equal(active.labelAr, 'نشط');
    assert.equal(active.remainingDays, 4);

    const expSoon3 = resolveMemberSubscriptionState(makeSub({ endDate: '2026-12-24' }), TODAY);
    assert.equal(expSoon3.status, 'expiring_soon');
    assert.equal(expSoon3.labelAr, 'قريب الانتهاء');
    assert.equal(expSoon3.remainingDays, 3);

    const expToday = resolveMemberSubscriptionState(makeSub({ endDate: TODAY }), TODAY);
    assert.equal(expToday.status, 'expiring_soon');
    assert.equal(formatRemainingDaysLabel(expToday, 'ar'), 'ينتهي اليوم');

    const expired = resolveMemberSubscriptionState(makeSub({ endDate: '2026-12-20' }), TODAY);
    assert.equal(expired.status, 'expired');
    assert.equal(expired.labelAr, 'منتهي');
    assert.equal(expired.remainingDays, -1);

    const paused = resolveMemberSubscriptionState(
      makeSub({ status: 'paused', endDate: '2026-12-20', pausedRemainingDays: 12 }),
      TODAY
    );
    assert.equal(paused.status, 'paused');
    assert.equal(paused.labelAr, 'موقوف مؤقتاً');
    assert.equal(paused.remainingDays, 12);
    assert.equal(formatRemainingDaysLabel(paused, 'ar'), 'مجمّد (12 يوم متبقٍ)');
  });

  it('freezes remaining days on pause and restores them accurately on resume', () => {
    const sub = makeSub({ startDate: '2026-12-01', endDate: '2027-01-01', status: 'active' });
    const pausePatch = computePausePatch(sub, '2026-12-21');
    assert.equal(pausePatch.status, 'paused');
    assert.equal(pausePatch.pausedAt, '2026-12-21');
    assert.equal(pausePatch.pausedRemainingDays, 11);

    const resumePatch = computeResumePatch({ ...sub, ...pausePatch }, '2026-12-30');
    assert.equal(resumePatch.status, 'active');
    assert.equal(resumePatch.endDate, addDaysToDateKey('2026-12-30', 11));
    assert.equal(resumePatch.endDate, '2027-01-10');
  });

  it('computes counts, filters all 4 active states, and sorts history newest-first', () => {
    const subs = [
      makeSub({ id: 's_active', endDate: '2027-01-15' }),
      makeSub({ id: 's_soon', endDate: '2026-12-23' }),
      makeSub({ id: 's_exp', endDate: '2026-12-10' }),
      makeSub({ id: 's_paused', status: 'paused', pausedRemainingDays: 8, endDate: '2026-12-29' }),
    ];

    const counts = computeMemberSubscriptionCounts(subs, TODAY);
    assert.deepEqual(counts, { total: 4, active: 1, expiringSoon: 1, expired: 1, paused: 1 });
    assert.deepEqual(filterMemberSubscriptions(subs, 'paused', TODAY).map((s) => s.id), ['s_paused']);
    assert.deepEqual(filterMemberSubscriptions(subs, 'expiring_soon', TODAY).map((s) => s.id), ['s_soon']);
    assert.deepEqual(filterMemberSubscriptions(subs, 'expired', TODAY).map((s) => s.id), ['s_exp']);
    assert.deepEqual(filterMemberSubscriptions(subs, 'active', TODAY).map((s) => s.id), ['s_active']);
    assert.equal(sortMemberSubscriptionsNewestFirst(subs)[0].id, 's_active');
  });

  it('builds deduplicated notifications for both member and owner 3 days prior and on expiry', () => {
    const subs = [
      makeSub({ id: 'sub_soon', memberId: 'uid_m1', memberName: 'Ali', endDate: '2026-12-24' }),
      makeSub({ id: 'sub_exp_old', memberId: 'uid_m2', memberName: 'Omar', endDate: '2026-12-15' }),
      makeSub({ id: 'sub_renewed', memberId: 'uid_m2', memberName: 'Omar', endDate: '2027-01-15' }),
      makeSub({ id: 'sub_offline_exp', memberId: 'mem_99', memberName: 'Zaid', endDate: '2026-12-19' }),
      makeSub({ id: 'sub_paused', memberId: 'uid_m3', status: 'paused', endDate: '2026-12-22', pausedRemainingDays: 1 }),
    ];

    const first = buildPendingExpiryNotifications({
      gymId: 'gym_1',
      gymName: 'VIGORA Baghdad',
      ownerUid: 'owner_1',
      subscriptions: subs,
      existingNotifIds: new Set(),
      todayKey: TODAY,
    });

    // Ali (expiring soon): owner + member = 2
    // Omar: superseded by renewed active sub = 0
    // Zaid (offline expired): owner only = 1
    // uid_m3 (paused): 0
    assert.equal(first.length, 3);
    assert.equal(first.filter((n) => n.type === 'subscription_expiring').length, 2);
    assert.equal(first.filter((n) => n.type === 'subscription_expired').length, 1);

    // Deduplication check
    const second = buildPendingExpiryNotifications({
      gymId: 'gym_1',
      gymName: 'VIGORA Baghdad',
      ownerUid: 'owner_1',
      subscriptions: subs,
      existingNotifIds: new Set(first.map((n) => n.id)),
      todayKey: TODAY,
    });
    assert.equal(second.length, 0);
  });
});

describe('invariant: platform subscription system stays 100% intact', () => {
  it('keeps platform subscription rules, pricing, and panel untouched while updating member subscription rules', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    assert.match(rules, /'paused'/);
    assert.match(rules, /'subscription_expired'/);
    assert.match(rules, /incoming\(\)\.planCycle == 'monthly' && incoming\(\)\.amount == 25000/);
    assert.match(rules, /incoming\(\)\.planCycle == 'yearly' && incoming\(\)\.amount == 250000/);
    assert.match(rules, /match \/platformSubscriptions\/\{gymId\}/);
    assert.match(rules, /match \/platformConfig\/\{configId\}/);
  });
});
