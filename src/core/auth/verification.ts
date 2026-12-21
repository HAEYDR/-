import type { UserRole } from '../../types/auth';

export interface VerificationStateInput {
  emailVerified: boolean;
  providerIds: readonly string[];
  role?: UserRole;
}

export function isGoogleSignInProvider(providerIds: readonly string[]): boolean {
  return providerIds.includes('google.com');
}

export function getPrimaryAuthProvider(
  providerIds: readonly string[]
): 'google' | 'password' | 'other' {
  if (isGoogleSignInProvider(providerIds)) {
    return 'google';
  }
  if (providerIds.includes('password')) {
    return 'password';
  }
  return 'other';
}

/**
 * Returns true when the signed-in account still needs to verify its email address.
 * Verified Google accounts always return false so no extra verification step is imposed.
 */
export function requiresEmailVerification(input: VerificationStateInput): boolean {
  return !input.emailVerified;
}

/**
 * Returns true when the user is allowed to invoke actions gated on a verified email.
 */
export function canPerformVerifiedAction(input: VerificationStateInput): boolean {
  return input.emailVerified === true;
}

/**
 * Pure helper controlling whether focus/visibility auto-refresh should query Firebase.
 */
export function shouldAutoRefreshVerification(input: {
  hasUser: boolean;
  emailVerified: boolean;
  isBusy: boolean;
}): boolean {
  return input.hasUser && !input.emailVerified && !input.isBusy;
}
