import { Globe, Menu, Moon, Sun } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import type { RouteId } from '../../types/app';

export function Header() {
  const {
    t,
    locale,
    activeRoute,
    resolvedTheme,
    toggleLocale,
    setTheme,
    setMobileMenuOpen,
  } = useApp();

  const routeLabels: Record<RouteId, string> = {
    home: t.nav.home,
    settings: t.nav.settings,
    login: t.nav.login,
    register: t.nav.register,
    'forgot-password': t.forgotPassword.title,
    'admin-dashboard': t.nav.adminDashboard,
    'owner-dashboard': t.nav.ownerDashboard,
    'member-dashboard': t.nav.memberDashboard,
  };

  const handleToggleTheme = () => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-[#E3E6E8] bg-white/95 backdrop-blur-sm dark:border-[#232F29] dark:bg-[#121916]/95 pt-safe">
      <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label={t.nav.openMenu}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#3F4A46] hover:bg-[#EFF1F2] dark:text-[#C7D0CC] dark:hover:bg-[#18211D] lg:hidden cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>

          <nav
            aria-label={t.nav.breadcrumbLabel}
            className="flex min-w-0 items-center gap-2 text-sm"
          >
            <span className="hidden sm:inline font-semibold text-[#596460] dark:text-[#9CA8A3] whitespace-nowrap shrink-0">
              {t.brand.name}
            </span>
            <span
              className="hidden sm:inline text-[#C6CED1] dark:text-[#35443D] select-none"
              aria-hidden="true"
            >
              /
            </span>
            <span className="truncate font-semibold text-[#0B120F] dark:text-[#F4F7F5] whitespace-nowrap">
              {routeLabels[activeRoute]}
            </span>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={toggleLocale}
            aria-label={t.header.languageLabel}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E3E6E8] bg-white px-3 py-1.5 text-xs font-medium text-[#3F4A46] hover:bg-[#EFF1F2] hover:text-[#0B120F] dark:border-[#2A3831] dark:bg-[#121916] dark:text-[#C7D0CC] dark:hover:bg-[#18211D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{locale === 'ar' ? t.header.switchToEnglish : t.header.switchToArabic}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={
              resolvedTheme === 'dark' ? t.header.themeLight : t.header.themeDark
            }
            className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-[#E3E6E8] bg-white text-[#3F4A46] hover:bg-[#EFF1F2] hover:text-[#0B120F] dark:border-[#2A3831] dark:bg-[#121916] dark:text-[#C7D0CC] dark:hover:bg-[#18211D] transition-colors cursor-pointer"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
