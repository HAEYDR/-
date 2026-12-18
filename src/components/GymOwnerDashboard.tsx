import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Building2,
  Check,
  Copy,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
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
import { IRAQI_GOVERNORATES } from '../lib/iraqi-governorates';
import type { AppLang } from '../i18n/translations';
import { formatDateTime, formatIqd, formatShortDate, trStatus } from '../i18n/translations';
import type { AuthUser } from '../types/auth';
import { GymFinanceTab } from './GymFinanceTab';
import { GymNotificationsTab } from './GymNotificationsTab';
import {
  AttendanceManagementTab,
  ClassesManagementTab,
  MembersManagementTab,
  PlansManagementTab,
  TrainersManagementTab,
} from './GymOperationsTabs';
import { GymPlatformSubscriptionTab } from './GymPlatformSubscriptionTab';
import { GymSupportTicketsTab } from './GymSupportTicketsTab';

interface GymOverviewPayload {
  gym: {
    id: number;
    name: string;
    city: string;
    address: string | null;
    phone: string | null;
    email: string | null;
    logoUrl: string | null;
    inviteCode: string | null;
    status: string;
  };
  branches: Array<{
    id: number;
    name: string;
    city: string;
    address: string | null;
    status: string;
    inviteCode: string | null;
  }>;
  kpis: {
    totalMembers: number;
    activeSubscriptions: number;
    expiredMembers: number;
    frozenMembers: number;
    pendingSubscriptionRequests: number;
    expiringWithin3Days: number;
    todayCheckIns: number;
    activeTrainers: number;
    activeClasses: number;
    monthRevenueIqd: number;
    monthExpensesIqd: number;
    monthNetProfitIqd: number;
    annualRevenueIqd: number;
    annualExpensesIqd: number;
  };
  weeklyChart: Array<{
    date: string;
    labelAr: string;
    labelEn: string;
    checkIns: number;
    revenueIqd: number;
  }>;
  monthlyChart: Array<{
    monthKey: string;
    labelAr: string;
    labelEn: string;
    revenueIqd: number;
    expensesIqd: number;
    newMembers: number;
    checkIns: number;
  }>;
  recentAttendance: Array<{
    id: number;
    memberName: string;
    memberCode: string;
    checkInAt: string;
    overrideExpired: boolean;
  }>;
  expiringSubscriptions?: Array<{
    subscriptionId: number;
    memberId: number;
    memberName: string;
    memberPhone: string | null;
    memberCode: string;
    planName: string;
    endDate: string | null;
    daysRemaining: number;
  }>;
  expiredSubscriptions?: Array<{
    subscriptionId: number;
    memberId: number;
    memberName: string;
    memberPhone: string | null;
    memberCode: string;
    planName: string;
    endDate: string | null;
    status: string;
  }>;
}

export const GymOwnerDashboard: React.FC<{
  user: AuthUser;
  lang: AppLang;
  activeTab: string;
  onTabChange: (tab: string) => void;
  onUserUpdated?: (next: AuthUser) => void;
}> = ({ user, lang, activeTab, onTabChange, onUserUpdated }) => {
  const [overview, setOverview] = useState<GymOverviewPayload | null>(null);
  const [staffList, setStaffList] = useState<Array<{
    id: number;
    fullName: string;
    email: string | null;
    phone: string | null;
    isActive: boolean;
    roleKey: string;
    roleNameAr: string;
  }>>([]);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffPw, setStaffPw] = useState('');
  const [staffRole, setStaffRole] = useState<'gym_staff' | 'trainer'>('gym_staff');

  const [gymNameEdit, setGymNameEdit] = useState(user.gymName || '');
  const [gymCityEdit, setGymCityEdit] = useState(user.gymCity || 'بغداد');
  const [gymAddressEdit, setGymAddressEdit] = useState(user.gymAddress || '');
  const [gymPhoneEdit, setGymPhoneEdit] = useState(user.gymPhone || '');
  const [gymEmailEdit, setGymEmailEdit] = useState(user.gymEmail || '');

  const [inviteQrDataUrl, setInviteQrDataUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCity, setNewBranchCity] = useState(user.gymCity || 'بغداد');
  const [newBranchAddress, setNewBranchAddress] = useState('');
  const [newBranchPhone, setNewBranchPhone] = useState('');

  const [reminderStatus, setReminderStatus] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const hasPerm = (p: string) => user.roleKey === 'super_admin' || user.permissions.includes(p);
  const canManageGymSettings = hasPerm('gym:settings');

  const loadOverview = useCallback(async () => {
    try {
      const ov = await apiFetch<GymOverviewPayload>('/api/gym/overview');
      setOverview(ov);
      setGymNameEdit(ov.gym?.name || '');
      setGymCityEdit(ov.gym?.city || 'بغداد');
      setGymAddressEdit(ov.gym?.address || '');
      setGymPhoneEdit(ov.gym?.phone || '');
      setGymEmailEdit(ov.gym?.email || '');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load overview.' });
    }
  }, []);

  const loadStaff = useCallback(async () => {
    if (!canManageGymSettings) return;
    try {
      const res = await apiFetch<{ staff: typeof staffList }>('/api/gym/staff');
      setStaffList(res.staff || []);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load staff.' });
    }
  }, [canManageGymSettings]);

  useEffect(() => {
    void loadOverview();
    void loadStaff();
  }, [loadOverview, loadStaff]);

  const inviteCode = overview?.gym?.inviteCode || user.gymInviteCode || '';
  const inviteLink =
    typeof window !== 'undefined' && inviteCode
      ? `${window.location.origin}/?invite=${encodeURIComponent(inviteCode)}`
      : inviteCode;

  useEffect(() => {
    if (!inviteLink) {
      setInviteQrDataUrl(null);
      return;
    }
    let active = true;
    QRCode.toDataURL(inviteLink, { width: 240, margin: 1 })
      .then((url) => {
        if (active) setInviteQrDataUrl(url);
      })
      .catch(() => {
        if (active) setInviteQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [inviteLink]);

  const handleCopyInvite = async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? `رابط الدعوة: ${inviteLink}` : `Invite URL: ${inviteLink}`,
      });
    }
  };

  const handleRegenerateInvite = async () => {
    setBusyAction('regen-invite');
    setFeedback(null);
    try {
      const res = await apiFetch<{ inviteCode: string }>('/api/gym/invite-code/regenerate', { method: 'POST' });
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? `تم تجديد رمز الدعوة إلى ${res.inviteCode}` : `Invite code regenerated: ${res.inviteCode}`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to regenerate code.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSwitchBranch = async (branchGymId: number) => {
    if (!branchGymId || branchGymId === user.gymId) return;
    setBusyAction('switch-branch');
    setFeedback(null);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/gym/switch-branch', {
        method: 'POST',
        body: JSON.stringify({ branchGymId }),
      });
      if (onUserUpdated && res.user) {
        onUserUpdated(res.user);
      }
      await Promise.all([loadOverview(), loadStaff()]);
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم التبديل إلى الفرع بنجاح.' : 'Switched active branch.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Branch switch failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('create-branch');
    setFeedback(null);
    try {
      const res = await apiFetch<{ branch: { id: number; name: string } }>('/api/gym/branches', {
        method: 'POST',
        body: JSON.stringify({
          name: newBranchName,
          city: newBranchCity,
          address: newBranchAddress || undefined,
          phone: newBranchPhone || undefined,
        }),
      });
      setBranchModalOpen(false);
      setNewBranchName('');
      setNewBranchAddress('');
      setNewBranchPhone('');
      if (res.branch?.id) {
        const sw = await apiFetch<{ user: AuthUser }>('/api/gym/switch-branch', {
          method: 'POST',
          body: JSON.stringify({ branchGymId: res.branch.id }),
        });
        if (onUserUpdated && sw.user) onUserUpdated(sw.user);
      }
      await Promise.all([loadOverview(), loadStaff()]);
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم إنشاء الفرع الجديد والتبديل إليه.' : 'New branch created and selected.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create branch.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendExpiryReminders = async () => {
    setBusyAction('reminders');
    setFeedback(null);
    try {
      const res = await apiFetch<{ remindersSent: number }>('/api/notifications/trigger-expiry-reminders', {
        method: 'POST',
      });
      setReminderStatus(
        lang === 'ar'
          ? `تم فحص الاشتراكات وإرسال ${res.remindersSent} تنبيه تلقائي.`
          : `Swept subscriptions and sent ${res.remindersSent} expiry alerts.`,
      );
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Reminder sweep failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('add-staff');
    setFeedback(null);
    try {
      await apiFetch('/api/gym/staff', {
        method: 'POST',
        body: JSON.stringify({
          fullName: staffName,
          email: staffEmail,
          phone: staffPhone || undefined,
          password: staffPw,
          roleKey: staffRole,
        }),
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPhone('');
      setStaffPw('');
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تمت إضافة الموظف/المدرب بنجاح.' : 'Staff account added.',
      });
      await loadStaff();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to add staff.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleStaffActive = async (staffId: number, currentActive: boolean) => {
    setBusyAction(`staff:${staffId}`);
    setFeedback(null);
    try {
      await apiFetch(`/api/gym/staff/${staffId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentActive }),
      });
      await loadStaff();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update staff account.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveGymProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save-gym');
    setFeedback(null);
    try {
      await apiFetch('/api/gym/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: gymNameEdit,
          city: gymCityEdit,
          address: gymAddressEdit,
          phone: gymPhoneEdit,
          email: gymEmailEdit,
        }),
      });
      if (onUserUpdated) {
        onUserUpdated({
          ...user,
          gymName: gymNameEdit,
          gymCity: gymCityEdit,
          gymAddress: gymAddressEdit || null,
          gymPhone: gymPhoneEdit || null,
          gymEmail: gymEmailEdit || null,
        });
      }
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم حفظ بيانات الصالة.' : 'Gym info updated.',
      });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update gym info.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleGymLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyAction('gym-logo');
    setFeedback(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, { maxDimension: 600, maxBytes: 500 * 1024 });
      const res = await apiFetch<{ logoUrl: string }>('/api/gym/logo', {
        method: 'PUT',
        body: JSON.stringify({ dataUrl: compressed.dataUrl }),
      });
      if (onUserUpdated) {
        onUserUpdated({ ...user, gymLogoUrl: res.logoUrl });
      }
      setFeedback({ type: 'ok', text: lang === 'ar' ? 'تم تحديث شعار الصالة.' : 'Gym logo updated.' });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Logo upload failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleGymLogoDelete = async () => {
    setBusyAction('gym-logo');
    setFeedback(null);
    try {
      await apiFetch('/api/gym/logo', { method: 'DELETE' });
      if (onUserUpdated) {
        onUserUpdated({ ...user, gymLogoUrl: null });
      }
      setFeedback({ type: 'ok', text: lang === 'ar' ? 'تم حذف شعار الصالة.' : 'Gym logo removed.' });
      await loadOverview();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Logo deletion failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const tabs = [
    { id: 'overview', ar: 'نظرة عامة', en: 'Overview', show: true },
    { id: 'members', ar: 'الأعضاء', en: 'Members', show: hasPerm('members:read') },
    { id: 'attendance', ar: 'الحضور', en: 'Check-In', show: hasPerm('attendance:checkin') },
    { id: 'plans', ar: 'الباقات', en: 'Plans', show: hasPerm('subscriptions:manage') },
    { id: 'finance', ar: 'الاشتراكات والمالية', en: 'Finance & Subs', show: hasPerm('finance:read') || hasPerm('subscriptions:manage') },
    { id: 'classes', ar: 'الحصص', en: 'Classes', show: hasPerm('classes:read') },
    { id: 'trainers', ar: 'المدربون', en: 'Trainers', show: hasPerm('trainers:manage') },
    { id: 'notifications', ar: 'إشعارات الأعضاء', en: 'Notifications', show: hasPerm('gym:settings') || hasPerm('members:write') },
    { id: 'staff', ar: 'إعدادات الصالة والفريق', en: 'Gym & Staff', show: hasPerm('gym:settings') },
    { id: 'platform', ar: 'اشتراك المنصة', en: 'Platform Billing', show: user.roleKey === 'gym_owner' },
    { id: 'support', ar: 'الدعم الفني', en: 'Support', show: user.roleKey === 'gym_owner' },
  ].filter((t) => t.show);

  const weeklyChartData = (overview?.weeklyChart || []).map((w) => ({
    day: lang === 'ar' ? w.labelAr : w.labelEn,
    checkIns: w.checkIns,
  }));

  const monthlyChartData = (overview?.monthlyChart || []).map((m) => ({
    month: lang === 'ar' ? m.labelAr : m.labelEn,
    revenue: m.revenueIqd,
    expenses: m.expensesIqd,
  }));

  return (
    <div className="space-y-6">
      {overview?.gym?.status === 'pending_subscription' && user.roleKey === 'gym_owner' && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-200">
            {lang === 'ar'
              ? 'صالتك بانتظار تفعيل اشتراك المنصة عبر Qi Card. أكمل طلب الدفع لتفعيل كامل الصلاحيات.'
              : 'Your gym subscription is pending Qi Card verification.'}
          </p>
          <button
            type="button"
            onClick={() => onTabChange('platform')}
            className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
          >
            {lang === 'ar' ? 'تفعيل عبر Qi Card' : 'Activate Now'}
          </button>
        </div>
      )}

      {/* Branch Switcher Bar for Gym Owners */}
      {user.roleKey === 'gym_owner' && overview && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Building2 className="h-4 w-4 text-emerald-500 shrink-0" />
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {lang === 'ar' ? 'الفرع الحالي:' : 'Active Branch:'}
            </span>
            {overview.branches.length > 1 ? (
              <select
                value={overview.gym.id}
                disabled={busyAction !== null}
                onChange={(e) => void handleSwitchBranch(Number(e.target.value))}
                aria-label={lang === 'ar' ? 'اختر الفرع' : 'Select branch'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-bold"
              >
                {overview.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.city})
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                {overview.gym.name} ({overview.gym.city})
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setBranchModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5 text-emerald-500" />
            <span>{lang === 'ar' ? 'إضافة فرع جديد' : 'Add Branch'}</span>
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setFeedback(null);
              onTabChange(t.id);
            }}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
              activeTab === t.id
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
            }`}
          >
            {lang === 'ar' ? t.ar : t.en}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {activeTab === 'overview' && overview && (
        <div className="space-y-6">
          {/* Primary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'إجمالي الأعضاء / النشطين' : 'Total / Active Members'}</span>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">
                {overview.kpis.totalMembers} / {overview.kpis.activeSubscriptions}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'المنتهية اشتراكاتهم / المجمدين' : 'Expired / Frozen'}</span>
              <p className="mt-1.5 text-2xl font-bold text-rose-500 tabular-nums">
                {overview.kpis.expiredMembers} / {overview.kpis.frozenMembers}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'تنتهي خلال 3 أيام / طلبات معلقة' : 'Expiring 3d / Pending'}</span>
              <p className="mt-1.5 text-2xl font-bold text-amber-500 tabular-nums">
                {overview.kpis.expiringWithin3Days} / {overview.kpis.pendingSubscriptionRequests}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'حضور اليوم' : 'Today Check-Ins'}</span>
              <p className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {overview.kpis.todayCheckIns}
              </p>
            </div>
          </div>

          {/* Financial KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'إيرادات الشهر' : 'Monthly Revenue'}</span>
              <p className="mt-1.5 text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatIqd(overview.kpis.monthRevenueIqd, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'صافي ربح الشهر' : 'Monthly Net Profit'}</span>
              <p className="mt-1.5 text-xl font-bold tabular-nums">
                {formatIqd(overview.kpis.monthNetProfitIqd, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'الإيرادات السنوية' : 'Annual Revenue'}</span>
              <p className="mt-1.5 text-xl font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                {formatIqd(overview.kpis.annualRevenueIqd, lang)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'المدربون / الحصص النشطة' : 'Trainers / Classes'}</span>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">
                {overview.kpis.activeTrainers} / {overview.kpis.activeClasses}
              </p>
            </div>
          </div>

          {/* Weekly & Monthly Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? 'الحضور الأسبوعي (آخر 7 أيام)' : 'Weekly Check-Ins (Last 7 Days)'}
              </h3>
              <div className="h-56 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyChartData} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} />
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
                    <Bar dataKey="checkIns" name={lang === 'ar' ? 'الحضور' : 'Check-Ins'} fill="#10b981" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? 'الإيرادات والمصاريف الشهرية (6 أشهر)' : 'Monthly Revenue vs Expenses (6M)'}
              </h3>
              <div className="h-56 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyChartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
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
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="revenue" name={lang === 'ar' ? 'الإيرادات' : 'Revenue'} fill="#10b981" radius={[5, 5, 0, 0]} />
                    <Bar dataKey="expenses" name={lang === 'ar' ? 'المصاريف' : 'Expenses'} fill="#f43f5e" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Gym Invite Code & QR Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-5">
            <div className="space-y-2 max-w-xl">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'ar' ? 'رمز ورابط دعوة الأعضاء للصالة (QR)' : 'Member Invite Code & QR Link'}
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'شارك هذا الرمز أو رمز QR عند الاستقبال ليتمكن الأعضاء من إنشاء حساباتهم وربطها مباشرة بصالتك.'
                  : 'Share this code or QR at reception so members self-register directly into your gym.'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  {inviteCode || '—'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {copiedInvite ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedInvite ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : (lang === 'ar' ? 'نسخ رابط الدعوة' : 'Copy Invite Link')}</span>
                </button>
                {canManageGymSettings && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleRegenerateInvite()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{lang === 'ar' ? 'تجديد الرمز' : 'Regenerate'}</span>
                  </button>
                )}
              </div>
            </div>
            {inviteQrDataUrl && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2 shrink-0">
                <img src={inviteQrDataUrl} alt="Gym Invite QR" className="h-28 w-28 object-contain" />
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? 'تنبيهات انتهاء الاشتراك التلقائية (قبل 3 أيام وعند الانتهاء)' : 'Automated Expiry Reminders'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {reminderStatus ||
                  (lang === 'ar'
                    ? 'يتم إرسال إشعارات تلقائية للأعضاء الذين تنتهي اشتراكاتهم خلال 3 أيام أو عند الانتهاء.'
                    : 'Automatically alerts members whose subscriptions expire within 3 days or upon expiration.')}
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSendExpiryReminders()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <BellRing className="h-4 w-4 text-amber-500" />
              <span>{lang === 'ar' ? 'فحص وإرسال التنبيهات الآن' : 'Run Expiry Sweep'}</span>
            </button>
          </div>

          {/* Expiring Within 3 Days & Expired Subscriptions Watchlist */}
          {((overview.expiringSubscriptions && overview.expiringSubscriptions.length > 0) ||
            (overview.expiredSubscriptions && overview.expiredSubscriptions.length > 0)) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-amber-500/30 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {lang === 'ar' ? 'اشتراكات قريبة من الانتهاء (خلال 3 أيام)' : 'Expiring Within 3 Days'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTabChange('finance')}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    {lang === 'ar' ? 'إدارة الاشتراكات' : 'Manage'}
                  </button>
                </div>
                {overview.expiringSubscriptions && overview.expiringSubscriptions.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {overview.expiringSubscriptions.map((item) => (
                      <div key={item.subscriptionId} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {item.memberName} <span className="font-mono text-slate-400">({item.memberCode})</span>
                          </p>
                          <p className="text-slate-500 tabular-nums">
                            {item.planName} · {item.memberPhone || '—'}
                          </p>
                        </div>
                        <span className="font-bold text-amber-600 dark:text-amber-400 shrink-0 tabular-nums">
                          {lang === 'ar'
                            ? item.daysRemaining === 0
                              ? 'ينتهي اليوم'
                              : `متبقي ${item.daysRemaining} يوم`
                            : `${item.daysRemaining}d left`}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-3 text-xs text-slate-500">
                    {lang === 'ar' ? 'لا توجد اشتراكات قريبة من الانتهاء حالياً.' : 'No subscriptions expiring soon.'}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-rose-500/30 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-500" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {lang === 'ar' ? 'الاشتراكات المنتهية' : 'Expired Subscriptions'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTabChange('finance')}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    {lang === 'ar' ? 'تجديد / متابعة' : 'Renew'}
                  </button>
                </div>
                {overview.expiredSubscriptions && overview.expiredSubscriptions.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {overview.expiredSubscriptions.map((item) => (
                      <div key={item.subscriptionId} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {item.memberName} <span className="font-mono text-slate-400">({item.memberCode})</span>
                          </p>
                          <p className="text-slate-500 tabular-nums">
                            {item.planName} · {item.memberPhone || '—'}
                          </p>
                        </div>
                        <span className="font-bold text-rose-600 dark:text-rose-400 shrink-0 tabular-nums">
                          {item.endDate ? formatShortDate(item.endDate, lang) : trStatus(item.status, lang)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-3 text-xs text-slate-500">
                    {lang === 'ar' ? 'لا توجد اشتراكات منتهية حالياً.' : 'No expired subscriptions.'}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-bold">{lang === 'ar' ? 'أحدث عمليات الدخول للصالة' : 'Recent Check-Ins'}</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {overview.recentAttendance.length === 0 ? (
                <p className="py-4 text-slate-500">{lang === 'ar' ? 'لا توجد سجلات حضور بعد.' : 'No check-ins recorded yet.'}</p>
              ) : (
                overview.recentAttendance.map((a) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {a.memberName} <span className="font-mono text-slate-500">({a.memberCode})</span>
                    </span>
                    <span className="text-slate-500 tabular-nums">{formatDateTime(a.checkInAt, lang)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'members' && (
        <MembersManagementTab lang={lang} canWrite={hasPerm('members:write')} canExport={hasPerm('reports:export')} />
      )}
      {activeTab === 'attendance' && <AttendanceManagementTab lang={lang} />}
      {activeTab === 'plans' && <PlansManagementTab lang={lang} />}
      {activeTab === 'finance' && <GymFinanceTab lang={lang} />}
      {activeTab === 'classes' && <ClassesManagementTab lang={lang} canManage={hasPerm('classes:manage')} />}
      {activeTab === 'trainers' && <TrainersManagementTab lang={lang} />}
      {activeTab === 'notifications' && <GymNotificationsTab lang={lang} />}
      {activeTab === 'platform' && <GymPlatformSubscriptionTab lang={lang} />}
      {activeTab === 'support' && <GymSupportTicketsTab lang={lang} />}

      {activeTab === 'staff' && (
        <div className="space-y-6">
          {/* Gym Logo Management */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {overview?.gym.logoUrl ? (
                <img
                  src={overview.gym.logoUrl}
                  alt={overview.gym.name}
                  className="h-16 w-16 rounded-xl border border-slate-200 dark:border-slate-700 object-cover bg-white"
                />
              ) : (
                <div className="h-16 w-16 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                  <Building2 className="h-7 w-7" />
                </div>
              )}
              <div>
                <h4 className="text-sm font-bold">{lang === 'ar' ? 'شعار الصالة الرياضية' : 'Gym Logo'}</h4>
                <p className="text-xs text-slate-500">
                  {lang === 'ar' ? 'يظهر الشعار لأعضائك وفي رابط الدعوة' : 'Displayed to members and on your invite link'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                <Upload className="h-4 w-4 text-emerald-500" />
                <span>{lang === 'ar' ? 'رفع / تغيير الشعار' : 'Upload Logo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busyAction !== null}
                  onChange={handleGymLogoUpload}
                  className="hidden"
                />
              </label>
              {overview?.gym.logoUrl && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleGymLogoDelete()}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{lang === 'ar' ? 'حذف' : 'Remove'}</span>
                </button>
              )}
            </div>
          </div>

          <form
            onSubmit={handleSaveGymProfile}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <h4 className="text-sm font-bold">{lang === 'ar' ? 'تعديل بيانات الصالة' : 'Update Gym Information'}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'اسم الصالة' : 'Gym Name'}</span>
                <input
                  type="text"
                  required
                  value={gymNameEdit}
                  onChange={(e) => setGymNameEdit(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'المحافظة' : 'Governorate'}</span>
                <select
                  value={gymCityEdit}
                  onChange={(e) => setGymCityEdit(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {IRAQI_GOVERNORATES.map((g) => (
                    <option key={g.value} value={g.value}>
                      {lang === 'ar' ? g.labelAr : g.labelEn}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'هاتف الصالة' : 'Gym Phone'}</span>
                <input
                  type="tel"
                  value={gymPhoneEdit}
                  onChange={(e) => setGymPhoneEdit(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'العنوان التفصيلي' : 'Address'}</span>
                <input
                  type="text"
                  value={gymAddressEdit}
                  onChange={(e) => setGymAddressEdit(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500">{lang === 'ar' ? 'بريد الصالة' : 'Gym Email'}</span>
                <input
                  type="email"
                  value={gymEmailEdit}
                  onChange={(e) => setGymEmailEdit(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="rounded-lg bg-slate-900 dark:bg-slate-100 px-5 py-2 text-xs font-semibold text-white dark:text-slate-900 disabled:opacity-50"
            >
              {busyAction === 'save-gym'
                ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...')
                : (lang === 'ar' ? 'حفظ بيانات الصالة' : 'Update Gym Info')}
            </button>
          </form>

          <form
            onSubmit={handleAddStaff}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
          >
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder={lang === 'ar' ? 'الاسم' : 'Name'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="email"
              required
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              placeholder="Email"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="tel"
              value={staffPhone}
              onChange={(e) => setStaffPhone(e.target.value)}
              placeholder={lang === 'ar' ? 'الهاتف' : 'Phone'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
            />
            <input
              type="password"
              minLength={8}
              required
              value={staffPw}
              onChange={(e) => setStaffPw(e.target.value)}
              placeholder={lang === 'ar' ? 'كلمة المرور' : 'Password'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <select
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value as 'gym_staff' | 'trainer')}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="gym_staff">{lang === 'ar' ? 'موظف استقبال' : 'Staff'}</option>
              <option value="trainer">{lang === 'ar' ? 'مدرب' : 'Trainer'}</option>
            </select>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              <span>{lang === 'ar' ? 'إضافة موظف' : 'Add Staff'}</span>
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الاسم' : 'Name'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'البريد / الهاتف' : 'Contact'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الدور' : 'Role'}</th>
                  <th className="py-2.5 pe-4">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {staffList.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pe-4 font-semibold">{s.fullName}</td>
                    <td className="py-3 pe-4 text-xs tabular-nums">{s.email || s.phone}</td>
                    <td className="py-3 pe-4 text-xs">{s.roleNameAr}</td>
                    <td className="py-3 pe-4 text-xs">{trStatus(s.isActive ? 'active' : 'suspended', lang)}</td>
                    <td className="py-3">
                      {s.roleKey !== 'gym_owner' && s.id !== user.id && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleToggleStaffActive(s.id, s.isActive)}
                          className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                        >
                          {s.isActive ? (lang === 'ar' ? 'تعطيل' : 'Disable') : (lang === 'ar' ? 'تفعيل' : 'Enable')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {branchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleCreateBranch}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold">{lang === 'ar' ? 'إضافة فرع جديد للصالة' : 'Create New Gym Branch'}</h4>
              <button type="button" onClick={() => setBranchModalOpen(false)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'اسم الفرع' : 'Branch Name'}</span>
              <input
                type="text"
                required
                minLength={2}
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: فرع المنصور' : 'e.g. Mansour Branch'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'المحافظة' : 'Governorate'}</span>
              <select
                value={newBranchCity}
                onChange={(e) => setNewBranchCity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {IRAQI_GOVERNORATES.map((g) => (
                  <option key={g.value} value={g.value}>
                    {lang === 'ar' ? g.labelAr : g.labelEn}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'عنوان الفرع' : 'Address'}</span>
              <input
                type="text"
                value={newBranchAddress}
                onChange={(e) => setNewBranchAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'هاتف الفرع' : 'Phone'}</span>
              <input
                type="tel"
                value={newBranchPhone}
                onChange={(e) => setNewBranchPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBranchModalOpen(false)} className="rounded-lg px-4 py-2 text-xs font-medium">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busyAction !== null}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busyAction === 'create-branch'
                  ? (lang === 'ar' ? 'جاري الإنشاء...' : 'Creating...')
                  : (lang === 'ar' ? 'إنشاء الفرع' : 'Create Branch')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

