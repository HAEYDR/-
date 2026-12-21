import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Building2,
  CalendarClock,
  Eye,
  Info,
  MessageSquare,
  PauseCircle,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { VerifyEmailBanner } from '../../components/auth/VerifyEmailBanner';
import { MemberNotificationsTab } from '../../components/member/MemberNotificationsTab';
import { MemberProfileTab } from '../../components/member/MemberProfileTab';
import { GymConversationPanel } from '../../components/payments/GymConversationPanel';
import { ImageLightbox } from '../../components/payments/ImageLightbox';
import { PaymentNotificationsPanel } from '../../components/payments/PaymentNotificationsPanel';
import { ReceiptReferenceBadge } from '../../components/payments/ReceiptReferenceBadge';
import { UserAvatar } from '../../components/profile/UserAvatar';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Surface } from '../../components/ui/Surface';
import { canPerformVerifiedAction } from '../../core/auth/verification';
import {
  getGymPaymentMethodDisplayLabel,
  getGymPaymentStatusLabel,
  isCashInGymMethod,
  isCashPaymentMethod,
} from '../../core/gym/cashPayments';
import { groupClassesByDayOfWeek } from '../../core/gym/managementHelpers';
import {
  buildSubscriptionExpiryReminder,
  computeMemberMonthAttendanceStats,
  findTimeConflictClass,
} from '../../core/gym/memberHelpers';
import {
  MEMBER_SUB_EXPIRING_ALERT_DAYS,
  formatRemainingDaysLabel,
  resolveMemberSubscriptionState,
  sortMemberSubscriptionsNewestFirst,
} from '../../core/gym/memberSubscriptions';
import {
  formatCurrencyAmount,
  getTodayDateKey,
} from '../../core/gym/metrics';
import { formatTimestampForDisplay } from '../../core/payments/config';
import { getPaymentReceiptSrc } from '../../core/payments/gymPaymentConfig';
import {
  cancelMemberClassEnrollment,
  enrollMemberInClass,
  getGymById,
  getMemberMembership,
  getMyClassEnrollmentIds,
  joinGymByInvite,
  leaveGym,
  listGymAttendance,
  listGymClasses,
  listGymPayments,
  listGymSubscriptions,
  lookupGymInvite,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  subscribeToUserNotifications,
} from '../../core/services/gymService';
import { validateInviteCode } from '../../core/validation/auth';
import type { MemberTabId } from '../../types/app';
import type {
  AttendanceRecord,
  GymClassRecord,
  GymInviteRecord,
  GymMembershipRecord,
  GymPaymentRecord,
  GymRecord,
  GymSubscriptionRecord,
  NotificationRecord,
} from '../../types/auth';
import {
  DashboardTabs,
  EmptyState,
  FeedbackBanner,
  KpiCard,
  StatusText,
  inputClassName,
} from './DashboardUI';

const MEMBER_TABS: readonly MemberTabId[] = [
  'overview',
  'gym',
  'subscription',
  'payments',
  'messages',
  'classes',
  'attendance',
  'notifications',
  'profile',
];

export function MemberDashboard() {
  const { t, locale, dir, dashboardTab, setDashboardTab } = useApp();
  const { profile, firebaseUser, emailVerified, providerIds, refreshProfile } = useAuth();
  const isAr = locale === 'ar';
  const ArrowIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;

  const activeTab: MemberTabId = MEMBER_TABS.includes(dashboardTab as MemberTabId)
    ? (dashboardTab as MemberTabId)
    : 'overview';

  const canAct = profile
    ? canPerformVerifiedAction({ emailVerified, providerIds, role: profile.role })
    : false;

  const [gym, setGym] = useState<GymRecord | null>(null);
  const [membership, setMembership] = useState<GymMembershipRecord | null>(null);
  const [subscriptions, setSubscriptions] = useState<GymSubscriptionRecord[]>([]);
  const [payments, setPayments] = useState<GymPaymentRecord[]>([]);
  const [classes, setClasses] = useState<GymClassRecord[]>([]);
  const [enrolledClassIds, setEnrolledClassIds] = useState<string[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  const [inviteCode, setInviteCode] = useState('');
  const [foundInvite, setFoundInvite] = useState<GymInviteRecord | null>(null);
  const [gymImageFailed, setGymImageFailed] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);

  // Class view filter
  const [classFilter, setClassFilter] = useState<'all' | 'enrolled'>('all');

  // Historical receipt preview lightbox (read-only archive)
  const [receiptLightbox, setReceiptLightbox] = useState<{
    src: string;
    title: string;
    fileName: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(
    null
  );

  // Real-time in-app notifications listener scoped strictly to this member's UID.
  useEffect(() => {
    if (!profile?.uid) {
      setNotifications([]);
      return;
    }
    const unsub = subscribeToUserNotifications(
      profile.uid,
      (list) => {
        const sorted = [...list].sort((a, b) => {
          const ta = formatTimestampForDisplay(a.createdAt, 'en');
          const tb = formatTimestampForDisplay(b.createdAt, 'en');
          return tb.localeCompare(ta);
        });
        setNotifications(sorted);
      },
      () => {
        // Keep current notifications quietly if listener temporarily disconnects
      }
    );
    return () => unsub();
  }, [profile?.uid]);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      if (!profile.gymId) {
        setGym(null);
        setMembership(null);
        setSubscriptions([]);
        setPayments([]);
        setClasses([]);
        setEnrolledClassIds([]);
        setAttendance([]);
        return;
      }

      const [mRecord, gRecord] = await Promise.all([
        getMemberMembership(profile.gymId, profile.uid),
        getGymById(profile.gymId).catch(() => null),
      ]);
      setMembership(mRecord);
      setGym(gRecord);
      setGymImageFailed(false);

      if (mRecord && (mRecord.status === 'active' || mRecord.status === 'pending')) {
        const pList = await listGymPayments(profile.gymId, profile.uid).catch(() => []);
        setPayments(
          [...pList].sort((a, b) =>
            formatTimestampForDisplay(b.createdAt, 'en').localeCompare(
              formatTimestampForDisplay(a.createdAt, 'en')
            )
          )
        );
      } else {
        setPayments([]);
      }

      if (mRecord?.status === 'active') {
        const [sList, cList, aList] = await Promise.all([
          listGymSubscriptions(profile.gymId, profile.uid).catch(() => []),
          listGymClasses(profile.gymId).catch(() => []),
          listGymAttendance(profile.gymId, profile.uid).catch(() => []),
        ]);
        const activeClasses = cList.filter((c) => c.active);
        const myEnrolled = activeClasses.length
          ? await getMyClassEnrollmentIds(
              profile.gymId,
              profile.uid,
              activeClasses.map((c) => c.id)
            ).catch(() => [])
          : [];
        setSubscriptions(sList);
        setClasses(activeClasses);
        setEnrolledClassIds(myEnrolled);
        setAttendance(
          [...aList].sort((a, b) =>
            `${b.dateKey} ${b.checkInTime}`.localeCompare(`${a.dateKey} ${a.checkInTime}`)
          )
        );
      } else {
        setSubscriptions([]);
        setClasses([]);
        setEnrolledClassIds([]);
        setAttendance([]);
      }
    } catch {
      setFeedback({ type: 'err', text: t.memberDashboard.loadError });
    } finally {
      setLoading(false);
    }
  }, [profile, t.memberDashboard.loadError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleMarkNotificationRead = async (notifId: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === notifId ? { ...n, read: true } : n)));
    await markNotificationAsRead(notifId).catch(() => {});
  };

  const handleMarkAllNotificationsRead = async () => {
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;
    setBusyId('notif:all');
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await markAllNotificationsAsRead(unreadIds);
    } catch {
      setFeedback({ type: 'err', text: t.memberDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const contactGymManagement = () => {
    setFeedback(null);
    setDashboardTab('messages');
  };

  const handleToggleClassEnrollment = async (cls: GymClassRecord) => {
    if (!profile || !profile.gymId || !canAct) return;
    const enrolled = enrolledClassIds.includes(cls.id);
    if (!enrolled) {
      const conflict = findTimeConflictClass(cls, classes, enrolledClassIds);
      if (conflict) {
        setFeedback({
          type: 'err',
          text: isAr
            ? `يتعارض وقت هذه الحصة مع حصة "${conflict.title}" (${conflict.startTime} – ${conflict.endTime}).`
            : `This class conflicts with "${conflict.title}" (${conflict.startTime} – ${conflict.endTime}).`,
        });
        return;
      }
    }

    setBusyId(`enroll:${cls.id}`);
    setFeedback(null);
    try {
      if (enrolled) {
        const nextCount = await cancelMemberClassEnrollment(
          profile,
          profile.gymId,
          cls.id,
          profile.uid
        );
        setEnrolledClassIds((prev) => prev.filter((id) => id !== cls.id));
        setClasses((prev) =>
          prev.map((c) => (c.id === cls.id ? { ...c, enrolledCount: nextCount } : c))
        );
        setFeedback({
          type: 'ok',
          text: isAr ? 'تم إلغاء حجز المقعد.' : 'Enrollment cancelled.',
        });
      } else {
        const nextCount = await enrollMemberInClass(
          profile,
          profile.gymId,
          cls.id,
          profile.uid,
          membership?.displayName || profile.displayName
        );
        setEnrolledClassIds((prev) => [...prev, cls.id]);
        setClasses((prev) =>
          prev.map((c) => (c.id === cls.id ? { ...c, enrolledCount: nextCount } : c))
        );
        setFeedback({
          type: 'ok',
          text: isAr
            ? 'تم تأكيد تسجيلك وحجز مقعدك في الحصة بنجاح.'
            : 'Your seat has been reserved and confirmed.',
        });
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'CLASS_FULL') {
        setFeedback({
          type: 'err',
          text: isAr ? 'اكتمل العدد في هذه الحصة.' : 'This class is full.',
        });
      } else if (code === 'ALREADY_ENROLLED') {
        setEnrolledClassIds((prev) => (prev.includes(cls.id) ? prev : [...prev, cls.id]));
      } else if (code === 'CLASS_INACTIVE') {
        setFeedback({
          type: 'err',
          text: isAr
            ? 'هذه الحصة غير متاحة حالياً.'
            : 'This class is currently inactive.',
        });
      } else {
        setFeedback({ type: 'err', text: t.memberDashboard.loadError });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleLookup = async (event: FormEvent) => {
    event.preventDefault();
    if (!canAct) return;
    setFeedback(null);
    setFoundInvite(null);
    const err = validateInviteCode(inviteCode);
    if (err) {
      setFeedback({ type: 'err', text: t.login.validation[err] });
      return;
    }

    setBusyId('invite:lookup');
    try {
      const result = await lookupGymInvite(inviteCode);
      if (!result) {
        setFeedback({ type: 'err', text: t.memberDashboard.inviteNotFound });
        return;
      }
      if (!result.active) {
        setFeedback({ type: 'info', text: t.memberDashboard.inviteInactive });
        return;
      }
      setFoundInvite(result);
    } catch {
      setFeedback({ type: 'err', text: t.memberDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleJoin = async () => {
    if (!profile || !foundInvite || !canAct) return;
    setBusyId('invite:join');
    setFeedback(null);
    try {
      await joinGymByInvite(profile, foundInvite);
      setFoundInvite(null);
      setInviteCode('');
      await refreshProfile();
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.memberDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleLeave = async () => {
    if (!profile || !profile.gymId) return;
    setBusyId('gym:leave');
    setFeedback(null);
    try {
      await leaveGym(profile, profile.gymId);
      setLeaveConfirmOpen(false);
      await refreshProfile();
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.memberDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const todayKey = getTodayDateKey();
  const sortedSubs = useMemo(
    () => sortMemberSubscriptionsNewestFirst(subscriptions),
    [subscriptions]
  );
  const currentSub = sortedSubs[0] ?? null;
  const currentSubState = currentSub
    ? resolveMemberSubscriptionState(currentSub, todayKey)
    : null;
  const expiryReminder = useMemo(
    () => buildSubscriptionExpiryReminder(currentSub, todayKey, MEMBER_SUB_EXPIRING_ALERT_DAYS),
    [currentSub, todayKey]
  );
  const attendanceStats = useMemo(
    () => computeMemberMonthAttendanceStats(attendance, todayKey),
    [attendance, todayKey]
  );
  const enrolledClasses = useMemo(
    () => classes.filter((c) => enrolledClassIds.includes(c.id)),
    [classes, enrolledClassIds]
  );
  const displayedClasses = classFilter === 'enrolled' ? enrolledClasses : classes;

  const isActiveMember = membership?.status === 'active';
  const canPayOrMessage = Boolean(
    membership && (membership.status === 'active' || membership.status === 'pending')
  );
  const pendingPaymentsCount = payments.filter((p) => p.status === 'pending').length;
  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  const resolvePaymentMethodLabel = (method: string, explicitLabel?: string): string => {
    if (isCashInGymMethod(method)) {
      return getGymPaymentMethodDisplayLabel({ method, methodLabel: explicitLabel }, locale);
    }
    if (explicitLabel) return explicitLabel;
    return getGymPaymentMethodDisplayLabel({ method, methodLabel: explicitLabel }, locale);
  };

  const joinByInviteCard = (
    <Surface className="space-y-5 max-w-xl">
      <div className="space-y-1">
        <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
          {t.memberDashboard.joinHeading}
        </h2>
        <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
          {t.memberDashboard.joinDescription}
        </p>
      </div>

      <form onSubmit={(e) => void handleLookup(e)} className="space-y-4">
        <Field id="mem-invite" label={t.memberDashboard.inviteCodeLabel}>
          <input
            id="mem-invite"
            dir="ltr"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            placeholder={t.memberDashboard.inviteCodePlaceholder}
            disabled={!canAct}
            className={`${inputClassName} font-mono-tabular uppercase text-start`}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!canAct || busyId !== null}>
            {busyId === 'invite:lookup' ? t.common.loading : t.memberDashboard.lookupButton}
          </Button>
          {!canAct ? (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              {t.memberDashboard.verifyRequiredNote}
            </p>
          ) : null}
        </div>
      </form>

      {foundInvite ? (
        <div className="rounded-xl border border-emerald-300/70 bg-emerald-50/70 p-4 space-y-3 dark:border-emerald-500/30 dark:bg-emerald-950/35">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {foundInvite.gymName}
            </p>
            <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">{foundInvite.city}</p>
          </div>
          <Button disabled={!canAct || busyId !== null} onClick={() => void handleJoin()}>
            {busyId === 'invite:join'
              ? t.memberDashboard.joiningButton
              : t.memberDashboard.joinConfirmButton}
          </Button>
        </div>
      ) : null}
    </Surface>
  );

  const requireMembershipBlock = (
    <EmptyState
      title={t.memberDashboard.needMembershipTitle}
      description={t.memberDashboard.needMembershipBody}
      action={
        <Button onClick={() => setDashboardTab('gym')}>{t.memberDashboard.goToGymTab}</Button>
      }
    />
  );

  const expiryAlertBanner =
    currentSub && currentSubState && currentSubState.status === 'paused' ? (
      <div
        role="status"
        className="flex flex-col gap-3 rounded-xl border border-sky-300/80 bg-sky-50/80 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-sky-500/30 dark:bg-sky-950/30"
      >
        <div className="flex items-start gap-3">
          <PauseCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-sky-700 dark:text-sky-400"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-sky-900 dark:text-sky-300">
              {isAr ? 'اشتراكك موقوف مؤقتاً' : 'Your subscription is paused'}
            </p>
            <p className="text-xs leading-relaxed text-[#3F4A46] dark:text-[#C7D0CC]">
              {isAr
                ? `تم تجميد اشتراك "${currentSub.planName}" مع الاحتفاظ بـ ${currentSubState.remainingDays} يوم متبقٍ. تواصل مع إدارة الصالة لاستئناف الاشتراك.`
                : `"${currentSub.planName}" is frozen with ${currentSubState.remainingDays} day(s) preserved. Contact gym management to resume.`}
            </p>
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={contactGymManagement}>
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          <span>{isAr ? 'التواصل مع الإدارة' : 'Contact management'}</span>
        </Button>
      </div>
    ) : currentSub &&
      currentSubState &&
      (currentSubState.status === 'expired' || currentSubState.status === 'expiring_soon') ? (
      <div
        role="alert"
        className={[
          'flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between',
          currentSubState.status === 'expired'
            ? 'border-red-300/80 bg-red-50/80 dark:border-red-500/30 dark:bg-red-950/30'
            : 'border-amber-300/80 bg-amber-50/80 dark:border-amber-500/30 dark:bg-amber-950/30',
        ].join(' ')}
      >
        <div className="flex items-start gap-3">
          <AlertTriangle
            className={[
              'mt-0.5 h-5 w-5 shrink-0',
              currentSubState.status === 'expired'
                ? 'text-red-700 dark:text-red-400'
                : 'text-amber-700 dark:text-amber-400',
            ].join(' ')}
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p
              className={[
                'text-sm font-bold',
                currentSubState.status === 'expired'
                  ? 'text-red-800 dark:text-red-300'
                  : 'text-amber-900 dark:text-amber-300',
              ].join(' ')}
            >
              {currentSubState.status === 'expired'
                ? t.memberDashboard.subExpiredAlertTitle
                : t.memberDashboard.subExpiringAlertTitle}
            </p>
            <p className="text-xs leading-relaxed text-[#3F4A46] dark:text-[#C7D0CC]">
              {currentSubState.status === 'expired'
                ? isAr
                  ? `انتهى اشتراك "${currentSub.planName}" بتاريخ ${currentSub.endDate}. يرجى مراجعة إدارة الصالة لتجديد الاشتراك.`
                  : `Your "${currentSub.planName}" subscription expired on ${currentSub.endDate}. Please visit or message gym management to renew.`
                : isAr
                  ? `متبقٍ ${currentSubState.remainingDays} يوم على انتهاء اشتراك "${currentSub.planName}" (${currentSub.endDate}). يرجى التواصل مع إدارة الصالة للتجديد.`
                  : `${currentSubState.remainingDays} day(s) left before "${currentSub.planName}" expires (${currentSub.endDate}). Contact gym management to renew.`}
            </p>
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={contactGymManagement}>
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          <span>{isAr ? 'مراسلة إدارة الصالة' : 'Message management'}</span>
        </Button>
      </div>
    ) : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 pb-5 border-b border-[#E3E6E8] sm:flex-row sm:items-end sm:justify-between dark:border-[#232F29]">
        <div className="flex items-start gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => setDashboardTab('profile')}
            aria-label={t.nav.memberTabs.profile}
            className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] cursor-pointer"
          >
            <UserAvatar
              name={profile?.displayName ?? 'V'}
              photoUrl={firebaseUser?.photoURL}
              size="lg"
            />
          </button>
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-semibold text-[#064E3B] dark:text-emerald-400">
              {t.memberDashboard.kicker}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5]">
              {profile?.displayName
                ? `${t.memberDashboard.welcomeGreeting}، ${profile.displayName}`
                : t.memberDashboard.title}
            </h1>
            <p className="text-sm text-[#596460] dark:text-[#9CA8A3] max-w-2xl">
              {gym ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <Building2 className="h-4 w-4 text-[#064E3B] dark:text-emerald-400" aria-hidden="true" />
                  <span className="font-semibold text-[#0B120F] dark:text-[#F4F7F5]">{gym.name}</span>
                  <span>· {gym.city}</span>
                </span>
              ) : (
                t.memberDashboard.description
              )}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
          <RefreshCw
            className={`h-4 w-4 shrink-0 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{t.common.refresh}</span>
        </Button>
      </header>

      <VerifyEmailBanner
        showSignOut
        title={t.verification.gateTitle}
        body={t.verification.gateBody}
      />

      {activeTab !== 'notifications' ? (
        <PaymentNotificationsPanel
          notifications={notifications}
          onMarkRead={(id) => void handleMarkNotificationRead(id)}
        />
      ) : null}

      <DashboardTabs<MemberTabId>
        ariaLabel={t.memberDashboard.title}
        activeId={activeTab}
        onChange={setDashboardTab}
        tabs={[
          { id: 'overview', label: t.nav.memberTabs.overview },
          { id: 'gym', label: t.nav.memberTabs.gym },
          { id: 'subscription', label: t.nav.memberTabs.subscription },
          { id: 'payments', label: t.nav.memberTabs.payments },
          { id: 'messages', label: t.nav.memberTabs.messages },
          { id: 'classes', label: t.nav.memberTabs.classes },
          { id: 'attendance', label: t.nav.memberTabs.attendance },
          {
            id: 'notifications',
            label:
              unreadNotifCount > 0
                ? `${t.nav.memberTabs.notifications} (${unreadNotifCount})`
                : t.nav.memberTabs.notifications,
          },
          { id: 'profile', label: t.nav.memberTabs.profile },
        ]}
      />

      <FeedbackBanner feedback={feedback} />

      {loading ? (
        <Surface className="py-12 text-center text-sm text-[#596460] dark:text-[#9CA8A3]">
          {t.common.loading}
        </Surface>
      ) : null}

      {/* ===================== 1. HOME / OVERVIEW ===================== */}
      {!loading && activeTab === 'overview' ? (
        !membership ? (
          <div className="space-y-4">
            <FeedbackBanner
              feedback={{ type: 'info', text: t.memberDashboard.noGymOverviewNote }}
            />
            {joinByInviteCard}
          </div>
        ) : (
          <div className="space-y-6">
            {membership.status === 'pending' ? (
              <FeedbackBanner feedback={{ type: 'info', text: t.memberDashboard.pendingNotice }} />
            ) : null}
            {membership.status === 'suspended' ? (
              <FeedbackBanner feedback={{ type: 'err', text: t.memberDashboard.suspendedNotice }} />
            ) : null}

            {isActiveMember ? expiryAlertBanner : null}

            <Surface className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E6E8] pb-4 dark:border-[#232F29]">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#596460] dark:text-[#9CA8A3]">
                    {t.memberDashboard.subCurrentLabel}
                  </p>
                  <h2 className="text-xl font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {currentSub ? currentSub.planName : t.memberDashboard.subEmpty}
                  </h2>
                  {gym ? (
                    <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {gym.name} · {gym.city}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {currentSubState ? <StatusText status={currentSubState.status} /> : null}
                  {isActiveMember ? (
                    <Button size="sm" variant="outline" onClick={contactGymManagement}>
                      <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{isAr ? 'التواصل للتجديد' : 'Contact to renew'}</span>
                    </Button>
                  ) : null}
                </div>
              </div>

              {currentSub && currentSubState ? (
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-4 text-sm">
                  <div>
                    <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.startDateLabel}
                    </dt>
                    <dd className="mt-1 font-mono-tabular font-semibold" dir="ltr">
                      {currentSub.startDate}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.endDateLabel}
                    </dt>
                    <dd className="mt-1 font-mono-tabular font-semibold" dir="ltr">
                      {currentSub.endDate}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {isAr ? 'المدة المتبقية' : 'Remaining'}
                    </dt>
                    <dd
                      className={[
                        'mt-1 font-bold',
                        currentSubState.status === 'expired'
                          ? 'text-red-700 dark:text-red-400'
                          : currentSubState.status === 'expiring_soon'
                            ? 'text-amber-700 dark:text-amber-400'
                            : currentSubState.status === 'paused'
                              ? 'text-sky-700 dark:text-sky-400'
                              : 'text-[#064E3B] dark:text-emerald-400',
                      ].join(' ')}
                    >
                      {formatRemainingDaysLabel(currentSubState, locale)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {t.adminDashboard.colAmount}
                    </dt>
                    <dd className="mt-1 font-mono-tabular font-semibold" dir="ltr">
                      {formatCurrencyAmount(currentSub.amount, currentSub.currency, locale)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {isAr
                    ? 'تتم إضافة وتفعيل الاشتراكات مباشرة من قبل صاحب الصالة.'
                    : 'Subscriptions are registered and activated directly by gym management.'}
                </p>
              )}
            </Surface>

            {isActiveMember ? (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => setDashboardTab('attendance')}
                    className="text-start rounded-xl focus-visible:outline-2 focus-visible:outline-[#064E3B] cursor-pointer transition-transform active:scale-[0.99]"
                  >
                    <KpiCard
                      label={t.memberDashboard.monthAttendanceDaysLabel}
                      value={attendanceStats.daysAttendedThisMonth}
                      hint={`${t.memberDashboard.totalVisitsLabel}: ${attendanceStats.totalVisits}`}
                      tone="accent"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDashboardTab('classes')}
                    className="text-start rounded-xl focus-visible:outline-2 focus-visible:outline-[#064E3B] cursor-pointer transition-transform active:scale-[0.99]"
                  >
                    <KpiCard
                      label={t.memberDashboard.enrolledClassesLabel}
                      value={enrolledClasses.length}
                      hint={`${classes.length} ${t.nav.memberTabs.classes}`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDashboardTab('payments')}
                    className="text-start rounded-xl focus-visible:outline-2 focus-visible:outline-[#064E3B] cursor-pointer transition-transform active:scale-[0.99]"
                  >
                    <KpiCard
                      label={t.memberDashboard.pendingPaymentsLabel}
                      value={pendingPaymentsCount}
                      tone={pendingPaymentsCount > 0 ? 'warning' : 'default'}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDashboardTab('notifications')}
                    className="text-start rounded-xl focus-visible:outline-2 focus-visible:outline-[#064E3B] cursor-pointer transition-transform active:scale-[0.99]"
                  >
                    <KpiCard
                      label={t.memberDashboard.unreadNotificationsLabel}
                      value={unreadNotifCount}
                      tone={unreadNotifCount > 0 ? 'warning' : 'default'}
                    />
                  </button>
                </div>

                <Surface className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E6E8] pb-3 dark:border-[#232F29]">
                    <div className="flex items-center gap-2">
                      <CalendarClock
                        className="h-4 w-4 text-[#064E3B] dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                        {t.memberDashboard.upcomingEnrolledHeading}
                      </h2>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDashboardTab('classes')}
                    >
                      <span>{t.memberDashboard.viewAllClassesButton}</span>
                      <ArrowIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </Button>
                  </div>

                  {enrolledClasses.length === 0 ? (
                    <EmptyState title={t.memberDashboard.upcomingEnrolledEmpty} />
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {enrolledClasses.slice(0, 4).map((cls) => (
                        <div
                          key={cls.id}
                          className="rounded-xl border border-[#E3E6E8] bg-[#F6F7F8]/70 p-3.5 space-y-1 dark:border-[#232F29] dark:bg-[#0B100E]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-sm text-[#0B120F] dark:text-[#F4F7F5]">
                              {cls.title}
                            </p>
                            <span className="text-[11px] font-semibold text-[#064E3B] dark:text-emerald-400">
                              {t.common.daysOfWeek[cls.dayOfWeek]}
                            </span>
                          </div>
                          <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                            {cls.coach}
                            {cls.sessionDate ? ` · ${cls.sessionDate}` : ''}
                          </p>
                          <p className="font-mono-tabular text-xs font-medium text-[#3D4642] dark:text-[#C7D0CC]" dir="ltr">
                            {cls.startTime} – {cls.endTime}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </Surface>
              </>
            ) : null}
          </div>
        )
      ) : null}

      {/* ===================== 2. MY GYM ===================== */}
      {!loading && activeTab === 'gym' ? (
        !membership ? (
          joinByInviteCard
        ) : (
          <Surface className="space-y-5 max-w-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E6E8] pb-4 dark:border-[#232F29]">
              <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.memberDashboard.myGymHeading}
              </h2>
              <StatusText status={membership.status} />
            </div>

            {membership.status === 'pending' ? (
              <FeedbackBanner feedback={{ type: 'info', text: t.memberDashboard.pendingNotice }} />
            ) : null}
            {membership.status === 'suspended' ? (
              <FeedbackBanner feedback={{ type: 'err', text: t.memberDashboard.suspendedNotice }} />
            ) : null}

            {gym?.imageUrl && !gymImageFailed ? (
              <div className="overflow-hidden rounded-xl border border-[#E3E6E8] dark:border-[#232F29] max-h-56">
                <img
                  src={gym.imageUrl}
                  alt={gym.name}
                  referrerPolicy="no-referrer"
                  onError={() => setGymImageFailed(true)}
                  className="h-56 w-full object-cover"
                />
              </div>
            ) : null}

            {gym ? (
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
                <div>
                  <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {t.memberDashboard.gymCityLabel}
                  </dt>
                  <dd className="mt-0.5 font-medium">{gym.city}</dd>
                </div>
                {gym.phone ? (
                  <div>
                    <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {t.memberDashboard.gymPhoneLabel}
                    </dt>
                    <dd className="mt-0.5 font-mono-tabular font-medium" dir="ltr">
                      {gym.phone}
                    </dd>
                  </div>
                ) : null}
                {gym.address ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {t.memberDashboard.gymAddressLabel}
                    </dt>
                    <dd className="mt-0.5 font-medium">{gym.address}</dd>
                  </div>
                ) : null}
                {gym.description ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {t.memberDashboard.gymDescLabel}
                    </dt>
                    <dd className="mt-0.5 leading-relaxed text-[#3F4A46] dark:text-[#C7D0CC]">
                      {gym.description}
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}

            <div className="border-t border-[#E3E6E8] pt-4 dark:border-[#232F29]">
              <Button
                variant="outline"
                size="sm"
                disabled={busyId !== null}
                onClick={() => setLeaveConfirmOpen(true)}
              >
                {t.memberDashboard.leaveGymButton}
              </Button>
            </div>
          </Surface>
        )
      ) : null}

      {/* ===================== 3. SUBSCRIPTION ===================== */}
      {!loading && activeTab === 'subscription' ? (
        !isActiveMember ? (
          requireMembershipBlock
        ) : (
          <div className="space-y-6">
            <div className="flex items-start gap-2.5 rounded-xl border border-[#E3E6E8] bg-[#F6F7F8] p-3.5 text-xs leading-relaxed text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-[#064E3B] dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>
                {isAr
                  ? `تتم إدارة تسجيل الأعضاء واشتراكاتهم وتجديدها وإيقافها مؤقتاً مباشرة من قبل صاحب الصالة. يصلك تنبيه تلقائي قبل انتهاء الاشتراك بـ ${MEMBER_SUB_EXPIRING_ALERT_DAYS} أيام وعند الانتهاء.`
                  : `Member registration, renewals, edits, and pauses are managed directly by the gym owner. You will receive automatic alerts ${MEMBER_SUB_EXPIRING_ALERT_DAYS} days before expiry and upon expiry.`}
              </span>
            </div>

            {expiryAlertBanner}

            {currentSub && currentSubState ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <KpiCard
                  label={t.memberDashboard.subCurrentLabel}
                  value={currentSub.planName}
                  hint={t.common.cycles[currentSub.cycle]}
                />
                <KpiCard
                  label={isAr ? 'المدة المتبقية' : 'Remaining'}
                  value={formatRemainingDaysLabel(currentSubState, locale)}
                  tone={
                    currentSubState.status === 'expired'
                      ? 'danger'
                      : currentSubState.status === 'expiring_soon'
                        ? 'warning'
                        : 'accent'
                  }
                  hint={`${currentSub.startDate} → ${currentSub.endDate}`}
                />
                <KpiCard
                  label={t.adminDashboard.colAmount}
                  value={formatCurrencyAmount(currentSub.amount, currentSub.currency, locale)}
                  hint={isAr ? currentSubState.labelAr : currentSubState.labelEn}
                />
                <KpiCard
                  label={t.adminDashboard.colStatus}
                  value={isAr ? currentSubState.labelAr : currentSubState.labelEn}
                  tone={
                    currentSubState.status === 'expired'
                      ? 'danger'
                      : currentSubState.status === 'expiring_soon'
                        ? 'warning'
                        : currentSubState.status === 'active'
                          ? 'accent'
                          : 'default'
                  }
                  hint={
                    currentSubState.status === 'paused' && currentSub.pausedAt
                      ? isAr
                        ? `مجمّد منذ ${currentSub.pausedAt}`
                        : `Paused since ${currentSub.pausedAt}`
                      : undefined
                  }
                />
              </div>
            ) : (
              <EmptyState
                title={t.memberDashboard.subEmpty}
                description={
                  isAr
                    ? 'تواصل مع إدارة الصالة لتسجيل وتفعيل اشتراكك.'
                    : 'Contact gym management to register and activate your subscription.'
                }
              />
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" onClick={contactGymManagement}>
                <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isAr ? 'مراسلة إدارة الصالة للاستفسار أو التجديد' : 'Message gym management'}
                </span>
              </Button>
            </div>

            {sortedSubs.length > 0 ? (
              <Surface padded={false} className="overflow-hidden">
                <div className="border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
                  <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {isAr
                      ? 'سجل اشتراكاتك وتجديداتك السابقة'
                      : 'Subscription & Renewal History'}
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-start text-sm">
                    <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                      <tr>
                        <th className="px-5 py-3 text-start">{t.adminDashboard.colPlan}</th>
                        <th className="px-5 py-3 text-start">{t.adminDashboard.colAmount}</th>
                        <th className="px-5 py-3 text-start">{t.adminDashboard.colPeriod}</th>
                        <th className="px-5 py-3 text-start">{isAr ? 'المدة المتبقية' : 'Remaining'}</th>
                        <th className="px-5 py-3 text-start">{t.adminDashboard.colStatus}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                      {sortedSubs.map((sub) => {
                        const state = resolveMemberSubscriptionState(sub, todayKey);
                        return (
                          <tr key={sub.id}>
                            <td className="px-5 py-3">
                              <p className="font-semibold">
                                {sub.planName}
                                {sub.previousSubscriptionId
                                  ? isAr
                                    ? ' · تجديد'
                                    : ' · Renewal'
                                  : ''}
                              </p>
                              <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                                {t.common.cycles[sub.cycle]}
                              </p>
                              {sub.note ? (
                                <p className="mt-0.5 text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                                  {sub.note}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-5 py-3 font-mono-tabular whitespace-nowrap" dir="ltr">
                              {formatCurrencyAmount(sub.amount, sub.currency, locale)}
                            </td>
                            <td
                              className="px-5 py-3 font-mono-tabular text-xs text-[#596460] dark:text-[#9CA8A3] whitespace-nowrap"
                              dir="ltr"
                            >
                              {sub.startDate} → {sub.endDate}
                            </td>
                            <td className="px-5 py-3 text-xs font-semibold whitespace-nowrap">
                              {formatRemainingDaysLabel(state, locale)}
                            </td>
                            <td className="px-5 py-3 whitespace-nowrap">
                              <StatusText status={state.status} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Surface>
            ) : null}
          </div>
        )
      ) : null}

      {/* ===================== 4. HISTORICAL PAYMENTS ARCHIVE (READ-ONLY) ===================== */}
      {!loading && activeTab === 'payments' ? (
        !canPayOrMessage ? (
          requireMembershipBlock
        ) : (
          <div className="space-y-6">
            <Surface className="space-y-3 border-emerald-300/70 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-950/20">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#064E3B] dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <h2 className="text-sm font-bold text-[#064E3B] dark:text-emerald-300">
                      {isAr
                        ? 'الاشتراكات والتجديدات تُدار مباشرة من قبل إدارة الصالة'
                        : 'Subscriptions & renewals are managed directly by gym management'}
                    </h2>
                    <p className="text-xs leading-relaxed text-[#2D473F] dark:text-[#B9CFC6]">
                      {isAr
                        ? 'تم إيقاف الدفع الإلكتروني وإعدادات QR وكي كارد لاشتراكات الأعضاء. جميع مدفوعاتك السابقة محفوظة أدناه كأرشيف للقراءة فقط دون فقدان أي سجل.'
                        : 'Online electronic payments (QR / Qi Card) for member subscriptions have been removed. Your past payment records remain safely archived below (read-only).'}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={contactGymManagement}
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  <span>{isAr ? 'مراسلة إدارة الصالة' : 'Message management'}</span>
                </Button>
              </div>
            </Surface>

            <Surface padded={false} className="overflow-hidden">
              <div className="border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
                <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {isAr ? 'أرشيف المدفوعات السابقة' : 'Historical Payments Archive'}
                </h2>
              </div>
              {payments.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    title={isAr ? 'لا توجد سجلات مدفوعات سابقة' : 'No historical payment records'}
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-start text-sm">
                    <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                      <tr>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colPlan}</th>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colAmount}</th>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colMethod}</th>
                        <th className="px-4 py-3 text-start">{t.paymentsSystem.colReceipt}</th>
                        <th className="px-4 py-3 text-start">{t.paymentsSystem.colDate}</th>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colStatus}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                      {payments.map((p) => {
                        const receiptSrc = getPaymentReceiptSrc(p);
                        return (
                          <tr key={p.id}>
                            <td className="px-4 py-3">
                              <p className="font-semibold">{p.planName}</p>
                              <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                                {t.common.cycles[p.cycle]}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono-tabular whitespace-nowrap" dir="ltr">
                              {formatCurrencyAmount(p.amount, p.currency, locale)}
                            </td>
                            <td className="px-4 py-3">
                              <p className="text-xs font-medium">
                                {resolvePaymentMethodLabel(p.method, p.methodLabel)}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col items-start gap-1.5">
                                {isCashPaymentMethod(p.method) && !p.reference ? (
                                  <span className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                                    {isAr ? 'دفع مباشر داخل الصالة' : 'Pay at reception'}
                                  </span>
                                ) : (
                                  <ReceiptReferenceBadge reference={p.reference} />
                                )}
                                {receiptSrc ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setReceiptLightbox({
                                        src: receiptSrc,
                                        title: `${p.planName} — ${resolvePaymentMethodLabel(p.method, p.methodLabel)}`,
                                        fileName: `vigora-receipt-${p.id}.webp`,
                                      })
                                    }
                                  >
                                    <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span>{t.paymentsSystem.viewReceiptButton}</span>
                                  </Button>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs text-[#596460] dark:text-[#9CA8A3] whitespace-nowrap">
                              {formatTimestampForDisplay(p.createdAt, locale)}
                            </td>
                            <td className="px-4 py-3 space-y-1">
                              {p.status === 'pending' && isCashPaymentMethod(p.method) ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                                  <Banknote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>{getGymPaymentStatusLabel(p.status, p.method, locale)}</span>
                                </span>
                              ) : p.status === 'approved' ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                  <span>{getGymPaymentStatusLabel(p.status, p.method, locale)}</span>
                                </span>
                              ) : (
                                <StatusText status={p.status} />
                              )}
                              {p.status === 'approved' && p.reviewedByName ? (
                                <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                                  {isAr ? 'تأكيد:' : 'Confirmed by:'} {p.reviewedByName}
                                </p>
                              ) : null}
                              {p.status === 'rejected' && p.rejectionReason ? (
                                <p className="max-w-[220px] rounded-md bg-red-50 px-2 py-1 text-[11px] leading-snug text-red-700 dark:bg-red-950/40 dark:text-red-300">
                                  <span className="font-semibold">
                                    {t.memberDashboard.rejectionReasonLabel}:{' '}
                                  </span>
                                  {p.rejectionReason}
                                </p>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Surface>
          </div>
        )
      ) : null}

      {/* ===================== 4B. PRIVATE MESSAGES WITH GYM OWNER ===================== */}
      {!loading && activeTab === 'messages' ? (
        !canPayOrMessage || !profile || !profile.gymId ? (
          requireMembershipBlock
        ) : (
          <GymConversationPanel
            mode="member"
            actor={profile}
            gymId={profile.gymId}
            gymName={gym?.name}
            ownerUid={gym?.ownerId}
            payments={payments}
            onJumpToPaymentMethod={() => {
              setDashboardTab('payments');
            }}
          />
        )
      ) : null}

      {/* ===================== 5. CLASSES & SCHEDULE ===================== */}
      {!loading && activeTab === 'classes' ? (
        !isActiveMember ? (
          requireMembershipBlock
        ) : (
          <Surface className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#E3E6E8] pb-4 dark:border-[#232F29]">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {t.memberDashboard.classesHeading}
                </h2>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {isAr
                    ? 'الجدول الأسبوعي للحصص المتاحة مع منع الحجز في الحصص الممتلئة أو المتعارضة زمنياً.'
                    : 'Weekly class schedule with automatic full-class and time-conflict protection.'}
                </p>
              </div>
              <SegmentedControl<'all' | 'enrolled'>
                ariaLabel={t.memberDashboard.classesHeading}
                value={classFilter}
                onChange={setClassFilter}
                options={[
                  { value: 'all', label: t.memberDashboard.classesFilterAll },
                  { value: 'enrolled', label: `${t.memberDashboard.classesFilterEnrolled} (${enrolledClasses.length})` },
                ]}
              />
            </div>

            {displayedClasses.length === 0 ? (
              <EmptyState
                title={
                  classFilter === 'enrolled'
                    ? t.memberDashboard.upcomingEnrolledEmpty
                    : t.memberDashboard.classesEmpty
                }
              />
            ) : (
              <div className="space-y-5">
                {groupClassesByDayOfWeek(displayedClasses, true)
                  .filter((bucket) => bucket.classes.length > 0)
                  .map((bucket) => (
                    <div key={bucket.day} className="space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-[#064E3B] dark:text-[#34D399]">
                        {t.common.daysOfWeek[bucket.day]}
                      </h3>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {bucket.classes.map((cls) => {
                          const enrolled = enrolledClassIds.includes(cls.id);
                          const count = typeof cls.enrolledCount === 'number' ? cls.enrolledCount : 0;
                          const isFull = count >= cls.capacity;
                          const conflict = !enrolled
                            ? findTimeConflictClass(cls, classes, enrolledClassIds)
                            : null;
                          return (
                            <div
                              key={cls.id}
                              className={[
                                'flex flex-col justify-between gap-3 rounded-xl border p-4',
                                enrolled
                                  ? 'border-emerald-300/80 bg-emerald-50/40 dark:border-emerald-500/40 dark:bg-emerald-950/20'
                                  : conflict
                                    ? 'border-amber-300/80 bg-amber-50/40 dark:border-amber-500/30 dark:bg-amber-950/15'
                                    : 'border-[#E3E6E8] bg-[#F6F7F8]/60 dark:border-[#232F29] dark:bg-[#0B100E]',
                              ].join(' ')}
                            >
                              <div className="space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <h4 className="font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                                    {cls.title}
                                  </h4>
                                  <span
                                    className="font-mono-tabular text-xs font-semibold text-[#596460] dark:text-[#9CA8A3]"
                                    dir="ltr"
                                  >
                                    {count}/{cls.capacity}
                                  </span>
                                </div>
                                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                                  {cls.coach}
                                  {cls.sessionDate ? ` · ${cls.sessionDate}` : ''}
                                </p>
                                <p
                                  className="font-mono-tabular text-xs font-medium text-[#3D4642] dark:text-[#C7D0CC]"
                                  dir="ltr"
                                >
                                  {cls.startTime} – {cls.endTime}
                                </p>
                                {cls.note ? (
                                  <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                                    {cls.note}
                                  </p>
                                ) : null}
                                {conflict ? (
                                  <p className="pt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                                    {t.memberDashboard.classConflictWarning}: {conflict.title} ({conflict.startTime} – {conflict.endTime})
                                  </p>
                                ) : null}
                              </div>
                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3]">
                                  {enrolled
                                    ? isAr
                                      ? 'أنت مسجل في هذه الحصة'
                                      : 'You are enrolled'
                                    : isFull
                                      ? isAr
                                        ? 'مكتملة العدد'
                                        : 'Class full'
                                      : isAr
                                        ? `متاح ${cls.capacity - count} مقاعد`
                                        : `${cls.capacity - count} spots left`}
                                </span>
                                <Button
                                  size="sm"
                                  variant={enrolled ? 'outline' : 'primary'}
                                  disabled={
                                    !canAct ||
                                    busyId !== null ||
                                    (!enrolled && (isFull || Boolean(conflict)))
                                  }
                                  onClick={() => void handleToggleClassEnrollment(cls)}
                                >
                                  {busyId === `enroll:${cls.id}`
                                    ? t.common.saving
                                    : enrolled
                                      ? isAr
                                        ? 'إلغاء الحجز'
                                        : 'Cancel'
                                      : isAr
                                        ? 'حجز مقعد'
                                        : 'Enroll'}
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </Surface>
        )
      ) : null}

      {/* ===================== 6. ATTENDANCE ===================== */}
      {!loading && activeTab === 'attendance' ? (
        !isActiveMember ? (
          requireMembershipBlock
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard
                label={t.memberDashboard.monthAttendanceDaysLabel}
                value={attendanceStats.daysAttendedThisMonth}
                tone="accent"
              />
              <KpiCard
                label={t.memberDashboard.monthCheckInsLabel}
                value={attendanceStats.totalCheckInsThisMonth}
              />
              <KpiCard
                label={t.memberDashboard.totalVisitsLabel}
                value={attendanceStats.totalVisits}
              />
              <KpiCard
                label={t.memberDashboard.lastCheckInLabel}
                value={attendanceStats.lastCheckInDate ?? '—'}
              />
            </div>

            <Surface padded={false} className="overflow-hidden">
              <div className="border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
                <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {t.memberDashboard.attendanceHeading}
                </h2>
              </div>
              {attendance.length === 0 ? (
                <div className="p-5">
                  <EmptyState title={t.memberDashboard.attendanceEmpty} />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-start text-sm">
                    <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                      <tr>
                        <th className="px-5 py-3 text-start">{t.ownerDashboard.checkInDateLabel}</th>
                        <th className="px-5 py-3 text-start">{t.ownerDashboard.checkInTimeLabel}</th>
                        <th className="px-5 py-3 text-start">
                          {isAr ? 'وقت الانصراف' : 'Check-out'}
                        </th>
                        <th className="px-5 py-3 text-start">{isAr ? 'ملاحظة' : 'Note'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                      {attendance.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-5 py-3 font-mono-tabular" dir="ltr">
                            {entry.dateKey}
                          </td>
                          <td className="px-5 py-3 font-mono-tabular" dir="ltr">
                            {entry.checkInTime}
                          </td>
                          <td
                            className="px-5 py-3 font-mono-tabular text-xs text-[#596460] dark:text-[#9CA8A3]"
                            dir="ltr"
                          >
                            {entry.checkOutTime || '—'}
                          </td>
                          <td className="px-5 py-3 text-xs text-[#596460] dark:text-[#9CA8A3]">
                            {entry.note || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Surface>
          </div>
        )
      ) : null}

      {/* ===================== 7. NOTIFICATIONS ===================== */}
      {!loading && activeTab === 'notifications' ? (
        <MemberNotificationsTab
          notifications={notifications}
          expiryReminder={isActiveMember ? expiryReminder : null}
          onMarkRead={(id) => void handleMarkNotificationRead(id)}
          onMarkAllRead={() => void handleMarkAllNotificationsRead()}
          onRenewSubscription={contactGymManagement}
          busy={busyId === 'notif:all'}
        />
      ) : null}

      {/* ===================== 8. PROFILE ===================== */}
      {!loading && activeTab === 'profile' ? (
        <MemberProfileTab
          gym={gym}
          membership={membership}
          onGoToGym={() => setDashboardTab('gym')}
        />
      ) : null}

      {/* Leave Gym confirmation dialog */}
      {leaveConfirmOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-gym-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B120F]/55 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E3E6E8] bg-white p-5 shadow-xl space-y-4 dark:border-[#232F29] dark:bg-[#121916]">
            <h2 id="leave-gym-title" className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.memberDashboard.leaveGymConfirmTitle}
            </h2>
            <p className="text-sm leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
              {t.memberDashboard.leaveGymConfirmBody}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busyId !== null}
                onClick={() => setLeaveConfirmOpen(false)}
              >
                {t.memberDashboard.cancelButton}
              </Button>
              <Button
                size="sm"
                disabled={busyId !== null}
                onClick={() => void handleLeave()}
              >
                {busyId === 'gym:leave'
                  ? t.memberDashboard.leavingButton
                  : t.memberDashboard.leaveGymButton}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <ImageLightbox
        open={Boolean(receiptLightbox)}
        src={receiptLightbox?.src ?? ''}
        alt={receiptLightbox?.title ?? ''}
        title={receiptLightbox?.title}
        fileName={receiptLightbox?.fileName}
        onClose={() => setReceiptLightbox(null)}
      />
    </div>
  );
}
