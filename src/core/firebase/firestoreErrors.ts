import { auth } from './client';
import { logger } from '../logger/logger';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const firebaseCode =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : undefined;

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };

  logger.error('firestore', `Operation failed: ${operationType} ${path ?? ''}`, {
    code: firebaseCode ?? errInfo.error,
    message: errInfo.error,
    userId: errInfo.authInfo.userId,
    operationType,
    path,
  });

  throw new Error(JSON.stringify(errInfo));
}

export type AuthErrorKey =
  | 'invalid_credentials'
  | 'email_in_use'
  | 'account_exists_different_credential'
  | 'weak_password'
  | 'invalid_email'
  | 'operation_not_allowed'
  | 'too_many_requests'
  | 'popup_closed'
  | 'popup_blocked'
  | 'network_error'
  | 'user_disabled'
  | 'requires_recent_login'
  | 'generic';

export function mapFirebaseAuthError(error: unknown): AuthErrorKey {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'invalid_credentials';
    case 'auth/email-already-in-use':
      return 'email_in_use';
    case 'auth/account-exists-with-different-credential':
      return 'account_exists_different_credential';
    case 'auth/weak-password':
      return 'weak_password';
    case 'auth/invalid-email':
      return 'invalid_email';
    case 'auth/operation-not-allowed':
      return 'operation_not_allowed';
    case 'auth/too-many-requests':
      return 'too_many_requests';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'popup_closed';
    case 'auth/popup-blocked':
      return 'popup_blocked';
    case 'auth/network-request-failed':
      return 'network_error';
    case 'auth/user-disabled':
      return 'user_disabled';
    case 'auth/requires-recent-login':
      return 'requires_recent_login';
    default:
      return 'generic';
  }
}
