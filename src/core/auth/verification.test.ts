import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPerformVerifiedAction,
  getPrimaryAuthProvider,
  isGoogleSignInProvider,
  requiresEmailVerification,
  shouldAutoRefreshVerification,
} from './verification';

test('Identifies Google and Email/Password providers accurately', () => {
  assert.equal(isGoogleSignInProvider(['google.com']), true);
  assert.equal(isGoogleSignInProvider(['password']), false);
  assert.equal(getPrimaryAuthProvider(['google.com']), 'google');
  assert.equal(getPrimaryAuthProvider(['password']), 'password');
  assert.equal(getPrimaryAuthProvider(['google.com', 'password']), 'google');
  assert.equal(getPrimaryAuthProvider([]), 'other');
});

test('Verified Google accounts never require extra email verification', () => {
  assert.equal(
    requiresEmailVerification({
      emailVerified: true,
      providerIds: ['google.com'],
      role: 'gym_owner',
    }),
    false
  );
  assert.equal(
    canPerformVerifiedAction({
      emailVerified: true,
      providerIds: ['google.com'],
      role: 'member',
    }),
    true
  );
});

test('Unverified Email/Password accounts require verification and block gated actions', () => {
  assert.equal(
    requiresEmailVerification({
      emailVerified: false,
      providerIds: ['password'],
      role: 'gym_owner',
    }),
    true
  );
  assert.equal(
    canPerformVerifiedAction({
      emailVerified: false,
      providerIds: ['password'],
      role: 'gym_owner',
    }),
    false
  );
  assert.equal(
    canPerformVerifiedAction({
      emailVerified: false,
      providerIds: ['password'],
      role: 'member',
    }),
    false
  );
});

test('Auto-refresh triggers only for signed-in unverified users when idle', () => {
  assert.equal(
    shouldAutoRefreshVerification({ hasUser: false, emailVerified: false, isBusy: false }),
    false
  );
  assert.equal(
    shouldAutoRefreshVerification({ hasUser: true, emailVerified: true, isBusy: false }),
    false
  );
  assert.equal(
    shouldAutoRefreshVerification({ hasUser: true, emailVerified: false, isBusy: true }),
    false
  );
  assert.equal(
    shouldAutoRefreshVerification({ hasUser: true, emailVerified: false, isBusy: false }),
    true
  );
});
