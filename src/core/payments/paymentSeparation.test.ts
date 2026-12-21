import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { PlatformPaymentRecord, PlatformSubscriptionRecord } from '../../types/auth.ts';
import {
  getOwnerPaymentSectionTitle,
  getPlatformPaymentReceiptSrc,
  resolvePlatformSubscriptionDisplayState,
} from './paymentSeparation.ts';

const baseSub = (
  overrides: Partial<PlatformSubscriptionRecord> = {}
): PlatformSubscriptionRecord => ({
  gymId: 'gym_1',
  gymName: 'VIGORA Gym',
  ownerId: 'owner_1',
  planCycle: 'yearly',
  amount: 250000,
  currency: 'IQD',
  startDate: '2026-12-01',
  endDate: '2027-12-01',
  status: 'active',
  ...overrides,
});

const basePay = (
  overrides: Partial<PlatformPaymentRecord> = {}
): PlatformPaymentRecord => ({
  id: 'ppay_1',
  gymId: 'gym_1',
  gymName: 'VIGORA Gym',
  ownerId: 'owner_1',
  planCycle: 'monthly',
  amount: 25000,
  currency: 'IQD',
  method: 'qi_card',
  status: 'pending',
  ...overrides,
});

describe('platform subscription vs gym member payment separation helpers', () => {
  it('resolves all four required Arabic status labels clearly', () => {
    const active = resolvePlatformSubscriptionDisplayState({
      platformSub: baseSub(),
      platformPayments: [],
      todayKey: '2026-12-21',
    });
    assert.equal(active.key, 'active');
    assert.equal(active.labelAr, 'نشط');
    assert.equal(active.hasPendingRenewal, false);
    assert.equal(active.amountIqd, 250000);

    const activeWithRenewal = resolvePlatformSubscriptionDisplayState({
      platformSub: baseSub(),
      platformPayments: [basePay({ status: 'pending', planCycle: 'yearly', amount: 250000 })],
      todayKey: '2026-12-21',
    });
    assert.equal(activeWithRenewal.key, 'active');
    assert.equal(activeWithRenewal.hasPendingRenewal, true);

    const underReview = resolvePlatformSubscriptionDisplayState({
      platformSub: null,
      platformPayments: [basePay({ status: 'pending', planCycle: 'monthly', amount: 25000 })],
      todayKey: '2026-12-21',
    });
    assert.equal(underReview.key, 'under_review');
    assert.equal(underReview.labelAr, 'قيد المراجعة');
    assert.equal(underReview.amountIqd, 25000);

    const expired = resolvePlatformSubscriptionDisplayState({
      platformSub: baseSub({ startDate: '2025-12-01', endDate: '2026-12-01' }),
      platformPayments: [],
      todayKey: '2026-12-21',
    });
    assert.equal(expired.key, 'expired');
    assert.equal(expired.labelAr, 'منتهي');

    const awaiting = resolvePlatformSubscriptionDisplayState({
      platformSub: null,
      platformPayments: [],
      todayKey: '2026-12-21',
      selectedCycle: 'yearly',
    });
    assert.equal(awaiting.key, 'awaiting_payment');
    assert.equal(awaiting.labelAr, 'بانتظار الدفع');
    assert.equal(awaiting.amountIqd, 250000);
  });

  it('validates platform receipt image sources safely', () => {
    assert.equal(
      getPlatformPaymentReceiptSrc({ receiptImageDataUrl: 'data:image/webp;base64,AAAA' }),
      'data:image/webp;base64,AAAA'
    );
    assert.equal(
      getPlatformPaymentReceiptSrc({ receiptImageDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }),
      null
    );
    assert.equal(
      getPlatformPaymentReceiptSrc({ receiptUrl: 'https://example.com/receipt.png' }),
      'https://example.com/receipt.png'
    );
    assert.equal(
      getPlatformPaymentReceiptSrc({ receiptUrl: 'javascript:alert(1)' }),
      null
    );
  });

  it('uses the exact required section names in Arabic', () => {
    assert.equal(getOwnerPaymentSectionTitle('platform', 'ar'), 'اشتراكي في منصة VIGORA');
    assert.equal(getOwnerPaymentSectionTitle('members', 'ar'), 'مدفوعات أعضاء الصالة');
  });
});

describe('database & UI separation invariants between platform and gym member payments', () => {
  it('enforces strict Firestore rules separation between platform and gym collections', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');

    // Platform payment config writable strictly by super_admin
    assert.match(rules, /match \/platformConfig\/\{configId\}[\s\S]*?allow create, update: if isSuperAdmin\(\)/);

    // Platform subscriptions writable strictly by super_admin
    assert.match(rules, /match \/platformSubscriptions\/\{gymId\}[\s\S]*?allow create, update: if isSuperAdmin\(\)/);

    // Platform payments accept safe receiptImageDataUrl, lock status pending on create, approve/reject strictly by super_admin
    assert.match(rules, /isOptionalSafeImageDataUrl\(data, 'receiptImageDataUrl', 245000\)/);
    assert.match(rules, /match \/platformPayments\/\{paymentId\}[\s\S]*?incoming\(\)\.status == 'pending'/);
    assert.match(rules, /match \/platformPayments\/\{paymentId\}[\s\S]*?allow update: if isSuperAdmin\(\)/);

    // Gym member payment config and payments stay isolated under /gyms/{gymId}/
    assert.match(rules, /match \/settings\/\{settingId\}/);
    assert.match(rules, /match \/payments\/\{paymentId\}/);
  });

  it('keeps GymPaymentConfigPanel completely decoupled from platformConfig', () => {
    const panel = fs.readFileSync(
      path.resolve('src/components/payments/GymPaymentConfigPanel.tsx'),
      'utf8'
    );
    assert.equal(panel.includes('platformConfig'), false);
    assert.equal(panel.includes('savePlatformPaymentConfig'), false);
    assert.equal(panel.includes('getPlatformPaymentConfig'), false);
  });

  it('keeps OwnerPlatformSubscriptionPanel strictly read-only for platform payment methods', () => {
    const ownerDash = fs.readFileSync(
      path.resolve('src/features/dashboards/OwnerDashboard.tsx'),
      'utf8'
    );
    const platformPanel = fs.readFileSync(
      path.resolve('src/components/payments/OwnerPlatformSubscriptionPanel.tsx'),
      'utf8'
    );
    assert.equal(ownerDash.includes('savePlatformPaymentConfig'), false);
    assert.equal(ownerDash.includes('id="platform-subscription-section"'), true);
    assert.equal(ownerDash.includes("getOwnerPaymentSectionTitle('platform'"), true);
    assert.equal(ownerDash.includes("getOwnerPaymentSectionTitle('members'"), true);
    assert.equal(platformPanel.includes('readOnly'), true);
    assert.equal(platformPanel.includes('اشتراكي في منصة VIGORA'), true);
    assert.equal(platformPanel.includes('savePlatformPaymentConfig'), false);
  });
});
