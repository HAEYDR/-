import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { SelfRegistrationRole, UserProfileRecord, UserRole } from '../../types/auth';
import { isSelfRegistrationRole, isSuperAdminEmail } from '../auth/rbac';
import { AppError } from '../errors/AppError';
import { auth, db, googleProvider } from '../firebase/client';
import { handleFirestoreError, OperationType } from '../firebase/firestoreErrors';
import { logger } from '../logger/logger';
import { clearSessionArtifacts } from '../preferences/storage';

const USERS_COLLECTION = 'users';
const AUDIT_COLLECTION = 'auditLogs';

function makeAuditRef() {
  return doc(collection(db, AUDIT_COLLECTION));
}

export async function fetchUserProfile(uid: string): Promise<UserProfileRecord | null> {
  const path = `${USERS_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, USERS_COLLECTION, uid));
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as UserProfileRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function resolveUserRoleForNewProfile(
  firebaseUser: User,
  requestedRole: SelfRegistrationRole
): Promise<UserRole> {
  if (isSuperAdminEmail(firebaseUser.email, firebaseUser.emailVerified)) {
    return 'super_admin';
  }
  if (!isSelfRegistrationRole(requestedRole)) {
    throw new AppError('Invalid account role requested.', 'VALIDATION_ERROR');
  }
  return requestedRole;
}

const pendingProfileEnsures = new Map<string, Promise<UserProfileRecord>>();
let activeAuthFlowCount = 0;

export function isAuthFlowInFlight(): boolean {
  return activeAuthFlowCount > 0;
}

export function getPendingProfileEnsure(uid: string): Promise<UserProfileRecord> | undefined {
  return pendingProfileEnsures.get(uid);
}

async function runTrackedAuthFlow<T>(fn: () => Promise<T>): Promise<T> {
  activeAuthFlowCount += 1;
  try {
    return await fn();
  } finally {
    activeAuthFlowCount = Math.max(0, activeAuthFlowCount - 1);
  }
}

export async function syncProfileEmailVerified(
  firebaseUser: User,
  existing: UserProfileRecord
): Promise<UserProfileRecord> {
  const needsVerifiedSync = existing.emailVerified !== firebaseUser.emailVerified;
  const isVerifiedOwner = isSuperAdminEmail(firebaseUser.email, firebaseUser.emailVerified);
  const needsAdminUpgrade = isVerifiedOwner && existing.role !== 'super_admin';

  if (!needsVerifiedSync && !needsAdminUpgrade) {
    return existing;
  }

  try {
    if (firebaseUser.emailVerified) {
      await firebaseUser.getIdToken(true);
    }
    if (needsVerifiedSync) {
      await updateDoc(doc(db, USERS_COLLECTION, firebaseUser.uid), {
        emailVerified: firebaseUser.emailVerified,
        updatedAt: serverTimestamp(),
      });
    }
    if (needsAdminUpgrade) {
      await updateDoc(doc(db, USERS_COLLECTION, firebaseUser.uid), {
        role: 'super_admin',
        updatedAt: serverTimestamp(),
      });
    }
    return {
      ...existing,
      emailVerified: firebaseUser.emailVerified,
      role: needsAdminUpgrade ? 'super_admin' : existing.role,
    };
  } catch (error) {
    logger.warn('auth', 'Could not sync auth flags on profile', { error });
    return existing;
  }
}

export async function ensureUserProfile(
  firebaseUser: User,
  options: {
    requestedRole: SelfRegistrationRole;
    displayName?: string;
    phone?: string;
  }
): Promise<UserProfileRecord> {
  const inflight = pendingProfileEnsures.get(firebaseUser.uid);
  if (inflight) {
    return inflight;
  }

  const task = ensureUserProfileInternal(firebaseUser, options).finally(() => {
    pendingProfileEnsures.delete(firebaseUser.uid);
  });
  pendingProfileEnsures.set(firebaseUser.uid, task);
  return task;
}

async function ensureUserProfileInternal(
  firebaseUser: User,
  options: {
    requestedRole: SelfRegistrationRole;
    displayName?: string;
    phone?: string;
  }
): Promise<UserProfileRecord> {
  const existing = await fetchUserProfile(firebaseUser.uid);
  if (existing) {
    return syncProfileEmailVerified(firebaseUser, existing);
  }

  const assignedRole = await resolveUserRoleForNewProfile(
    firebaseUser,
    options.requestedRole
  );
  const safeName = (options.displayName || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'User')
    .trim()
    .slice(0, 80);
  const safePhone = (options.phone ?? '').trim().slice(0, 24);
  const email = (firebaseUser.email ?? '').trim();

  const userRef = doc(db, USERS_COLLECTION, firebaseUser.uid);
  const auditRef = makeAuditRef();

  const profilePayload: Record<string, unknown> = {
    uid: firebaseUser.uid,
    email,
    displayName: safeName.length >= 2 ? safeName : 'User',
    role: assignedRole,
    gymId: null,
    status: 'active',
    emailVerified: firebaseUser.emailVerified,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (safePhone) {
    profilePayload.phone = safePhone;
  }

  const batch = writeBatch(db);
  batch.set(userRef, profilePayload);
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid: firebaseUser.uid,
    actorRole: assignedRole,
    action: 'user.registered',
    targetType: 'user',
    targetId: firebaseUser.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    logger.info('auth', 'User profile initialized', {
      uid: firebaseUser.uid,
      role: assignedRole,
    });
    return {
      uid: firebaseUser.uid,
      email,
      displayName: profilePayload.displayName as string,
      ...(safePhone ? { phone: safePhone } : {}),
      role: assignedRole,
      gymId: null,
      status: 'active',
      emailVerified: firebaseUser.emailVerified,
    };
  } catch (error) {
    try {
      const createdByRace = await getDoc(userRef);
      if (createdByRace.exists()) {
        return createdByRace.data() as UserProfileRecord;
      }
    } catch {
      // Fall through to structured error reporting below.
    }
    handleFirestoreError(error, OperationType.CREATE, `${USERS_COLLECTION}/${firebaseUser.uid}`);
  }
}

export async function registerWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
  phone?: string;
  role: SelfRegistrationRole;
}): Promise<UserProfileRecord> {
  if (!isSelfRegistrationRole(input.role)) {
    throw new AppError('Self-registration role must be gym_owner or member.', 'VALIDATION_ERROR');
  }

  return runTrackedAuthFlow(async () => {
    const credential = await createUserWithEmailAndPassword(
      auth,
      input.email.trim(),
      input.password
    );

    const trimmedName = input.displayName.trim();
    if (trimmedName) {
      try {
        await updateProfile(credential.user, { displayName: trimmedName });
      } catch (error) {
        logger.warn('auth', 'Display name update deferred during registration', { error });
      }
    }

    const profile = await ensureUserProfile(credential.user, {
      requestedRole: input.role,
      displayName: trimmedName,
      phone: input.phone,
    });

    try {
      await sendEmailVerification(credential.user);
      logger.info('auth', 'Verification email dispatched', { uid: credential.user.uid });
    } catch (error) {
      logger.warn('auth', 'Verification email dispatch deferred', { error });
    }

    return profile;
  });
}

export async function signInWithEmailAccount(
  email: string,
  password: string
): Promise<UserProfileRecord | null> {
  return runTrackedAuthFlow(async () => {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    const profile = await fetchUserProfile(credential.user.uid);
    if (profile) {
      return syncProfileEmailVerified(credential.user, profile);
    }

    if (isSuperAdminEmail(credential.user.email, credential.user.emailVerified)) {
      return ensureUserProfile(credential.user, {
        requestedRole: 'member',
        displayName: credential.user.displayName ?? undefined,
      });
    }

    return null;
  });
}

export async function signInWithGoogleAccount(
  requestedRole: SelfRegistrationRole = 'member'
): Promise<UserProfileRecord> {
  return runTrackedAuthFlow(async () => {
    let firebaseUser: User;

    if (Capacitor.isNativePlatform()) {
      const result = await FirebaseAuthentication.signInWithGoogle();
      const idToken = result.credential?.idToken;
      if (!idToken) {
        throw new AppError('Google ID token was not returned.', 'UNEXPECTED_ERROR');
      }
      const credential = GoogleAuthProvider.credential(idToken);
      const userCredential = await signInWithCredential(auth, credential);
      firebaseUser = userCredential.user;
    } else {
      const credential = await signInWithPopup(auth, googleProvider);
      firebaseUser = credential.user;
    }

    return ensureUserProfile(firebaseUser, {
      requestedRole,
      displayName: firebaseUser.displayName ?? undefined,
    });
  });
}

export async function requestPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
  logger.info('auth', 'Password reset email requested');
}

export async function resendVerificationEmail(): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new AppError('No signed-in user.', 'NOT_CONFIGURED');
  }
  await sendEmailVerification(user);
  logger.info('auth', 'Verification email resent', { uid: user.uid });
}

export async function refreshAuthUserVerification(
  currentProfile: UserProfileRecord | null
): Promise<{ emailVerified: boolean; profile: UserProfileRecord | null }> {
  const user = auth.currentUser;
  if (!user) {
    return { emailVerified: false, profile: null };
  }
  await reload(user);
  if (user.emailVerified) {
    await user.getIdToken(true);
  }
  if (currentProfile) {
    const needsVerifiedSync = currentProfile.emailVerified !== user.emailVerified;
    const isVerifiedOwner = isSuperAdminEmail(user.email, user.emailVerified);
    const needsAdminUpgrade = isVerifiedOwner && currentProfile.role !== 'super_admin';

    if (needsVerifiedSync || needsAdminUpgrade) {
      const path = `${USERS_COLLECTION}/${user.uid}`;
      try {
        if (needsVerifiedSync) {
          await updateDoc(doc(db, USERS_COLLECTION, user.uid), {
            emailVerified: user.emailVerified,
            updatedAt: serverTimestamp(),
          });
        }
        if (needsAdminUpgrade) {
          await updateDoc(doc(db, USERS_COLLECTION, user.uid), {
            role: 'super_admin',
            updatedAt: serverTimestamp(),
          });
        }
        return {
          emailVerified: user.emailVerified,
          profile: {
            ...currentProfile,
            emailVerified: user.emailVerified,
            role: needsAdminUpgrade ? 'super_admin' : currentProfile.role,
          },
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }
  return { emailVerified: user.emailVerified, profile: currentProfile };
}

export async function updateOwnUserProfile(
  uid: string,
  input: { displayName: string; phone: string }
): Promise<void> {
  const path = `${USERS_COLLECTION}/${uid}`;
  const trimmedName = input.displayName.trim();
  const trimmedPhone = input.phone.trim();
  try {
    await updateDoc(doc(db, USERS_COLLECTION, uid), {
      displayName: trimmedName,
      phone: trimmedPhone,
      updatedAt: serverTimestamp(),
    });
    if (auth.currentUser && auth.currentUser.uid === uid) {
      await updateProfile(auth.currentUser, { displayName: trimmedName });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export type PasswordChangeErrorCode =
  | 'no_user'
  | 'no_password_provider'
  | 'wrong_password'
  | 'weak_password'
  | 'requires_recent_login'
  | 'too_many_requests'
  | 'unknown';

export async function changeCurrentUserPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new AppError('no_user', 'NOT_CONFIGURED');
  }
  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  if (!hasPasswordProvider) {
    throw new AppError('no_password_provider', 'VALIDATION_ERROR');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
    logger.info('auth', 'Password updated successfully', { uid: user.uid });
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    let mapped: PasswordChangeErrorCode = 'unknown';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      mapped = 'wrong_password';
    } else if (code === 'auth/weak-password') {
      mapped = 'weak_password';
    } else if (code === 'auth/requires-recent-login') {
      mapped = 'requires_recent_login';
    } else if (code === 'auth/too-many-requests') {
      mapped = 'too_many_requests';
    }
    throw new AppError(mapped, 'UNEXPECTED_ERROR');
  }
}

export async function signOutCurrentUser(): Promise<void> {
  const uid = auth.currentUser?.uid;
  try {
    await signOut(auth);
  } finally {
    pendingProfileEnsures.clear();
    clearSessionArtifacts();
  }
  logger.info('auth', 'Signed out cleanly', { uid });
}

export async function recordAdminRoleUpdate(
  actorUid: string,
  targetUid: string,
  status: 'active' | 'suspended'
): Promise<void> {
  if (actorUid === targetUid) {
    throw new AppError('Administrators cannot suspend or alter their own status.', 'VALIDATION_ERROR');
  }
  const path = `${USERS_COLLECTION}/${targetUid}`;
  const batch = writeBatch(db);
  batch.update(doc(db, USERS_COLLECTION, targetUid), {
    status,
    updatedAt: serverTimestamp(),
  });
  const auditRef = makeAuditRef();
  batch.set(auditRef, {
    id: auditRef.id,
    actorUid,
    actorRole: 'super_admin',
    action: status === 'suspended' ? 'user.suspended' : 'user.activated',
    targetType: 'user',
    targetId: targetUid,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createBootstrapAdminNote(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}
