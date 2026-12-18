import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  CreditCard,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  MoreVertical,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import type { AppLang } from '../i18n/translations';
import type { AuthUser } from '../types/auth';

interface HeaderActionsMenuProps {
  user: AuthUser;
  lang: AppLang;
  onOpenProfile: () => void;
  onOpenAccountSettings: () => void;
  onOpenAppSettings: () => void;
  onOpenNotificationsSettings: () => void;
  onOpenHelp: () => void;
  onOpenPrivacy: () => void;
  onRequestLogout: () => void;
  onNavigateSuperAdminTab?: (tab: string) => void;
}

export const HeaderActionsMenu: React.FC<HeaderActionsMenuProps> = ({
  user,
  lang,
  onOpenProfile,
  onOpenAccountSettings,
  onOpenAppSettings,
  onOpenNotificationsSettings,
  onOpenHelp,
  onOpenPrivacy,
  onRequestLogout,
  onNavigateSuperAdminTab,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const isSuperAdmin = user.roleKey === 'super_admin';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={lang === 'ar' ? 'قائمة الخيارات السريعة' : 'More options'}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={lang === 'ar' ? 'القائمة السريعة' : 'Quick Menu'}
          className="fixed inset-x-3 top-16 sm:inset-x-auto sm:absolute sm:top-12 sm:end-0 z-50 w-auto sm:w-64 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl py-1.5"
        >
          {isSuperAdmin && onNavigateSuperAdminTab && (
            <>
              <div className="px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                {lang === 'ar' ? 'لوحة المالك الرئيسي' : 'Platform Owner Controls'}
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => run(() => onNavigateSuperAdminTab('overview'))}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                <span>{lang === 'ar' ? 'إدارة المنصة' : 'Platform Overview'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => run(() => onNavigateSuperAdminTab('gyms'))}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                <Building2 className="h-4 w-4 text-slate-500 shrink-0" />
                <span>{lang === 'ar' ? 'التحكم بالصالات' : 'Manage Gyms'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => run(() => onNavigateSuperAdminTab('admins'))}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                <Users className="h-4 w-4 text-slate-500 shrink-0" />
                <span>{lang === 'ar' ? 'إدارة المشرفين' : 'Gym Admins'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => run(() => onNavigateSuperAdminTab('payments'))}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                <Wallet className="h-4 w-4 text-slate-500 shrink-0" />
                <span>{lang === 'ar' ? 'مراجعة المدفوعات' : 'Review Payments'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => run(() => onNavigateSuperAdminTab('plans'))}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                <CreditCard className="h-4 w-4 text-slate-500 shrink-0" />
                <span>{lang === 'ar' ? 'خطط الاشتراك' : 'Subscription Plans'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => run(() => onNavigateSuperAdminTab('settings'))}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                <SlidersHorizontal className="h-4 w-4 text-slate-500 shrink-0" />
                <span>{lang === 'ar' ? 'إعدادات المنصة' : 'Platform Settings'}</span>
              </button>
              <div className="my-1.5 border-t border-slate-200 dark:border-slate-800" />
            </>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => run(onOpenProfile)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
          >
            <User className="h-4 w-4 text-slate-500 shrink-0" />
            <span>{lang === 'ar' ? 'الملف الشخصي' : 'My Profile'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => run(onOpenAccountSettings)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
          >
            <Settings className="h-4 w-4 text-slate-500 shrink-0" />
            <span>{lang === 'ar' ? 'إعدادات الحساب' : 'Account Settings'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => run(onOpenAppSettings)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
          >
            <LayoutGrid className="h-4 w-4 text-slate-500 shrink-0" />
            <span>{lang === 'ar' ? 'إعدادات التطبيق' : 'App Preferences'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => run(onOpenNotificationsSettings)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
          >
            <Bell className="h-4 w-4 text-slate-500 shrink-0" />
            <span>{lang === 'ar' ? 'إدارة الإشعارات' : 'Manage Notifications'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => run(onOpenHelp)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
          >
            <LifeBuoy className="h-4 w-4 text-slate-500 shrink-0" />
            <span>{lang === 'ar' ? 'المساعدة والدعم الفني' : 'Help & Support'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => run(onOpenPrivacy)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
          >
            <ShieldCheck className="h-4 w-4 text-slate-500 shrink-0" />
            <span>{lang === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}</span>
          </button>

          <div className="my-1.5 border-t border-slate-200 dark:border-slate-800" />

          <button
            type="button"
            role="menuitem"
            onClick={() => run(onRequestLogout)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-start"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
