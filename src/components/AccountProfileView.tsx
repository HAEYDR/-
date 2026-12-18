import React, { useState } from 'react';
import { Camera, CheckCircle2, Edit3, Save, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AppLang } from '../i18n/translations';
import { formatShortDate, ROLE_LABELS } from '../i18n/translations';
import type { AuthUser } from '../types/auth';
import { AvatarEditorModal } from './AvatarEditorModal';
import { UserAvatar } from './UserAvatar';

interface AccountProfileViewProps {
  user: AuthUser;
  lang: AppLang;
  onUserUpdated: (user: AuthUser) => void;
}

export const AccountProfileView: React.FC<AccountProfileViewProps> = ({
  user,
  lang,
  onUserUpdated,
}) => {
  const [editing, setEditing] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [fullName, setFullName] = useState(user.fullName);
  const [username, setUsername] = useState(user.username || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const roleLabel = ROLE_LABELS[user.roleKey]?.[lang] || user.roleNameAr;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, username, phone }),
      });
      onUserUpdated(res.user);
      setEditing(false);
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم حفظ تعديلات الملف الشخصي بنجاح.' : 'Profile updated successfully.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAvatar = async (dataUrl: string) => {
    const res = await apiFetch<{ user: AuthUser }>('/api/account/avatar', {
      method: 'PUT',
      body: JSON.stringify({ dataUrl }),
    });
    onUserUpdated(res.user);
    setFeedback({
      type: 'ok',
      text: lang === 'ar' ? 'تم تحديث الصورة الشخصية.' : 'Profile photo updated.',
    });
  };

  const handleDeleteAvatar = async () => {
    const res = await apiFetch<{ user: AuthUser }>('/api/account/avatar', {
      method: 'DELETE',
    });
    onUserUpdated(res.user);
    setFeedback({
      type: 'ok',
      text: lang === 'ar' ? 'تمت استعادة الصورة الافتراضية.' : 'Avatar reset to default.',
    });
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div className="flex items-center gap-4">
            <UserAvatar fullName={user.fullName} avatarUrl={user.avatarUrl} size="xl" />
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                {user.fullName}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {roleLabel}
                {user.gymName ? ` · ${user.gymName}` : ''}
              </p>
              <button
                type="button"
                onClick={() => setAvatarModalOpen(true)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{lang === 'ar' ? 'تغيير الصورة الشخصية' : 'Change Photo'}</span>
              </button>
            </div>
          </div>

          {!editing && (
            <button
              type="button"
              onClick={() => {
                setFullName(user.fullName);
                setUsername(user.username || '');
                setPhone(user.phone || '');
                setEditing(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 transition self-start sm:self-center"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>{lang === 'ar' ? 'تعديل الملف الشخصي' : 'Edit Profile'}</span>
            </button>
          )}
        </div>

        {feedback && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                : 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
            </span>
            <input
              type="text"
              value={editing ? fullName : user.fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={!editing}
              required
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'اسم المستخدم' : 'Username'}
            </span>
            <input
              type="text"
              value={editing ? username : user.username || '—'}
              onChange={(e) => setUsername(e.target.value)}
              disabled={!editing}
              placeholder={lang === 'ar' ? 'مثال: ahmed_fit' : 'e.g. ahmed_fit'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'البريد الإلكتروني (للقراءة فقط)' : 'Email (Read-Only)'}
            </span>
            <input
              type="email"
              value={user.email || '—'}
              disabled
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-500 dark:text-slate-400"
            />
          </label>

          <label className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'رقم الهاتف' : 'Phone Number'}
            </span>
            <input
              type="tel"
              value={editing ? phone : user.phone || '—'}
              onChange={(e) => setPhone(e.target.value)}
              disabled={!editing}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 tabular-nums disabled:opacity-70"
            />
          </label>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'نوع الحساب والصلاحية' : 'Account Role (Protected)'}
            </span>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-700 dark:text-slate-300">
              <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{roleLabel}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'تاريخ إنشاء الحساب' : 'Member Since'}
            </span>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-700 dark:text-slate-300 tabular-nums">
              {formatShortDate(user.createdAt, lang)}
            </div>
          </div>

          {editing && (
            <div className="sm:col-span-2 flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : (lang === 'ar' ? 'حفظ التعديلات' : 'Save Changes')}</span>
              </button>
            </div>
          )}
        </form>
      </div>

      <AvatarEditorModal
        open={avatarModalOpen}
        lang={lang}
        hasExistingAvatar={Boolean(user.hasUploadedAvatar || user.avatarUrl)}
        onSave={handleSaveAvatar}
        onDelete={handleDeleteAvatar}
        onClose={() => setAvatarModalOpen(false)}
      />
    </div>
  );
};
