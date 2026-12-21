import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateInviteCode,
  validateAddress,
  validateCity,
  validateDisplayName,
  validateEmail,
  validateGymName,
  validateInviteCode,
  validatePassword,
  validatePhone,
  validateSignInInput,
} from './auth';

test('validateEmail rejects empty and malformed addresses', () => {
  assert.equal(validateEmail(''), 'email_required');
  assert.equal(validateEmail('   '), 'email_required');
  assert.equal(validateEmail('invalid-email'), 'email_invalid');
  assert.equal(validateEmail('owner@gymiraq.iq'), null);
});

test('validatePassword enforces minimum length', () => {
  assert.equal(validatePassword(''), 'password_required');
  assert.equal(validatePassword('short'), 'password_too_short');
  assert.equal(validatePassword('longenough123'), null);
});

test('validateSignInInput aggregates field errors accurately', () => {
  const invalid = validateSignInInput('bad', '123');
  assert.equal(invalid.valid, false);
  assert.equal(invalid.emailError, 'email_invalid');
  assert.equal(invalid.passwordError, 'password_too_short');

  const valid = validateSignInInput('admin@gymiraq.iq', 'securepass8');
  assert.equal(valid.valid, true);
  assert.equal(valid.emailError, null);
  assert.equal(valid.passwordError, null);
});

test('validateDisplayName, validatePhone, and gym validations enforce blueprint limits', () => {
  assert.equal(validateDisplayName(''), 'display_name_required');
  assert.equal(validateDisplayName('A'), 'display_name_invalid');
  assert.equal(validateDisplayName('Ali Hasan'), null);

  assert.equal(validatePhone(''), null);
  assert.equal(validatePhone('12'), 'phone_invalid');
  assert.equal(validatePhone('+964 770 123 4567'), null);

  assert.equal(validateGymName('A'), 'gym_name_invalid');
  assert.equal(validateGymName('Baghdad Strength Club'), null);

  assert.equal(validateCity('B'), 'city_invalid');
  assert.equal(validateCity('بغداد'), null);

  assert.equal(validateAddress('x'.repeat(201)), 'address_too_long');
  assert.equal(validateAddress('Al-Mansour, Baghdad'), null);
});

test('generateInviteCode produces valid blueprint-compliant invite codes', () => {
  const code = generateInviteCode('Baghdad');
  assert.equal(validateInviteCode(code), null);
  assert.equal(validateInviteCode('bad!'), 'invite_code_invalid');
});
