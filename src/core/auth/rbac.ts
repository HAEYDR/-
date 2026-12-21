import type { RouteId } from '../../types/app';
import type { SelfRegistrationRole, UserProfileRecord, UserRole } from '../../types/auth';
import { SUPER_ADMIN_OWNER_EMAIL } from '../validation/schema';

export type RouteAccessDecision =
  | { allowed: true }
  | { allowed: false; reason: 'unauthenticated' | 'forbidden' | 'suspended' };

export function isSelfRegistrationRole(role: string): role is SelfRegistrationRole {
  return role === 'gym_owner' || role === 'member';
}

export function isSuperAdminEmail(email: string | null | undefined, emailVerified: boolean): boolean {
  if (!emailVerified || !email) {
    return false;
  }
  return email.trim().toLowerCase() === SUPER_ADMIN_OWNER_EMAIL.toLowerCase();
}

export function getDefaultRouteForRole(role: UserRole): RouteId {
  switch (role) {
    case 'super_admin':
      return 'admin-dashboard';
    case 'gym_owner':
      return 'owner-dashboard';
    case 'member':
      return 'member-dashboard';
  }
}

export function canAccessRoute(
  route: RouteId,
  profile: Pick<UserProfileRecord, 'role' | 'status'> | null
): RouteAccessDecision {
  // Public routes accessible to everyone
  if (
    route === 'home' ||
    route === 'settings' ||
    route === 'login' ||
    route === 'register' ||
    route === 'forgot-password'
  ) {
    return { allowed: true };
  }

  if (!profile) {
    return { allowed: false, reason: 'unauthenticated' };
  }

  if (profile.status === 'suspended' && profile.role !== 'super_admin') {
    return { allowed: false, reason: 'suspended' };
  }

  if (route === 'admin-dashboard') {
    return profile.role === 'super_admin'
      ? { allowed: true }
      : { allowed: false, reason: 'forbidden' };
  }

  if (route === 'owner-dashboard') {
    return profile.role === 'gym_owner' || profile.role === 'super_admin'
      ? { allowed: true }
      : { allowed: false, reason: 'forbidden' };
  }

  if (route === 'member-dashboard') {
    return profile.role === 'member' || profile.role === 'super_admin'
      ? { allowed: true }
      : { allowed: false, reason: 'forbidden' };
  }

  return { allowed: false, reason: 'forbidden' };
}

export function canManageGymTenant(
  actor: Pick<UserProfileRecord, 'uid' | 'role'> | null,
  gymOwnerId: string
): boolean {
  if (!actor) {
    return false;
  }
  if (actor.role === 'super_admin') {
    return true;
  }
  return actor.role === 'gym_owner' && actor.uid === gymOwnerId;
}

export function canReadMemberProfile(
  actor: Pick<UserProfileRecord, 'uid' | 'role' | 'gymId'> | null,
  target: Pick<UserProfileRecord, 'uid' | 'gymId'>
): boolean {
  if (!actor) {
    return false;
  }
  if (actor.uid === target.uid || actor.role === 'super_admin') {
    return true;
  }
  if (
    actor.role === 'gym_owner' &&
    Boolean(actor.gymId) &&
    actor.gymId === target.gymId
  ) {
    return true;
  }
  return false;
}

/**
 * Simulates core Firestore create-profile invariants for client-side pre-validation and testing.
 */
export function evaluateUserProfileCreatePayload(payload: {
  uid: string;
  authUid: string;
  role: string;
  email: string;
  authEmail: string;
  emailVerified: boolean;
  authEmailVerified: boolean;
  status: string;
  gymId?: string | null;
}): { allowed: boolean; reason?: string } {
  if (payload.uid !== payload.authUid) {
    return { allowed: false, reason: 'uid_mismatch' };
  }
  if (payload.email.trim().toLowerCase() !== payload.authEmail.trim().toLowerCase()) {
    return { allowed: false, reason: 'email_mismatch' };
  }
  if (payload.emailVerified !== payload.authEmailVerified) {
    return { allowed: false, reason: 'verification_spoof' };
  }
  if (payload.status !== 'active') {
    return { allowed: false, reason: 'invalid_initial_status' };
  }
  if (payload.gymId !== null && payload.gymId !== undefined) {
    return { allowed: false, reason: 'initial_gym_forbidden' };
  }
  if (payload.role === 'super_admin') {
    const allowedAdmin = isSuperAdminEmail(payload.authEmail, payload.authEmailVerified);
    return allowedAdmin
      ? { allowed: true }
      : { allowed: false, reason: 'super_admin_forbidden' };
  }
  if (!isSelfRegistrationRole(payload.role)) {
    return { allowed: false, reason: 'invalid_role' };
  }
  return { allowed: true };
}
