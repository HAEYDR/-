import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, testFirestoreConnection } from '../core/firebase/client';
import { logger } from '../core/logger/logger';
import {
  ensureUserProfile,
  fetchUserProfile,
  getPendingProfileEnsure,
  isAuthFlowInFlight,
  refreshAuthUserVerification,
  signOutCurrentUser,
  syncProfileEmailVerified,
} from '../core/services/authService';
import { isSuperAdminEmail } from '../core/auth/rbac';
import { shouldAutoRefreshVerification } from '../core/auth/verification';
import type { SelfRegistrationRole, UserProfileRecord } from '../types/auth';

function extractProviderIds(user: User | null): string[] {
  if (!user) {
    return [];
  }
  return user.providerData
    .map((entry) => entry.providerId)
    .filter((id): id is string => Boolean(id));
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfileRecord | null;
  emailVerified: boolean;
  providerIds: string[];
  sessionEpoch: number;
  authReady: boolean;
  profileLoading: boolean;
  needsRoleOnboarding: boolean;
  signingOut: boolean;
  setProfile: (profile: UserProfileRecord | null) => void;
  refreshProfile: () => Promise<UserProfileRecord | null>;
  refreshVerification: () => Promise<boolean>;
  completeGoogleOnboarding: (role: SelfRegistrationRole) => Promise<UserProfileRecord>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfileState] = useState<UserProfileRecord | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [providerIds, setProviderIds] = useState<string[]>([]);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [needsRoleOnboarding, setNeedsRoleOnboarding] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const autoRefreshInFlightRef = useRef(false);
  const lastAutoRefreshAtRef = useRef(0);

  const setProfile = useCallback((next: UserProfileRecord | null) => {
    setProfileState(next);
    if (next) {
      setNeedsRoleOnboarding(false);
      setEmailVerified(Boolean(auth.currentUser?.emailVerified ?? next.emailVerified));
      setProviderIds(extractProviderIds(auth.currentUser));
    }
  }, []);

  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      setEmailVerified(Boolean(user?.emailVerified));
      setProviderIds(extractProviderIds(user));

      if (!user) {
        setProfileState(null);
        setNeedsRoleOnboarding(false);
        setProfileLoading(false);
        setAuthReady(true);
        return;
      }

      // Skip concurrent lookup while registerWithEmail/signInWithEmail/signInWithGoogle owns the flow.
      if (isAuthFlowInFlight()) {
        setAuthReady(true);
        return;
      }

      setProfileLoading(true);
      try {
        const inflight = getPendingProfileEnsure(user.uid);
        const existing = inflight ? await inflight : await fetchUserProfile(user.uid);
        if (!active) return;
        if (existing) {
          const synced = inflight ? existing : await syncProfileEmailVerified(user, existing);
          if (!active) return;
          setProfileState(synced);
          setNeedsRoleOnboarding(false);
        } else if (isSuperAdminEmail(user.email, user.emailVerified)) {
          const adminProfile = await ensureUserProfile(user, {
            requestedRole: 'member',
            displayName: user.displayName ?? undefined,
          });
          if (!active) return;
          setProfileState(adminProfile);
          setNeedsRoleOnboarding(false);
        } else {
          setProfileState(null);
          setNeedsRoleOnboarding(true);
        }
      } catch (error) {
        if (!active) return;
        logger.error('auth', 'Failed to load user profile', { error });
        setProfileState(null);
      } finally {
        if (active) {
          setProfileLoading(false);
          setAuthReady(true);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const refreshProfile = useCallback(async (): Promise<UserProfileRecord | null> => {
    const user = auth.currentUser;
    if (!user) {
      setProfileState(null);
      setNeedsRoleOnboarding(false);
      setEmailVerified(false);
      setProviderIds([]);
      return null;
    }
    const latest = await fetchUserProfile(user.uid);
    if (latest) {
      const synced = await syncProfileEmailVerified(user, latest);
      setProfileState(synced);
      setNeedsRoleOnboarding(false);
      setEmailVerified(Boolean(user.emailVerified));
      setProviderIds(extractProviderIds(user));
      return synced;
    }
    if (!isSuperAdminEmail(user.email, user.emailVerified)) {
      setProfileState(null);
      setNeedsRoleOnboarding(true);
    }
    return null;
  }, []);

  const refreshVerification = useCallback(async (): Promise<boolean> => {
    const result = await refreshAuthUserVerification(profile);
    if (result.profile) {
      setProfileState(result.profile);
    }
    setEmailVerified(result.emailVerified);
    setProviderIds(extractProviderIds(auth.currentUser));
    if (auth.currentUser) {
      setFirebaseUser(auth.currentUser);
    }
    return result.emailVerified;
  }, [profile]);

  // Event-driven auto-refresh when the user returns from checking their email inbox.
  useEffect(() => {
    const handleReturnToApp = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      const now = Date.now();
      if (now - lastAutoRefreshAtRef.current < 3000) {
        return;
      }
      if (
        !shouldAutoRefreshVerification({
          hasUser: Boolean(auth.currentUser),
          emailVerified,
          isBusy: autoRefreshInFlightRef.current || signingOut,
        })
      ) {
        return;
      }
      autoRefreshInFlightRef.current = true;
      lastAutoRefreshAtRef.current = now;
      void refreshVerification()
        .catch((error) => {
          logger.warn('auth', 'Auto-refresh verification check deferred', { error });
        })
        .finally(() => {
          autoRefreshInFlightRef.current = false;
        });
    };

    window.addEventListener('focus', handleReturnToApp);
    document.addEventListener('visibilitychange', handleReturnToApp);
    return () => {
      window.removeEventListener('focus', handleReturnToApp);
      document.removeEventListener('visibilitychange', handleReturnToApp);
    };
  }, [emailVerified, signingOut, refreshVerification]);

  const completeGoogleOnboarding = useCallback(
    async (role: SelfRegistrationRole): Promise<UserProfileRecord> => {
      const user = auth.currentUser;
      if (!user) {
        throw new Error('No authenticated user found.');
      }
      const created = await ensureUserProfile(user, {
        requestedRole: role,
        displayName: user.displayName ?? undefined,
      });
      setProfileState(created);
      setEmailVerified(Boolean(user.emailVerified));
      setProviderIds(extractProviderIds(user));
      setNeedsRoleOnboarding(false);
      return created;
    },
    []
  );

  const signOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await signOutCurrentUser();
    } finally {
      setFirebaseUser(null);
      setProfileState(null);
      setEmailVerified(false);
      setProviderIds([]);
      setNeedsRoleOnboarding(false);
      setSessionEpoch((prev) => prev + 1);
      setSigningOut(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      emailVerified,
      providerIds,
      sessionEpoch,
      authReady,
      profileLoading,
      needsRoleOnboarding,
      signingOut,
      setProfile,
      refreshProfile,
      refreshVerification,
      completeGoogleOnboarding,
      signOut,
    }),
    [
      firebaseUser,
      profile,
      emailVerified,
      providerIds,
      sessionEpoch,
      authReady,
      profileLoading,
      needsRoleOnboarding,
      signingOut,
      setProfile,
      refreshProfile,
      refreshVerification,
      completeGoogleOnboarding,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
