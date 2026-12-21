import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_UPLOAD_IMAGE_BYTES,
  PAYMENT_METHOD_ID_PATTERN,
  buildLegacyFieldsFromMethods,
  canTransitionPaymentStatus,
  createEmptyCustomMethod,
  getExtensionFromMime,
  getMethodDisplayName,
  getPrimaryMethod,
  getVisibleMethodsForUsers,
  isSafeHttpOrHttpsUrl,
  moveMethodOrder,
  normalizePlatformPaymentConfig,
  RECEIPT_REFERENCE_MAX_LENGTH,
  sanitizeMethodId,
  setPrimaryMethod,
  validateImageFile,
  validateReceiptReference,
} from './config.ts';

describe('payment config normalization & safe migration', () => {
  it('migrates empty legacy config with Qi Card as primary and no fake numbers or beneficiaries', () => {
    const methods = normalizePlatformPaymentConfig(null);
    assert.equal(methods.length, 4);
    assert.equal(methods[0].id, 'qi_card');
    assert.equal(methods[0].isPrimary, true);
    assert.equal(methods[0].enabled, true);
    assert.equal(methods[0].visible, true);
    for (const m of methods) {
      assert.equal(m.beneficiaryName, '');
      assert.equal(m.accountNumber, '');
      assert.equal(m.qrImageUrl, '');
    }
    const zc = methods.find((m) => m.id === 'zain_cash');
    assert.ok(zc);
    assert.equal(zc.enabled, false);
    assert.equal(zc.visible, false);
  });

  it('preserves legacy Qi Card, Zain Cash, QR, and cash fields verbatim', () => {
    const methods = normalizePlatformPaymentConfig({
      id: 'payments',
      qiCardLabel: 'Qi Card Official',
      qiCardNumber: '5100-0000-0000-1234',
      zainCashLabel: 'Zain Cash Wallet',
      zainCashNumber: '07801234567',
      qrLabel: 'Main QR',
      qrValue: 'https://example.com/qr.png',
      cashInstructions: 'Pay at front desk',
    });

    const qi = methods.find((m) => m.id === 'qi_card');
    const zc = methods.find((m) => m.id === 'zain_cash');
    const qr = methods.find((m) => m.id === 'qr');
    const cash = methods.find((m) => m.id === 'cash');

    assert.equal(qi?.accountNumber, '5100-0000-0000-1234');
    assert.equal(qi?.beneficiaryName, '');
    assert.equal(qi?.isPrimary, true);
    assert.equal(zc?.accountNumber, '07801234567');
    assert.equal(zc?.enabled, true);
    assert.equal(zc?.visible, true);
    assert.equal(qr?.qrImageUrl, 'https://example.com/qr.png');
    assert.equal(cash?.instructions, 'Pay at front desk');
  });

  it('enforces exactly one primary method when input has zero or multiple primaries', () => {
    const zeroPrimary = normalizePlatformPaymentConfig({
      id: 'payments',
      methods: [
        { ...createEmptyCustomMethod(0), id: 'qi_card', type: 'qi_card', nameAr: 'كي', nameEn: 'Qi', isPrimary: false, enabled: true, visible: true },
        { ...createEmptyCustomMethod(1), id: 'zain_cash', type: 'zain_cash', nameAr: 'زين', nameEn: 'Zain', isPrimary: false, enabled: true, visible: true },
      ],
    });
    assert.equal(zeroPrimary.filter((m) => m.isPrimary).length, 1);
    assert.equal(zeroPrimary[0].id, 'qi_card');

    const multiPrimary = normalizePlatformPaymentConfig({
      id: 'payments',
      methods: [
        { ...createEmptyCustomMethod(0), id: 'qi_card', type: 'qi_card', nameAr: 'كي', nameEn: 'Qi', isPrimary: true, enabled: true, visible: true },
        { ...createEmptyCustomMethod(1), id: 'zain_cash', type: 'zain_cash', nameAr: 'زين', nameEn: 'Zain', isPrimary: true, enabled: true, visible: true },
      ],
    });
    assert.equal(multiPrimary.filter((m) => m.isPrimary).length, 1);
    assert.equal(multiPrimary[0].id, 'qi_card');
    assert.equal(multiPrimary[1].isPrimary, false);
  });

  it('syncs legacy fields and respects cleared QR URL', () => {
    const methods = normalizePlatformPaymentConfig({
      id: 'payments',
      qrValue: 'https://example.com/old-qr.png',
    });
    const updated = methods.map((m) => (m.id === 'qr' ? { ...m, qrImageUrl: '' } : m));
    const legacy = buildLegacyFieldsFromMethods(updated, {
      id: 'payments',
      qrValue: 'https://example.com/old-qr.png',
    });
    assert.equal(legacy.qrValue, '');
  });
});

describe('payment method visibility, ordering, and primary switching', () => {
  it('switches primary and ensures the new primary is enabled and visible', () => {
    const base = normalizePlatformPaymentConfig(null);
    const next = setPrimaryMethod(base, 'zain_cash');
    const zc = next.find((m) => m.id === 'zain_cash');
    const qi = next.find((m) => m.id === 'qi_card');
    assert.equal(zc?.isPrimary, true);
    assert.equal(zc?.enabled, true);
    assert.equal(zc?.visible, true);
    assert.equal(qi?.isPrimary, false);
  });

  it('reorders methods up and down with contiguous sortOrder values', () => {
    const base = normalizePlatformPaymentConfig(null);
    const movedUp = moveMethodOrder(base, 'zain_cash', 'up');
    assert.equal(movedUp[0].id, 'zain_cash');
    assert.equal(movedUp[0].sortOrder, 0);
    assert.equal(movedUp[1].id, 'qi_card');
    assert.equal(movedUp[1].sortOrder, 1);

    const movedDown = moveMethodOrder(movedUp, 'zain_cash', 'down');
    assert.equal(movedDown[0].id, 'qi_card');
    assert.equal(movedDown[1].id, 'zain_cash');
  });

  it('filters out disabled or hidden methods and sorts primary first for users', () => {
    const base = normalizePlatformPaymentConfig(null).map((m) => {
      if (m.id === 'zain_cash') return { ...m, enabled: true, visible: false, sortOrder: 0 };
      if (m.id === 'cash') return { ...m, enabled: true, visible: true, sortOrder: 1 };
      if (m.id === 'qi_card') return { ...m, enabled: true, visible: true, isPrimary: true, sortOrder: 2 };
      return { ...m, enabled: false, visible: true };
    });
    const visible = getVisibleMethodsForUsers(base);
    assert.deepEqual(
      visible.map((m) => m.id),
      ['qi_card', 'cash']
    );
    assert.equal(getPrimaryMethod(visible)?.id, 'qi_card');
  });

  it('generates valid custom method IDs and localized display names', () => {
    const custom = createEmptyCustomMethod(4, 'Asia Hawala!');
    assert.match(custom.id, PAYMENT_METHOD_ID_PATTERN);
    assert.match(sanitizeMethodId('FIB Bank'), PAYMENT_METHOD_ID_PATTERN);
    assert.equal(getMethodDisplayName({ id: 'fib', nameAr: 'فايبر', nameEn: 'FIB' }, 'ar'), 'فايبر');
    assert.equal(getMethodDisplayName({ id: 'fib', nameAr: 'فايبر', nameEn: 'FIB' }, 'en'), 'FIB');
  });
});

describe('image upload validation & payment transition guards', () => {
  it('validates allowed MIME types and 5 MB max size', () => {
    assert.equal(validateImageFile(null), 'file_required');
    assert.equal(validateImageFile({ type: 'image/png', size: 1024 }), null);
    assert.equal(validateImageFile({ type: 'image/jpeg', size: 2048 }), null);
    assert.equal(validateImageFile({ type: 'image/webp', size: MAX_UPLOAD_IMAGE_BYTES }), null);
    assert.equal(validateImageFile({ type: 'image/svg+xml', size: 1024 }), 'invalid_type');
    assert.equal(validateImageFile({ type: 'application/pdf', size: 1024 }), 'invalid_type');
    assert.equal(validateImageFile({ type: 'image/png', size: MAX_UPLOAD_IMAGE_BYTES + 1 }), 'file_too_large');
    assert.equal(validateImageFile({ type: 'image/png', size: 0 }), 'file_too_large');
  });

  it('blocks unsafe URL schemes and maps extensions accurately', () => {
    assert.equal(isSafeHttpOrHttpsUrl('https://firebasestorage.googleapis.com/x.png'), true);
    assert.equal(isSafeHttpOrHttpsUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpOrHttpsUrl('data:image/png;base64,abc'), false);
    assert.equal(getExtensionFromMime('image/png'), 'png');
    assert.equal(getExtensionFromMime('image/webp'), 'webp');
    assert.equal(getExtensionFromMime('image/jpeg'), 'jpg');
  });

  it('validates required receipt/transfer reference numbers cleanly', () => {
    assert.equal(validateReceiptReference(''), 'reference_required');
    assert.equal(validateReceiptReference('   '), 'reference_required');
    assert.equal(validateReceiptReference(null), 'reference_required');
    assert.equal(validateReceiptReference('1'), 'reference_too_short');
    assert.equal(validateReceiptReference('12'), null);
    assert.equal(validateReceiptReference('QC-849201'), null);
    assert.equal(validateReceiptReference('تحويل-12345'), null);
    assert.equal(validateReceiptReference('a'.repeat(RECEIPT_REFERENCE_MAX_LENGTH)), null);
    assert.equal(validateReceiptReference('a'.repeat(RECEIPT_REFERENCE_MAX_LENGTH + 1)), 'reference_too_long');
  });

  it('allows status transitions strictly from pending', () => {
    assert.equal(canTransitionPaymentStatus('pending', 'approved'), true);
    assert.equal(canTransitionPaymentStatus('pending', 'rejected'), true);
    assert.equal(canTransitionPaymentStatus('approved', 'approved'), false);
    assert.equal(canTransitionPaymentStatus('approved', 'rejected'), false);
    assert.equal(canTransitionPaymentStatus('rejected', 'approved'), false);
  });
});

describe('Firestore rules invariants & zero Firebase Storage usage', () => {
  it('enforces default deny, pending-only review updates, required reference numbers, and strict admin checks', () => {
    const firestoreRules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');

    assert.match(firestoreRules, /existing\(\)\.status == 'pending'/);
    assert.match(firestoreRules, /match \/notifications\/\{notifId\}/);
    assert.match(firestoreRules, /match \/platformConfig\/\{configId\}/);
    assert.match(firestoreRules, /hhmyd6748@gmail\.com/);
    const referenceChecks = firestoreRules.match(/incoming\(\)\.reference\.size\(\) >= 2/g) ?? [];
    assert.equal(referenceChecks.length, 2, 'Both member and platform payment creates must require reference >= 2 chars');
  });

  it('keeps src/ completely free of Firebase Storage imports or upload components', () => {
    const forbidden = /firebase\/storage|getStorage|storageService|ImageUploadField/;
    const stack = [path.resolve('src')];
    const hits: string[] = [];

    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (/\.(ts|tsx)$/.test(entry.name) && entry.name !== 'config.test.ts') {
          const content = fs.readFileSync(full, 'utf8');
          if (forbidden.test(content)) {
            hits.push(path.relative(process.cwd(), full));
          }
        }
      }
    }

    assert.deepEqual(hits, []);
  });
});
