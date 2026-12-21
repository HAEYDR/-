import {
  Building2,
  CalendarClock,
  Home,
  LayoutDashboard,
  LogIn,
  Receipt,
  Settings,
  UserCircle,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';

interface MobileNavItem {
  key: string;
  label: string;
  icon: typeof Home;
  isActive: boolean;
  onClick: () => void;
}

export function MobileBottomNav() {
  const { t, activeRoute, dashboardTab, navigate } = useApp();
  const { profile } = useAuth();

  let items: MobileNavItem[];

  if (!profile) {
    items = [
      {
        key: 'home',
        label: t.nav.home,
        icon: Home,
        isActive: activeRoute === 'home',
        onClick: () => navigate('home'),
      },
      {
        key: 'login',
        label: t.nav.login,
        icon: LogIn,
        isActive: activeRoute === 'login',
        onClick: () => navigate('login'),
      },
      {
        key: 'register',
        label: t.nav.register,
        icon: UserPlus,
        isActive: activeRoute === 'register',
        onClick: () => navigate('register'),
      },
      {
        key: 'settings',
        label: t.nav.settings,
        icon: Settings,
        isActive: activeRoute === 'settings',
        onClick: () => navigate('settings'),
      },
    ];
  } else if (profile.role === 'super_admin') {
    items = [
      {
        key: 'overview',
        label: t.nav.adminTabs.overview,
        icon: LayoutDashboard,
        isActive: activeRoute === 'admin-dashboard' && dashboardTab === 'overview',
        onClick: () => navigate('admin-dashboard', 'overview'),
      },
      {
        key: 'gyms',
        label: t.nav.adminTabs.gyms,
        icon: Building2,
        isActive: activeRoute === 'admin-dashboard' && dashboardTab === 'gyms',
        onClick: () => navigate('admin-dashboard', 'gyms'),
      },
      {
        key: 'payments',
        label: t.nav.adminTabs.payments,
        icon: Receipt,
        isActive: activeRoute === 'admin-dashboard' && dashboardTab === 'payments',
        onClick: () => navigate('admin-dashboard', 'payments'),
      },
      {
        key: 'settings',
        label: t.nav.settings,
        icon: Settings,
        isActive: activeRoute === 'settings',
        onClick: () => navigate('settings'),
      },
    ];
  } else if (profile.role === 'gym_owner') {
    items = [
      {
        key: 'overview',
        label: t.nav.ownerTabs.overview,
        icon: LayoutDashboard,
        isActive: activeRoute === 'owner-dashboard' && dashboardTab === 'overview',
        onClick: () => navigate('owner-dashboard', 'overview'),
      },
      {
        key: 'members',
        label: t.nav.ownerTabs.members,
        icon: Users,
        isActive: activeRoute === 'owner-dashboard' && dashboardTab === 'members',
        onClick: () => navigate('owner-dashboard', 'members'),
      },
      {
        key: 'payments',
        label: t.nav.ownerTabs.payments,
        icon: Receipt,
        isActive: activeRoute === 'owner-dashboard' && dashboardTab === 'payments',
        onClick: () => navigate('owner-dashboard', 'payments'),
      },
      {
        key: 'settings',
        label: t.nav.settings,
        icon: Settings,
        isActive: activeRoute === 'settings',
        onClick: () => navigate('settings'),
      },
    ];
  } else {
    items = [
      {
        key: 'overview',
        label: t.nav.memberTabs.overview,
        icon: LayoutDashboard,
        isActive: activeRoute === 'member-dashboard' && dashboardTab === 'overview',
        onClick: () => navigate('member-dashboard', 'overview'),
      },
      {
        key: 'classes',
        label: t.nav.memberTabs.classes,
        icon: CalendarClock,
        isActive: activeRoute === 'member-dashboard' && dashboardTab === 'classes',
        onClick: () => navigate('member-dashboard', 'classes'),
      },
      {
        key: 'payments',
        label: t.nav.memberTabs.payments,
        icon: Receipt,
        isActive: activeRoute === 'member-dashboard' && dashboardTab === 'payments',
        onClick: () => navigate('member-dashboard', 'payments'),
      },
      {
        key: 'profile',
        label: t.nav.memberTabs.profile,
        icon: UserCircle,
        isActive: activeRoute === 'member-dashboard' && dashboardTab === 'profile',
        onClick: () => navigate('member-dashboard', 'profile'),
      },
    ];
  }

  return (
    <nav
      aria-label={`${t.nav.mobileNavigation} — ${t.nav.sectionCore}`}
      data-testid="mobile-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E3E6E8] bg-white/95 backdrop-blur-sm dark:border-[#232F29] dark:bg-[#121916]/95 lg:hidden pb-safe"
    >
      <div className="grid h-[58px] grid-cols-4 items-stretch">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              aria-current={item.isActive ? 'page' : undefined}
              className={[
                'flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors cursor-pointer min-w-0',
                item.isActive
                  ? 'text-[#064E3B] dark:text-emerald-400'
                  : 'text-[#596460] hover:text-[#0B120F] dark:text-[#9CA8A3] dark:hover:text-[#F4F7F5]',
              ].join(' ')}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full leading-tight">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
