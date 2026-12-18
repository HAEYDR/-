import React from 'react';
import { LogOut, ShieldAlert, X } from 'lucide-react';
import type { AppLang } from '../i18n/translations';

interface LogoutConfirmModalProps {
  open: boolean;
  lang: AppLang;
  loading?: boolean;
  onConfirmCurrent: () => void;
  onConfirmAll: () => void;
  onClose: () => void;
}

export const LogoutConfirmModal: React.FC<LogoutConfirmModalProps> = ({
  open,
  lang,
  loading = false,
  onConfirmCurrent,
  onConfirmAll,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <LogOut className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? 'تأكيد تسجيل الخروج' : 'Confirm Sign Out'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'هل تريد الخروج من هذا الجهاز فقط أم من جميع الأجهزة؟'
                  : 'Sign out of this device or revoke all active sessions?'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onConfirmCurrent}
            className="w-full rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50 transition"
          >
            {loading
              ? lang === 'ar'
                ? 'جاري تسجيل الخروج...'
                : 'Signing out...'
              : lang === 'ar'
                ? 'تسجيل الخروج من هذا الجهاز'
                : 'Sign Out This Device'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onConfirmAll}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition"
          >
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            <span>
              {lang === 'ar'
                ? 'تسجيل الخروج من جميع الأجهزة المتصلة'
                : 'Sign Out From All Devices'}
            </span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="w-full rounded-lg py-2 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
};
