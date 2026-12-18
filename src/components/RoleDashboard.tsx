import React, { Suspense, lazy, useState } from 'react';
import {
  LayoutDashboard,
  Menu,
  Moon,
  Settings,
  Sun,
  User,
  X,
} from 'lucide-react';
import type { AppLang } from '../i18n/translations';
import { ROLE_LABELS } from '../i18n/translations';
import type { AuthUser } from '../types/auth';
import { AccountProfileView } from './AccountProfileView';
import { AccountSettingsView } from './AccountSettingsView';
import { BrandMark } from './BrandMark';
import { ErrorBoundary } from './ErrorBoundary';
import { HeaderActionsMenu } from './HeaderActionsMenu';
import { LegalModal } from './LegalModal';
import { LogoutConfirmModal } from './LogoutConfirmModal';
import { NotificationsDrawer } from './NotificationsDrawer';
import { PWAInstallButton } from './PWAInstallButton';
import { SidebarUserCard } from './SidebarUserCard';
import { SupportHelpModal } from './SupportHelpModal';

const SuperAdminDashboard = lazy(() =>
  import('./SuperAdminDashboard').then((m) => ({ default: m.SuperAdminDashboard })),
);
const GymOwnerDashboard = lazy(() =>
  import('./GymOwnerDashboard').then((m) => ({ default: m.GymOwnerDashboard })),
);
const TrainerDashboard = lazy(() =>
  import('./TrainerDashboard').then((m) => ({ default: m.TrainerDashboard })),
);
const MemberAppDashboard = lazy(() =>
  import('./MemberAppDashboard').then((m) => ({ default: m.MemberAppDashboard })),
);

interface RoleDashboardProps {
  user: AuthUser;
  lang: AppLang;
  theme: 'dark' | 'light';
  onThemeChange: (next: 'dark' | 'light') => Promise<void>;
  onLangChange: (next: AppLang) => Promise<void>;
  onUserUpdated: (next: AuthUser) => void;
  onLogout: (allDevices: boolean) => Promise<void>;
}

export const RoleDashboard: React.FC<RoleDashboardProps> = ({
  user,
  lang,
  theme,
  onThemeChange,
  onLangChange,
  onUserUpdated,
  onLogout,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'workspace' | 'profile' | 'settings'>('workspace');
  const [settingsFocus, setSettingsFocus] = useState<'appearance' | 'notifications' | 'security' | null>(null);
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);

  const roleLabel = ROLE_LABELS[user.roleKey]?.[lang] || user.roleNameAr;

  const handleConfirmLogout = async (allDevices: boolean) => {
    setLoggingOut(true);
    try {
      await onLogout(allDevices);
    } finally {
      setLoggingOut(false);
      setLogoutModalOpen(false);
    }
  };

  const handleOpenHelp = () => {
    if (user.roleKey === 'super_admin') {
      setViewMode('workspace');
      setActiveTab('tickets');
    } else if (user.roleKey === 'gym_owner') {
      setViewMode('workspace');
      setActiveTab('support');
    } else {
      setSupportModalOpen(true);
    }
  };

  const handleOpenNotificationsSettings = () => {
    if (user.roleKey === 'gym_owner' || user.roleKey === 'gym_staff') {
      setViewMode('workspace');
      setActiveTab('notifications');
    } else {
      setSettingsFocus('notifications');
      setViewMode('settings');
    }
  };

  return (
    <div className="min-h-screen flex overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 start-0 z-50 w-64 border-e border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen
            ? 'translate-x-0'
            : lang === 'ar'
              ? 'translate-x-full'
              : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 h-16">
            <div className="flex items-center gap-2.5">
              <BrandMark className="w-8 h-8 shrink-0" />
              <span className="text-base font-extrabold tracking-tight whitespace-nowrap">
                Gym Manager
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg p-1.5 text-slate-500 lg:hidden"
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            <button
              type="button"
              onClick={() => {
                setViewMode('workspace');
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-semibold transition ${
                viewMode === 'workspace'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" />
              <span>{lang === 'ar' ? 'لوحة العمل الرئيسية' : 'Workspace'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('profile');
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-semibold transition ${
                viewMode === 'profile'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <User className="h-4 w-4 shrink-0" />
              <span>{lang === 'ar' ? 'الملف الشخصي' : 'My Profile'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsFocus(null);
                setViewMode('settings');
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-semibold transition ${
                viewMode === 'settings'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              <span>{lang === 'ar' ? 'الإعدادات والأمان' : 'Settings & Security'}</span>
            </button>
          </nav>
        </div>

        <SidebarUserCard
          user={user}
          lang={lang}
          onOpenProfile={() => {
            setViewMode('profile');
            setSidebarOpen(false);
          }}
          onOpenSettings={() => {
            setSettingsFocus(null);
            setViewMode('settings');
            setSidebarOpen(false);
          }}
          onRequestLogout={() => setLogoutModalOpen(true)}
        />
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 lg:hidden shrink-0"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            {user.gymLogoUrl ? (
              <img
                src={user.gymLogoUrl}
                alt={user.gymName || 'Gym'}
                className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 object-cover bg-white shrink-0"
              />
            ) : null}
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {user.roleKey === 'super_admin'
                  ? (lang === 'ar' ? 'لوحة المالك الرئيسي للمنصة' : 'Platform Owner Console')
                  : user.gymName || 'Gym Manager Iraq'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {roleLabel}
                {user.isDemo ? (lang === 'ar' ? ' · وضع المعاينة' : ' · Demo Mode') : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton lang={lang} compact />

            <button
              type="button"
              onClick={() => void onThemeChange(theme === 'dark' ? 'light' : 'dark')}
              aria-label={lang === 'ar' ? 'تبديل الوضع الليلي والنهاري' : 'Toggle theme'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => void onLangChange(lang === 'ar' ? 'en' : 'ar')}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap"
            >
              {lang === 'ar' ? 'EN' : 'AR'}
            </button>

            <NotificationsDrawer
              lang={lang}
              onNavigate={(targetTab) => {
                setViewMode('workspace');
                setActiveTab(targetTab);
              }}
            />

            <HeaderActionsMenu
              user={user}
              lang={lang}
              onOpenProfile={() => setViewMode('profile')}
              onOpenAccountSettings={() => {
                setSettingsFocus(null);
                setViewMode('settings');
              }}
              onOpenAppSettings={() => {
                setSettingsFocus('appearance');
                setViewMode('settings');
              }}
              onOpenNotificationsSettings={handleOpenNotificationsSettings}
              onOpenHelp={handleOpenHelp}
              onOpenPrivacy={() => setPrivacyOpen(true)}
              onRequestLogout={() => setLogoutModalOpen(true)}
              onNavigateSuperAdminTab={
                user.roleKey === 'super_admin'
                  ? (tab) => {
                      setViewMode('workspace');
                      setActiveTab(tab);
                    }
                  : undefined
              }
            />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {viewMode === 'profile' ? (
            <AccountProfileView user={user} lang={lang} onUserUpdated={onUserUpdated} />
          ) : viewMode === 'settings' ? (
            <AccountSettingsView
              user={user}
              lang={lang}
              theme={theme}
              focusSection={settingsFocus}
              onThemeChange={onThemeChange}
              onLangChange={onLangChange}
              onUserUpdated={onUserUpdated}
              onLogoutAll={() => handleConfirmLogout(true)}
            />
          ) : (
            <ErrorBoundary
              lang={lang}
              resetKey={`${user.roleKey}:${viewMode}:${activeTab}`}
              onReset={() => {
                setViewMode('workspace');
                setActiveTab('overview');
              }}
            >
              <Suspense
                fallback={
                  <div className="p-6 text-sm text-slate-500">
                    {lang === 'ar' ? 'جاري تحميل لوحة التحكم...' : 'Loading dashboard...'}
                  </div>
                }
              >
                {user.roleKey === 'super_admin' ? (
                  <SuperAdminDashboard lang={lang} activeTab={activeTab} onTabChange={setActiveTab} />
                ) : user.roleKey === 'gym_owner' || user.roleKey === 'gym_staff' ? (
                  <GymOwnerDashboard
                    user={user}
                    lang={lang}
                    activeTab={activeTab}
                    onTabChange={setActiveTab}
                    onUserUpdated={onUserUpdated}
                  />
                ) : user.roleKey === 'trainer' ? (
                  <TrainerDashboard lang={lang} activeTab={activeTab} onTabChange={setActiveTab} />
                ) : (
                  <MemberAppDashboard lang={lang} activeTab={activeTab} onTabChange={setActiveTab} />
                )}
              </Suspense>
            </ErrorBoundary>
          )}
        </main>
      </div>

      <LogoutConfirmModal
        open={logoutModalOpen}
        lang={lang}
        loading={loggingOut}
        onConfirmCurrent={() => void handleConfirmLogout(false)}
        onConfirmAll={() => void handleConfirmLogout(true)}
        onClose={() => setLogoutModalOpen(false)}
      />

      <LegalModal
        open={privacyOpen}
        mode="privacy"
        lang={lang}
        onClose={() => setPrivacyOpen(false)}
      />

      <SupportHelpModal
        open={supportModalOpen}
        lang={lang}
        onClose={() => setSupportModalOpen(false)}
      />
    </div>
  );
};
