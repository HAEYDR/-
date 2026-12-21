import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_QR_DATA_URL_LENGTH,
  MAX_QR_RAW_FILE_BYTES,
  canFitQrInFirestore,
  estimateDataUrlBytes,
  isSafeQrImageDataUrl,
  isSafeQrImageSrc,
  validateRawQrFile,
} from './qrImage.ts';
import { buildLegacyFieldsFromMethods, normalizePlatformPaymentConfig } from './config.ts';

describe('QR image free Firestore storage helpers', () => {
  const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2m8AAAAASUVORK5CYII=';

  it('accepts safe PNG, JPEG, and WEBP base64 data URLs and blocks unsafe schemes', () => {
    assert.equal(isSafeQrImageDataUrl(samplePng), true);
    assert.equal(isSafeQrImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
    assert.equal(isSafeQrImageDataUrl('data:image/webp;base64,UklGRh4AAABXRUJQ'), true);
    assert.equal(isSafeQrImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(isSafeQrImageDataUrl('javascript:alert(1)'), false);
    assert.equal(isSafeQrImageDataUrl(`data:image/png;base64,${'A'.repeat(MAX_QR_DATA_URL_LENGTH)}`), false);
  });

  it('accepts both existing HTTPS links and safe Firestore QR data URLs in isSafeQrImageSrc', () => {
    assert.equal(isSafeQrImageSrc('https://example.com/qr.png'), true);
    assert.equal(isSafeQrImageSrc(samplePng), true);
    assert.equal(isSafeQrImageSrc('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(isSafeQrImageSrc('javascript:void(0)'), false);
  });

  it('validates raw gallery image files before compression', () => {
    assert.equal(validateRawQrFile({ type: 'image/png', size: 1024 }), null);
    assert.equal(validateRawQrFile({ type: 'image/jpeg', size: MAX_QR_RAW_FILE_BYTES }), null);
    assert.equal(validateRawQrFile({ type: 'image/webp', size: 4096 }), null);
    assert.equal(validateRawQrFile({ type: 'image/svg+xml', size: 1024 }), 'invalid_type');
    assert.equal(validateRawQrFile({ type: 'application/pdf', size: 1024 }), 'invalid_type');
    assert.equal(validateRawQrFile({ type: 'image/png', size: MAX_QR_RAW_FILE_BYTES + 1 }), 'file_too_large');
  });

  it('estimates bytes accurately and guards Firestore 1 MiB document budget', () => {
    assert.ok(estimateDataUrlBytes(samplePng) > 0);
    const methods = normalizePlatformPaymentConfig(null);
    assert.equal(canFitQrInFirestore(methods, 'qi_card', samplePng), true);

    const bloated = methods.map((m, idx) => ({
      ...m,
      qrImageUrl: `data:image/jpeg;base64,${'A'.repeat(210_000 + idx)}`,
    }));
    assert.equal(
      canFitQrInFirestore(bloated, 'qi_card', `data:image/jpeg;base64,${'A'.repeat(210_000)}`),
      false
    );
  });

  it('preserves existing legacy qrValue without overwriting it with a base64 data URL', () => {
    const existing = {
      id: 'payments' as const,
      qrValue: 'https://legacy.example.com/old-qr.png',
    };
    const methods = normalizePlatformPaymentConfig(existing).map((m) =>
      m.id === 'qr' ? { ...m, qrImageUrl: `data:image/png;base64,${'A'.repeat(2000)}` } : m
    );
    const legacy = buildLegacyFieldsFromMethods(methods, existing);
    assert.equal(legacy.qrValue, 'https://legacy.example.com/old-qr.png');
  });
});

describe('Direct QR upload UI & Firestore persistence invariants', () => {
  it('replaces URL input with direct gallery file input and preserves payment settings', () => {
    const manager = fs.readFileSync(
      path.resolve('src/components/payments/PaymentMethodsManager.tsx'),
      'utf8'
    );
    assert.equal(manager.includes('id="pm-qr-url"'), false);
    assert.match(manager, /id="pm-qr-file"/);
    assert.match(manager, /accept="image\/png,image\/jpeg,image\/webp"/);
    assert.match(manager, /t\.paymentsSystem\.uploadQrButton/);
    assert.match(manager, /t\.paymentsSystem\.saveQrButton/);
    assert.match(manager, /t\.paymentsSystem\.replaceQrButton/);
    assert.match(manager, /t\.paymentsSystem\.deleteQrButton/);
    assert.match(manager, /id="pm-number"/);
    assert.match(manager, /id="pm-instructions"/);
  });

  it('allows Firestore-stored QR data URLs in gymService and PaymentMethodsShowcase', () => {
    const gymService = fs.readFileSync(path.resolve('src/core/services/gymService.ts'), 'utf8');
    const showcase = fs.readFileSync(
      path.resolve('src/components/payments/PaymentMethodsShowcase.tsx'),
      'utf8'
    );
    assert.equal(gymService.includes("qrImageUrl: (m.qrImageUrl ?? '').trim().slice(0, 1200)"), false);
    assert.match(gymService, /isSafeQrImageSrc/);
    assert.match(showcase, /isSafeQrImageSrc/);
  });

  it('keeps Arabic button text exact', () => {
    const ar = fs.readFileSync(path.resolve('src/core/i18n/locales/ar.ts'), 'utf8');
    assert.match(ar, /uploadQrButton:\s*'رفع صورة QR من الهاتف'/);
    assert.match(ar, /saveQrButton:\s*'حفظ الصورة'/);
  });
});
