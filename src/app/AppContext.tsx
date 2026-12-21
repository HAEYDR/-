import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getDictionary, getDirection, type TranslationDictionary } from '../core/i18n';
import { logger } from '../core/logger/logger';
import {
  loadPreferences,
  resetPreferencesStorage,
  savePreference,
} from '../core/preferences/storage';
import {
  DEFAULT_PREFERENCES,
  type CurrencyCode,
  type Direction,
  type Locale,
  type RouteId,
  type ThemeMode,
  type UserPreferences,
} from '../types/app';

interface AppContextValue {
  locale: Locale;
  dir: Direction;
  t: TranslationDictionary;
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  currency: CurrencyCode;
  timezone: string;
  sidebarCollapsed: boolean;
  mobileMenuOpen: boolean;
  activeRoute: RouteId;
  dashboardTab: string;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  setTheme: (theme: ThemeMode) => void;
  setCurrency: (currency: CurrencyCode) => void;
  setTimezone: (timezone: string) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setMobileMenuOpen: (open: boolean) => void;
  setDashboardTab: (tab: string) => void;
  navigate: (route: RouteId, tab?: string) => void;
  resetPreferences: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const VALID_ROUTES: readonly RouteId[] = [
  'home',
  'settings',
  'login',
  'register',
  'forgot-password',
  'admin-dashboard',
  'owner-dashboard',
  'member-dashboard',
];

function readRouteFromHash(): RouteId {
  if (typeof window === 'undefined') {
    return 'home';
  }
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if ((VALID_ROUTES as readonly string[]).includes(raw)) {
    return raw as RouteId;
  }
  return 'home';
}

function getSystemDarkPreference(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemDarkPreference());
  const [activeRoute, setActiveRoute] = useState<RouteId>(() => readRouteFromHash());
  const [dashboardTab, setDashboardTab] = useState<string>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const dir = getDirection(preferences.locale);
  const t = useMemo(() => getDictionary(preferences.locale), [preferences.locale]);

  const resolvedTheme: 'light' | 'dark' =
    preferences.theme === 'system' ? (systemDark ? 'dark' : 'light') : preferences.theme;

  useEffect(() => {
    document.documentElement.lang = preferences.locale;
    document.documentElement.dir = dir;
  }, [preferences.locale, dir]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  }, [resolvedTheme]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleHashChange = () => {
      setActiveRoute(readRouteFromHash());
      setMobileMenuOpen(false);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const updatePreference = useCallback(
    <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
      setPreferences((prev) => ({ ...prev, [key]: value }));
      savePreference(key, value);
      logger.info('preferences', `Updated ${key}`, { key, value });
    },
    []
  );

  const setLocale = useCallback(
    (locale: Locale) => updatePreference('locale', locale),
    [updatePreference]
  );

  const toggleLocale = useCallback(() => {
    const next: Locale = preferences.locale === 'ar' ? 'en' : 'ar';
    updatePreference('locale', next);
  }, [preferences.locale, updatePreference]);

  const setTheme = useCallback(
    (theme: ThemeMode) => updatePreference('theme', theme),
    [updatePreference]
  );

  const setCurrency = useCallback(
    (currency: CurrencyCode) => updatePreference('currency', currency),
    [updatePreference]
  );

  const setTimezone = useCallback(
    (timezone: string) => updatePreference('timezone', timezone),
    [updatePreference]
  );

  const setSidebarCollapsed = useCallback(
    (collapsed: boolean) => updatePreference('sidebarCollapsed', collapsed),
    [updatePreference]
  );

  const toggleSidebarCollapsed = useCallback(() => {
    updatePreference('sidebarCollapsed', !preferences.sidebarCollapsed);
  }, [preferences.sidebarCollapsed, updatePreference]);

  const navigate = useCallback((route: RouteId, tab?: string) => {
    setActiveRoute(route);
    if (tab) {
      setDashboardTab(tab);
    } else if (route === 'member-dashboard') {
      setDashboardTab('overview');
    } else if (route === 'owner-dashboard' || route === 'admin-dashboard') {
      setDashboardTab('overview');
    }
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      const targetHash = route === 'home' ? '#/' : `#/${route}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    logger.info('navigation', 'Route changed', { route, tab });
  }, []);

  const resetPreferences = useCallback(() => {
    resetPreferencesStorage();
    setPreferences(DEFAULT_PREFERENCES);
    logger.info('preferences', 'Reset local preferences to defaults');
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      locale: preferences.locale,
      dir,
      t,
      theme: preferences.theme,
      resolvedTheme,
      currency: preferences.currency,
      timezone: preferences.timezone,
      sidebarCollapsed: preferences.sidebarCollapsed,
      mobileMenuOpen,
      activeRoute,
      dashboardTab,
      setLocale,
      toggleLocale,
      setTheme,
      setCurrency,
      setTimezone,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
      setMobileMenuOpen,
      setDashboardTab,
      navigate,
      resetPreferences,
    }),
    [
      preferences,
      dir,
      t,
      resolvedTheme,
      mobileMenuOpen,
      activeRoute,
      dashboardTab,
      setLocale,
      toggleLocale,
      setTheme,
      setCurrency,
      setTimezone,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
      navigate,
      resetPreferences,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within AppProvider');
  }
  return ctx;
}
