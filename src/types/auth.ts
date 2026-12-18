export type UserRoleKey =
  | 'super_admin'
  | 'gym_owner'
  | 'gym_staff'
  | 'trainer'
  | 'member';

export interface NotificationPrefs {
  emailAlerts?: boolean;
  expiryReminders?: boolean;
  bookingAlerts?: boolean;
  systemUpdates?: boolean;
}

export interface AuthUser {
  id: number;
  uid?: string | null;
  roleId: number;
  roleKey: UserRoleKey;
  roleNameAr: string;
  roleNameEn: string;
  gymId: number | null;
  gymName: string | null;
  gymStatus: string | null;
  gymCity?: string | null;
  gymAddress?: string | null;
  gymPhone?: string | null;
  gymEmail?: string | null;
  gymLogoUrl?: string | null;
  gymInviteCode?: string | null;
  branchesCount?: number;
  fullName: string;
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  hasUploadedAvatar?: boolean;
  preferredLang: 'ar' | 'en';
  themePreference: 'dark' | 'light';
  notificationPrefs?: NotificationPrefs;
  isDemo: boolean;
  createdAt?: string | null;
  permissions: string[];
}

export interface DemoAccountPreset {
  id: number;
  roleKey: UserRoleKey;
  roleNameAr: string;
  roleNameEn: string;
  fullName: string;
  email: string | null;
  gymName: string | null;
}

export interface NotificationItem {
  id: number;
  gymId: number | null;
  recipientUserId: number | null;
  targetScope: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'alert' | string;
  isRead: boolean;
  createdAt: string;
}
