export type Locale = 'ar' | 'en';

export type Direction = 'rtl' | 'ltr';

export type ThemeMode = 'light' | 'dark' | 'system';

export type CurrencyCode = 'IQD' | 'USD';

export type RouteId =
  | 'home'
  | 'settings'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'admin-dashboard'
  | 'owner-dashboard'
  | 'member-dashboard';

export type AdminTabId = 'overview' | 'gyms' | 'subscriptions' | 'payments' | 'users' | 'payment-config' | 'logs';

export type OwnerTabId = 'overview' | 'gym' | 'members' | 'subscriptions' | 'payments' | 'messages' | 'attendance' | 'classes' | 'reports';

export type MemberTabId =
  | 'overview'
  | 'gym'
  | 'subscription'
  | 'payments'
  | 'messages'
  | 'classes'
  | 'attendance'
  | 'notifications'
  | 'profile';

export type AppEnvironment = 'development' | 'staging' | 'production';

export interface UserPreferences {
  locale: Locale;
  theme: ThemeMode;
  currency: CurrencyCode;
  timezone: string;
  sidebarCollapsed: boolean;
}

export interface IntegrationState {
  id: 'firebase-auth' | 'firestore' | 'backend-api' | 'capacitor';
  configured: boolean;
  connected: boolean;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  locale: 'ar',
  theme: 'system',
  currency: 'IQD',
  timezone: 'Asia/Baghdad',
  sidebarCollapsed: false,
};

export const SUPPORTED_TIMEZONES = ['Asia/Baghdad', 'UTC'] as const;
