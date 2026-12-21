import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { GymPaymentRecord } from '../../types/auth.ts';
import {
  buildGymPaymentMethodsList,
  canOwnerApprovePayment,
  filterOwnerPaymentQueue,
  getEnabledMethodIds,
  getPaymentReceiptSrc,
  normalizeGymPaymentConfig,
  requiresReceiptImageForMethod,
  requiresReceiptVerificationBeforeApproval,
  validateGymPaymentConfigDraft,
} from './gymPaymentConfig.ts';

function makeGymPayment(overrides: Partial<GymPaymentRecord>): GymPaymentRecord {
  return {
    id: overrides.id ?? 'p_1',
    gymId: overrides.gymId ?? 'gym_a',
    memberId: overrides.memberId ?? 'mem_1',
    memberName: overrides.memberName ?? 'Ali',
    planName: overrides.planName ?? 'شهري',
    cycle: overrides.cycle ?? 'monthly',
    amount: overrides.amount ?? 50000,
    currency: overrides.currency ?? 'IQD',
    method: overrides.method ?? 'qr',
    status: overrides.status ?? 'pending',
    submittedByUid: overrides.submittedByUid ?? 'mem_1',
    ...overrides,
  };
}

describe('per-gym payment methods visibility & isolation', () => {
  it('shows QR to members when enabled and hides it when disabled', () => {
    const enabled = normalizeGymPaymentConfig('gym_a', {
      qrEnabled: true,
      qrImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
      qiCardEnabled: false,
      cashEnabled: false,
    });
    assert.deepEqual(getEnabledMethodIds(enabled), ['qr']);
    assert.equal(buildGymPaymentMethodsList(enabled).length, 1);
    assert.equal(buildGymPaymentMethodsList(enabled)[0].id, 'qr');

    const disabled = normalizeGymPaymentConfig('gym_a', {
      qrEnabled: false,
      qrImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
      qiCardEnabled: true,
      qiCardNumber: '5100-1111',
      cashEnabled: true,
    });
    assert.deepEqual(getEnabledMethodIds(disabled), ['qi_card', 'cash_in_gym']);
    assert.equal(buildGymPaymentMethodsList(disabled).some((m) => m.id === 'qr'), false);
  });

  it('defaults cash enabled and electronic methods disabled when no config doc exists yet', () => {
    const fallback = normalizeGymPaymentConfig('gym_new', null);
    assert.equal(fallback.qrEnabled, false);
    assert.equal(fallback.qiCardEnabled, false);
    assert.equal(fallback.cashEnabled, true);
    assert.equal(fallback.qiCardRequireReceipt, true);
    assert.deepEqual(getEnabledMethodIds(fallback), ['cash_in_gym']);
  });

  it('blocks unsafe QR URL schemes inside gym payment config normalization and draft validation', () => {
    const sanitized = normalizeGymPaymentConfig('gym_a', {
      qrEnabled: true,
      qrImageUrl: 'javascript:alert(1)',
    });
    assert.equal(sanitized.qrImageUrl, '');

    assert.equal(
      validateGymPaymentConfigDraft({
        qrEnabled: true,
        qrImageUrl: 'javascript:alert(1)',
        qrInstructions: '',
        qiCardEnabled: false,
        qiCardBeneficiary: '',
        qiCardNumber: '',
        qiCardInstructions: '',
        qiCardRequireReceipt: true,
        cashEnabled: true,
        cashInstructions: '',
      }),
      'invalid_qr_image',
    );
  });

  it('enforces receipt requirement rules per method', () => {
    const cfg = normalizeGymPaymentConfig('gym_a', {
      qrEnabled: true,
      qiCardEnabled: true,
      qiCardRequireReceipt: false,
      cashEnabled: true,
    });
    assert.equal(requiresReceiptImageForMethod(cfg, 'qr'), true);
    assert.equal(requiresReceiptImageForMethod(cfg, 'qi_card'), false);
    assert.equal(requiresReceiptImageForMethod(cfg, 'cash_in_gym'), false);

    const strictCfg = normalizeGymPaymentConfig('gym_a', {
      qiCardRequireReceipt: true,
    });
    assert.equal(requiresReceiptImageForMethod(strictCfg, 'qi_card'), true);
  });
});

describe('owner review queue & approval verification guards', () => {
  it('requires receipt verification before approving electronic payments, but not cash', () => {
    const qrPayment = makeGymPayment({ method: 'qr', status: 'pending', receiptImageDataUrl: 'data:image/webp;base64,AAAA' });
    assert.equal(requiresReceiptVerificationBeforeApproval(qrPayment), true);
    assert.deepEqual(canOwnerApprovePayment(qrPayment, false), {
      allowed: false,
      reason: 'receipt_not_verified',
    });
    assert.deepEqual(canOwnerApprovePayment(qrPayment, true), { allowed: true });

    const cashPayment = makeGymPayment({ method: 'cash_in_gym', status: 'pending' });
    assert.equal(requiresReceiptVerificationBeforeApproval(cashPayment), false);
    assert.deepEqual(canOwnerApprovePayment(cashPayment, false), { allowed: true });

    const alreadyApproved = makeGymPayment({ method: 'cash_in_gym', status: 'approved' });
    assert.deepEqual(canOwnerApprovePayment(alreadyApproved, true), {
      allowed: false,
      reason: 'not_pending',
    });
  });

  it('filters owner queue accurately across all views', () => {
    const items = [
      makeGymPayment({ id: 'p_qr_pending', method: 'qr', status: 'pending' }),
      makeGymPayment({ id: 'p_qi_approved', method: 'qi_card', status: 'approved' }),
      makeGymPayment({ id: 'p_cash_pending', method: 'cash_in_gym', status: 'pending' }),
      makeGymPayment({ id: 'p_cash_rejected', method: 'cash_in_gym', status: 'rejected' }),
    ];
    assert.deepEqual(filterOwnerPaymentQueue(items, 'all').map((p) => p.id), [
      'p_qr_pending',
      'p_qi_approved',
      'p_cash_pending',
      'p_cash_rejected',
    ]);
    assert.deepEqual(filterOwnerPaymentQueue(items, 'pending').map((p) => p.id), [
      'p_qr_pending',
      'p_cash_pending',
    ]);
    assert.deepEqual(filterOwnerPaymentQueue(items, 'electronic').map((p) => p.id), [
      'p_qr_pending',
      'p_qi_approved',
    ]);
    assert.deepEqual(filterOwnerPaymentQueue(items, 'cash').map((p) => p.id), [
      'p_cash_pending',
      'p_cash_rejected',
    ]);
    assert.deepEqual(filterOwnerPaymentQueue(items, 'approved').map((p) => p.id), ['p_qi_approved']);
    assert.deepEqual(filterOwnerPaymentQueue(items, 'rejected').map((p) => p.id), ['p_cash_rejected']);
  });

  it('returns only safe receipt image sources', () => {
    assert.equal(getPaymentReceiptSrc({ receiptImageDataUrl: 'data:image/jpeg;base64,AAAA' }), 'data:image/jpeg;base64,AAAA');
    assert.equal(getPaymentReceiptSrc({ receiptImageDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }), null);
    assert.equal(getPaymentReceiptSrc({ receiptUrl: 'https://example.com/r.png' }), 'https://example.com/r.png');
    assert.equal(getPaymentReceiptSrc({ receiptUrl: 'javascript:alert(1)' }), null);
  });
});

describe('Firestore rules security invariants for gym payments & conversations', () => {
  it('blocks members from reading platformConfig, writing gym settings, confirming own payments, or reading other conversations', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');

    // platformConfig restricted strictly to super_admin or gym_owner
    assert.match(rules, /match \/platformConfig\/\{configId\}[\s\S]*?isSuperAdmin\(\)\s*\|\|\s*getCallerRole\(\) == 'gym_owner'/);

    // per-gym payment settings writable strictly by owner or super_admin; readable only by owner/admin/that gym's member
    assert.match(rules, /match \/settings\/\{settingId\}/);
    assert.match(rules, /isValidGymPaymentConfig\(incoming\(\), gymId, settingId\)/);
    assert.match(rules, /isActiveOrPendingGymMemberDoc\(gymId\)/);

    // member cannot set receiptVerified on create
    assert.match(rules, /!\('receiptVerified' in incoming\(\)\)/);

    // conversations strictly scoped to self-member or owner/admin; messages append-only
    assert.match(rules, /match \/conversations\/\{memberUid\}/);
    assert.match(rules, /request\.auth\.uid == memberUid && isGymMemberDoc\(gymId\)/);
    assert.match(rules, /match \/messages\/\{messageId\}[\s\S]*?allow update, delete: if false;/);

    // member notifications for payment_requested & payment_message must target their own gym's owner
    assert.match(rules, /incoming\(\)\.type in \['payment_requested', 'payment_message'\]/);
    assert.match(rules, /get\(\/databases\/\$\(database\)\/documents\/gyms\/\$\(incoming\(\)\.gymId\)\)\.data\.ownerId/);
  });

  it('keeps MemberDashboard free of electronic payment UIs and payment config calls', () => {
    const memberDash = fs.readFileSync(path.resolve('src/features/dashboards/MemberDashboard.tsx'), 'utf8');
    assert.equal(memberDash.includes('getGymPaymentConfig'), false);
    assert.equal(memberDash.includes('getPlatformPaymentConfig'), false);
    assert.equal(memberDash.includes('submitGymPayment'), false);
    assert.equal(memberDash.includes('PaymentMethodsShowcase'), false);
  });
});
