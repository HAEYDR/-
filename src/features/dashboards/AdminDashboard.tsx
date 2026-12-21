import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Eye, RefreshCw, X } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { VerifyEmailBanner } from '../../components/auth/VerifyEmailBanner';
import { ImageLightbox } from '../../components/payments/ImageLightbox';
import { PaymentMethodsManager } from '../../components/payments/PaymentMethodsManager';
import { ReceiptReferenceBadge } from '../../components/payments/ReceiptReferenceBadge';
import { RejectReasonModal } from '../../components/payments/RejectReasonModal';
import { PlatformPricingCards } from '../../components/subscriptions/PlatformPricingCards';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Surface } from '../../components/ui/Surface';
import {
  addCycleToDate,
  computeEffectiveSubscriptionStatus,
  formatCurrencyAmount,
  getTodayDateKey,
} from '../../core/gym/metrics';
import { getEffectiveGymSuspensionSource } from '../../core/gym/ownerDashboardHelpers';
import {
  PLATFORM_CURRENCY,
  PLATFORM_MONTHLY_PRICE_IQD,
  formatIqdNumber,
  getPlatformPlanSpec,
} from '../../core/subscriptions/pricing';
import {
  formatTimestampForDisplay,
  normalizePlatformPaymentConfig,
} from '../../core/payments/config';
import { getPlatformPaymentReceiptSrc } from '../../core/payments/paymentSeparation';
import { recordAdminRoleUpdate } from '../../core/services/authService';
import {
  getPlatformPaymentConfig,
  listAllGymsForAdmin,
  listPlatformPayments,
  listPlatformSubscriptionsForAdmin,
  listRecentAuditLogsForAdmin,
  listUsersForAdmin,
  reviewPlatformPaymentByAdmin,
  savePlatformPaymentConfig,
  setGymStatusByAdmin,
  upsertPlatformSubscriptionByAdmin,
} from '../../core/services/gymService';
import type { AdminTabId } from '../../types/app';
import type {
  AuditLogRecord,
  GymRecord,
  GymStatus,
  GymSuspensionSource,
  PaymentMethodConfig,
  PlatformPaymentConfig,
  PlatformPaymentRecord,
  PlatformSubscriptionRecord,
  UserProfileRecord,
} from '../../types/auth';
import {
  DashboardTabs,
  EmptyState,
  FeedbackBanner,
  KpiCard,
  StatusText,
  inputClassName,
  selectClassName,
} from './DashboardUI';

const ADMIN_TABS: readonly AdminTabId[] = [
  'overview',
  'gyms',
  'subscriptions',
  'payments',
  'users',
  'payment-config',
  'logs',
];

export function AdminDashboard() {
  const { t, locale, dashboardTab, setDashboardTab } = useApp();
  const { profile } = useAuth();

  const activeTab: AdminTabId = ADMIN_TABS.includes(dashboardTab as AdminTabId)
    ? (dashboardTab as AdminTabId)
    : 'overview';

  const [gyms, setGyms] = useState<GymRecord[]>([]);
  const [users, setUsers] = useState<UserProfileRecord[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [platformSubs, setPlatformSubs] = useState<PlatformSubscriptionRecord[]>([]);
  const [platformPayments, setPlatformPayments] = useState<PlatformPaymentRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(
    null
  );

  // Platform Subscription form state (defaults to official VIGORA pricing; editable by super_admin only)
  const [subGymId, setSubGymId] = useState('');
  const [subCycle, setSubCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [subAmount, setSubAmount] = useState(String(PLATFORM_MONTHLY_PRICE_IQD));
  const [subCurrency, setSubCurrency] = useState<'IQD' | 'USD'>(PLATFORM_CURRENCY);
  const [subStartDate, setSubStartDate] = useState(getTodayDateKey());
  const [subEndDate, setSubEndDate] = useState(addCycleToDate(getTodayDateKey(), 'monthly'));

  // Payment Config state (extensible methods[] with safe legacy migration)
  const [rawPaymentConfig, setRawPaymentConfig] = useState<PlatformPaymentConfig | null>(null);

  // Payment Review UI state
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [receiptLightbox, setReceiptLightbox] = useState<{
    src: string;
    title: string;
    fileName: string;
  } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PlatformPaymentRecord | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<GymRecord | null>(null);
  const [suspendSource, setSuspendSource] = useState<GymSuspensionSource>('admin');
  const [suspendReason, setSuspendReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [gList, uList, lList, sList, pList, pConfig] = await Promise.all([
        listAllGymsForAdmin(),
        listUsersForAdmin(),
        listRecentAuditLogsForAdmin(),
        listPlatformSubscriptionsForAdmin(),
        listPlatformPayments(),
        getPlatformPaymentConfig(),
      ]);
      setGyms(gList);
      setUsers(uList);
      setLogs(lList);
      setPlatformSubs(sList);
      setPlatformPayments(pList);
      setSubGymId((prev) => prev || gList[0]?.id || '');
      setRawPaymentConfig(pConfig);
    } catch {
      setFeedback({ type: 'err', text: t.adminDashboard.loadError });
    } finally {
      setLoading(false);
    }
  }, [t.adminDashboard.loadError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    setSubEndDate(addCycleToDate(subStartDate, subCycle));
  }, [subStartDate, subCycle]);

  const handleGymStatus = async (
    gym: GymRecord,
    status: GymStatus,
    options?: { suspensionSource?: GymSuspensionSource; suspensionReason?: string }
  ) => {
    if (!profile) return;
    setBusyId(`gym:${gym.id}`);
    setFeedback(null);
    try {
      await setGymStatusByAdmin(profile.uid, gym, status, options);
      setSuspendTarget(null);
      setSuspendSource('admin');
      setSuspendReason('');
      setFeedback({ type: 'ok', text: t.adminDashboard.actionSuccess });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.adminDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleUserStatus = async (target: UserProfileRecord, status: 'active' | 'suspended') => {
    if (!profile || target.role === 'super_admin') return;
    setBusyId(`user:${target.uid}`);
    setFeedback(null);
    try {
      await recordAdminRoleUpdate(profile.uid, target.uid, status);
      setFeedback({ type: 'ok', text: t.adminDashboard.actionSuccess });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.adminDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePlatformSub = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    const selectedGym = gyms.find((g) => g.id === subGymId);
    const amountNum = Number(subAmount);
    if (!selectedGym) {
      setFeedback({ type: 'err', text: t.common.validation.required });
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setFeedback({ type: 'err', text: t.common.validation.amount_invalid });
      return;
    }
    setBusyId('sub:save');
    setFeedback(null);
    try {
      const result = await upsertPlatformSubscriptionByAdmin(profile.uid, {
        gymId: selectedGym.id,
        gymName: selectedGym.name,
        ownerId: selectedGym.ownerId,
        planCycle: subCycle,
        amount: amountNum,
        currency: subCurrency,
        startDate: subStartDate,
        endDate: subEndDate,
        status: 'active',
      });
      setSubAmount(String(getPlatformPlanSpec(subCycle).priceIqd));
      setSubCurrency(PLATFORM_CURRENCY);
      setFeedback({
        type: 'ok',
        text: result.reactivatedGym
          ? t.adminDashboard.paymentApprovedReactivated
          : t.adminDashboard.subSavedNote,
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.adminDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewPlatformPayment = async (
    payment: PlatformPaymentRecord,
    nextStatus: 'approved' | 'rejected',
    rejectionReason?: string
  ) => {
    if (!profile) return;
    setBusyId(`ppay:${payment.id}`);
    setFeedback(null);
    try {
      const result = await reviewPlatformPaymentByAdmin(
        profile.uid,
        payment,
        nextStatus,
        rejectionReason
      );
      setRejectTarget(null);
      setFeedback({
        type: result.remainsAdminSuspended || result.needsLegacyReview ? 'info' : 'ok',
        text: result.reactivatedGym
          ? t.adminDashboard.paymentApprovedReactivated
          : result.remainsAdminSuspended
            ? t.adminDashboard.paymentApprovedAdminStillSuspended
            : result.needsLegacyReview
              ? t.adminDashboard.paymentApprovedLegacyReview
              : t.adminDashboard.actionSuccess,
      });
      await loadData();
    } catch (error) {
      if (error instanceof Error && error.message === 'ALREADY_REVIEWED') {
        setFeedback({ type: 'info', text: t.paymentsSystem.alreadyReviewedError });
        setRejectTarget(null);
        await loadData();
      } else {
        setFeedback({ type: 'err', text: t.adminDashboard.updateError });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePaymentMethods = async (nextMethods: PaymentMethodConfig[]) => {
    if (!profile) return;
    setBusyId('config:save');
    setFeedback(null);
    try {
      await savePlatformPaymentConfig(profile.uid, { methods: nextMethods }, rawPaymentConfig);
      setFeedback({ type: 'ok', text: t.paymentsSystem.savedSuccess });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.adminDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const resolveMethodLabel = (payment: PlatformPaymentRecord): string => {
    const legacyMap = t.common.paymentMethods as Record<string, string>;
    return payment.methodLabel || legacyMap[payment.method] || payment.method;
  };

  const paymentMethods = normalizePlatformPaymentConfig(rawPaymentConfig);
  const pendingGyms = gyms.filter((g) => g.status === 'pending');
  const pendingPayments = platformPayments.filter((p) => p.status === 'pending');
  const filteredPayments =
    paymentFilter === 'all'
      ? platformPayments
      : platformPayments.filter((p) => p.status === paymentFilter);
  const todayKey = getTodayDateKey();
  const activeSubsCount = platformSubs.filter(
    (s) => computeEffectiveSubscriptionStatus(s, todayKey) === 'active'
  ).length;
  const platformSubByGymId = new Map<string, PlatformSubscriptionRecord>();
  for (const sub of platformSubs) {
    platformSubByGymId.set(sub.gymId, sub);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 pb-5 border-b border-[#E3E6E8] sm:flex-row sm:items-end sm:justify-between dark:border-[#232F29]">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
            {t.adminDashboard.kicker}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5]">
            {t.adminDashboard.title}
          </h1>
          <p className="text-sm text-[#596460] dark:text-[#9CA8A3] max-w-2xl">
            {t.adminDashboard.description}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 shrink-0 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t.adminDashboard.refreshButton}</span>
        </Button>
      </header>

      <VerifyEmailBanner showSignOut />

      <DashboardTabs<AdminTabId>
        ariaLabel={t.adminDashboard.title}
        activeId={activeTab}
        onChange={setDashboardTab}
        tabs={[
          { id: 'overview', label: t.nav.adminTabs.overview },
          { id: 'gyms', label: t.nav.adminTabs.gyms, count: pendingGyms.length },
          { id: 'subscriptions', label: t.nav.adminTabs.subscriptions },
          { id: 'payments', label: t.nav.adminTabs.payments, count: pendingPayments.length },
          { id: 'users', label: t.nav.adminTabs.users },
          { id: 'payment-config', label: t.nav.adminTabs.paymentConfig },
          { id: 'logs', label: t.nav.adminTabs.logs },
        ]}
      />

      <FeedbackBanner feedback={feedback} />

      {loading ? (
        <Surface className="py-12 text-center text-sm text-[#596460] dark:text-[#9CA8A3]">
          {t.common.loading}
        </Surface>
      ) : null}

      {!loading && activeTab === 'overview' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <KpiCard label={t.adminDashboard.metricsGyms} value={gyms.length} />
            <KpiCard
              label={t.adminDashboard.metricsPendingGyms}
              value={pendingGyms.length}
              tone={pendingGyms.length > 0 ? 'warning' : 'default'}
            />
            <KpiCard label={t.adminDashboard.metricsUsers} value={users.length} />
            <KpiCard
              label={t.adminDashboard.metricsPendingPayments}
              value={pendingPayments.length}
              tone={pendingPayments.length > 0 ? 'warning' : 'default'}
            />
            <KpiCard
              label={t.adminDashboard.metricsActiveSubs}
              value={activeSubsCount}
              tone="accent"
            />
            <KpiCard label={t.adminDashboard.metricsLogs} value={logs.length} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Surface className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {t.adminDashboard.gymsHeading}
                </h2>
                <button
                  type="button"
                  onClick={() => setDashboardTab('gyms')}
                  className="text-xs font-semibold text-[#064E3B] hover:underline dark:text-emerald-400 cursor-pointer"
                >
                  {t.adminDashboard.viewAllLink}
                </button>
              </div>
              {pendingGyms.length === 0 ? (
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {t.common.noData}
                </p>
              ) : (
                <ul className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                  {pendingGyms.slice(0, 5).map((gym) => (
                    <li key={gym.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                          {gym.name}
                        </p>
                        <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">{gym.city}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          size="sm"
                          disabled={busyId !== null}
                          onClick={() => void handleGymStatus(gym, 'active')}
                        >
                          {t.adminDashboard.approveButton}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId !== null}
                          onClick={() => void handleGymStatus(gym, 'rejected')}
                        >
                          {t.adminDashboard.rejectButton}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Surface>

            <Surface className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {t.adminDashboard.paymentsHeading}
                </h2>
                <button
                  type="button"
                  onClick={() => setDashboardTab('payments')}
                  className="text-xs font-semibold text-[#064E3B] hover:underline dark:text-emerald-400 cursor-pointer"
                >
                  {t.adminDashboard.viewAllLink}
                </button>
              </div>
              {pendingPayments.length === 0 ? (
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {t.adminDashboard.paymentsEmpty}
                </p>
              ) : (
                <ul className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                  {pendingPayments.slice(0, 5).map((payment) => (
                    <li key={payment.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                          {payment.gymName}
                        </p>
                        <p className="font-mono-tabular text-xs text-[#596460] dark:text-[#9CA8A3]">
                          {formatCurrencyAmount(payment.amount, payment.currency, locale)} ·{' '}
                          {t.common.cycles[payment.planCycle]}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        disabled={busyId !== null}
                        onClick={() => void handleReviewPlatformPayment(payment, 'approved')}
                      >
                        {t.adminDashboard.approveButton}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Surface>
          </div>
        </div>
      ) : null}

      {!loading && activeTab === 'gyms' ? (
        <Surface padded={false} className="overflow-hidden">
          <div className="space-y-1 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
            <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.adminDashboard.gymsHeading}
            </h2>
            <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.adminDashboard.gymsSubheading}
            </p>
          </div>
          {gyms.length === 0 ? (
            <div className="p-5">
              <EmptyState title={t.adminDashboard.gymsEmpty} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-start text-sm">
                <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                  <tr>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colName}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colCity}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colInviteCode}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colStatus}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                  {gyms.map((gym) => {
                    const effectiveSuspension = getEffectiveGymSuspensionSource(gym);
                    const subForGym = platformSubByGymId.get(gym.id);
                    const hasActiveSub = Boolean(
                      subForGym && computeEffectiveSubscriptionStatus(subForGym, todayKey) === 'active'
                    );
                    const isPaidMismatch = gym.status === 'suspended' && hasActiveSub;
                    return (
                      <tr key={gym.id}>
                        <td className="px-5 py-3.5 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                          {gym.name}
                        </td>
                        <td className="px-5 py-3.5 text-[#596460] dark:text-[#9CA8A3]">{gym.city}</td>
                        <td className="px-5 py-3.5 font-mono-tabular text-xs" dir="ltr">
                          {gym.inviteCode}
                        </td>
                        <td className="px-5 py-3.5 space-y-1.5">
                          <StatusText status={gym.status} />
                          {effectiveSuspension === 'admin' ? (
                            <div className="space-y-0.5">
                              <span className="inline-block rounded bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-300">
                                {t.adminDashboard.badgeAdminSuspended}
                              </span>
                              {gym.suspensionReason ? (
                                <p className="max-w-[220px] text-[11px] leading-snug text-[#596460] dark:text-[#9CA8A3]">
                                  {gym.suspensionReason}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                          {effectiveSuspension === 'subscription' ? (
                            <span className="inline-block rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              {t.adminDashboard.badgeSubSuspended}
                            </span>
                          ) : null}
                          {isPaidMismatch ? (
                            <span
                              data-testid={`gym-mismatch-${gym.id}`}
                              className="inline-block rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200"
                            >
                              {t.adminDashboard.badgePaidMismatch}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {gym.status === 'pending' ? (
                              <>
                                <Button
                                  size="sm"
                                  disabled={busyId !== null}
                                  onClick={() => void handleGymStatus(gym, 'active')}
                                >
                                  {t.adminDashboard.approveButton}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyId !== null}
                                  onClick={() => void handleGymStatus(gym, 'rejected')}
                                >
                                  {t.adminDashboard.rejectButton}
                                </Button>
                              </>
                            ) : gym.status === 'active' ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId !== null}
                                onClick={() => {
                                  setSuspendTarget(gym);
                                  setSuspendSource('admin');
                                  setSuspendReason('');
                                }}
                              >
                                {t.adminDashboard.suspendButton}
                              </Button>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  disabled={busyId !== null}
                                  onClick={() => void handleGymStatus(gym, 'active')}
                                >
                                  {isPaidMismatch
                                    ? t.adminDashboard.reactivatePaidGymButton
                                    : t.adminDashboard.activateButton}
                                </Button>
                                {isPaidMismatch && effectiveSuspension !== 'admin' ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={busyId !== null}
                                    onClick={() => {
                                      setSuspendTarget(gym);
                                      setSuspendSource('admin');
                                      setSuspendReason(gym.suspensionReason ?? '');
                                    }}
                                  >
                                    {t.adminDashboard.confirmAdminHoldButton}
                                  </Button>
                                ) : null}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      ) : null}

      {!loading && activeTab === 'subscriptions' ? (
        <div className="space-y-6">
          <Surface className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.pricing.sectionTitle}
              </h2>
              <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                {t.pricing.adminDefaultHint}
              </p>
            </div>
            <PlatformPricingCards readOnly />
          </Surface>

          <Surface className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.adminDashboard.assignSubTitle}
              </h2>
              <button
                type="button"
                onClick={() => {
                  const official = getPlatformPlanSpec(subCycle);
                  setSubAmount(String(official.priceIqd));
                  setSubCurrency(PLATFORM_CURRENCY);
                }}
                className="text-xs font-semibold text-[#064E3B] hover:underline dark:text-emerald-400 cursor-pointer"
              >
                {t.pricing.adminResetOfficialButton} ({formatIqdNumber(getPlatformPlanSpec(subCycle).priceIqd)})
              </button>
            </div>
            {gyms.length === 0 ? (
              <EmptyState title={t.adminDashboard.gymsEmpty} />
            ) : (
              <form
                onSubmit={(e) => void handleSavePlatformSub(e)}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                <Field id="adm-sub-gym" label={t.adminDashboard.selectGymLabel}>
                  <select
                    id="adm-sub-gym"
                    value={subGymId}
                    onChange={(e) => setSubGymId(e.target.value)}
                    className={selectClassName}
                  >
                    {gyms.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.city})
                      </option>
                    ))}
                  </select>
                </Field>

                <Field id="adm-sub-cycle" label={t.adminDashboard.cycleLabel}>
                  <select
                    id="adm-sub-cycle"
                    value={subCycle}
                    onChange={(e) => {
                      const nextCycle = e.target.value as 'monthly' | 'yearly';
                      setSubCycle(nextCycle);
                      setSubAmount(String(getPlatformPlanSpec(nextCycle).priceIqd));
                      setSubCurrency(PLATFORM_CURRENCY);
                    }}
                    className={selectClassName}
                  >
                    <option value="monthly">
                      {t.pricing.monthlyTitle} — {t.pricing.monthlyDuration}
                    </option>
                    <option value="yearly">
                      {t.pricing.yearlyTitle} — {t.pricing.yearlyDuration}
                    </option>
                  </select>
                </Field>

                <Field id="adm-sub-amount" label={t.adminDashboard.amountLabel}>
                  <input
                    id="adm-sub-amount"
                    type="number"
                    min="1"
                    dir="ltr"
                    value={subAmount}
                    onChange={(e) => setSubAmount(e.target.value)}
                    placeholder={String(getPlatformPlanSpec(subCycle).priceIqd)}
                    className={`${inputClassName} font-mono-tabular text-start`}
                  />
                </Field>

                <Field id="adm-sub-currency" label={t.adminDashboard.currencyLabel}>
                  <select
                    id="adm-sub-currency"
                    value={subCurrency}
                    onChange={(e) => setSubCurrency(e.target.value as 'IQD' | 'USD')}
                    className={selectClassName}
                  >
                    <option value="IQD">{t.settings.currencyIqd}</option>
                    <option value="USD">{t.settings.currencyUsd}</option>
                  </select>
                </Field>

                <Field id="adm-sub-start" label={t.adminDashboard.startDateLabel}>
                  <input
                    id="adm-sub-start"
                    type="date"
                    dir="ltr"
                    value={subStartDate}
                    onChange={(e) => setSubStartDate(e.target.value)}
                    className={`${inputClassName} font-mono-tabular text-start`}
                  />
                </Field>

                <Field id="adm-sub-end" label={t.adminDashboard.endDateLabel}>
                  <input
                    id="adm-sub-end"
                    type="date"
                    dir="ltr"
                    value={subEndDate}
                    onChange={(e) => setSubEndDate(e.target.value)}
                    className={`${inputClassName} font-mono-tabular text-start`}
                  />
                </Field>

                <div className="sm:col-span-2 lg:col-span-3">
                  <Button type="submit" disabled={busyId !== null}>
                    {busyId === 'sub:save' ? t.common.saving : t.adminDashboard.saveSubButton}
                  </Button>
                </div>
              </form>
            )}
          </Surface>

          <Surface padded={false} className="overflow-hidden">
            <div className="space-y-1 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
              <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.adminDashboard.subsHeading}
              </h2>
              <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                {t.adminDashboard.subsSubheading}
              </p>
            </div>
            {platformSubs.length === 0 ? (
              <div className="p-5">
                <EmptyState title={t.adminDashboard.subsEmpty} />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-start text-sm">
                  <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                    <tr>
                      <th className="px-5 py-3 text-start">{t.adminDashboard.colGym}</th>
                      <th className="px-5 py-3 text-start">{t.adminDashboard.colCycle}</th>
                      <th className="px-5 py-3 text-start">{t.adminDashboard.colAmount}</th>
                      <th className="px-5 py-3 text-start">{t.adminDashboard.colPeriod}</th>
                      <th className="px-5 py-3 text-start">{t.adminDashboard.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                    {platformSubs.map((sub) => (
                      <tr key={sub.gymId}>
                        <td className="px-5 py-3.5 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                          {sub.gymName}
                        </td>
                        <td className="px-5 py-3.5">{t.common.cycles[sub.planCycle]}</td>
                        <td className="px-5 py-3.5 font-mono-tabular" dir="ltr">
                          {formatCurrencyAmount(sub.amount, sub.currency, locale)}
                        </td>
                        <td className="px-5 py-3.5 font-mono-tabular text-xs text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                          {sub.startDate} → {sub.endDate}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusText status={sub.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>
        </div>
      ) : null}

      {!loading && activeTab === 'payments' ? (
        <Surface padded={false} className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-[#E3E6E8] px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#232F29]">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.adminDashboard.paymentsHeading}
              </h2>
              <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                {t.adminDashboard.paymentsSubheading}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: t.paymentsSystem.filterAll },
                  { id: 'pending', label: `${t.paymentsSystem.filterPending} (${pendingPayments.length})` },
                  { id: 'approved', label: t.paymentsSystem.filterApproved },
                  { id: 'rejected', label: t.paymentsSystem.filterRejected },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPaymentFilter(item.id)}
                  className={[
                    'rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                    paymentFilter === item.id
                      ? 'bg-[#064E3B] text-white dark:bg-emerald-600'
                      : 'bg-[#EFF1F2] text-[#3F4A46] hover:bg-[#E3E6E8] dark:bg-[#18211D] dark:text-[#C7D0CC] dark:hover:bg-[#232F29]',
                  ].join(' ')}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          {filteredPayments.length === 0 ? (
            <div className="p-5">
              <EmptyState title={t.adminDashboard.paymentsEmpty} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-start text-sm">
                <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                  <tr>
                    <th className="px-4 py-3 text-start">{t.paymentsSystem.colRequester}</th>
                    <th className="px-4 py-3 text-start">{t.adminDashboard.colGym}</th>
                    <th className="px-4 py-3 text-start">{t.adminDashboard.colAmount}</th>
                    <th className="px-4 py-3 text-start">{t.adminDashboard.colMethod}</th>
                    <th className="px-4 py-3 text-start">{t.paymentsSystem.colReceipt}</th>
                    <th className="px-4 py-3 text-start">{t.paymentsSystem.colDate}</th>
                    <th className="px-4 py-3 text-start">{t.adminDashboard.colStatus}</th>
                    <th className="px-4 py-3 text-start">{t.adminDashboard.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                  {filteredPayments.map((payment) => (
                    <tr key={payment.id}>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                          {payment.requesterName || '—'}
                        </p>
                        {payment.requesterRole ? (
                          <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                            {t.roles[payment.requesterRole]}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                          {payment.gymName}
                        </p>
                        <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                          {t.common.cycles[payment.planCycle]}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono-tabular whitespace-nowrap" dir="ltr">
                        {formatCurrencyAmount(payment.amount, payment.currency, locale)}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-medium">{resolveMethodLabel(payment)}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-start gap-1.5">
                          <ReceiptReferenceBadge reference={payment.reference} />
                          {(() => {
                            const receiptSrc = getPlatformPaymentReceiptSrc(payment);
                            if (!receiptSrc) return null;
                            return (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setReceiptLightbox({
                                    src: receiptSrc,
                                    title: `${payment.gymName} — ${resolveMethodLabel(payment)}`,
                                    fileName: `vigora-platform-receipt-${payment.id}.webp`,
                                  })
                                }
                              >
                                <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{t.paymentsSystem.viewReceiptButton}</span>
                              </Button>
                            );
                          })()}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#596460] dark:text-[#9CA8A3] whitespace-nowrap">
                        {formatTimestampForDisplay(payment.createdAt, locale)}
                      </td>
                      <td className="px-4 py-3.5 space-y-1">
                        <StatusText status={payment.status} />
                        {payment.rejectionReason ? (
                          <p className="max-w-[200px] text-[11px] leading-snug text-red-700 dark:text-red-400">
                            {payment.rejectionReason}
                          </p>
                        ) : null}
                        {payment.reviewedAt ? (
                          <p className="text-[10px] text-[#596460] dark:text-[#9CA8A3]">
                            {t.paymentsSystem.colReviewedAt}:{' '}
                            {formatTimestampForDisplay(payment.reviewedAt, locale)}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        {payment.status === 'pending' ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              disabled={busyId !== null}
                              onClick={() => void handleReviewPlatformPayment(payment, 'approved')}
                            >
                              {t.adminDashboard.approveButton}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId !== null}
                              onClick={() => setRejectTarget(payment)}
                            >
                              {t.adminDashboard.rejectButton}
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#596460] dark:text-[#9CA8A3]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      ) : null}

      {!loading && activeTab === 'users' ? (
        <Surface padded={false} className="overflow-hidden">
          <div className="space-y-1 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
            <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.adminDashboard.usersHeading}
            </h2>
            <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.adminDashboard.usersSubheading}
            </p>
          </div>
          {users.length === 0 ? (
            <div className="p-5">
              <EmptyState title={t.adminDashboard.usersEmpty} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-start text-sm">
                <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                  <tr>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colName}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colEmail}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colRole}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colStatus}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="px-5 py-3.5 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                        {u.displayName}
                      </td>
                      <td className="px-5 py-3.5 font-mono-tabular text-xs" dir="ltr">
                        {u.email}
                      </td>
                      <td className="px-5 py-3.5">{t.roles[u.role]}</td>
                      <td className="px-5 py-3.5">
                        <StatusText status={u.status} />
                      </td>
                      <td className="px-5 py-3.5">
                        {u.role === 'super_admin' ? (
                          <span className="text-xs text-[#596460] dark:text-[#9CA8A3]">—</span>
                        ) : u.status === 'active' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId !== null}
                            onClick={() => void handleUserStatus(u, 'suspended')}
                          >
                            {t.adminDashboard.suspendButton}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            disabled={busyId !== null}
                            onClick={() => void handleUserStatus(u, 'active')}
                          >
                            {t.adminDashboard.activateButton}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      ) : null}

      {!loading && activeTab === 'payment-config' ? (
        <PaymentMethodsManager
          methods={paymentMethods}
          saving={busyId === 'config:save'}
          onSaveAll={handleSavePaymentMethods}
          onFeedback={setFeedback}
        />
      ) : null}

      {!loading && activeTab === 'logs' ? (
        <Surface padded={false} className="overflow-hidden">
          <div className="space-y-1 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
            <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.adminDashboard.logsHeading}
            </h2>
            <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
              {t.adminDashboard.logsSubheading}
            </p>
          </div>
          {logs.length === 0 ? (
            <div className="p-5">
              <EmptyState title={t.adminDashboard.logsEmpty} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] text-start text-sm">
                <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                  <tr>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colAction}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colRole}</th>
                    <th className="px-5 py-3 text-start">{t.adminDashboard.colTarget}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-5 py-3 font-mono-tabular text-xs font-semibold text-[#064E3B] dark:text-emerald-400" dir="ltr">
                        {log.action}
                      </td>
                      <td className="px-5 py-3 text-xs">{t.roles[log.actorRole]}</td>
                      <td className="px-5 py-3 font-mono-tabular text-xs text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                        {log.targetType}: {log.targetId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      ) : null}
      <ImageLightbox
        open={Boolean(receiptLightbox)}
        src={receiptLightbox?.src ?? ''}
        alt={receiptLightbox?.title ?? ''}
        title={receiptLightbox?.title}
        fileName={receiptLightbox?.fileName}
        onClose={() => setReceiptLightbox(null)}
      />

      <RejectReasonModal
        open={Boolean(rejectTarget)}
        subtitle={
          rejectTarget
            ? `${rejectTarget.gymName} · ${formatCurrencyAmount(rejectTarget.amount, rejectTarget.currency, locale)}`
            : undefined
        }
        busy={rejectTarget ? busyId === `ppay:${rejectTarget.id}` : false}
        onCancel={() => setRejectTarget(null)}
        onConfirm={(reason) => {
          if (rejectTarget) {
            void handleReviewPlatformPayment(rejectTarget, 'rejected', reason);
          }
        }}
      />

      {suspendTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.adminDashboard.suspendModalTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setSuspendTarget(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#E3E6E8] bg-white p-5 shadow-2xl dark:border-[#232F29] dark:bg-[#121916]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E3E6E8] pb-3 dark:border-[#232F29]">
              <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.adminDashboard.suspendModalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                aria-label={t.paymentsSystem.closeButton}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4D9DC] text-[#3F4A46] hover:bg-[#EFF1F2] dark:border-[#2A3831] dark:text-[#C7D0CC] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                {suspendTarget.name}
              </p>
              <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                {t.adminDashboard.suspendModalSubtitle}
              </p>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-[#3F4A46] dark:text-[#C7D0CC]">
                {t.adminDashboard.suspendSourceLabel}
              </legend>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#D4D9DC] p-3 text-xs leading-relaxed transition-colors hover:bg-[#F6F7F8] dark:border-[#2A3831] dark:hover:bg-[#18211D]">
                <input
                  type="radio"
                  name="suspend-source"
                  checked={suspendSource === 'admin'}
                  onChange={() => setSuspendSource('admin')}
                  className="mt-0.5 accent-[#064E3B]"
                />
                <span className="font-medium text-[#0B120F] dark:text-[#F4F7F5]">
                  {t.adminDashboard.suspendSourceAdmin}
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#D4D9DC] p-3 text-xs leading-relaxed transition-colors hover:bg-[#F6F7F8] dark:border-[#2A3831] dark:hover:bg-[#18211D]">
                <input
                  type="radio"
                  name="suspend-source"
                  checked={suspendSource === 'subscription'}
                  onChange={() => setSuspendSource('subscription')}
                  className="mt-0.5 accent-[#064E3B]"
                />
                <span className="font-medium text-[#0B120F] dark:text-[#F4F7F5]">
                  {t.adminDashboard.suspendSourceSubscription}
                </span>
              </label>
            </fieldset>

            <Field id="suspend-reason-input" label={t.adminDashboard.suspendReasonLabel}>
              <textarea
                id="suspend-reason-input"
                rows={3}
                maxLength={300}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder={t.adminDashboard.suspendReasonPlaceholder}
                className={inputClassName}
              />
            </Field>

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                disabled={busyId === `gym:${suspendTarget.id}`}
                onClick={() => setSuspendTarget(null)}
              >
                {t.adminDashboard.cancelButton}
              </Button>
              <Button
                disabled={busyId === `gym:${suspendTarget.id}`}
                onClick={() =>
                  void handleGymStatus(suspendTarget, 'suspended', {
                    suspensionSource: suspendSource,
                    suspensionReason: suspendReason.trim(),
                  })
                }
                className="bg-red-700 text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-700"
              >
                {busyId === `gym:${suspendTarget.id}`
                  ? t.common.saving
                  : t.adminDashboard.confirmSuspendButton}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
