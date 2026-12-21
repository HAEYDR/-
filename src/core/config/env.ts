import type { AppEnvironment } from '../../types/app';

export interface PublicEnvConfig {
  appEnv: AppEnvironment;
  apiBaseUrl: string | null;
  firebase: {
    apiKey: string | null;
    authDomain: string | null;
    projectId: string | null;
    storageBucket: string | null;
    messagingSenderId: string | null;
    appId: string | null;
  };
}

function readOptionalValue(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseAppEnv(value: unknown): AppEnvironment {
  if (value === 'production' || value === 'staging' || value === 'development') {
    return value;
  }
  return 'development';
}

/**
 * Extracts strictly non-secret public VITE_* environment values.
 * Works safely in both Vite browser bundles and Node test runners.
 */
export function parsePublicEnv(raw: Record<string, unknown> = {}): PublicEnvConfig {
  return {
    appEnv: parseAppEnv(raw.VITE_APP_ENV),
    apiBaseUrl: readOptionalValue(raw.VITE_API_BASE_URL),
    firebase: {
      apiKey: readOptionalValue(raw.VITE_FIREBASE_API_KEY),
      authDomain: readOptionalValue(raw.VITE_FIREBASE_AUTH_DOMAIN),
      projectId: readOptionalValue(raw.VITE_FIREBASE_PROJECT_ID),
      storageBucket: readOptionalValue(raw.VITE_FIREBASE_STORAGE_BUCKET),
      messagingSenderId: readOptionalValue(raw.VITE_FIREBASE_MESSAGING_SENDER_ID),
      appId: readOptionalValue(raw.VITE_FIREBASE_APP_ID),
    },
  };
}

export function isFirebasePublicConfigComplete(config: PublicEnvConfig): boolean {
  const { apiKey, authDomain, projectId, appId } = config.firebase;
  return Boolean(apiKey && authDomain && projectId && appId);
}

export function isBackendApiConfigured(config: PublicEnvConfig): boolean {
  return Boolean(config.apiBaseUrl);
}

function getRuntimeMetaEnv(): Record<string, unknown> {
  try {
    const meta = import.meta as unknown as { env?: Record<string, unknown> };
    return meta.env ?? {};
  } catch {
    return {};
  }
}

export const publicEnv: PublicEnvConfig = parsePublicEnv(getRuntimeMetaEnv());
