import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Laptop, Moon, Sun, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AppLang } from '../i18n/translations';
import { formatDateTime } from '../i18n/translations';
import type { AuthUser, NotificationPrefs } from '../types/auth';
import { PWAInstallButton } from './PWAInstallButton';

interface SessionRow {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  rememberMe: boolean;
  lastActiveAt: string;
  expiresAt: string;
}

interface AccountSettingsViewProps {
  user: AuthUser;
  lang: AppLang;
  theme: 'dark' | 'light';
  focusSection?: 'appearance' | 'notifications' | 'security' | null;
  onThemeChange: (nextTheme: 'dark' | 'light') => Promise<void>;
  onLangChange: (nextLang: AppLang) => Promise<void>;
  onUserUpdated: (user: AuthUser) => void;
  onLogoutAll: () => Promise<void>;
}

export const AccountSettingsView: React.FC<AccountSettingsViewProps> = ({
  user,
  lang,
  theme,
  focusSection = null,
  onThemeChange,
  onLangChange,
  onUserUpdated,
  onLogoutAll,
}) => {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<NotificationPrefs>(
    user.notificationPrefs || {
      emailAlerts: true,
      expiryReminders: true,
      bookingAlerts: true,
      systemUpdates: true,
    },
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  const loadSessions = useCallback(async () => {
    try {
      const res = await apiFetch<{ sessions: SessionRow[]; currentSessionId: string | null }>(
        '/api/account/profile',
      );
      setSessions(res.sessions || []);
      setCurrentSessionId(res.currentSessionId);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (!focusSection || typeof document === 'undefined') return;
    const el = document.getElementById(`settings-${focusSection}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [focusSection]);

  const handleToggleNotifPref = async (key: keyof NotificationPrefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/account/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ notificationPrefs: next }),
      });
      onUserUpdated(res.user);
    } catch {
      setPrefs(prefs);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPw(true);
    setMsg(null);
    try {
      await apiFetch('/api/account/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setMsg({
        type: 'ok',
        text: lang === 'ar' ? 'تم تحديث كلمة المرور بنجاح.' : 'Password updated successfully.',
      });
      void loadSessions();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to change password.',
      });
    } finally {
      setSavingPw(false);
    }
  };

  const handleRevokeSession = async (id: string) => {
    try {
      await apiFetch(`/api/account/sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      {/* Theme, Language & PWA */}
      <div
        id="settings-appearance"
        className={`rounded-xl border bg-white dark:bg-slate-900 p-6 space-y-5 transition ${
          focusSection === 'appearance'
            ? 'border-emerald-500'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar' ? 'المظهر واللغة وتطبيق الهاتف' : 'Appearance, Language & App'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar'
                ? 'يتم حفظ تفضيلات العرض مباشرة في قاعدة البيانات لحسابك.'
                : 'Your display preferences are saved directly to your account.'}
            </p>
          </div>
          <PWAInstallButton lang={lang} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'وضع العرض' : 'Theme Mode'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void onThemeChange('light')}
                className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold border transition ${
                  theme === 'light'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="h-4 w-4" />
                <span>{lang === 'ar' ? 'الوضع الفاتح' : 'Light'}</span>
              </button>
              <button
                type="button"
                onClick={() => void onThemeChange('dark')}
                className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold border transition ${
                  theme === 'dark'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="h-4 w-4" />
                <span>{lang === 'ar' ? 'الوضع الداكن' : 'Dark'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'لغة الواجهة' : 'Interface Language'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void onLangChange('ar')}
                className={`rounded-lg px-3 py-2 text-xs font-semibold border transition ${
                  lang === 'ar'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                العربية (RTL)
              </button>
              <button
                type="button"
                onClick={() => void onLangChange('en')}
                className={`rounded-lg px-3 py-2 text-xs font-semibold border transition ${
                  lang === 'en'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                English (LTR)
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Notification Preferences */}
      <div
        id="settings-notifications"
        className={`rounded-xl border bg-white dark:bg-slate-900 p-6 space-y-4 transition ${
          focusSection === 'notifications'
            ? 'border-emerald-500'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {lang === 'ar' ? 'تفضيلات الإشعارات' : 'Notification Preferences'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          {(
            [
              {
                key: 'expiryReminders',
                ar: 'تنبيهات قرب انتهاء الاشتراك (قبل 3 أيام)',
                en: '3-Day Subscription Expiry Alerts',
              },
              {
                key: 'bookingAlerts',
                ar: 'تنبيهات الحصص والحجوزات',
                en: 'Class Booking Alerts',
              },
              {
                key: 'emailAlerts',
                ar: 'إشعارات الفوترة والاشتراكات',
                en: 'Billing & Receipt Updates',
              },
              {
                key: 'systemUpdates',
                ar: 'تحديثات النظام والدعم الفني',
                en: 'Platform & Support Updates',
              },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-4 py-3 cursor-pointer"
            >
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                {lang === 'ar' ? item.ar : item.en}
              </span>
              <input
                type="checkbox"
                checked={Boolean(prefs[item.key])}
                onChange={() => void handleToggleNotifPref(item.key)}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Change Password */}
      {!user.isDemo && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-emerald-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar' ? 'تغيير كلمة المرور' : 'Change Password'}
            </h3>
          </div>
          {msg && (
            <div
              className={`rounded-lg px-4 py-2 text-xs font-medium ${
                msg.type === 'ok'
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
              }`}
            >
              {msg.text}
            </div>
          )}
          <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="space-y-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar' ? 'كلمة المرور الحالية' : 'Current Password'}
              </span>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar' ? 'كلمة المرور الجديدة' : 'New Password'}
              </span>
              <input
                type="password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={savingPw}
              className="rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {savingPw
                ? lang === 'ar'
                  ? 'جاري التحديث...'
                  : 'Updating...'
                : lang === 'ar'
                  ? 'تحديث كلمة المرور'
                  : 'Update Password'}
            </button>
          </form>
        </div>
      )}

      {/* Active Sessions */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Laptop className="h-4 w-4 text-emerald-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar' ? 'الأجهزة والجلسات النشطة' : 'Active Sessions'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void onLogoutAll()}
            className="rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            {lang === 'ar' ? 'إنهاء جميع الجلسات' : 'Sign Out All Devices'}
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {sessions.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">
              {lang === 'ar' ? 'لا توجد جلسات نشطة مسجلة.' : 'No active sessions found.'}
            </p>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {s.userAgent || 'Web Browser'}{' '}
                    {s.id === currentSessionId
                      ? lang === 'ar'
                        ? '— الجلسة الحالية'
                        : '— Current'
                      : ''}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    IP: {s.ipAddress || '—'} · {formatDateTime(s.lastActiveAt, lang)}
                  </p>
                </div>
                {s.id !== currentSessionId && (
                  <button
                    type="button"
                    onClick={() => void handleRevokeSession(s.id)}
                    className="rounded-md p-1.5 text-rose-500 hover:bg-rose-500/10"
                    title={lang === 'ar' ? 'إنهاء الجلسة' : 'Revoke'}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
