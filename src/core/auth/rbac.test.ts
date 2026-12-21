import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessRoute,
  canManageGymTenant,
  canReadMemberProfile,
  evaluateUserProfileCreatePayload,
  getDefaultRouteForRole,
  isSelfRegistrationRole,
  isSuperAdminEmail,
} from './rbac';

test('Only gym_owner and member are allowed for self-registration', () => {
  assert.equal(isSelfRegistrationRole('gym_owner'), true);
  assert.equal(isSelfRegistrationRole('member'), true);
  assert.equal(isSelfRegistrationRole('super_admin'), false);
  assert.equal(isSelfRegistrationRole('admin'), false);
});

test('isSuperAdminEmail strictly requires emailVerified == true', () => {
  assert.equal(isSuperAdminEmail('hhmyd6748@gmail.com', false), false);
  assert.equal(isSuperAdminEmail('hhmyd6748@gmail.com', true), true);
  assert.equal(isSuperAdminEmail(' HHMYD6748@GMAIL.COM ', true), true);
  assert.equal(isSuperAdminEmail('attacker@example.com', true), false);
});

test('getDefaultRouteForRole routes each role to its dedicated dashboard', () => {
  assert.equal(getDefaultRouteForRole('super_admin'), 'admin-dashboard');
  assert.equal(getDefaultRouteForRole('gym_owner'), 'owner-dashboard');
  assert.equal(getDefaultRouteForRole('member'), 'member-dashboard');
});

test('canAccessRoute blocks unauthenticated and cross-role dashboard access', () => {
  assert.deepEqual(canAccessRoute('admin-dashboard', null), {
    allowed: false,
    reason: 'unauthenticated',
  });
  assert.deepEqual(
    canAccessRoute('admin-dashboard', { role: 'gym_owner', status: 'active' }),
    { allowed: false, reason: 'forbidden' }
  );
  assert.deepEqual(
    canAccessRoute('owner-dashboard', { role: 'member', status: 'active' }),
    { allowed: false, reason: 'forbidden' }
  );
  assert.deepEqual(
    canAccessRoute('owner-dashboard', { role: 'gym_owner', status: 'suspended' }),
    { allowed: false, reason: 'suspended' }
  );
  assert.deepEqual(
    canAccessRoute('admin-dashboard', { role: 'super_admin', status: 'active' }),
    { allowed: true }
  );
  assert.deepEqual(
    canAccessRoute('owner-dashboard', { role: 'gym_owner', status: 'active' }),
    { allowed: true }
  );
  assert.deepEqual(
    canAccessRoute('member-dashboard', { role: 'member', status: 'active' }),
    { allowed: true }
  );
});

test('Tenant isolation prevents Gym Owner A from managing Gym B or reading other gym members', () => {
  const ownerA = { uid: 'owner-a', role: 'gym_owner' as const, gymId: 'gym-a' };
  const ownerB = { uid: 'owner-b', role: 'gym_owner' as const, gymId: 'gym-b' };
  const memberA = { uid: 'member-a', gymId: 'gym-a' };
  const memberB = { uid: 'member-b', gymId: 'gym-b' };
  const superAdmin = { uid: 'root-admin', role: 'super_admin' as const, gymId: null };

  assert.equal(canManageGymTenant(ownerA, 'owner-a'), true);
  assert.equal(canManageGymTenant(ownerA, 'owner-b'), false);
  assert.equal(canManageGymTenant(superAdmin, 'owner-b'), true);

  assert.equal(canReadMemberProfile(ownerA, memberA), true);
  assert.equal(canReadMemberProfile(ownerA, memberB), false);
  assert.equal(canReadMemberProfile(ownerB, memberB), true);
  assert.equal(canReadMemberProfile(superAdmin, memberB), true);
});

test('Dirty-dozen profile creation checks reject privilege escalation and spoofing', () => {
  const base = {
    uid: 'u1',
    authUid: 'u1',
    email: 'user@example.com',
    authEmail: 'user@example.com',
    emailVerified: true,
    authEmailVerified: true,
    status: 'active',
    gymId: null,
  };

  assert.equal(evaluateUserProfileCreatePayload({ ...base, role: 'member' }).allowed, true);
  assert.equal(evaluateUserProfileCreatePayload({ ...base, role: 'gym_owner' }).allowed, true);

  // Dirty payload: self-assigned super_admin
  assert.equal(
    evaluateUserProfileCreatePayload({ ...base, role: 'super_admin' }).reason,
    'super_admin_forbidden'
  );
  // Dirty payload: spoofed emailVerified
  assert.equal(
    evaluateUserProfileCreatePayload({
      ...base,
      role: 'member',
      emailVerified: true,
      authEmailVerified: false,
    }).reason,
    'verification_spoof'
  );
  // Dirty payload: UID mismatch
  assert.equal(
    evaluateUserProfileCreatePayload({ ...base, role: 'member', uid: 'victim' }).reason,
    'uid_mismatch'
  );
  // Dirty payload: unauthorized email trying to claim super_admin without verification
  assert.equal(
    evaluateUserProfileCreatePayload({
      ...base,
      role: 'super_admin',
      email: 'hhmyd6748@gmail.com',
      authEmail: 'hhmyd6748@gmail.com',
      emailVerified: false,
      authEmailVerified: false,
    }).reason,
    'super_admin_forbidden'
  );
  // Valid owner account with verified email
  assert.equal(
    evaluateUserProfileCreatePayload({
      ...base,
      role: 'super_admin',
      email: 'hhmyd6748@gmail.com',
      authEmail: 'HHMYD6748@GMAIL.COM',
      emailVerified: true,
      authEmailVerified: true,
    }).allowed,
    true
  );
  // Dirty payload: initial gymId assigned during profile creation
  assert.equal(
    evaluateUserProfileCreatePayload({
      ...base,
      role: 'super_admin',
      email: 'hhmyd6748@gmail.com',
      authEmail: 'hhmyd6748@gmail.com',
      emailVerified: true,
      authEmailVerified: true,
      gymId: 'gym-spoof',
    }).reason,
    'initial_gym_forbidden'
  );
});

test('Firestore rules enforce pending-gym, invite-activation, and super_admin guards', async () => {
  const { readFileSync } = await import('node:fs');
  const rules = readFileSync('firestore.rules', 'utf8');

  // Platform Owner admin allowlist is write-denied to clients
  assert.match(rules, /match \/admins\/\{adminId\}[\s\S]*allow create, update, delete: if false;/);

  // Gym owner creates gyms strictly as pending and only if they have no existing gym
  assert.match(rules, /getCallerRole\(\) == 'gym_owner' && isCallerActive\(\) && callerHasNoGym\(\) && incoming\(\)\.status == 'pending'/);

  // Gym owner cannot self-activate gymInvites on create or update
  assert.match(rules, /isValidGymOwnerAfter\(incoming\(\)\.gymId\) && isCallerActive\(\) && incoming\(\)\.active == false/);
  assert.match(rules, /existing\(\)\.ownerId == request\.auth\.uid &&\s*isCallerActive\(\) &&\s*incoming\(\)\.active == existing\(\)\.active &&\s*incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['gymName', 'city', 'updatedAt'\]\)/);

  // Super Admin cannot be suspended via client write
  assert.match(rules, /existing\(\)\.role != 'super_admin' \|\| incoming\(\)\.status == 'active'/);

  // Member can only attach gymId when not already attached to another gym
  assert.match(rules, /existing\(\)\.role == 'member' &&[\s\S]*\(!\('gymId' in existing\(\)\) \|\| existing\(\)\.gymId == null\) &&\s*hasGymId\(incoming\(\)\)/);
});

test('Super Admin email escalation rejects arbitrary role strings and unverified claims', () => {
  assert.equal(
    evaluateUserProfileCreatePayload({
      uid: 'u2',
      authUid: 'u2',
      email: 'attacker@example.com',
      authEmail: 'attacker@example.com',
      emailVerified: true,
      authEmailVerified: true,
      status: 'active',
      gymId: null,
      role: 'admin',
    }).reason,
    'invalid_role'
  );
  assert.equal(
    evaluateUserProfileCreatePayload({
      uid: 'u3',
      authUid: 'u3',
      email: 'user@example.com',
      authEmail: 'user@example.com',
      emailVerified: true,
      authEmailVerified: true,
      status: 'suspended',
      gymId: null,
      role: 'member',
    }).reason,
    'invalid_initial_status'
  );
});
