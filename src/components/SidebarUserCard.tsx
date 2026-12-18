import React from 'react';
import { LogOut, Settings, User } from 'lucide-react';
import type { AppLang } from '../i18n/translations';
import { ROLE_LABELS } from '../i18n/translations';
import type { AuthUser } from '../types/auth';
import { UserAvatar } from './UserAvatar';

interface SidebarUserCardProps {
  user: AuthUser;
  lang: AppLang;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onRequestLogout: () => void;
}

export const SidebarUserCard: React.FC<SidebarUserCardProps> = ({
  user,
  lang,
  onOpenProfile,
  onOpenSettings,
  onRequestLogout,
}) => {
  const roleLabel =
    ROLE_LABELS[user.roleKey]?.[lang] || (lang === 'ar' ? user.roleNameAr : user.roleNameEn);

  return (
    <div className="border-t border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
      <button
        type="button"
        onClick={onOpenProfile}
        className="w-full flex items-center gap-3 rounded-lg p-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
      >
        <UserAvatar fullName={user.fullName} avatarUrl={user.avatarUrl} size="md" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {user.fullName}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {roleLabel}
            {user.gymName ? ` · ${user.gymName}` : ''}
          </p>
        </div>
      </button>

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={onOpenProfile}
          className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap"
        >
          <User className="h-3.5 w-3.5" />
          <span className="truncate">{lang === 'ar' ? 'حسابي' : 'Profile'}</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap"
        >
          <Settings className="h-3.5 w-3.5" />
          <span className="truncate">{lang === 'ar' ? 'إعدادات' : 'Settings'}</span>
        </button>
        <button
          type="button"
          onClick={onRequestLogout}
          className="inline-flex items-center justify-center gap-1 rounded-md border border-rose-200 dark:border-rose-900/50 px-2 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="truncate">{lang === 'ar' ? 'خروج' : 'Exit'}</span>
        </button>
      </div>
    </div>
  );
};
