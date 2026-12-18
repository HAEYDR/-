import React, { useCallback, useEffect, useState } from 'react';
import { Ban, Check, Download, Eye, PauseCircle, PlayCircle, Plus, QrCode, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../lib/api';
import { compressImageFileToDataUrl } from '../lib/image-compression';
import type { AppLang } from '../i18n/translations';
import { formatDateTime, formatIqd, formatShortDate, trStatus } from '../i18n/translations';
import { ProtectedImage } from './ProtectedImage';

interface MemberSubRow {
  id: number;
  gymMemberId: number;
  memberName: string;
  memberCode: string;
  memberPhone: string;
  planNameAr: string;
  planNameEn: string;
  status: string;
  pricePaidIqd: number;
  paymentMethod: string;
  transactionReference: string | null;
  rejectionReason: string | null;
  startDate: string | null;
  endDate: string | null;
  frozenAt: string | null;
  frozenUntil: string | null;
  remainingDaysAtFreeze: number | null;
  stoppedAt: string | null;
  receiptId: number | null;
  createdAt: string;
}

interface GymPaymentMethodRow {
  id: number;
  methodKey: string;
  labelAr: string;
  labelEn: string;
  accountDetails: string | null;
  instructions: string | null;
  qrImageDataUrl: string | null;
  requiresReceipt: boolean;
  isEnabled: boolean;
}

interface FinancePayload {
  summary: { totalIncomeIqd: number; totalExpensesIqd: number; netProfitIqd: number };
  payments: Array<{
    id: number;
    memberName: string | null;
    category: string;
    amountIqd: number;
    paymentMethod: string;
    paidAt: string;
    notes: string | null;
  }>;
  expenses: Array<{
    id: number;
    category: string;
    amountIqd: number;
    paymentMethod: string;
    expenseDate: string;
    notes: string | null;
  }>;
}

interface MemberOption {
  id: number;
  fullName: string;
  memberCode: string;
}

interface PlanOption {
  id: number;
  nameAr: string;
  nameEn: string;
  priceIqd: number;
  discountIqd: number;
}

export const GymFinanceTab: React.FC<{
  lang: AppLang;
  initialSection?: 'subscriptions' | 'methods' | 'ledger';
}> = ({ lang, initialSection = 'subscriptions' }) => {
  const [section, setSection] = useState<'subscriptions' | 'methods' | 'ledger'>(initialSection);
  const [subs, setSubs] = useState<MemberSubRow[]>([]);
  const [methods, setMethods] = useState<GymPaymentMethodRow[]>([]);
  const [finance, setFinance] = useState<FinancePayload | null>(null);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Forms
  const [newSubMemberId, setNewSubMemberId] = useState('');
  const [newSubPlanId, setNewSubPlanId] = useState('');
  const [newSubMethod, setNewSubMethod] = useState('cash_at_desk');
  const [expenseCategory, setExpenseCategory] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseNotes, setExpenseNotes] = useState('');
  const [receiptSubId, setReceiptSubId] = useState<number | null>(null);
  const [rejectModal, setRejectModal] = useState<{ subId: number; reason: string } | null>(null);
  const [freezeModal, setFreezeModal] = useState<{ subId: number; memberName: string; frozenUntil: string } | null>(null);
  const [stopModal, setStopModal] = useState<{ subId: number; memberName: string; reason: string } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [subsRes, methodsRes, finRes, memRes, planRes] = await Promise.all([
        apiFetch<{ subscriptions: MemberSubRow[] }>('/api/gym/member-subscriptions'),
        apiFetch<{ methods: GymPaymentMethodRow[] }>('/api/gym/payment-methods'),
        apiFetch<FinancePayload>('/api/gym/finance'),
        apiFetch<{ members: MemberOption[] }>('/api/gym/members'),
        apiFetch<{ plans: PlanOption[] }>('/api/gym/plans'),
      ]);
      setSubs(subsRes.subscriptions || []);
      setMethods(methodsRes.methods || []);
      setFinance(finRes);
      setMembers(memRes.members || []);
      setPlans(planRes.plans || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load finance data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleActivateDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubMemberId || !newSubPlanId) return;
    setBusyAction('activate-direct');
    setError(null);
    try {
      await apiFetch('/api/gym/member-subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          gymMemberId: Number(newSubMemberId),
          planId: Number(newSubPlanId),
          paymentMethod: newSubMethod,
        }),
      });
      setNewSubMemberId('');
      setNewSubPlanId('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to activate subscription.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveSub = async (subId: number) => {
    setBusyAction(`approve:${subId}`);
    setError(null);
    try {
      await apiFetch(`/api/gym/member-subscriptions/${subId}/approve`, { method: 'POST' });
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approve failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRejectSub = async () => {
    if (!rejectModal) return;
    setBusyAction(`reject:${rejectModal.subId}`);
    setError(null);
    try {
      await apiFetch(`/api/gym/member-subscriptions/${rejectModal.subId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectModal.reason }),
      });
      setRejectModal(null);
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reject failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFreezeSub = async () => {
    if (!freezeModal) return;
    setBusyAction(`freeze:${freezeModal.subId}`);
    setError(null);
    try {
      await apiFetch(`/api/gym/member-subscriptions/${freezeModal.subId}/freeze`, {
        method: 'POST',
        body: JSON.stringify({
          frozenUntil: freezeModal.frozenUntil || undefined,
        }),
      });
      setFreezeModal(null);
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Freeze failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnfreezeSub = async (subId: number) => {
    setBusyAction(`unfreeze:${subId}`);
    setError(null);
    try {
      await apiFetch(`/api/gym/member-subscriptions/${subId}/unfreeze`, { method: 'POST' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unfreeze failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStopSub = async () => {
    if (!stopModal) return;
    setBusyAction(`stop:${stopModal.subId}`);
    setError(null);
    try {
      await apiFetch(`/api/gym/member-subscriptions/${stopModal.subId}/stop`, {
        method: 'POST',
        body: JSON.stringify({ reason: stopModal.reason }),
      });
      setStopModal(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stop failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleMethod = async (m: GymPaymentMethodRow) => {
    setBusyAction(`toggle-method:${m.id}`);
    setError(null);
    try {
      await apiFetch(`/api/gym/payment-methods/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !m.isEnabled }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update payment method failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveMethodDetails = async (
    m: GymPaymentMethodRow,
    accountDetails: string,
    instructions: string,
    requiresReceipt: boolean,
    qrImageDataUrl: string | null,
  ) => {
    setBusyAction(`save-method:${m.id}`);
    setError(null);
    try {
      await apiFetch(`/api/gym/payment-methods/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ accountDetails, instructions, requiresReceipt, qrImageDataUrl }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('add-expense');
    setError(null);
    try {
      await apiFetch('/api/gym/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category: expenseCategory,
          amountIqd: Number(expenseAmount),
          notes: expenseNotes,
        }),
      });
      setExpenseCategory('');
      setExpenseAmount('');
      setExpenseNotes('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record expense.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteExpense = async (id: number) => {
    setBusyAction(`del-expense:${id}`);
    setError(null);
    try {
      await apiFetch(`/api/gym/expenses/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete expense.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap max-w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 gap-1">
          {(
            [
              { id: 'subscriptions', ar: 'اشتراكات وطلبات الأعضاء', en: 'Member Subscriptions' },
              { id: 'methods', ar: 'طرق الدفع والـ QR', en: 'Payment Methods' },
              { id: 'ledger', ar: 'الإيرادات والمصاريف', en: 'Income & Expenses' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                section === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {lang === 'ar' ? tab.ar : tab.en}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            downloadAuthenticatedFile('/api/gym/reports/export.csv?type=payments', 'gym-payments.csv').catch(
              (err) => setError(err instanceof Error ? err.message : 'CSV export failed.'),
            );
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{lang === 'ar' ? 'تصدير التقرير المالي CSV' : 'Export Finance CSV'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</p>
      ) : section === 'subscriptions' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleActivateDirect}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'العضو' : 'Member'}
              </span>
              <select
                required
                value={newSubMemberId}
                onChange={(e) => setNewSubMemberId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">{lang === 'ar' ? 'اختر العضو' : 'Select Member'}</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.memberCode})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'الباقة' : 'Plan'}
              </span>
              <select
                required
                value={newSubPlanId}
                onChange={(e) => setNewSubPlanId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">{lang === 'ar' ? 'اختر الباقة' : 'Select Plan'}</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {lang === 'ar' ? p.nameAr : p.nameEn} — {formatIqd(p.priceIqd - (p.discountIqd || 0), lang)}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'طريقة الدفع المؤكدة' : 'Confirmed Method'}
              </span>
              <select
                value={newSubMethod}
                onChange={(e) => setNewSubMethod(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {methods.map((m) => (
                  <option key={m.id} value={m.methodKey}>
                    {lang === 'ar' ? m.labelAr : m.labelEn}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>{lang === 'ar' ? 'تفعيل بعد استلام المبلغ' : 'Activate Confirmed'}</span>
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'العضو' : 'Member'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الباقة' : 'Plan'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'المبلغ' : 'Amount'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الدفع / المرجع' : 'Payment'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الحالة والصلاحية' : 'Status'}</th>
                  <th className="py-2.5">{lang === 'ar' ? 'الإجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {subs.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pe-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{s.memberName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{s.memberCode} · {s.memberPhone}</p>
                    </td>
                    <td className="py-3 pe-4">{lang === 'ar' ? s.planNameAr : s.planNameEn}</td>
                    <td className="py-3 pe-4 tabular-nums font-semibold">{formatIqd(s.pricePaidIqd, lang)}</td>
                    <td className="py-3 pe-4 text-xs">
                      <span className="block">{s.paymentMethod}</span>
                      {s.transactionReference && (
                        <span className="font-mono text-slate-500">{s.transactionReference}</span>
                      )}
                      {s.receiptId && (
                        <button
                          type="button"
                          onClick={() => setReceiptSubId(s.id)}
                          className="mt-1 inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{lang === 'ar' ? 'عرض الإيصال' : 'Receipt'}</span>
                        </button>
                      )}
                    </td>
                    <td className="py-3 pe-4 text-xs">
                      <span className="font-semibold">{trStatus(s.status, lang)}</span>
                      {s.status === 'frozen' && s.remainingDaysAtFreeze !== null && (
                        <span className="block text-sky-600 dark:text-sky-400 tabular-nums">
                          {lang === 'ar'
                            ? `محفوظ ${s.remainingDaysAtFreeze} يوم`
                            : `${s.remainingDaysAtFreeze}d preserved`}
                        </span>
                      )}
                      {s.endDate && s.status !== 'frozen' && (
                        <span className="block text-slate-500 tabular-nums">
                          {lang === 'ar' ? 'حتى ' : 'Until '}
                          {formatShortDate(s.endDate, lang)}
                        </span>
                      )}
                      {s.rejectionReason && (
                        <span className="block text-rose-500 mt-0.5">{s.rejectionReason}</span>
                      )}
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {s.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleApproveSub(s.id)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'موافقة' : 'Approve'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => setRejectModal({ subId: s.id, reason: '' })}
                              className="rounded-md border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                            >
                              {lang === 'ar' ? 'رفض' : 'Reject'}
                            </button>
                          </>
                        )}
                        {s.status === 'active' && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => setFreezeModal({ subId: s.id, memberName: s.memberName, frozenUntil: '' })}
                              className="inline-flex items-center gap-1 rounded-md border border-sky-300 dark:border-sky-800 px-2.5 py-1 text-xs font-semibold text-sky-600 dark:text-sky-400 disabled:opacity-50"
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'تجميد' : 'Freeze'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => setStopModal({ subId: s.id, memberName: s.memberName, reason: '' })}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'إيقاف' : 'Stop'}</span>
                            </button>
                          </>
                        )}
                        {s.status === 'frozen' && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleUnfreezeSub(s.id)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                            >
                              <PlayCircle className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'فك التجميد' : 'Unfreeze'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => setStopModal({ subId: s.id, memberName: s.memberName, reason: '' })}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'إيقاف' : 'Stop'}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : section === 'methods' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {methods.map((m) => (
            <MethodConfigCard
              key={m.id}
              method={m}
              lang={lang}
              busy={busyAction !== null}
              onError={setError}
              onToggle={() => void handleToggleMethod(m)}
              onSave={(acc, inst, reqReceipt, qr) =>
                void handleSaveMethodDetails(m, acc, inst, reqReceipt, qr)
              }
            />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'إجمالي الإيرادات' : 'Total Income'}</span>
              <p className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatIqd(finance?.summary.totalIncomeIqd, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'إجمالي المصاريف' : 'Total Expenses'}</span>
              <p className="mt-1 text-xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                {formatIqd(finance?.summary.totalExpensesIqd, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'صافي الربح' : 'Net Profit'}</span>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatIqd(finance?.summary.netProfitIqd, lang)}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleAddExpense}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'بند المصروف' : 'Expense Category'}
              </span>
              <input
                type="text"
                required
                value={expenseCategory}
                onChange={(e) => setExpenseCategory(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: إيجار / كهرباء / صيانة' : 'e.g. Rent / Utilities'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'المبلغ (د.ع)' : 'Amount (IQD)'}
              </span>
              <input
                type="number"
                min={1}
                required
                value={expenseAmount}
                onChange={(e) => setExpenseAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'ملاحظات' : 'Notes'}
              </span>
              <input
                type="text"
                value={expenseNotes}
                onChange={(e) => setExpenseNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-xs font-semibold text-white dark:text-slate-900 disabled:opacity-50"
            >
              {lang === 'ar' ? 'تسجيل مصروف' : 'Add Expense'}
            </button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h4 className="text-sm font-bold">{lang === 'ar' ? 'أحدث المدفوعات المستلمة' : 'Recent Payments'}</h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {finance?.payments.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {p.memberName || p.category}
                      </p>
                      <p className="text-slate-500">{p.notes || p.paymentMethod} · {formatDateTime(p.paidAt, lang)}</p>
                    </div>
                    <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                      +{formatIqd(p.amountIqd, lang)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h4 className="text-sm font-bold">{lang === 'ar' ? 'سجل المصاريف' : 'Expenses Ledger'}</h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {finance?.expenses.map((ex) => (
                  <div key={ex.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{ex.category}</p>
                      <p className="text-slate-500">{ex.notes || '—'} · {formatDateTime(ex.expenseDate, lang)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <strong className="text-rose-600 dark:text-rose-400 tabular-nums">
                        -{formatIqd(ex.amountIqd, lang)}
                      </strong>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleDeleteExpense(ex.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {receiptSubId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold">{lang === 'ar' ? 'صورة إيصال العضو' : 'Member Receipt'}</h4>
              <button type="button" onClick={() => setReceiptSubId(null)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>
            <ProtectedImage
              src={`/api/member-subscriptions/${receiptSubId}/receipt`}
              alt="Member receipt"
              objectFit="contain"
              fallbackLabel={lang === 'ar' ? 'تعذر تحميل صورة الإيصال' : 'Unable to load receipt image'}
              className="max-h-[70dvh] w-full rounded-lg bg-slate-950"
            />
          </div>
        </div>
      )}

      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h4 className="text-base font-bold">
              {lang === 'ar' ? 'سبب رفض طلب الاشتراك' : 'Rejection Reason'}
            </h4>
            <textarea
              rows={3}
              value={rejectModal.reason}
              onChange={(e) => setRejectModal({ ...rejectModal, reason: e.target.value })}
              placeholder={lang === 'ar' ? 'اكتب سبباً واضحاً للعضو...' : 'Enter rejection reason...'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectModal(null)} className="rounded-lg px-4 py-2 text-xs font-medium">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleRejectSub()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {lang === 'ar' ? 'تأكيد الرفض' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {freezeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h4 className="text-base font-bold">
              {lang === 'ar' ? `تجميد اشتراك: ${freezeModal.memberName}` : `Freeze Subscription: ${freezeModal.memberName}`}
            </h4>
            <p className="text-xs text-slate-500">
              {lang === 'ar'
                ? 'سيتم حفظ الأيام المتبقية من الاشتراك تلقائياً وإعادتها عند فك التجميد.'
                : 'Remaining subscription days are preserved automatically until unfrozen.'}
            </p>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'تاريخ فك التجميد المتوقع (اختياري)' : 'Expected Resume Date (Optional)'}</span>
              <input
                type="date"
                value={freezeModal.frozenUntil}
                onChange={(e) => setFreezeModal({ ...freezeModal, frozenUntil: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFreezeModal(null)} className="rounded-lg px-4 py-2 text-xs font-medium">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleFreezeSub()}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {lang === 'ar' ? 'تأكيد التجميد' : 'Confirm Freeze'}
              </button>
            </div>
          </div>
        </div>
      )}

      {stopModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h4 className="text-base font-bold">
              {lang === 'ar' ? `إيقاف اشتراك: ${stopModal.memberName}` : `Stop Subscription: ${stopModal.memberName}`}
            </h4>
            <textarea
              rows={2}
              value={stopModal.reason}
              onChange={(e) => setStopModal({ ...stopModal, reason: e.target.value })}
              placeholder={lang === 'ar' ? 'سبب الإيقاف (اختياري)...' : 'Reason for stopping...'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setStopModal(null)} className="rounded-lg px-4 py-2 text-xs font-medium">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleStopSub()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {lang === 'ar' ? 'إيقاف الاشتراك' : 'Stop Subscription'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const MethodConfigCard: React.FC<{
  method: GymPaymentMethodRow;
  lang: AppLang;
  busy: boolean;
  onError: (msg: string | null) => void;
  onToggle: () => void;
  onSave: (accountDetails: string, instructions: string, requiresReceipt: boolean, qrImageDataUrl: string | null) => void;
}> = ({ method, lang, busy, onError, onToggle, onSave }) => {
  const [account, setAccount] = useState(method.accountDetails || '');
  const [instructions, setInstructions] = useState(method.instructions || '');
  const [reqReceipt, setReqReceipt] = useState(method.requiresReceipt);
  const [qrImage, setQrImage] = useState<string | null>(method.qrImageDataUrl || null);

  const handleQrPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await compressImageFileToDataUrl(file, { maxDimension: 800, maxBytes: 500 * 1024 });
      setQrImage(res.dataUrl);
      onError(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Invalid QR image.');
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? method.labelAr : method.labelEn}
          </h4>
          <p className="text-xs text-slate-500 font-mono">{method.methodKey}</p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onToggle}
          className={`rounded-lg px-3 py-1 text-xs font-semibold disabled:opacity-50 ${
            method.isEnabled
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
          }`}
        >
          {method.isEnabled ? (lang === 'ar' ? 'مفعّلة' : 'Enabled') : (lang === 'ar' ? 'معطلة' : 'Disabled')}
        </button>
      </div>

      <label className="block space-y-1">
        <span className="text-xs text-slate-500">
          {lang === 'ar' ? 'رقم الحساب / المحفظة / البطاقة' : 'Account / Wallet Details'}
        </span>
        <input
          type="text"
          value={account}
          onChange={(e) => setAccount(e.target.value)}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs text-slate-500">{lang === 'ar' ? 'التعليمات للعضو' : 'Instructions'}</span>
        <textarea
          rows={2}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
        />
      </label>

      <div className="space-y-2">
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <QrCode className="h-3.5 w-3.5 text-emerald-500" />
          <span>{lang === 'ar' ? 'صورة QR التاجر لهذه الوسيلة (مثلاً Qi Card Merchant QR)' : 'Merchant QR Image'}</span>
        </span>
        <div className="flex items-center gap-3">
          {qrImage && (
            <img src={qrImage} alt="Payment QR" className="h-20 w-20 rounded-lg border bg-white p-1 object-contain" />
          )}
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
            <Upload className="h-3.5 w-3.5 text-emerald-500" />
            <span>{qrImage ? (lang === 'ar' ? 'تغيير QR' : 'Change QR') : (lang === 'ar' ? 'رفع صورة QR' : 'Upload QR')}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleQrPick} className="hidden" />
          </label>
          {qrImage && (
            <button
              type="button"
              onClick={() => setQrImage(null)}
              className="text-xs font-semibold text-rose-500 hover:underline"
            >
              {lang === 'ar' ? 'إزالة' : 'Clear'}
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between pt-1">
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={reqReceipt}
            onChange={(e) => setReqReceipt(e.target.checked)}
            className="h-4 w-4 accent-emerald-600"
          />
          <span>{lang === 'ar' ? 'يتطلب رفع صورة وصل' : 'Require receipt image'}</span>
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSave(account, instructions, reqReceipt, qrImage)}
          className="rounded-lg bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-900 disabled:opacity-50"
        >
          {lang === 'ar' ? 'حفظ' : 'Save'}
        </button>
      </div>
    </div>
  );
};

