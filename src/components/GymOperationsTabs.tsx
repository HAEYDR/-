import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  KeyRound,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../lib/api';
import {
  CLASS_CATEGORIES,
  CLASS_CATEGORY_META,
  normalizeClassCategory,
  resolveClassImageDescription,
} from '../lib/class-categories';
import { compressImageFileToDataUrl } from '../lib/image-compression';
import type { AppLang } from '../i18n/translations';
import { formatDateTime, formatIqd, formatShortDate, trStatus } from '../i18n/translations';

export const MembersManagementTab: React.FC<{ lang: AppLang; canWrite: boolean; canExport: boolean }> = ({
  lang,
  canWrite,
  canExport,
}) => {
  const [members, setMembers] = useState<Array<{
    id: number;
    userId: number | null;
    memberCode: string;
    fullName: string;
    phone: string;
    email: string | null;
    notes?: string | null;
    status: string;
    joinedAt: string;
    latestSubscription: { planNameAr: string; planNameEn: string; status: string; endDate: string | null } | null;
  }>>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [createLogin, setCreateLogin] = useState(false);
  const [editingMember, setEditingMember] = useState<{
    id: number;
    fullName: string;
    phone: string;
    email: string;
    notes: string;
    status: string;
  } | null>(null);
  const [resetCodeModal, setResetCodeModal] = useState<{
    memberName: string;
    resetCode: string;
    expiresAt: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ members: typeof members }>('/api/gym/members');
      setMembers(res.members || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load members.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('add-member');
    setError(null);
    try {
      await apiFetch('/api/gym/members', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          phone,
          email: email || undefined,
          createLoginAccount: createLogin,
          password: password || undefined,
        }),
      });
      setFullName('');
      setPhone('');
      setEmail('');
      setPassword('');
      setCreateLogin(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create member.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleStatus = async (id: number, currentStatus: string) => {
    setBusyAction(`toggle:${id}`);
    setError(null);
    try {
      await apiFetch(`/api/gym/members/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: currentStatus === 'active' ? 'frozen' : 'active' }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleIssuePasswordReset = async (id: number) => {
    setBusyAction(`reset:${id}`);
    setError(null);
    try {
      const res = await apiFetch<{ resetCode: string; expiresAt: string; memberName: string }>(
        `/api/gym/members/${id}/issue-password-reset`,
        { method: 'POST' },
      );
      setResetCodeModal(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue password reset code.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setSavingEdit(true);
    setError(null);
    try {
      await apiFetch(`/api/gym/members/${editingMember.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editingMember.fullName,
          phone: editingMember.phone,
          email: editingMember.email,
          notes: editingMember.notes,
          status: editingMember.status,
        }),
      });
      setEditingMember(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update member.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportCsv = async () => {
    setError(null);
    try {
      await downloadAuthenticatedFile('/api/gym/reports/export.csv?type=members', 'gym-members.csv');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed.');
    }
  };

  const filtered = members.filter(
    (m) =>
      m.fullName.toLowerCase().includes(search.toLowerCase()) ||
      m.phone.includes(search) ||
      m.memberCode.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {canWrite && (
        <form
          onSubmit={handleAdd}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'تسجيل عضو جديد' : 'Register New Member'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={lang === 'ar' ? 'رقم الهاتف (077...)' : 'Phone'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={lang === 'ar' ? 'البريد الإلكتروني (اختياري)' : 'Email (optional)'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={createLogin}
                onChange={(e) => setCreateLogin(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              <span>{lang === 'ar' ? 'إنشاء حساب دخول لتطبيق العضو' : 'Create Member App login'}</span>
            </label>
            {createLogin && (
              <input
                type="password"
                minLength={6}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={lang === 'ar' ? 'كلمة مرور (6+ أحرف)' : 'Password (6+ chars)'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-sm"
              />
            )}
            <button
              type="submit"
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>{lang === 'ar' ? 'إضافة العضو' : 'Add Member'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-56 max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute top-2.5 start-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث بالاسم، الكود، أو الهاتف...' : 'Search by name, code, phone...'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 ps-9 pe-3 py-2 text-sm"
            />
          </div>
          {canExport && (
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{lang === 'ar' ? 'تصدير الأعضاء CSV' : 'Export Members CSV'}</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="py-2.5 pe-4">{lang === 'ar' ? 'الرمز' : 'Code'}</th>
                <th className="py-2.5 pe-4">{lang === 'ar' ? 'العضو' : 'Member'}</th>
                <th className="py-2.5 pe-4">{lang === 'ar' ? 'الاشتراك الحالي' : 'Subscription'}</th>
                <th className="py-2.5 pe-4">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                {canWrite && <th className="py-2.5">{lang === 'ar' ? 'إجراء' : 'Action'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-slate-500">
                    {lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-slate-500">
                    {lang === 'ar' ? 'لا يوجد أعضاء مطابقون.' : 'No matching members.'}
                  </td>
                </tr>
              ) : (
                filtered.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 pe-4 font-mono text-xs">{m.memberCode}</td>
                    <td className="py-3 pe-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{m.fullName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{m.phone}</p>
                    </td>
                    <td className="py-3 pe-4 text-xs">
                      {m.latestSubscription ? (
                        <>
                          <span className="font-semibold">
                            {lang === 'ar' ? m.latestSubscription.planNameAr : m.latestSubscription.planNameEn}
                          </span>
                          <span className="block text-slate-500 tabular-nums">
                            {trStatus(m.latestSubscription.status, lang)} ·{' '}
                            {formatShortDate(m.latestSubscription.endDate, lang)}
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-400">{lang === 'ar' ? 'بدون اشتراك' : 'None'}</span>
                      )}
                    </td>
                    <td className="py-3 pe-4 text-xs font-semibold">{trStatus(m.status, lang)}</td>
                    {canWrite && (
                      <td className="py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingMember({
                                id: m.id,
                                fullName: m.fullName,
                                phone: m.phone,
                                email: m.email || '',
                                notes: m.notes || '',
                                status: m.status,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleToggleStatus(m.id, m.status)}
                            className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            {m.status === 'active'
                              ? lang === 'ar'
                                ? 'تجميد'
                                : 'Freeze'
                              : lang === 'ar'
                                ? 'تفعيل'
                                : 'Activate'}
                          </button>
                          {m.userId && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleIssuePasswordReset(m.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-800 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 disabled:opacity-50"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>{lang === 'ar' ? 'رمز استعادة' : 'Reset Code'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveEditMember}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold">
                {lang === 'ar' ? 'تعديل بيانات العضو' : 'Edit Member Details'}
              </h4>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}</span>
              <input
                type="text"
                required
                minLength={2}
                value={editingMember.fullName}
                onChange={(e) => setEditingMember({ ...editingMember, fullName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'رقم الهاتف' : 'Phone'}</span>
              <input
                type="tel"
                required
                minLength={4}
                value={editingMember.phone}
                onChange={(e) => setEditingMember({ ...editingMember, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'البريد الإلكتروني' : 'Email'}</span>
              <input
                type="email"
                value={editingMember.email}
                onChange={(e) => setEditingMember({ ...editingMember, email: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'الحالة' : 'Status'}</span>
              <select
                value={editingMember.status}
                onChange={(e) => setEditingMember({ ...editingMember, status: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="active">{trStatus('active', lang)}</option>
                <option value="frozen">{trStatus('frozen', lang)}</option>
                <option value="expired">{trStatus('expired', lang)}</option>
                <option value="inactive">{trStatus('inactive', lang)}</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'ملاحظات' : 'Notes'}</span>
              <textarea
                rows={2}
                value={editingMember.notes}
                onChange={(e) => setEditingMember({ ...editingMember, notes: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="rounded-lg px-4 py-2 text-xs font-medium"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {savingEdit ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : (lang === 'ar' ? 'حفظ التعديلات' : 'Save Changes')}
              </button>
            </div>
          </form>
        </div>
      )}
      {resetCodeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold">
                {lang === 'ar' ? 'رمز استعادة حساب العضو' : 'Member Recovery Code'}
              </h4>
              <button type="button" onClick={() => setResetCodeModal(null)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {lang === 'ar'
                ? `سلّم هذا الرمز للعضو ${resetCodeModal.memberName} لإدخاله في شاشة "نسيت كلمة المرور" (صالح لمدة 30 دقيقة):`
                : `Share this 30-minute recovery code with ${resetCodeModal.memberName}:`}
            </p>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 py-3 text-center font-mono text-xl font-extrabold tracking-widest text-emerald-700 dark:text-emerald-300">
              {resetCodeModal.resetCode}
            </div>
            <button
              type="button"
              onClick={() => setResetCodeModal(null)}
              className="w-full rounded-lg bg-slate-900 dark:bg-slate-100 py-2 text-xs font-semibold text-white dark:text-slate-900"
            >
              {lang === 'ar' ? 'إغلاق' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const PlansManagementTab: React.FC<{ lang: AppLang }> = ({ lang }) => {
  const [plans, setPlans] = useState<Array<{
    id: number;
    nameAr: string;
    nameEn: string;
    durationDays: number;
    priceIqd: number;
    discountIqd: number;
    isPromo: boolean;
    isActive: boolean;
  }>>([]);
  const [nameAr, setNameAr] = useState('');
  const [durationDays, setDurationDays] = useState('30');
  const [priceIqd, setPriceIqd] = useState('45000');
  const [discountIqd, setDiscountIqd] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ plans: typeof plans }>('/api/gym/plans');
      setPlans(res.plans || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load plans.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/gym/plans', {
        method: 'POST',
        body: JSON.stringify({
          nameAr,
          durationDays: Number(durationDays),
          priceIqd: Number(priceIqd),
          discountIqd: Number(discountIqd),
        }),
      });
      setNameAr('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create plan.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (id: number, current: boolean) => {
    if (togglingId === id) return;
    setError(null);
    setTogglingId(id);
    try {
      await apiFetch(`/api/gym/plans/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !current }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update plan.');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
      >
        <label className="sm:col-span-2 space-y-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {lang === 'ar' ? 'اسم الباقة' : 'Plan Name'}
          </span>
          <input
            type="text"
            required
            value={nameAr}
            onChange={(e) => setNameAr(e.target.value)}
            placeholder={lang === 'ar' ? 'مثال: باقة الشهر الشاملة VIP' : 'e.g. Monthly VIP'}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {lang === 'ar' ? 'المدة (يوم)' : 'Days'}
          </span>
          <input
            type="number"
            min={1}
            required
            value={durationDays}
            onChange={(e) => setDurationDays(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {lang === 'ar' ? 'السعر (د.ع)' : 'Price (IQD)'}
          </span>
          <input
            type="number"
            min={0}
            required
            value={priceIqd}
            onChange={(e) => setPriceIqd(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
          />
        </label>
        <div className="flex gap-2">
          <input
            type="number"
            min={0}
            value={discountIqd}
            onChange={(e) => setDiscountIqd(e.target.value)}
            placeholder={lang === 'ar' ? 'خصم' : 'Discount'}
            className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-sm tabular-nums"
          />
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {submitting ? (lang === 'ar' ? 'جاري...' : 'Adding...') : (lang === 'ar' ? 'إضافة' : 'Add')}
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {plans.map((p) => (
          <div
            key={p.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? p.nameAr : p.nameEn}
              </h4>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {p.durationDays} {lang === 'ar' ? 'يوم' : 'days'}
              </p>
              <p className="mt-3 text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatIqd(p.priceIqd - (p.discountIqd || 0), lang)}
              </p>
              {p.discountIqd > 0 && (
                <p className="text-xs text-slate-400 line-through tabular-nums">
                  {formatIqd(p.priceIqd, lang)}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={togglingId === p.id}
              onClick={() => void toggleActive(p.id, p.isActive)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                p.isActive
                  ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                  : 'border-slate-300 dark:border-slate-700 text-slate-500'
              }`}
            >
              {p.isActive ? (lang === 'ar' ? 'باقة نشطة (إيقاف)' : 'Active (Disable)') : (lang === 'ar' ? 'معطلة (تفعيل)' : 'Disabled (Enable)')}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const TrainersManagementTab: React.FC<{ lang: AppLang }> = ({ lang }) => {
  const [trainers, setTrainers] = useState<Array<{
    id: number;
    fullName: string;
    specialty: string;
    phone: string;
    workSchedule: string | null;
    isActive: boolean;
  }>>([]);
  const [fullName, setFullName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [phone, setPhone] = useState('');
  const [workSchedule, setWorkSchedule] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ trainers: typeof trainers }>('/api/gym/trainers');
      setTrainers(res.trainers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trainers.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/gym/trainers', {
        method: 'POST',
        body: JSON.stringify({ fullName, specialty, phone, workSchedule }),
      });
      setFullName('');
      setSpecialty('');
      setPhone('');
      setWorkSchedule('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create trainer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
      >
        <input
          type="text"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder={lang === 'ar' ? 'اسم المدرب' : 'Trainer Name'}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
        />
        <input
          type="text"
          required
          value={specialty}
          onChange={(e) => setSpecialty(e.target.value)}
          placeholder={lang === 'ar' ? 'التخصص' : 'Specialty'}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
        />
        <input
          type="tel"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder={lang === 'ar' ? 'الهاتف' : 'Phone'}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
        />
        <input
          type="text"
          value={workSchedule}
          onChange={(e) => setWorkSchedule(e.target.value)}
          placeholder={lang === 'ar' ? 'أوقات الدوام' : 'Schedule'}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {submitting ? (lang === 'ar' ? 'جاري الإضافة...' : 'Adding...') : (lang === 'ar' ? 'إضافة مدرب' : 'Add Trainer')}
        </button>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {trainers.map((tr) => (
          <div
            key={tr.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
          >
            <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr.fullName}</h4>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">{tr.specialty}</p>
            <p className="text-xs text-slate-500 tabular-nums">{tr.phone}</p>
            {tr.workSchedule && <p className="text-xs text-slate-500">{tr.workSchedule}</p>}
          </div>
        ))}
      </div>
    </div>
  );
};

export const ClassesManagementTab: React.FC<{ lang: AppLang; canManage: boolean }> = ({
  lang,
  canManage,
}) => {
  const [classesList, setClassesList] = useState<Array<{
    id: number;
    trainerId: number;
    trainerName: string;
    title: string;
    description: string | null;
    daysOfWeek: string;
    startTime: string;
    endTime: string;
    capacity: number;
    category: string;
    imageUrl: string | null;
    hasUploadedImage: boolean;
    imageDescription: string | null;
    bookingRules: string | null;
    bookedCount: number;
    isActive: boolean;
  }>>([]);
  const [trainers, setTrainers] = useState<Array<{ id: number; fullName: string }>>([]);
  const [title, setTitle] = useState('');
  const [trainerId, setTrainerId] = useState('');
  const [category, setCategory] = useState('fitness');
  const [daysOfWeek, setDaysOfWeek] = useState('السبت، الإثنين، الأربعاء');
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('19:00');
  const [capacity, setCapacity] = useState('20');
  const [bookingRules, setBookingRules] = useState('');
  const [imageDescription, setImageDescription] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [clsRes, trRes] = await Promise.all([
        apiFetch<{ classes: typeof classesList }>('/api/gym/classes'),
        apiFetch<{ trainers: typeof trainers }>('/api/gym/trainers'),
      ]);
      setClassesList(clsRes.classes || []);
      setTrainers(trRes.trainers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load classes.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await compressImageFileToDataUrl(file, { maxDimension: 1200, maxBytes: 700 * 1024 });
      setImageDataUrl(res.dataUrl);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid class image.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/gym/classes', {
        method: 'POST',
        body: JSON.stringify({
          title,
          trainerId: Number(trainerId),
          category,
          daysOfWeek,
          startTime,
          endTime,
          capacity: Number(capacity),
          bookingRules,
          imageDescription,
          imageDataUrl,
        }),
      });
      setTitle('');
      setBookingRules('');
      setImageDescription('');
      setImageDataUrl(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create class.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {canManage && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'إضافة حصة رياضية جديدة' : 'Create New Class'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'ar' ? 'اسم الحصة' : 'Class Title'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <select
              required
              value={trainerId}
              onChange={(e) => setTrainerId(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="">{lang === 'ar' ? 'اختر المدرب' : 'Select Trainer'}</option>
              {trainers.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.fullName}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {CLASS_CATEGORIES.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {lang === 'ar' ? cat.labelAr : cat.labelEn}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={daysOfWeek}
              onChange={(e) => setDaysOfWeek(e.target.value)}
              placeholder={lang === 'ar' ? 'الأيام' : 'Days'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-sm"
              />
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-sm"
              />
            </div>
            <input
              type="number"
              min={1}
              required
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              placeholder={lang === 'ar' ? 'السعة' : 'Capacity'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={bookingRules}
              onChange={(e) => setBookingRules(e.target.value)}
              placeholder={lang === 'ar' ? 'شروط الحجز (اختياري)' : 'Booking rules (optional)'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={imageDescription}
              onChange={(e) => setImageDescription(e.target.value)}
              placeholder={lang === 'ar' ? 'وصف الصورة التوضيحية (اختياري)' : 'Cover description (optional)'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold">
              <Upload className="h-4 w-4 text-emerald-500" />
              <span>
                {imageDataUrl
                  ? lang === 'ar'
                    ? 'تم اختيار صورة الغلاف'
                    : 'Cover image selected'
                  : lang === 'ar'
                    ? 'رفع صورة غلاف مخصصة'
                    : 'Upload Custom Cover'}
              </span>
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImagePick} className="hidden" />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {submitting ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : (lang === 'ar' ? 'حفظ الحصة' : 'Create Class')}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {classesList.map((cls) => {
          const catMeta = CLASS_CATEGORY_META[normalizeClassCategory(cls.category)];
          const desc = resolveClassImageDescription(cls.category, cls.imageDescription, lang);
          return (
            <div
              key={cls.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-1.5">
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  {lang === 'ar' ? catMeta.labelAr : catMeta.labelEn} · {cls.trainerName}
                </p>
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">{cls.title}</h4>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-3">
                  {cls.description || desc}
                </p>
                {cls.bookingRules && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">{cls.bookingRules}</p>
                )}
              </div>
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                <span>{cls.daysOfWeek} · {cls.startTime}–{cls.endTime}</span>
                <strong>{cls.bookedCount}/{cls.capacity}</strong>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AttendanceManagementTab: React.FC<{ lang: AppLang }> = ({ lang }) => {
  const [logs, setLogs] = useState<Array<{
    id: number;
    memberName: string;
    memberCode: string;
    memberPhone: string;
    classTitle: string | null;
    checkInAt: string;
    checkOutAt: string | null;
    overrideExpired: boolean;
  }>>([]);
  const [memberCode, setMemberCode] = useState('');
  const [overrideExpired, setOverrideExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkingOutId, setCheckingOutId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ logs: typeof logs }>('/api/gym/attendance');
      setLogs(res.logs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance logs.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checkingIn) return;
    setError(null);
    setSuccess(null);
    setCheckingIn(true);
    try {
      const res = await apiFetch<{ memberName: string }>('/api/gym/attendance/checkin', {
        method: 'POST',
        body: JSON.stringify({ memberCode, overrideExpired }),
      });
      setSuccess(
        lang === 'ar'
          ? `تم تسجيل دخول ${res.memberName} بنجاح.`
          : `Checked in ${res.memberName}.`,
      );
      setMemberCode('');
      setOverrideExpired(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCheckOut = async (id: number) => {
    if (checkingOutId === id) return;
    setError(null);
    setCheckingOutId(id);
    try {
      await apiFetch(`/api/gym/attendance/${id}/checkout`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-out failed.');
    } finally {
      setCheckingOutId(null);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCheckIn}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
      >
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {lang === 'ar' ? 'تسجيل حضور سريع بالكود' : 'Quick Member Check-In'}
        </h3>
        {error && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" />
            <span>{success}</span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            required
            value={memberCode}
            onChange={(e) => setMemberCode(e.target.value)}
            placeholder={lang === 'ar' ? 'أدخل رمز العضو مثل GM-1-...' : 'Member Code e.g. GM-1-...'}
            className="flex-1 min-w-52 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono"
          />
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={overrideExpired}
              onChange={(e) => setOverrideExpired(e.target.checked)}
              className="h-4 w-4 accent-amber-500"
            />
            <span>{lang === 'ar' ? 'سماح استثنائي للاشتراك المنتهي' : 'Override expired subscription'}</span>
          </label>
          <button
            type="submit"
            disabled={checkingIn}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            <span>{checkingIn ? (lang === 'ar' ? 'جاري التسجيل...' : 'Checking In...') : (lang === 'ar' ? 'تسجيل دخول' : 'Check In')}</span>
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
        <table className="w-full text-sm text-start">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            <tr>
              <th className="py-2.5 pe-4">{lang === 'ar' ? 'العضو' : 'Member'}</th>
              <th className="py-2.5 pe-4">{lang === 'ar' ? 'وقت الدخول' : 'Check-In'}</th>
              <th className="py-2.5 pe-4">{lang === 'ar' ? 'وقت الخروج' : 'Check-Out'}</th>
              <th className="py-2.5">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="py-3 pe-4">
                  <p className="font-semibold">{l.memberName}</p>
                  <p className="text-xs text-slate-500 font-mono">
                    {l.memberCode} {l.overrideExpired ? '· Override' : ''}
                  </p>
                </td>
                <td className="py-3 pe-4 text-xs tabular-nums">{formatDateTime(l.checkInAt, lang)}</td>
                <td className="py-3 pe-4 text-xs tabular-nums">
                  {l.checkOutAt ? formatDateTime(l.checkOutAt, lang) : (lang === 'ar' ? 'داخل الصالة الآن' : 'Inside Gym')}
                </td>
                <td className="py-3">
                  {!l.checkOutAt && (
                    <button
                      type="button"
                      disabled={checkingOutId === l.id}
                      onClick={() => void handleCheckOut(l.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold disabled:opacity-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>{lang === 'ar' ? 'تسجيل خروج' : 'Check Out'}</span>
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
