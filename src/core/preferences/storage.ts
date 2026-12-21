import {
  DEFAULT_PREFERENCES,
  SUPPORTED_TIMEZONES,
  type CurrencyCode,
  type Locale,
  type ThemeMode,
  type UserPreferences,
} from '../../types/app';
import { logger } from '../logger/logger';

export const STORAGE_KEYS = {
  locale: 'gym_iraq_locale',
  theme: 'gym_iraq_theme',
  currency: 'gym_iraq_currency',
  timezone: 'gym_iraq_timezone',
  sidebarCollapsed: 'gym_iraq_sidebar_collapsed',
} as const;

function readStorage(key: string): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage.getItem(key);
  } catch (error) {
    logger.warn('storage', 'Unable to read localStorage key', { key, error });
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(key, value);
  } catch (error) {
    logger.warn('storage', 'Unable to write localStorage key', { key, error });
  }
}

export function loadPreferences(): UserPreferences {
  const rawLocale = readStorage(STORAGE_KEYS.locale);
  const rawTheme = readStorage(STORAGE_KEYS.theme);
  const rawCurrency = readStorage(STORAGE_KEYS.currency);
  const rawTimezone = readStorage(STORAGE_KEYS.timezone);
  const rawCollapsed = readStorage(STORAGE_KEYS.sidebarCollapsed);

  const locale: Locale =
    rawLocale === 'en' || rawLocale === 'ar' ? rawLocale : DEFAULT_PREFERENCES.locale;
  const theme: ThemeMode =
    rawTheme === 'light' || rawTheme === 'dark' || rawTheme === 'system'
      ? rawTheme
      : DEFAULT_PREFERENCES.theme;
  const currency: CurrencyCode =
    rawCurrency === 'USD' || rawCurrency === 'IQD'
      ? rawCurrency
      : DEFAULT_PREFERENCES.currency;
  const timezone = (SUPPORTED_TIMEZONES as readonly string[]).includes(rawTimezone ?? '')
    ? (rawTimezone as string)
    : DEFAULT_PREFERENCES.timezone;
  const sidebarCollapsed =
    rawCollapsed === 'true'
      ? true
      : rawCollapsed === 'false'
        ? false
        : DEFAULT_PREFERENCES.sidebarCollapsed;

  return { locale, theme, currency, timezone, sidebarCollapsed };
}

export function savePreference<K extends keyof UserPreferences>(
  key: K,
  value: UserPreferences[K]
): void {
  writeStorage(STORAGE_KEYS[key], String(value));
}

export function resetPreferencesStorage(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    for (const storageKey of Object.values(STORAGE_KEYS)) {
      window.localStorage.removeItem(storageKey);
    }
  } catch (error) {
    logger.warn('storage', 'Unable to reset preferences storage', { error });
  }
}

export const SESSION_STORAGE_PREFIX = 'gym_iraq_session_';

/**
 * Clears session-scoped client storage on sign-out while preserving user UI
 * preferences (language, theme, regional defaults).
 */
export function clearSessionArtifacts(storage?: {
  sessionStorage?: Pick<Storage, 'clear'>;
  localStorage?: Pick<Storage, 'length' | 'key' | 'removeItem'>;
}): void {
  const sessionStore =
    storage?.sessionStorage ?? (typeof window !== 'undefined' ? window.sessionStorage : undefined);
  const localStore =
    storage?.localStorage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);

  if (sessionStore) {
    try {
      sessionStore.clear();
    } catch (error) {
      logger.warn('storage', 'Unable to clear sessionStorage on sign-out', { error });
    }
  }

  if (localStore) {
    try {
      const keysToRemove: string[] = [];
      for (let idx = 0; idx < localStore.length; idx += 1) {
        const key = localStore.key(idx);
        if (key && key.startsWith(SESSION_STORAGE_PREFIX)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        localStore.removeItem(key);
      }
    } catch (error) {
      logger.warn('storage', 'Unable to clear session keys from localStorage', { error });
    }
  }
}
