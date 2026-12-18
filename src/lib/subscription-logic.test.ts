import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hashPassword,
  parseAndValidateUploadedImageDataUrl,
  verifyPassword,
} from './security.ts';
import {
  canAccessGymResource,
  canActivatePaidSubscription,
  classifySubscriptionExpiry,
  computeDaysRemaining,
  computeFreezeSnapshot,
  computeSubscriptionEndDate,
  computeUnfrozenEndDate,
  countUnreadNotifications,
  extractInviteCodeFromInput,
  filterNotificationsByMode,
  normalizeInviteCode,
  resolvePlatformPlanBilling,
  shouldSendExpiryWarning,
  validateGymStatusUpdate,
} from './subscription-logic.ts';

test('invite code normalization and URL extraction', () => {
  assert.equal(normalizeInviteCode(' gym-ab12 '), 'GYM-AB12');
  assert.equal(
    extractInviteCodeFromInput('https://gym.iraq/?invite=gym-9k2p'),
    'GYM-9K2P',
  );
  assert.equal(extractInviteCodeFromInput('gym_x12!'), 'GYMX12');
});

test('subscription end date and days remaining calculations', () => {
  const start = new Date('2026-01-01T00:00:00.000Z');
  const endMonthly = computeSubscriptionEndDate(start, 30);
  assert.equal(endMonthly.toISOString(), '2026-01-31T00:00:00.000Z');
  assert.equal(computeDaysRemaining(endMonthly, new Date('2026-01-20T00:00:00.000Z')), 11);
  assert.equal(computeDaysRemaining(endMonthly, new Date('2026-02-02T00:00:00.000Z')), 0);
});

test('freeze and unfreeze preserve remaining subscription days', () => {
  const now = new Date('2026-03-01T00:00:00.000Z');
  const originalEnd = new Date('2026-03-16T00:00:00.000Z');
  const snap = computeFreezeSnapshot(originalEnd, now);
  assert.equal(snap.remainingDaysAtFreeze, 15);

  const resumeDate = new Date('2026-03-25T00:00:00.000Z');
  const nextEnd = computeUnfrozenEndDate(snap.remainingDaysAtFreeze, originalEnd, resumeDate);
  assert.equal(nextEnd.toISOString(), '2026-04-09T00:00:00.000Z');
});

test('paid subscription activation requires payment confirmation', () => {
  assert.equal(
    canActivatePaidSubscription({ amountIqd: 50000, hasPaymentConfirmation: false }).allowed,
    false,
  );
  assert.equal(
    canActivatePaidSubscription({ amountIqd: 50000, hasPaymentConfirmation: true }).allowed,
    true,
  );
});

test('tenant isolation blocks cross-gym access for non-super-admin roles', () => {
  assert.equal(
    canAccessGymResource({ actorRoleKey: 'gym_owner', actorGymId: 1, targetGymId: 2 }),
    false,
  );
  assert.equal(
    canAccessGymResource({ actorRoleKey: 'gym_owner', actorGymId: 1, targetGymId: 1 }),
    true,
  );
  assert.equal(
    canAccessGymResource({ actorRoleKey: 'super_admin', actorGymId: null, targetGymId: 2 }),
    true,
  );
});

test('3-day expiry warning fires only within 3 days before expiry and once', () => {
  const now = new Date('2026-05-10T00:00:00.000Z');
  assert.equal(
    shouldSendExpiryWarning({
      status: 'active',
      endDate: new Date('2026-05-12T00:00:00.000Z'),
      alreadySentAt: null,
      now,
    }),
    true,
  );
  assert.equal(
    shouldSendExpiryWarning({
      status: 'active',
      endDate: new Date('2026-05-20T00:00:00.000Z'),
      alreadySentAt: null,
      now,
    }),
    false,
  );
  assert.equal(
    shouldSendExpiryWarning({
      status: 'active',
      endDate: new Date('2026-05-12T00:00:00.000Z'),
      alreadySentAt: new Date('2026-05-09T00:00:00.000Z'),
      now,
    }),
    false,
  );
});

test('scrypt password hashing and verification', () => {
  const hash = hashPassword('StrongPass#2026');
  assert.ok(hash.startsWith('scrypt:'));
  assert.equal(verifyPassword('StrongPass#2026', hash), true);
  assert.equal(verifyPassword('WrongPass', hash), false);
});

test('uploaded image validation rejects non-matching magic bytes', () => {
  const fakePng = 'data:image/png;base64,aGVsbG8td29ybGQ='; // "hello-world"
  const result = parseAndValidateUploadedImageDataUrl(fakePng);
  assert.equal(result.ok, false);

  // Valid 1x1 PNG header bytes (89 50 4E 47 0D 0A 1A 0A)
  const validPngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const validRes = parseAndValidateUploadedImageDataUrl(
    `data:image/png;base64,${validPngBytes.toString('base64')}`,
  );
  assert.equal(validRes.ok, true);
});

test('gym status validation requires reason for rejection and allows valid transitions', () => {
  assert.equal(validateGymStatusUpdate({ nextStatus: 'rejected', rejectionReason: '' }).ok, false);
  const rejected = validateGymStatusUpdate({
    nextStatus: 'rejected',
    rejectionReason: 'بيانات غير مكتملة',
  });
  assert.equal(rejected.ok, true);
  if (rejected.ok) {
    assert.equal(rejected.status, 'rejected');
    assert.equal(rejected.rejectionReason, 'بيانات غير مكتملة');
  }
  const active = validateGymStatusUpdate({ nextStatus: 'active', rejectionReason: 'ignored' });
  assert.equal(active.ok, true);
  if (active.ok) assert.equal(active.rejectionReason, null);
});

test('subscription expiry classification identifies expired and 3-day expiring subscriptions', () => {
  const now = new Date('2026-06-10T12:00:00.000Z');
  assert.equal(
    classifySubscriptionExpiry({ status: 'active', endDate: '2026-06-09T00:00:00.000Z', now }),
    'expired',
  );
  assert.equal(
    classifySubscriptionExpiry({ status: 'active', endDate: '2026-06-12T00:00:00.000Z', now }),
    'expiring_soon',
  );
  assert.equal(
    classifySubscriptionExpiry({ status: 'active', endDate: '2026-06-25T00:00:00.000Z', now }),
    'active',
  );
  assert.equal(classifySubscriptionExpiry({ status: 'frozen', endDate: null, now }), 'frozen');
});

test('platform plan billing resolves custom, annual, and monthly durations/prices', () => {
  const quarterly = resolvePlatformPlanBilling({
    planKey: 'quarterly',
    monthlyPriceIqd: 25000,
    annualPriceIqd: 250000,
    customPlan: { planKey: 'quarterly', priceIqd: 65000, durationDays: 90 },
  });
  assert.deepEqual(quarterly, { planType: 'quarterly', amountIqd: 65000, durationDays: 90 });

  const annual = resolvePlatformPlanBilling({
    planKey: 'annual',
    monthlyPriceIqd: 25000,
    annualPriceIqd: 250000,
  });
  assert.deepEqual(annual, { planType: 'annual', amountIqd: 250000, durationDays: 365 });
});

test('notification filter and unread counter accurately partition unread items', () => {
  const sample = [
    { id: 1, isRead: false },
    { id: 2, isRead: true },
    { id: 3, isRead: false },
  ];
  assert.equal(countUnreadNotifications(sample), 2);
  assert.equal(filterNotificationsByMode(sample, 'unread').length, 2);
  assert.equal(filterNotificationsByMode(sample, 'all').length, 3);
});
