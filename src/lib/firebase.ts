import { Capacitor } from '@capacitor/core';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

let cachedAuth: Auth | null = null;

function hasValidFirebaseConfig(): boolean {
  return Boolean(
    firebaseConfig &&
      typeof firebaseConfig.apiKey === 'string' &&
      firebaseConfig.apiKey.trim().length > 0 &&
      typeof firebaseConfig.projectId === 'string' &&
      firebaseConfig.projectId.trim().length > 0 &&
      typeof firebaseConfig.appId === 'string' &&
      firebaseConfig.appId.trim().length > 0,
  );
}

export function getFirebaseAuthSafe(): Auth | null {
  if (cachedAuth) return cachedAuth;
  if (!hasValidFirebaseConfig()) return null;
  try {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    cachedAuth = getAuth(app);
    return cachedAuth;
  } catch (error) {
    console.warn('Firebase initialization skipped:', error);
    return null;
  }
}

export const signInWithGoogle = async () => {
  if (Capacitor.isNativePlatform()) {
    throw new Error(
      'تسجيل الدخول عبر نافذة Google المنبثقة غير مدعوم داخل تطبيق Android مباشرة؛ يرجى تسجيل الدخول بالبريد الإلكتروني أو الهاتف وكلمة المرور.',
    );
  }
  const authInstance = getFirebaseAuthSafe();
  if (!authInstance) {
    throw new Error('Firebase Auth configuration is unavailable.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(authInstance, provider);
};

export const logOutFirebase = async (): Promise<void> => {
  const authInstance = getFirebaseAuthSafe();
  if (!authInstance) return;
  try {
    await signOut(authInstance);
  } catch {
    // ignore signOut failure when offline or uninitialized
  }
};

export async function getFreshFirebaseIdToken(): Promise<string | null> {
  const authInstance = getFirebaseAuthSafe();
  if (!authInstance) return null;
  try {
    await authInstance.authStateReady();
    if (!authInstance.currentUser) return null;
    return await authInstance.currentUser.getIdToken();
  } catch {
    return null;
  }
}
