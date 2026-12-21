import { useEffect } from 'react';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Receipt,
  ScrollText,
  Settings,
  UserCircle,
  UserPlus,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { getDefaultRouteForRole } from '../../core/auth/rbac';
import type { RouteId } from '../../types/app';
import { useSignOutDialog } from '../auth/SignOutDialogProvider';
import { UserAvatar } from '../profile/UserAvatar';
import { BrandMark } from '../ui/BrandMark';

interface WorkspaceTabLink {
  id: string;
  label: string;
  icon: typeof Home;
}

export function Sidebar() {
  const {
    t,
    dir,
    activeRoute,
    dashboardTab,
    navigate,
    sidebarCollapsed,
    toggleSidebarCollapsed,
    mobileMenuOpen,
    setMobileMenuOpen,
  } = useApp();
  const { profile, firebaseUser, emailVerified } = useAuth();
  const { requestSignOut } = useSignOutDialog();

  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen, setMobileMenuOpen]);

  const renderNavButton = (
    key: string,
    label: string,
    Icon: typeof Home,
    isActive: boolean,
    onClick: () => void,
    collapsed: boolean
  ) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      aria-current={isActive ? 'page' : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={[
        'flex w-full min-h-[40px] items-center rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer',
        collapsed ? 'justify-center px-0' : 'gap-3 px-3 text-start',
        isActive
          ? 'bg-emerald-900/10 text-[#064E3B] dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'text-[#3F4A46] hover:bg-[#EFF1F2] hover:text-[#0B120F] dark:text-[#C7D0CC] dark:hover:bg-[#18211D] dark:hover:text-[#F4F7F5]',
      ].join(' ')}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      {!collapsed ? <span className="truncate whitespace-nowrap">{label}</span> : null}
    </button>
  );

  const renderRouteButton = (id: RouteId, label: string, Icon: typeof Home, collapsed: boolean) =>
    renderNavButton(id, label, Icon, activeRoute === id, () => navigate(id), collapsed);

  const getWorkspaceTabs = (): { route: RouteId; tabs: WorkspaceTabLink[] } | null => {
    if (!profile) {
      return null;
    }
    if (profile.role === 'super_admin') {
      return {
        route: 'admin-dashboard',
        tabs: [
          { id: 'overview', label: t.nav.adminTabs.overview, icon: LayoutDashboard },
          { id: 'gyms', label: t.nav.adminTabs.gyms, icon: Building2 },
          { id: 'subscriptions', label: t.nav.adminTabs.subscriptions, icon: CreditCard },
          { id: 'payments', label: t.nav.adminTabs.payments, icon: Receipt },
          { id: 'users', label: t.nav.adminTabs.users, icon: Users },
          { id: 'payment-config', label: t.nav.adminTabs.paymentConfig, icon: WalletCards },
          { id: 'logs', label: t.nav.adminTabs.logs, icon: ScrollText },
        ],
      };
    }
    if (profile.role === 'gym_owner') {
      return {
        route: 'owner-dashboard',
        tabs: [
          { id: 'overview', label: t.nav.ownerTabs.overview, icon: LayoutDashboard },
          { id: 'gym', label: t.nav.ownerTabs.gym, icon: Building2 },
          { id: 'members', label: t.nav.ownerTabs.members, icon: Users },
          { id: 'subscriptions', label: t.nav.ownerTabs.subscriptions, icon: CreditCard },
          { id: 'payments', label: t.nav.ownerTabs.payments, icon: Receipt },
          { id: 'messages', label: t.nav.ownerTabs.messages, icon: MessageSquare },
          { id: 'attendance', label: t.nav.ownerTabs.attendance, icon: ClipboardCheck },
          { id: 'classes', label: t.nav.ownerTabs.classes, icon: CalendarClock },
          { id: 'reports', label: t.nav.ownerTabs.reports, icon: BarChart3 },
        ],
      };
    }
    return {
      route: 'member-dashboard',
      tabs: [
        { id: 'overview', label: t.nav.memberTabs.overview, icon: LayoutDashboard },
        { id: 'gym', label: t.nav.memberTabs.gym, icon: Building2 },
        { id: 'subscription', label: t.nav.memberTabs.subscription, icon: CreditCard },
        { id: 'payments', label: t.nav.memberTabs.payments, icon: Receipt },
        { id: 'messages', label: t.nav.memberTabs.messages, icon: MessageSquare },
        { id: 'classes', label: t.nav.memberTabs.classes, icon: CalendarClock },
        { id: 'attendance', label: t.nav.memberTabs.attendance, icon: ClipboardCheck },
        { id: 'notifications', label: t.nav.memberTabs.notifications, icon: Bell },
        { id: 'profile', label: t.nav.memberTabs.profile, icon: UserCircle },
      ],
    };
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const collapsed = isMobileDrawer ? false : sidebarCollapsed;
    const workspace = getWorkspaceTabs();
    const defaultDashboardRoute = profile ? getDefaultRouteForRole(profile.role) : null;

    return (
      <div className="flex h-full flex-col bg-white dark:bg-[#121916] pt-safe pb-safe">
        <div
          className={[
            'flex h-16 shrink-0 items-center border-b border-[#E3E6E8] dark:border-[#232F29]',
            collapsed ? 'justify-center px-2' : 'justify-between gap-3 px-4',
          ].join(' ')}
        >
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex min-w-0 items-center gap-2.5 text-start cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] dark:focus-visible:outline-emerald-400 rounded-md"
            aria-label={t.brand.name}
          >
            <BrandMark />
            {!collapsed ? (
              <div className="min-w-0">
                <span className="block truncate text-base font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5] leading-tight">
                  {t.brand.name}
                </span>
                <span className="block truncate text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3] leading-tight">
                  {dir === 'rtl' ? t.brand.arabicName : 'Smart Gym SaaS'}
                </span>
              </div>
            ) : null}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label={t.nav.closeMenu}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#596460] hover:bg-[#EFF1F2] hover:text-[#0B120F] dark:text-[#9CA8A3] dark:hover:bg-[#18211D] dark:hover:text-[#F4F7F5] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}
        </div>

        <nav
          aria-label={isMobileDrawer ? t.nav.mobileNavigation : t.nav.primaryNavigation}
          className="flex-1 overflow-y-auto px-3 py-5 space-y-6"
        >
          {workspace ? (
            <div className="space-y-1">
              {!collapsed ? (
                <p className="px-3 pb-2 text-xs font-semibold text-[#596460] dark:text-[#9CA8A3]">
                  {t.nav.sectionWorkspace}
                </p>
              ) : null}
              {workspace.tabs.map((tab) =>
                renderNavButton(
                  `${workspace.route}:${tab.id}`,
                  tab.label,
                  tab.icon,
                  activeRoute === workspace.route && dashboardTab === tab.id,
                  () => navigate(workspace.route, tab.id),
                  collapsed
                )
              )}
            </div>
          ) : null}

          <div
            className={[
              'space-y-1',
              workspace ? 'border-t border-[#E3E6E8] pt-5 dark:border-[#232F29]' : '',
            ].join(' ')}
          >
            {!collapsed ? (
              <p className="px-3 pb-2 text-xs font-semibold text-[#596460] dark:text-[#9CA8A3]">
                {t.nav.sectionCore}
              </p>
            ) : null}
            {renderRouteButton('home', t.nav.home, Home, collapsed)}
            {renderRouteButton('settings', t.nav.settings, Settings, collapsed)}
          </div>

          <div className="border-t border-[#E3E6E8] pt-5 space-y-1 dark:border-[#232F29]">
            {!collapsed ? (
              <p className="px-3 pb-2 text-xs font-semibold text-[#596460] dark:text-[#9CA8A3]">
                {t.nav.sectionAccount}
              </p>
            ) : null}

            {profile && defaultDashboardRoute ? (
              <button
                type="button"
                onClick={requestSignOut}
                aria-label={collapsed ? t.nav.signOut : undefined}
                title={collapsed ? t.nav.signOut : undefined}
                className={[
                  'flex w-full min-h-[40px] items-center rounded-lg text-sm font-medium text-[#3F4A46] hover:bg-[#EFF1F2] hover:text-red-700 dark:text-[#C7D0CC] dark:hover:bg-[#18211D] dark:hover:text-red-400 transition-colors cursor-pointer',
                  collapsed ? 'justify-center px-0' : 'gap-3 px-3 text-start',
                ].join(' ')}
              >
                <LogOut className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                {!collapsed ? (
                  <span className="truncate whitespace-nowrap">{t.nav.signOut}</span>
                ) : null}
              </button>
            ) : (
              <>
                {renderRouteButton('login', t.nav.login, LogIn, collapsed)}
                {renderRouteButton('register', t.nav.register, UserPlus, collapsed)}
              </>
            )}
          </div>
        </nav>

        {!collapsed && profile ? (
          <div className="shrink-0 border-t border-[#E3E6E8] px-3 py-2.5 dark:border-[#232F29]">
            <button
              type="button"
              onClick={() =>
                profile.role === 'member'
                  ? navigate('member-dashboard', 'profile')
                  : navigate('settings')
              }
              className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-start transition-colors hover:bg-[#EFF1F2] dark:hover:bg-[#18211D] cursor-pointer min-w-0"
            >
              <UserAvatar
                name={profile.displayName}
                photoUrl={firebaseUser?.photoURL}
                size="sm"
              />
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                  {profile.displayName}
                </p>
                <p className="truncate text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {t.roles[profile.role]} ·{' '}
                  <span
                    className={
                      emailVerified
                        ? 'font-medium text-emerald-700 dark:text-emerald-400'
                        : 'font-medium text-amber-700 dark:text-amber-400'
                    }
                  >
                    {emailVerified ? t.statuses.verified : t.statuses.unverified}
                  </span>
                </p>
              </div>
            </button>
          </div>
        ) : null}

        {!isMobileDrawer ? (
          <div className="shrink-0 border-t border-[#E3E6E8] p-3 dark:border-[#232F29]">
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-label={collapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
              className={[
                'flex w-full min-h-[38px] items-center rounded-lg text-xs font-medium text-[#596460] hover:bg-[#EFF1F2] hover:text-[#0B120F] dark:text-[#9CA8A3] dark:hover:bg-[#18211D] dark:hover:text-[#F4F7F5] transition-colors cursor-pointer',
                collapsed ? 'justify-center px-0' : 'gap-2.5 px-3',
              ].join(' ')}
            >
              {collapsed ? (
                dir === 'rtl' ? (
                  <PanelRightOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <PanelLeftOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                )
              ) : (
                <>
                  {dir === 'rtl' ? (
                    <PanelRightClose className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <PanelLeftClose className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate whitespace-nowrap">{t.nav.collapseSidebar}</span>
                </>
              )}
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  const closedTranslate = dir === 'rtl' ? 'translate-x-full' : '-translate-x-full';

  return (
    <>
      <aside
        className={[
          'hidden lg:flex lg:shrink-0 lg:flex-col border-e border-[#E3E6E8] dark:border-[#232F29] transition-[width] duration-200',
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[264px]',
        ].join(' ')}
      >
        <div className="sticky top-0 h-dvh w-full">{renderSidebarBody(false)}</div>
      </aside>

      <div
        className={[
          'fixed inset-0 z-50 lg:hidden transition-opacity duration-200',
          mobileMenuOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        ].join(' ')}
        aria-hidden={!mobileMenuOpen}
      >
        <div
          className="absolute inset-0 bg-[#0B120F]/50 backdrop-blur-[1px]"
          onClick={() => setMobileMenuOpen(false)}
        />
        <aside
          className={[
            'absolute inset-y-0 start-0 w-[280px] max-w-[85vw] border-e border-[#E3E6E8] dark:border-[#232F29] shadow-xl',
            'transition-transform duration-200 ease-out',
            mobileMenuOpen ? 'translate-x-0' : closedTranslate,
          ].join(' ')}
        >
          {renderSidebarBody(true)}
        </aside>
      </div>
    </>
  );
}
