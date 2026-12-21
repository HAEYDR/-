import { SCHEMA_LIMITS, SCHEMA_PATTERNS } from './schema';

export type AuthValidationIssue =
  | 'email_required'
  | 'email_invalid'
  | 'password_required'
  | 'password_too_short'
  | 'display_name_required'
  | 'display_name_invalid'
  | 'phone_invalid'
  | 'gym_name_invalid'
  | 'city_invalid'
  | 'address_too_long'
  | 'invite_code_invalid'
  | 'url_invalid';

export interface AuthValidationResult {
  valid: boolean;
  emailError: AuthValidationIssue | null;
  passwordError: AuthValidationIssue | null;
}

export const MIN_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): AuthValidationIssue | null {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > SCHEMA_LIMITS.emailMax) {
    return trimmed ? 'email_invalid' : 'email_required';
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'email_invalid';
  }
  return null;
}

export function validatePassword(password: string): AuthValidationIssue | null {
  if (!password) {
    return 'password_required';
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return 'password_too_short';
  }
  return null;
}

export function validateDisplayName(name: string): AuthValidationIssue | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return 'display_name_required';
  }
  if (
    trimmed.length < SCHEMA_LIMITS.displayNameMin ||
    trimmed.length > SCHEMA_LIMITS.displayNameMax
  ) {
    return 'display_name_invalid';
  }
  return null;
}

export function validatePhone(phone: string): AuthValidationIssue | null {
  const trimmed = phone.trim();
  if (!trimmed) {
    return null;
  }
  if (
    trimmed.length > SCHEMA_LIMITS.phoneMax ||
    !SCHEMA_PATTERNS.phone.test(trimmed)
  ) {
    return 'phone_invalid';
  }
  return null;
}

export function validateGymName(name: string): AuthValidationIssue | null {
  const trimmed = name.trim();
  if (
    trimmed.length < SCHEMA_LIMITS.gymNameMin ||
    trimmed.length > SCHEMA_LIMITS.gymNameMax
  ) {
    return 'gym_name_invalid';
  }
  return null;
}

export function validateCity(city: string): AuthValidationIssue | null {
  const trimmed = city.trim();
  if (
    trimmed.length < SCHEMA_LIMITS.cityMin ||
    trimmed.length > SCHEMA_LIMITS.cityMax
  ) {
    return 'city_invalid';
  }
  return null;
}

export function validateAddress(address: string): AuthValidationIssue | null {
  if (address.trim().length > SCHEMA_LIMITS.addressMax) {
    return 'address_too_long';
  }
  return null;
}

export function validateOptionalHttpsUrl(rawUrl: string): AuthValidationIssue | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > SCHEMA_LIMITS.urlMax) {
    return 'url_invalid';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'url_invalid';
    }
    return null;
  } catch {
    return 'url_invalid';
  }
}

export function validateInviteCode(code: string): AuthValidationIssue | null {
  const normalized = code.trim().toUpperCase();
  if (
    normalized.length < SCHEMA_LIMITS.inviteCodeMin ||
    normalized.length > SCHEMA_LIMITS.inviteCodeMax ||
    !SCHEMA_PATTERNS.inviteCode.test(normalized)
  ) {
    return 'invite_code_invalid';
  }
  return null;
}

export function validateSignInInput(
  email: string,
  password: string
): AuthValidationResult {
  const emailError = validateEmail(email);
  const passwordError = validatePassword(password);
  return {
    valid: emailError === null && passwordError === null,
    emailError,
    passwordError,
  };
}

export function generateInviteCode(city = 'IQ'): string {
  const prefix =
    city
      .replace(/[^a-zA-Z]/g, '')
      .toUpperCase()
      .slice(0, 3) || 'VIG';
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomBytes = new Uint8Array(6);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < randomBytes.length; i += 1) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < randomBytes.length; i += 1) {
    suffix += alphabet[randomBytes[i] % alphabet.length];
  }
  return `${prefix}-${suffix}`;
}
