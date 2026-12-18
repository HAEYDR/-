
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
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
  const authInstance = getFirebaseAuthSafe();

  if (!authInstance) {
    throw new Error('Firebase Auth configuration is unavailable.');
  }

  if (Capacitor.isNativePlatform()) {
    const result = await FirebaseAuthentication.signInWithGoogle({
      skipNativeAuth: true,
    });

    const idToken = result.credential?.idToken;

    if (!idToken) {
      throw new Error('Google did not return an ID token.');
    }

    const credential = GoogleAuthProvider.credential(idToken);

    return await signInWithCredential(authInstance, credential);
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  return await signInWithPopup(authInstance, provider);
};

export const logOutFirebase = async (): Promise<void> => {
  const authInstance = getFirebaseAuthSafe();

  try {
    if (authInstance) {
      await signOut(authInstance);
    }

    if (Capacitor.isNativePlatform()) {
      await FirebaseAuthentication.signOut();
    }
  } catch (error) {
    console.warn('Firebase sign out:', error);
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
