import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Building2,
  Check,
  CreditCard,
  Eye,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/api';
import { compressImageFileToDataUrl } from '../lib/image-compression';
import type { AppLang } from '../i18n/translations';
import { formatDateTime, formatIqd, trStatus } from '../i18n/translations';
import { ProtectedImage } from './ProtectedImage';

interface PlatformPlanRow {
  id: number;
  planKey: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string | null;
  descriptionEn: string | null;
  durationDays: number;
  priceIqd: number;
  isActive: boolean;
  sortOrder: number;
}

interface GymAdminRow {
  id: number;
  fullName: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  isDemo: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roleKey: string;
  roleNameAr: string;
  roleNameEn: string;
  gymId: number | null;
  gymName: string | null;
  gymCity: string | null;
  gymStatus: string | null;
}

interface SuperAdminOverview {
  kpis: {
    totalGyms: number;
    activeGyms: number;
    pendingGyms: number;
    suspendedGyms: number;
    rejectedGyms?: number;
    totalMembers: number;
    totalUsers: number;
    totalAdmins?: number;
    openTickets: number;
    pendingPaymentRequests: number;
    totalPlatformRevenueIqd: number;
  };
  gyms: Array<{
    id: number;
    name: string;
    city: string;
    address?: string | null;
    phone: string | null;
    email: string | null;
    logoUrl?: string | null;
    status: string;
    rejectionReason?: string | null;
    isDemo: boolean;
    createdAt: string;
  }>;
  admins?: GymAdminRow[];
  plans?: PlatformPlanRow[];
  paymentRequests: Array<{
    id: number;
    gymId: number;
    gymName: string;
    gymCity: string;
    requesterName: string;
    planType: string;
    durationDays?: number | null;
    amountIqd: number;
    transactionReference: string;
    status: string;
    rejectionReason: string | null;
    receiptId: number | null;
    createdAt: string;
  }>;
  monthlyAnalytics?: Array<{
    monthKey: string;
    labelAr: string;
    labelEn: string;
    revenueIqd: number;
    newGyms: number;
    approvedSubscriptions: number;
  }>;
  auditLogs: Array<{
    id: number;
    action: string;
    entityType: string;
    details: string | null;
    actorName: string | null;
    createdAt: string;
  }>;
}

const DEFAULT_PAYMENT_METHODS = [
  { key: 'qi_card', ar: 'كي كارد (Qi Card)', en: 'Qi Card' },
  { key: 'zain_cash', ar: 'زين كاش (Zain Cash)', en: 'Zain Cash' },
  { key: 'asia_hawala', ar: 'آسيا حوالة (Asia Hawala)', en: 'Asia Hawala' },
  { key: 'bank_transfer', ar: 'حوالة مصرفية', en: 'Bank Transfer' },
  { key: 'cash', ar: 'دفع نقدي مباشر', en: 'Direct Cash' },
] as const;

export const SuperAdminDashboard: React.FC<{
  lang: AppLang;
  activeTab: string;
  onTabChange: (tab: string) => void;
}> = ({ lang, activeTab, onTabChange }) => {
  const [overview, setOverview] = useState<SuperAdminOverview | null>(null);
  const [tickets, setTickets] = useState<
    Array<{
      id: number;
      gymName: string | null;
      creatorName: string | null;
      subject: string;
      message: string;
      status: string;
      priority: string;
      adminReply: string | null;
      createdAt: string;
    }>
  >([]);

  // Settings form state
  const [platformName, setPlatformName] = useState('Gym Manager Iraq');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [autoApproveGyms, setAutoApproveGyms] = useState(false);
  const [enabledPaymentMethods, setEnabledPaymentMethods] = useState<string[]>([
    'qi_card',
    'zain_cash',
    'cash',
  ]);
  const [monthlyPrice, setMonthlyPrice] = useState('25000');
  const [annualPrice, setAnnualPrice] = useState('250000');
  const [merchantName, setMerchantName] = useState('Gym Manager Iraq');
  const [qiInstructions, setQiInstructions] = useState('');
  const [qiQrUrl, setQiQrUrl] = useState<string | null>(null);

  // Filters & search
  const [gymStatusFilter, setGymStatusFilter] = useState<string>('all');
  const [gymSearch, setGymSearch] = useState('');
  const [adminSearch, setAdminSearch] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('all');

  // Plan modal / editor state
  const [planFormOpen, setPlanFormOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);
  const [planNameAr, setPlanNameAr] = useState('');
  const [planNameEn, setPlanNameEn] = useState('');
  const [planDescAr, setPlanDescAr] = useState('');
  const [planDurationDays, setPlanDurationDays] = useState('30');
  const [planPriceIqd, setPlanPriceIqd] = useState('25000');
  const [planIsActive, setPlanIsActive] = useState(true);

  // UI feedback & modals
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewReceiptId, setPreviewReceiptId] = useState<number | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [rejectModal, setRejectModal] = useState<{ reqId: number; reason: string } | null>(null);
  const [gymRejectModal, setGymRejectModal] = useState<{ gymId: number; gymName: string; reason: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, tk, st] = await Promise.all([
        apiFetch<SuperAdminOverview>('/api/super-admin/overview'),
        apiFetch<{ tickets: typeof tickets }>('/api/support-tickets'),
        apiFetch<{
          settings: {
            platformName?: string | null;
            supportEmail?: string | null;
            supportPhone?: string | null;
            autoApproveGyms?: boolean;
            enabledPaymentMethodsJson?: string | null;
            monthlyPriceIqd: number;
            annualPriceIqd: number;
            qiCardMerchantName: string;
            qiCardQrUrl: string | null;
            qiCardInstructions: string | null;
          } | null;
        }>('/api/super-admin/settings'),
      ]);
      setOverview(ov);
      setTickets(tk.tickets || []);
      if (st.settings) {
        setPlatformName(st.settings.platformName || 'Gym Manager Iraq');
        setSupportEmail(st.settings.supportEmail || '');
        setSupportPhone(st.settings.supportPhone || '');
        setAutoApproveGyms(Boolean(st.settings.autoApproveGyms));
        if (st.settings.enabledPaymentMethodsJson) {
          try {
            const parsed = JSON.parse(st.settings.enabledPaymentMethodsJson);
            if (Array.isArray(parsed)) {
              setEnabledPaymentMethods(parsed.map(String));
            }
          } catch {
            // keep default list
          }
        }
        setMonthlyPrice(String(st.settings.monthlyPriceIqd));
        setAnnualPrice(String(st.settings.annualPriceIqd));
        setMerchantName(st.settings.qiCardMerchantName);
        setQiInstructions(st.settings.qiCardInstructions || '');
        setQiQrUrl(st.settings.qiCardQrUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load platform owner console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleGymStatus = async (gymId: number, status: string, rejectionReason?: string) => {
    setBusyAction(`gym:${gymId}`);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/super-admin/gyms/${gymId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, rejectionReason }),
      });
      setGymRejectModal(null);
      setFeedback(
        lang === 'ar'
          ? status === 'active'
            ? 'تم قبول وتفعيل الصالة بنجاح.'
            : status === 'rejected'
              ? 'تم رفض طلب انضمام الصالة.'
              : 'تم تحديث حالة الصالة.'
          : 'Gym status updated.',
      );
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update gym status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmGymReject = async () => {
    if (!gymRejectModal) return;
    if (gymRejectModal.reason.trim().length < 3) {
      setError(lang === 'ar' ? 'يرجى كتابة سبب الرفض (3 أحرف على الأقل).' : 'Please provide a rejection reason.');
      return;
    }
    await handleGymStatus(gymRejectModal.gymId, 'rejected', gymRejectModal.reason.trim());
  };

  const handleToggleAdminActive = async (adminId: number, currentActive: boolean) => {
    setBusyAction(`admin:${adminId}`);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/super-admin/admins/${adminId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentActive }),
      });
      setFeedback(
        lang === 'ar'
          ? !currentActive
            ? 'تم تفعيل حساب المشرف.'
            : 'تم تعليق حساب المشرف.'
          : 'Gym administrator status updated.',
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update gym administrator.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveReq = async (reqId: number) => {
    setBusyAction(`approve:${reqId}`);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/platform-billing/requests/${reqId}/approve`, { method: 'POST' });
      setFeedback(lang === 'ar' ? 'تم اعتماد الدفع وتفعيل اشتراك الصالة.' : 'Payment approved and gym activated.');
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve payment request.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmRejectReq = async () => {
    if (!rejectModal) return;
    const reason = rejectModal.reason.trim();
    if (reason.length < 3) {
      setError(lang === 'ar' ? 'يرجى كتابة سبب واضح للرفض.' : 'Please enter a rejection reason.');
      return;
    }
    setBusyAction(`reject:${rejectModal.reqId}`);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/platform-billing/requests/${rejectModal.reqId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setRejectModal(null);
      setFeedback(lang === 'ar' ? 'تم رفض الطلب وإبلاغ صاحب الصالة.' : 'Payment request rejected.');
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject payment request.');
    } finally {
      setBusyAction(null);
    }
  };

  const openCreatePlan = () => {
    setEditingPlanId(null);
    setPlanNameAr('');
    setPlanNameEn('');
    setPlanDescAr('');
    setPlanDurationDays('90');
    setPlanPriceIqd('70000');
    setPlanIsActive(true);
    setPlanFormOpen(true);
  };

  const openEditPlan = (plan: PlatformPlanRow) => {
    setEditingPlanId(plan.id);
    setPlanNameAr(plan.nameAr);
    setPlanNameEn(plan.nameEn);
    setPlanDescAr(plan.descriptionAr || '');
    setPlanDurationDays(String(plan.durationDays));
    setPlanPriceIqd(String(plan.priceIqd));
    setPlanIsActive(plan.isActive);
    setPlanFormOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save-plan');
    setError(null);
    setFeedback(null);
    try {
      const payload = {
        nameAr: planNameAr.trim(),
        nameEn: planNameEn.trim() || planNameAr.trim(),
        descriptionAr: planDescAr.trim() || undefined,
        durationDays: Number(planDurationDays),
        priceIqd: Number(planPriceIqd),
        isActive: planIsActive,
      };
      if (editingPlanId) {
        await apiFetch(`/api/super-admin/plans/${editingPlanId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback(lang === 'ar' ? 'تم تحديث خطة الاشتراك.' : 'Subscription plan updated.');
      } else {
        await apiFetch('/api/super-admin/plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback(lang === 'ar' ? 'تمت إضافة خطة الاشتراك الجديدة.' : 'Subscription plan created.');
      }
      setPlanFormOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save plan.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeletePlan = async (planId: number) => {
    setBusyAction(`del-plan:${planId}`);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/super-admin/plans/${planId}`, { method: 'DELETE' });
      setFeedback(lang === 'ar' ? 'تم حذف الخطة بنجاح.' : 'Plan deleted.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete plan.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReplyTicket = async (id: number, status: string) => {
    setBusyAction(`ticket:${id}`);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/support-tickets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminReply: replyDrafts[id] || undefined }),
      });
      setFeedback(lang === 'ar' ? 'تم إرسال الرد وتحديث التذكرة.' : 'Ticket updated.');
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ticket.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleQrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, { maxDimension: 900, maxBytes: 600 * 1024 });
      setQiQrUrl(compressed.dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid QR image.');
    }
  };

  const togglePaymentMethod = (methodKey: string) => {
    setEnabledPaymentMethods((prev) =>
      prev.includes(methodKey) ? prev.filter((k) => k !== methodKey) : [...prev, methodKey],
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('settings');
    setError(null);
    setFeedback(null);
    try {
      await apiFetch('/api/super-admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          platformName: platformName.trim(),
          supportEmail: supportEmail.trim(),
          supportPhone: supportPhone.trim(),
          autoApproveGyms,
          enabledPaymentMethodsJson: JSON.stringify(enabledPaymentMethods),
          monthlyPriceIqd: Number(monthlyPrice),
          annualPriceIqd: Number(annualPrice),
          qiCardMerchantName: merchantName,
          qiCardInstructions: qiInstructions,
          qiCardQrUrl: qiQrUrl,
        }),
      });
      setFeedback(lang === 'ar' ? 'تم حفظ إعدادات المنصة والأسعار وطرق الدفع.' : 'Platform settings saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setBusyAction(null);
    }
  };

  const filteredGyms = useMemo(() => {
    const rows = overview?.gyms || [];
    const q = gymSearch.trim().toLowerCase();
    return rows.filter((g) => {
      if (gymStatusFilter !== 'all' && g.status !== gymStatusFilter) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.city.toLowerCase().includes(q) ||
        (g.email || '').toLowerCase().includes(q) ||
        (g.phone || '').toLowerCase().includes(q)
      );
    });
  }, [overview?.gyms, gymStatusFilter, gymSearch]);

  const filteredAdmins = useMemo(() => {
    const rows = overview?.admins || [];
    const q = adminSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (a) =>
        a.fullName.toLowerCase().includes(q) ||
        (a.email || '').toLowerCase().includes(q) ||
        (a.phone || '').toLowerCase().includes(q) ||
        (a.gymName || '').toLowerCase().includes(q),
    );
  }, [overview?.admins, adminSearch]);

  const filteredPayments = useMemo(() => {
    const rows = overview?.paymentRequests || [];
    if (paymentStatusFilter === 'all') return rows;
    return rows.filter((r) => r.status === paymentStatusFilter);
  }, [overview?.paymentRequests, paymentStatusFilter]);

  const pendingGymsList = useMemo(
    () => (overview?.gyms || []).filter((g) => g.status === 'pending_subscription'),
    [overview?.gyms],
  );

  const revenueChartData = useMemo(
    () =>
      (overview?.monthlyAnalytics || []).map((m) => ({
        month: lang === 'ar' ? m.labelAr : m.labelEn,
        revenue: m.revenueIqd,
        newGyms: m.newGyms,
        subscriptions: m.approvedSubscriptions,
      })),
    [overview?.monthlyAnalytics, lang],
  );

  if (loading && !overview) {
    return <div className="p-6 text-sm text-slate-500">{lang === 'ar' ? 'جاري تحميل لوحة المالك...' : 'Loading console...'}</div>;
  }

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'overview', ar: 'ملخص المنصة', en: 'Overview' },
            { id: 'gyms', ar: 'الصالات وطلبات الانضمام', en: 'Gyms & Requests' },
            { id: 'admins', ar: 'مشرفو الصالات', en: 'Gym Admins' },
            { id: 'payments', ar: 'طلبات الدفع والإيصالات', en: 'Payment Requests' },
            { id: 'plans', ar: 'خطط الاشتراك', en: 'Plans' },
            { id: 'tickets', ar: 'تذاكر الدعم', en: 'Support Tickets' },
            { id: 'settings', ar: 'إعدادات المنصة والدفع', en: 'Platform Settings' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTabChange(t.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
              activeTab === t.id
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {lang === 'ar' ? t.ar : t.en}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-400">
          {feedback}
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'الصالات النشطة / الكل' : 'Active / Total Gyms'}</span>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">
                {overview.kpis.activeGyms} / {overview.kpis.totalGyms}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'طلبات صالات جديدة' : 'Pending Gyms'}</span>
              <p className="mt-1.5 text-2xl font-bold text-amber-500 tabular-nums">
                {overview.kpis.pendingGyms}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'موقوفة / مرفوضة' : 'Suspended / Rejected'}</span>
              <p className="mt-1.5 text-2xl font-bold text-rose-500 tabular-nums">
                {overview.kpis.suspendedGyms} / {overview.kpis.rejectedGyms ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'إجمالي الأعضاء' : 'Total Members'}</span>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">{overview.kpis.totalMembers}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'مشرفو الصالات' : 'Gym Admins'}</span>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">{overview.kpis.totalAdmins ?? overview.admins?.length ?? 0}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'إيرادات المنصة' : 'Platform Revenue'}</span>
              <p className="mt-1.5 text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatIqd(overview.kpis.totalPlatformRevenueIqd, lang)}
              </p>
            </div>
          </div>

          {/* Pending Gym Registrations Queue */}
          {pendingGymsList.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-500" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {lang === 'ar'
                      ? `طلبات تسجيل صالات بانتظار المراجعة (${pendingGymsList.length})`
                      : `Pending Gym Join Requests (${pendingGymsList.length})`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGymStatusFilter('pending_subscription');
                    onTabChange('gyms');
                  }}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  {lang === 'ar' ? 'عرض الكل' : 'View All'}
                </button>
              </div>
              <div className="divide-y divide-amber-500/15">
                {pendingGymsList.slice(0, 4).map((g) => (
                  <div key={g.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-slate-100">{g.name}</p>
                      <p className="text-slate-500">
                        {g.city} · {g.email || g.phone || '—'} · {formatDateTime(g.createdAt, lang)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleGymStatus(g.id, 'active')}
                        className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {lang === 'ar' ? 'قبول وتفعيل' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => setGymRejectModal({ gymId: g.id, gymName: g.name, reason: '' })}
                        className="rounded-md border border-rose-300 dark:border-rose-800 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                      >
                        {lang === 'ar' ? 'رفض' : 'Reject'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 6-Month Platform Revenue & Growth Analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? 'إيرادات اشتراكات المنصة (آخر 6 أشهر)' : 'Platform Revenue (Last 6 Months)'}
              </h3>
              <div className="h-56 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueChartData} margin={{ top: 8, right: 12, left: 6, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.5rem',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="revenue"
                      name={lang === 'ar' ? 'الإيرادات (د.ع)' : 'Revenue (IQD)'}
                      fill="#10b981"
                      radius={[5, 5, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? 'نمو الصالات والاشتراكات المعتمدة' : 'New Gyms & Approved Subscriptions'}
              </h3>
              <div className="h-56 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.5rem',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="newGyms" name={lang === 'ar' ? 'صالات جديدة' : 'New Gyms'} fill="#38bdf8" radius={[5, 5, 0, 0]} />
                    <Bar
                      dataKey="subscriptions"
                      name={lang === 'ar' ? 'اشتراكات معتمدة' : 'Approved Subs'}
                      fill="#f59e0b"
                      radius={[5, 5, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-500" />
              <h3 className="text-sm font-bold">{lang === 'ar' ? 'أحدث سجلات التدقيق الأمني' : 'Recent Audit Logs'}</h3>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {overview.auditLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="font-mono">{log.action}</strong> · {log.actorName || 'System'}
                    {log.details ? ` (${log.details})` : ''}
                  </span>
                  <span className="text-slate-400 tabular-nums">{formatDateTime(log.createdAt, lang)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GYMS & REGISTRATION REQUESTS */}
      {activeTab === 'gyms' && overview && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', ar: 'الكل', en: 'All' },
                  { id: 'pending_subscription', ar: 'طلبات معلقة', en: 'Pending' },
                  { id: 'active', ar: 'النشطة', en: 'Active' },
                  { id: 'suspended', ar: 'المعلقة', en: 'Suspended' },
                  { id: 'rejected', ar: 'المرفوضة', en: 'Rejected' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setGymStatusFilter(f.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                    gymStatusFilter === f.id
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lang === 'ar' ? f.ar : f.en}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute top-2.5 start-3" />
              <input
                type="text"
                value={gymSearch}
                onChange={(e) => setGymSearch(e.target.value)}
                placeholder={lang === 'ar' ? 'بحث باسم الصالة أو المحافظة...' : 'Search gym or city...'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 ps-8 pe-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الصالة' : 'Gym'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'المحافظة' : 'City'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'تاريخ التسجيل' : 'Created'}</th>
                  <th className="py-2.5">{lang === 'ar' ? 'الإدارة والتحكم' : 'Control'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredGyms.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                      {lang === 'ar' ? 'لا توجد صالات مطابقة للتصفية الحالية.' : 'No gyms match your filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredGyms.map((g) => (
                    <tr key={g.id}>
                      <td className="py-3 pe-4">
                        <div className="flex items-center gap-2.5">
                          {g.logoUrl ? (
                            <img src={g.logoUrl} alt={g.name} className="h-8 w-8 rounded-lg border object-cover bg-white shrink-0" />
                          ) : (
                            <div className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                              <Building2 className="h-4 w-4 text-slate-400" />
                            </div>
                          )}
                          <div>
                            <p className="font-semibold">{g.name}</p>
                            <p className="text-xs text-slate-500">{g.email || g.phone || '—'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pe-4 text-xs">{g.city}</td>
                      <td className="py-3 pe-4 text-xs">
                        <span
                          className={`font-semibold ${
                            g.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : g.status === 'rejected' || g.status === 'suspended'
                                ? 'text-rose-500'
                                : 'text-amber-500'
                          }`}
                        >
                          {trStatus(g.status, lang)}
                        </span>
                        {g.rejectionReason && (
                          <span className="block text-[11px] text-rose-500 mt-0.5">{g.rejectionReason}</span>
                        )}
                      </td>
                      <td className="py-3 pe-4 text-xs text-slate-500 tabular-nums">
                        {formatDateTime(g.createdAt, lang)}
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {g.status !== 'active' && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleGymStatus(g.id, 'active')}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              <span>
                                {g.status === 'suspended' || g.status === 'rejected'
                                  ? (lang === 'ar' ? 'إعادة تفعيل' : 'Reactivate')
                                  : (lang === 'ar' ? 'قبول وتفعيل' : 'Approve')}
                              </span>
                            </button>
                          )}
                          {g.status === 'pending_subscription' && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => setGymRejectModal({ gymId: g.id, gymName: g.name, reason: '' })}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                            >
                              <Ban className="h-3 w-3" />
                              <span>{lang === 'ar' ? 'رفض' : 'Reject'}</span>
                            </button>
                          )}
                          {g.status !== 'suspended' && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleGymStatus(g.id, 'suspended')}
                              className="rounded-md border border-amber-400/50 px-2.5 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400 disabled:opacity-50"
                            >
                              {lang === 'ar' ? 'تعليق' : 'Suspend'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: GYM ADMINS MANAGEMENT */}
      {activeTab === 'admins' && overview && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-500" />
              <h3 className="text-sm font-bold">
                {lang === 'ar' ? 'إدارة حسابات أصحاب ومشرفي الصالات' : 'Gym Administrators & Staff Accounts'}
              </h3>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute top-2.5 start-3" />
              <input
                type="text"
                value={adminSearch}
                onChange={(e) => setAdminSearch(e.target.value)}
                placeholder={lang === 'ar' ? 'بحث بالاسم أو البريد أو الصالة...' : 'Search admin or gym...'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 ps-8 pe-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'المشرف' : 'Administrator'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الدور' : 'Role'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الصالة' : 'Gym'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAdmins.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                      {lang === 'ar' ? 'لا يوجد مشرفو صالات مطابقون للبحث.' : 'No administrators found.'}
                    </td>
                  </tr>
                ) : (
                  filteredAdmins.map((a) => (
                    <tr key={a.id}>
                      <td className="py-3 pe-4">
                        <p className="font-semibold">{a.fullName}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{a.email || a.phone || '—'}</p>
                      </td>
                      <td className="py-3 pe-4 text-xs">
                        {lang === 'ar' ? a.roleNameAr : a.roleNameEn}
                      </td>
                      <td className="py-3 pe-4 text-xs">
                        <span className="font-semibold">{a.gymName || '—'}</span>
                        {a.gymCity ? <span className="text-slate-500"> · {a.gymCity}</span> : null}
                      </td>
                      <td className="py-3 pe-4 text-xs font-semibold">
                        <span className={a.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                          {a.isActive ? (lang === 'ar' ? 'نشط' : 'Active') : (lang === 'ar' ? 'معطل' : 'Disabled')}
                        </span>
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleToggleAdminActive(a.id, a.isActive)}
                          className={`rounded-md px-3 py-1 text-xs font-semibold border disabled:opacity-50 ${
                            a.isActive
                              ? 'border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                              : 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {a.isActive ? (lang === 'ar' ? 'تعطيل الحساب' : 'Disable') : (lang === 'ar' ? 'تفعيل الحساب' : 'Enable')}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PLATFORM PAYMENT REQUESTS & RECEIPTS */}
      {activeTab === 'payments' && overview && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', ar: 'الكل', en: 'All' },
                { id: 'pending', ar: 'قيد المراجعة', en: 'Pending' },
                { id: 'approved', ar: 'المعتمدة', en: 'Approved' },
                { id: 'rejected', ar: 'المرفوضة', en: 'Rejected' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPaymentStatusFilter(f.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  paymentStatusFilter === f.id
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {lang === 'ar' ? f.ar : f.en}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الصالة' : 'Gym'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الخطة / المبلغ' : 'Plan & Amount'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'المرجع / الوصل' : 'Ref & Receipt'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5">{lang === 'ar' ? 'مراجعة' : 'Review'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                      {lang === 'ar' ? 'لا توجد طلبات دفع مطابقة.' : 'No payment requests found.'}
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pe-4">
                        <p className="font-semibold">{r.gymName}</p>
                        <p className="text-xs text-slate-500">{r.requesterName} · {r.gymCity}</p>
                      </td>
                      <td className="py-3 pe-4 tabular-nums text-xs">
                        <strong>{formatIqd(r.amountIqd, lang)}</strong> · {r.planType}
                        {r.durationDays ? ` (${r.durationDays}d)` : ''}
                      </td>
                      <td className="py-3 pe-4 text-xs">
                        <span className="font-mono block">{r.transactionReference}</span>
                        {r.receiptId && (
                          <button
                            type="button"
                            onClick={() => setPreviewReceiptId(r.receiptId)}
                            className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold mt-1"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{lang === 'ar' ? 'معاينة الوصل' : 'View Receipt'}</span>
                          </button>
                        )}
                      </td>
                      <td className="py-3 pe-4 text-xs">
                        <span className="font-semibold">{trStatus(r.status, lang)}</span>
                        {r.rejectionReason && (
                          <span className="block text-[11px] text-rose-500 mt-0.5">{r.rejectionReason}</span>
                        )}
                      </td>
                      <td className="py-3">
                        {r.status === 'pending' && (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleApproveReq(r.id)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'اعتماد' : 'Approve'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => setRejectModal({ reqId: r.id, reason: '' })}
                              className="rounded-md border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                            >
                              {lang === 'ar' ? 'رفض' : 'Reject'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: PLATFORM SUBSCRIPTION PLANS CRUD */}
      {activeTab === 'plans' && overview && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-emerald-500" />
              <div>
                <h3 className="text-sm font-bold">
                  {lang === 'ar' ? 'إدارة خطط الاشتراك وأسعارها ومددها' : 'Platform Subscription Plans'}
                </h3>
                <p className="text-xs text-slate-500">
                  {lang === 'ar'
                    ? 'تظهر الخطط النشطة مباشرة في صفحة التسعير ولوحة الدفع الخاصة بأصحاب الصالات.'
                    : 'Active plans appear automatically on landing pricing and gym billing checkouts.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openCreatePlan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <Plus className="h-4 w-4" />
              <span>{lang === 'ar' ? 'إضافة خطة جديدة' : 'New Plan'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(overview.plans || []).map((plan) => (
              <div
                key={plan.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-400">{plan.planKey}</span>
                    <span
                      className={`text-xs font-semibold ${
                        plan.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {plan.isActive ? (lang === 'ar' ? 'نشطة' : 'Active') : (lang === 'ar' ? 'معطلة' : 'Inactive')}
                    </span>
                  </div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {lang === 'ar' ? plan.nameAr : plan.nameEn}
                  </h4>
                  <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatIqd(plan.priceIqd, lang)}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {lang === 'ar' ? `المدة: ${plan.durationDays} يوماً` : `Duration: ${plan.durationDays} days`}
                  </p>
                  {(plan.descriptionAr || plan.descriptionEn) && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {lang === 'ar' ? plan.descriptionAr || plan.descriptionEn : plan.descriptionEn || plan.descriptionAr}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => openEditPlan(plan)}
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {lang === 'ar' ? 'تعديل' : 'Edit'}
                  </button>
                  {plan.planKey !== 'monthly' && plan.planKey !== 'annual' && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleDeletePlan(plan.id)}
                      aria-label={lang === 'ar' ? 'حذف الخطة' : 'Delete plan'}
                      className="rounded-lg border border-rose-300 dark:border-rose-800 p-1.5 text-rose-600 dark:text-rose-400 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: SUPPORT TICKETS */}
      {activeTab === 'tickets' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          {tickets.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {lang === 'ar' ? 'لا توجد تذاكر دعم حالياً.' : 'No support tickets.'}
            </p>
          ) : (
            tickets.map((t) => (
              <div key={t.id} className="border-b border-slate-100 dark:border-slate-800 pb-4 last:border-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-sm">{t.subject}</h4>
                  <span className="text-xs text-slate-500">
                    {t.gymName || t.creatorName || 'Direct'} · {trStatus(t.status, lang)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{t.message}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="text"
                    value={replyDrafts[t.id] ?? t.adminReply ?? ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    placeholder={lang === 'ar' ? 'اكتب رد المالك الرئيسي...' : 'Admin reply...'}
                    className="flex-1 min-w-52 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleReplyTicket(t.id, 'resolved')}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {lang === 'ar' ? 'رد وإغلاق التذكرة' : 'Reply & Resolve'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 7: PLATFORM SETTINGS & PAYMENT CONFIG */}
      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-3xl space-y-6"
        >
          {/* General Platform Settings */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-emerald-500" />
              <h3 className="text-base font-bold">
                {lang === 'ar' ? 'إعدادات المنصة العامة' : 'General Platform Settings'}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'اسم المنصة' : 'Platform Name'}</span>
                <input
                  type="text"
                  required
                  value={platformName}
                  onChange={(e) => setPlatformName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'بريد الدعم الرسمي' : 'Support Email'}</span>
                <input
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'هاتف الدعم الفني' : 'Support Phone'}</span>
                <input
                  type="tel"
                  value={supportPhone}
                  onChange={(e) => setSupportPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </label>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-4 py-3 cursor-pointer">
              <div>
                <span className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                  {lang === 'ar' ? 'الموافقة التلقائية على طلبات الصالات الجديدة' : 'Auto-Approve New Gym Registrations'}
                </span>
                <span className="text-[11px] text-slate-500">
                  {lang === 'ar'
                    ? 'عند التعطيل (المستحسن) تدخل الصالات الجديدة للمراجعة والموافقة من المالك الرئيسي أولاً.'
                    : 'When disabled (recommended), new gyms require platform owner approval.'}
                </span>
              </div>
              <input
                type="checkbox"
                checked={autoApproveGyms}
                onChange={(e) => setAutoApproveGyms(e.target.checked)}
                className="h-4 w-4 accent-emerald-600 shrink-0"
              />
            </label>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'طرق الدفع المعتمدة على المنصة' : 'Enabled Platform Payment Methods'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DEFAULT_PAYMENT_METHODS.map((pm) => (
                  <label
                    key={pm.key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 cursor-pointer text-xs font-medium"
                  >
                    <span>{lang === 'ar' ? pm.ar : pm.en}</span>
                    <input
                      type="checkbox"
                      checked={enabledPaymentMethods.includes(pm.key)}
                      onChange={() => togglePaymentMethod(pm.key)}
                      className="h-4 w-4 accent-emerald-600"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Preserved Qi Card Merchant, Pricing & QR */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              <h3 className="text-base font-bold">
                {lang === 'ar' ? 'أسعار المنصة وحساب التاجر (Qi Card QR)' : 'Platform Pricing & Qi Card Merchant'}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'السعر الشهري الأساسي (د.ع)' : 'Monthly Price (IQD)'}</span>
                <input
                  type="number"
                  required
                  value={monthlyPrice}
                  onChange={(e) => setMonthlyPrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'السعر السنوي الأساسي (د.ع)' : 'Annual Price (IQD)'}</span>
                <input
                  type="number"
                  required
                  value={annualPrice}
                  onChange={(e) => setAnnualPrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'اسم التاجر على Qi Card' : 'Qi Card Merchant Name'}</span>
              <input
                type="text"
                required
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'تعليمات التحويل' : 'Instructions'}</span>
              <textarea
                rows={3}
                value={qiInstructions}
                onChange={(e) => setQiInstructions(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <div className="space-y-2">
              {qiQrUrl && (
                <img src={qiQrUrl} alt="Qi Card QR" className="h-36 w-36 rounded-lg border bg-white p-1 object-contain" />
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold">
                <Upload className="h-4 w-4 text-emerald-500" />
                <span>{lang === 'ar' ? 'تحديث صورة Qi Card QR' : 'Upload Qi Card QR'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleQrFile} className="hidden" />
              </label>
            </div>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busyAction === 'settings'
                ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...')
                : (lang === 'ar' ? 'حفظ كافة إعدادات المنصة' : 'Save Platform Settings')}
            </button>
          </div>
        </form>
      )}

      {/* Plan Create / Edit Modal */}
      {planFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSavePlan}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold">
                {editingPlanId
                  ? (lang === 'ar' ? 'تعديل خطة الاشتراك' : 'Edit Subscription Plan')
                  : (lang === 'ar' ? 'إضافة خطة اشتراك جديدة' : 'Create Subscription Plan')}
              </h4>
              <button
                type="button"
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                onClick={() => setPlanFormOpen(false)}
                className="p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'اسم الخطة (عربي)' : 'Plan Name (Arabic)'}</span>
              <input
                type="text"
                required
                minLength={2}
                value={planNameAr}
                onChange={(e) => setPlanNameAr(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'اسم الخطة (إنجليزي)' : 'Plan Name (English)'}</span>
              <input
                type="text"
                value={planNameEn}
                onChange={(e) => setPlanNameEn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'المدة (بالأيام)' : 'Duration (Days)'}</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={planDurationDays}
                  onChange={(e) => setPlanDurationDays(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'السعر (د.ع)' : 'Price (IQD)'}</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={planPriceIqd}
                  onChange={(e) => setPlanPriceIqd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'وصف مختصر' : 'Description'}</span>
              <input
                type="text"
                value={planDescAr}
                onChange={(e) => setPlanDescAr(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={planIsActive}
                onChange={(e) => setPlanIsActive(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              <span>{lang === 'ar' ? 'خطة مفعّلة وظاهرة للصالات' : 'Plan Active'}</span>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPlanFormOpen(false)} className="rounded-lg px-4 py-2 text-xs font-medium">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busyAction !== null}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busyAction === 'save-plan'
                  ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...')
                  : (lang === 'ar' ? 'حفظ الخطة' : 'Save Plan')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {previewReceiptId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold">{lang === 'ar' ? 'إيصال الدفع' : 'Receipt Preview'}</h4>
              <button
                type="button"
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                onClick={() => setPreviewReceiptId(null)}
                className="p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ProtectedImage
              src={`/api/platform-billing/receipts/${previewReceiptId}`}
              alt="Receipt"
              objectFit="contain"
              fallbackLabel={lang === 'ar' ? 'تعذر تحميل صورة الإيصال' : 'Unable to load receipt image'}
              className="max-h-[70dvh] w-full rounded-lg bg-slate-950"
            />
          </div>
        </div>
      )}

      {/* Payment Request Rejection Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h4 className="text-base font-bold">
              {lang === 'ar' ? 'سبب رفض طلب اشتراك الصالة' : 'Platform Billing Rejection Reason'}
            </h4>
            <textarea
              rows={3}
              value={rejectModal.reason}
              onChange={(e) => setRejectModal({ ...rejectModal, reason: e.target.value })}
              placeholder={lang === 'ar' ? 'اكتب سبباً واضحاً لصاحب الصالة...' : 'Enter rejection reason...'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="rounded-lg px-4 py-2 text-xs font-medium"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleConfirmRejectReq()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {lang === 'ar' ? 'تأكيد الرفض' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gym Request Rejection Modal */}
      {gymRejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h4 className="text-base font-bold">
              {lang === 'ar' ? `رفض طلب الصالة: ${gymRejectModal.gymName}` : `Reject Gym: ${gymRejectModal.gymName}`}
            </h4>
            <textarea
              rows={3}
              value={gymRejectModal.reason}
              onChange={(e) => setGymRejectModal({ ...gymRejectModal, reason: e.target.value })}
              placeholder={lang === 'ar' ? 'اكتب سبب الرفض ليظهر لصاحب الصالة...' : 'Enter rejection reason...'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGymRejectModal(null)}
                className="rounded-lg px-4 py-2 text-xs font-medium"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleConfirmGymReject()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {lang === 'ar' ? 'تأكيد الرفض' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
