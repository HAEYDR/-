import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { GymPaymentRecord } from '../../types/auth.ts';
import {
  CASH_IN_GYM_METHOD_ID,
  filterPendingCashRequests,
  formatPaymentChannelLabel,
  getGymPaymentMethodDisplayLabel,
  getGymPaymentStatusLabel,
  isCashInGymMethod,
  isCashPaymentMethod,
  requiresTransferReference,
} from './cashPayments.ts';
import { computeFinancialReport } from './managementHelpers.ts';

function makePayment(overrides: Partial<GymPaymentRecord>): GymPaymentRecord {
  return {
    id: overrides.id ?? 'pay_1',
    gymId: overrides.gymId ?? 'gym_1',
    memberId: overrides.memberId ?? 'mem_1',
    memberName: overrides.memberName ?? 'Ali Hassan',
    planName: overrides.planName ?? 'شهري',
    cycle: overrides.cycle ?? 'monthly',
    amount: overrides.amount ?? 50000,
    currency: overrides.currency ?? 'IQD',
    method: overrides.method ?? CASH_IN_GYM_METHOD_ID,
    status: overrides.status ?? 'pending',
    submittedByUid: overrides.submittedByUid ?? 'mem_1',
    createdAt: overrides.createdAt ?? '2026-12-21T10:00:00.000Z',
    ...overrides,
  };
}

describe('cash-in-gym payment helpers', () => {
  it('classifies cash vs electronic transfer methods accurately', () => {
    assert.equal(isCashInGymMethod('cash_in_gym'), true);
    assert.equal(isCashInGymMethod('cash'), false);
    assert.equal(isCashPaymentMethod('cash_in_gym'), true);
    assert.equal(isCashPaymentMethod('cash'), true);
    assert.equal(isCashPaymentMethod('qi_card'), false);
    assert.equal(isCashPaymentMethod('zain_cash'), false);
    assert.equal(isCashPaymentMethod('qr'), false);
    assert.equal(requiresTransferReference('cash_in_gym'), false);
    assert.equal(requiresTransferReference('qi_card'), true);
  });

  it('returns clear Arabic and English labels for cash payments and pending status', () => {
    assert.equal(
      getGymPaymentMethodDisplayLabel({ method: 'cash_in_gym' }, 'ar'),
      'نقداً داخل الصالة',
    );
    assert.equal(
      getGymPaymentMethodDisplayLabel({ method: 'cash_in_gym' }, 'en'),
      'Cash at gym',
    );
    assert.equal(
      getGymPaymentStatusLabel('pending', 'cash_in_gym', 'ar'),
      'بانتظار الدفع في الصالة',
    );
    assert.equal(
      getGymPaymentStatusLabel('approved', 'cash_in_gym', 'ar'),
      'مدفوع',
    );
    assert.equal(
      getGymPaymentStatusLabel('pending', 'qi_card', 'ar'),
      'بانتظار المراجعة',
    );
    assert.equal(formatPaymentChannelLabel('cash_in_gym', 'ar'), 'دفع نقدي');
    assert.equal(formatPaymentChannelLabel('qi_card', 'ar'), 'تحويل إلكتروني');
  });

  it('filters strictly pending cash requests and excludes approved/rejected or electronic payments', () => {
    const payments = [
      makePayment({ id: 'p1', method: 'cash_in_gym', status: 'pending' }),
      makePayment({ id: 'p2', method: 'cash', status: 'pending' }),
      makePayment({ id: 'p3', method: 'cash_in_gym', status: 'approved' }),
      makePayment({ id: 'p4', method: 'cash_in_gym', status: 'rejected' }),
      makePayment({ id: 'p5', method: 'qi_card', status: 'pending' }),
    ];
    assert.deepEqual(
      filterPendingCashRequests(payments).map((p) => p.id),
      ['p1', 'p2'],
    );
  });

  it('splits approved revenue into cash vs electronic per currency and excludes pending/rejected', () => {
    const payments = [
      makePayment({
        id: 'p_cash_today',
        method: 'cash_in_gym',
        status: 'approved',
        amount: 50000,
        currency: 'IQD',
        reviewedAt: '2026-12-21T12:00:00.000Z',
      }),
      makePayment({
        id: 'p_elec_month',
        method: 'qi_card',
        status: 'approved',
        amount: 75000,
        currency: 'IQD',
        reviewedAt: '2026-12-10T12:00:00.000Z',
      }),
      makePayment({
        id: 'p_cash_usd_prev',
        method: 'cash',
        status: 'approved',
        amount: 40,
        currency: 'USD',
        reviewedAt: '2026-11-15T12:00:00.000Z',
      }),
      makePayment({
        id: 'p_pending_cash',
        method: 'cash_in_gym',
        status: 'pending',
        amount: 999999,
        currency: 'IQD',
      }),
      makePayment({
        id: 'p_rejected_cash',
        method: 'cash_in_gym',
        status: 'rejected',
        amount: 555555,
        currency: 'IQD',
      }),
    ];

    const report = computeFinancialReport(payments, [], '2026-12-21');
    assert.equal(report.today.revenueIQD, 50000);
    assert.equal(report.today.cashRevenueIQD, 50000);
    assert.equal(report.today.electronicRevenueIQD, 0);

    assert.equal(report.month.revenueIQD, 125000);
    assert.equal(report.month.cashRevenueIQD, 50000);
    assert.equal(report.month.electronicRevenueIQD, 75000);

    assert.equal(report.total.revenueUSD, 40);
    assert.equal(report.total.cashRevenueUSD, 40);
    assert.equal(report.total.electronicRevenueUSD, 0);
    assert.equal(report.pendingCount, 1);
    assert.equal(report.rejectedCount, 1);
    assert.equal(report.approvedCount, 3);
  });

  it('verifies Firestore rules allow cash_in_gym pending creates, block member approval, and allow reviewedByName', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    assert.match(rules, /incoming\(\)\.method == 'cash_in_gym'/);
    assert.match(rules, /'reviewedByName'/);
    assert.match(rules, /isOptionalString\(data, 'reviewedByName', 80\)/);
    assert.match(rules, /!\('reviewedByUid' in incoming\(\)\)/);
    assert.match(rules, /!\('reviewedByName' in incoming\(\)\)/);
    assert.match(rules, /existing\(\)\.status == 'pending'/);
  });
});
