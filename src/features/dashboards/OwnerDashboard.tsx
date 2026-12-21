import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Banknote,
  Building2,
  CalendarClock,
  Check,
  Copy,
  CreditCard,
  Edit3,
  Eye,
  History,
  Lock,
  LogOut,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  UserRound,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useAuth } from '../../app/AuthContext';
import { VerifyEmailBanner } from '../../components/auth/VerifyEmailBanner';
import { MemberProfileModal } from '../../components/gym/MemberProfileModal';
import { GymConversationPanel } from '../../components/payments/GymConversationPanel';
import { ImageLightbox } from '../../components/payments/ImageLightbox';
import { OwnerPlatformSubscriptionPanel } from '../../components/payments/OwnerPlatformSubscriptionPanel';
import { PaymentNotificationsPanel } from '../../components/payments/PaymentNotificationsPanel';
import { ReceiptReferenceBadge } from '../../components/payments/ReceiptReferenceBadge';
import { RejectReasonModal } from '../../components/payments/RejectReasonModal';
import { UserAvatar } from '../../components/profile/UserAvatar';
import {
  AttendanceTrendChart,
  RevenueExpensesChart,
  SubscriptionDistributionBar,
} from '../../components/reports/GymCharts';
import { OwnerPlatformSubBanner } from '../../components/subscriptions/OwnerPlatformSubBanner';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Surface } from '../../components/ui/Surface';
import { canPerformVerifiedAction } from '../../core/auth/verification';
import {
  formatPaymentChannelLabel,
  getGymPaymentMethodDisplayLabel,
  getGymPaymentStatusLabel,
  isCashInGymMethod,
  isCashPaymentMethod,
} from '../../core/gym/cashPayments';
import {
  PLATFORM_CURRENCY,
  getPlatformPlanSpec,
} from '../../core/subscriptions/pricing';
import {
  addCycleToDate,
  computeEffectiveSubscriptionStatus,
  computeOwnerOverviewStats,
  formatCurrencyAmount,
  getCurrentTimeHHMM,
  getDaysRemaining,
  getTodayDateKey,
} from '../../core/gym/metrics';
import {
  computeRevenueBreakdown,
  filterAttendanceByView,
  filterMembersByStatus,
  resolveUnifiedGymPlatformStatus,
  type AttendanceFilter,
  type MemberFilter,
} from '../../core/gym/ownerDashboardHelpers';
import {
  MEMBER_SUB_EXPIRING_ALERT_DAYS,
  computeMemberSubscriptionCounts,
  filterMemberSubscriptions,
  formatRemainingDaysLabel,
  resolveMemberSubscriptionState,
  sortMemberSubscriptionsNewestFirst,
  type MemberSubFilter,
} from '../../core/gym/memberSubscriptions';
import {
  EXPENSE_CATEGORIES,
  computeAttendanceStats,
  computeFinancialReport,
  computeNextRenewalDates,
  computeSubscriptionBreakdown,
  filterMembersBySearchAndStatus,
  getMemberProfileSummary,
  groupClassesByDayOfWeek,
  hasOverlappingActiveSubscription,
  hasSameDayAttendance,
  normalizeSearchText,
} from '../../core/gym/managementHelpers';
import { hasClassScheduleChanged } from '../../core/gym/memberHelpers';
import {
  RECEIPT_REFERENCE_MAX_LENGTH,
  formatTimestampForDisplay,
  getMethodDisplayName,
  getPrimaryMethod,
  getVisibleMethodsForUsers,
  normalizePlatformPaymentConfig,
  validateReceiptReference,
} from '../../core/payments/config';
import {
  canOwnerApprovePayment,
  filterOwnerPaymentQueue,
  getPaymentReceiptSrc,
  isElectronicPayment,
  requiresReceiptVerificationBeforeApproval,
  type OwnerPaymentQueueFilter,
} from '../../core/payments/gymPaymentConfig';
import {
  getOwnerPaymentSectionTitle,
  type OwnerPaymentSection,
} from '../../core/payments/paymentSeparation';
import {
  addOfflineMemberToGym,
  createGymClass,
  createGymExpense,
  createGymForOwner,
  createOrRenewGymSubscription,
  deleteAttendanceEntry,
  deleteGymClass,
  deleteGymExpense,
  getGymPlatformSubscription,
  getOwnerGym,
  getPlatformPaymentConfig,
  listClassEnrollments,
  listGymAttendance,
  listGymClasses,
  listGymExpenses,
  listGymMemberships,
  listGymPayments,
  listGymSubscriptions,
  listNotificationsForUser,
  listPlatformPayments,
  makePaymentDocId,
  markNotificationAsRead,
  notifyActiveGymMembersAboutClass,
  pauseGymSubscription,
  recordAttendanceCheckOut,
  recordAttendanceEntry,
  removeGymMember,
  resumeGymSubscription,
  reviewGymPayment,
  submitGymPayment,
  submitPlatformPaymentForGym,
  subscribeToGymById,
  subscribeToGymConversations,
  subscribeToOwnerPlatformPayments,
  subscribeToPlatformSubscription,
  subscribeToUserNotifications,
  syncMemberSubscriptionExpiryNotifications,
  toggleGymClassActive,
  updateGymClass,
  updateGymDetails,
  updateGymSubscriptionDetails,
  updateGymSubscriptionStatus,
  updateMembershipDetails,
  updateMembershipStatus,
} from '../../core/services/gymService';
import {
  validateAddress,
  validateCity,
  validateDisplayName,
  validateGymName,
  validateOptionalHttpsUrl,
  validatePhone,
} from '../../core/validation/auth';
import type { OwnerTabId } from '../../types/app';
import type {
  AttendanceRecord,
  ClassDayOfWeek,
  GymClassEnrollmentRecord,
  GymClassRecord,
  GymExpenseCategory,
  GymExpenseRecord,
  GymMembershipRecord,
  GymPaymentRecord,
  GymRecord,
  GymSubscriptionRecord,
  MembershipStatus,
  NotificationRecord,
  PaymentMethod,
  PlatformPaymentConfig,
  PlatformPaymentRecord,
  PlatformSubscriptionRecord,
  SubscriptionCycle,
} from '../../types/auth';
import {
  DashboardTabs,
  EmptyState,
  FeedbackBanner,
  FilterPills,
  KpiCard,
  StatusText,
  inputClassName,
  selectClassName,
} from './DashboardUI';

const OWNER_TABS: readonly OwnerTabId[] = [
  'overview',
  'gym',
  'members',
  'subscriptions',
  'payments',
  'messages',
  'attendance',
  'classes',
  'reports',
];

const DAYS_OF_WEEK: readonly ClassDayOfWeek[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'];

const EXPENSE_CATEGORY_LABELS: Record<GymExpenseCategory, { ar: string; en: string }> = {
  rent: { ar: 'إيجار', en: 'Rent' },
  utilities: { ar: 'كهرباء وماء وخدمات', en: 'Utilities' },
  salaries: { ar: 'رواتب ومدربين', en: 'Salaries' },
  equipment: { ar: 'أجهزة ومعدات', en: 'Equipment' },
  maintenance: { ar: 'صيانة', en: 'Maintenance' },
  marketing: { ar: 'تسويق وإعلانات', en: 'Marketing' },
  other: { ar: 'أخرى', en: 'Other' },
};

export function OwnerDashboard() {
  const { t, locale, currency: defaultCurrency, dashboardTab, setDashboardTab, navigate } = useApp();
  const { profile, firebaseUser, emailVerified, providerIds, refreshProfile } = useAuth();

  const activeTab: OwnerTabId = OWNER_TABS.includes(dashboardTab as OwnerTabId)
    ? (dashboardTab as OwnerTabId)
    : 'overview';

  const canAct = profile
    ? canPerformVerifiedAction({ emailVerified, providerIds, role: profile.role })
    : false;

  const [gym, setGym] = useState<GymRecord | null>(null);
  const [members, setMembers] = useState<GymMembershipRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<GymSubscriptionRecord[]>([]);
  const [payments, setPayments] = useState<GymPaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [classes, setClasses] = useState<GymClassRecord[]>([]);
  const [expenses, setExpenses] = useState<GymExpenseRecord[]>([]);
  const [platformSub, setPlatformSub] = useState<PlatformSubscriptionRecord | null>(null);
  const [platformPayments, setPlatformPayments] = useState<PlatformPaymentRecord[]>([]);
  const [paymentConfig, setPaymentConfig] = useState<PlatformPaymentConfig | null>(null);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [chatMemberUid, setChatMemberUid] = useState<string | null>(null);
  const [verifiedReceiptIds, setVerifiedReceiptIds] = useState<Record<string, boolean>>({});
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(
    null
  );
  const [platformSubLoadError, setPlatformSubLoadError] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedReviewDetails, setCopiedReviewDetails] = useState(false);
  const [gymImageFailed, setGymImageFailed] = useState(false);

  // Interactive KPI filter state
  const [memberFilter, setMemberFilter] = useState<MemberFilter>('all');
  const [subFilter, setSubFilter] = useState<MemberSubFilter>('all');
  const [paymentFilter, setPaymentFilter] = useState<OwnerPaymentQueueFilter>('all');
  const [attendanceFilter, setAttendanceFilter] = useState<AttendanceFilter>('all');

  const platformSubSectionRef = useRef<HTMLDivElement | null>(null);
  const gymStatusReviewRef = useRef<HTMLDivElement | null>(null);
  const membersListRef = useRef<HTMLDivElement | null>(null);
  const subsListRef = useRef<HTMLDivElement | null>(null);
  const paymentsListRef = useRef<HTMLDivElement | null>(null);
  const attendanceListRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollTargetRef = useRef<
    'platform-sub' | 'gym-review' | 'members' | 'subscriptions' | 'payments' | 'attendance' | null
  >(null);

  // Payment receipt review modals
  const [activePaymentSection, setActivePaymentSection] =
    useState<OwnerPaymentSection>('members');
  const [receiptLightbox, setReceiptLightbox] = useState<{
    src: string;
    title: string;
    fileName: string;
  } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<GymPaymentRecord | null>(null);

  // Gym profile form
  const [gymName, setGymName] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  // Platform payment receipt form (prices are locked to official platform rates)
  const [ppCycle, setPpCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [ppMethod, setPpMethod] = useState<PaymentMethod>('qi_card');
  const [ppReference, setPpReference] = useState('');
  const [ppReceiptImageDataUrl, setPpReceiptImageDataUrl] = useState('');

  // Add member form
  const [memName, setMemName] = useState('');
  const [memPhone, setMemPhone] = useState('');
  const [memNotes, setMemNotes] = useState('');

  // Add / renew subscription form
  const [subMemberId, setSubMemberId] = useState('');
  const [subPlanName, setSubPlanName] = useState('');
  const [subCycle, setSubCycle] = useState<SubscriptionCycle>('monthly');
  const [subAmount, setSubAmount] = useState('');
  const [subCurrency, setSubCurrency] = useState<'IQD' | 'USD'>(defaultCurrency);
  const [subStartDate, setSubStartDate] = useState(getTodayDateKey());
  const [subEndDate, setSubEndDate] = useState(addCycleToDate(getTodayDateKey(), 'monthly'));
  const [subNote, setSubNote] = useState('');
  const [renewingFromSubId, setRenewingFromSubId] = useState<string | null>(null);

  // Edit subscription modal & member subscription history modal
  const [editSubTarget, setEditSubTarget] = useState<GymSubscriptionRecord | null>(null);
  const [editSubPlanName, setEditSubPlanName] = useState('');
  const [editSubCycle, setEditSubCycle] = useState<SubscriptionCycle>('monthly');
  const [editSubAmount, setEditSubAmount] = useState('');
  const [editSubCurrency, setEditSubCurrency] = useState<'IQD' | 'USD'>('IQD');
  const [editSubStartDate, setEditSubStartDate] = useState(getTodayDateKey());
  const [editSubEndDate, setEditSubEndDate] = useState(getTodayDateKey());
  const [editSubNote, setEditSubNote] = useState('');
  const [historyMemberId, setHistoryMemberId] = useState<string | null>(null);

  // Record payment form
  const [payMemberId, setPayMemberId] = useState('');
  const [paySubscriptionId, setPaySubscriptionId] = useState('');
  const [payPlanName, setPayPlanName] = useState('');
  const [payCycle, setPayCycle] = useState<SubscriptionCycle>('monthly');
  const [payAmount, setPayAmount] = useState('');
  const [payCurrency, setPayCurrency] = useState<'IQD' | 'USD'>(defaultCurrency);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payReference, setPayReference] = useState('');

  // Expense form
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<GymExpenseCategory>('utilities');
  const [expAmount, setExpAmount] = useState('');
  const [expCurrency, setExpCurrency] = useState<'IQD' | 'USD'>(defaultCurrency);
  const [expDate, setExpDate] = useState(getTodayDateKey());
  const [expNote, setExpNote] = useState('');

  // Attendance form & search
  const [attMemberId, setAttMemberId] = useState('');
  const [attDate, setAttDate] = useState(getTodayDateKey());
  const [attTime, setAttTime] = useState(getCurrentTimeHHMM());
  const [attNote, setAttNote] = useState('');
  const [attOverrideDuplicate, setAttOverrideDuplicate] = useState(false);
  const [attSearch, setAttSearch] = useState('');

  // Class form & view
  const [clsTitle, setClsTitle] = useState('');
  const [clsCoach, setClsCoach] = useState('');
  const [clsDay, setClsDay] = useState<ClassDayOfWeek>('sat');
  const [clsSessionDate, setClsSessionDate] = useState('');
  const [clsStart, setClsStart] = useState('17:00');
  const [clsEnd, setClsEnd] = useState('18:00');
  const [clsCapacity, setClsCapacity] = useState('20');
  const [clsNote, setClsNote] = useState('');
  const [clsViewMode, setClsViewMode] = useState<'weekly' | 'table'>('weekly');

  // Member search, profile modal, edit modal, safe-delete modal
  const [memberSearch, setMemberSearch] = useState('');
  const [profileMember, setProfileMember] = useState<GymMembershipRecord | null>(null);
  const [editMemberTarget, setEditMemberTarget] = useState<GymMembershipRecord | null>(null);
  const [editMemName, setEditMemName] = useState('');
  const [editMemPhone, setEditMemPhone] = useState('');
  const [editMemNotes, setEditMemNotes] = useState('');
  const [removeMemberTarget, setRemoveMemberTarget] = useState<GymMembershipRecord | null>(null);

  // Class edit & enrollments modals
  const [editClassTarget, setEditClassTarget] = useState<GymClassRecord | null>(null);
  const [editClsTitle, setEditClsTitle] = useState('');
  const [editClsCoach, setEditClsCoach] = useState('');
  const [editClsDay, setEditClsDay] = useState<ClassDayOfWeek>('sat');
  const [editClsDate, setEditClsDate] = useState('');
  const [editClsStart, setEditClsStart] = useState('17:00');
  const [editClsEnd, setEditClsEnd] = useState('18:00');
  const [editClsCap, setEditClsCap] = useState('20');
  const [editClsNote, setEditClsNote] = useState('');
  const [enrollmentModalClass, setEnrollmentModalClass] = useState<GymClassRecord | null>(null);
  const [enrollmentList, setEnrollmentList] = useState<GymClassEnrollmentRecord[]>([]);
  const [enrollmentLoading, setEnrollmentLoading] = useState(false);

  // Reports currency selector
  const [reportCurrency, setReportCurrency] = useState<'IQD' | 'USD'>(defaultCurrency);

  const syncGymForm = (g: GymRecord) => {
    setGymName(g.name);
    setCity(g.city);
    setAddress(g.address ?? '');
    setPhone(g.phone ?? '');
    setDescription(g.description ?? '');
    setImageUrl(g.imageUrl ?? '');
    setGymImageFailed(false);
  };

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const [ownerGym, pConfig, notifList] = await Promise.all([
        getOwnerGym(profile.uid),
        getPlatformPaymentConfig().catch(() => null),
        listNotificationsForUser(profile.uid).catch(() => []),
      ]);
      setGym(ownerGym);
      setPaymentConfig(pConfig);
      setNotifications(notifList);

      const normalized = normalizePlatformPaymentConfig(pConfig);
      const visible = getVisibleMethodsForUsers(normalized);
      const primary = getPrimaryMethod(visible);
      if (primary) {
        setPpMethod((prev) => (visible.some((m) => m.id === prev) ? prev : primary.id));
      }

      if (!ownerGym) {
        setMembers([]);
        setSubscriptions([]);
        setPayments([]);
        setAttendance([]);
        setClasses([]);
        setExpenses([]);
        setPlatformSub(null);
        setPlatformPayments([]);
        return;
      }

      setPlatformSubLoadError(false);
      syncGymForm(ownerGym);
      const [mList, sList, pList, aList, cList, eList, pSub, pPays] = await Promise.all([
        listGymMemberships(ownerGym.id),
        listGymSubscriptions(ownerGym.id),
        listGymPayments(ownerGym.id),
        listGymAttendance(ownerGym.id),
        listGymClasses(ownerGym.id),
        listGymExpenses(ownerGym.id).catch(() => []),
        getGymPlatformSubscription(ownerGym.id).catch(() => {
          setPlatformSubLoadError(true);
          return null;
        }),
        listPlatformPayments(profile.uid).catch(() => []),
      ]);
      setMembers(mList);
      setSubscriptions(sList);
      setPayments(pList);
      setAttendance(aList);
      setClasses(cList);
      setExpenses(eList);
      setPlatformSub(pSub);
      setPlatformPayments(pPays);

      const firstMemberId = mList[0]?.userId ?? '';
      setSubMemberId((prev) => prev || firstMemberId);
      setPayMemberId((prev) => prev || firstMemberId);
      setAttMemberId((prev) => prev || firstMemberId);

      // Non-blocking check: generate deduplicated 3-day & expiry alerts for both member & owner
      void syncMemberSubscriptionExpiryNotifications({
        gymId: ownerGym.id,
        gymName: ownerGym.name,
        ownerUid: profile.uid,
        subscriptions: sList,
        existingOwnerNotifIds: new Set(notifList.map((n) => n.id)),
        todayKey: getTodayDateKey(),
      })
        .then(async (createdIds) => {
          if (createdIds.length > 0) {
            const refreshed = await listNotificationsForUser(profile.uid).catch(() => null);
            if (refreshed) setNotifications(refreshed);
          }
        })
        .catch(() => {
          // Do not block dashboard rendering if alert sync fails
        });
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.loadError });
    } finally {
      setLoading(false);
    }
  }, [profile, t.ownerDashboard.loadError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Real-time Firestore sync: immediately reflects payment approval, gym reactivation,
  // or independent administrative suspension without requiring sign-out or page reload.
  const activeGymId = gym?.id ?? null;
  const activeOwnerUid = profile?.uid ?? null;
  useEffect(() => {
    if (!activeOwnerUid) return;
    const unsubPayments = subscribeToOwnerPlatformPayments(activeOwnerUid, (items) => {
      setPlatformPayments(items);
    });
    const unsubNotifs = subscribeToUserNotifications(activeOwnerUid, (items) => {
      setNotifications(items);
    });
    return () => {
      unsubPayments();
      unsubNotifs();
    };
  }, [activeOwnerUid]);

  useEffect(() => {
    if (!activeGymId) return;
    const unsubGym = subscribeToGymById(activeGymId, (latestGym) => {
      if (latestGym) {
        setGym(latestGym);
      }
    });
    const unsubSub = subscribeToPlatformSubscription(
      activeGymId,
      (latestSub) => {
        setPlatformSubLoadError(false);
        setPlatformSub(latestSub);
      },
      () => {
        setPlatformSubLoadError(true);
      }
    );
    const unsubConvs = subscribeToGymConversations(activeGymId, (items) => {
      const total = items.reduce((sum, c) => sum + (c.unreadByOwner || 0), 0);
      setUnreadMessagesCount(total);
    });
    return () => {
      unsubGym();
      unsubSub();
      unsubConvs();
    };
  }, [activeGymId]);

  useEffect(() => {
    setSubEndDate(addCycleToDate(subStartDate, subCycle));
  }, [subStartDate, subCycle]);

  const scrollToTarget = useCallback(
    (
      target:
        | 'platform-sub'
        | 'gym-review'
        | 'members'
        | 'subscriptions'
        | 'payments'
        | 'attendance'
    ) => {
      const refMap = {
        'platform-sub': platformSubSectionRef,
        'gym-review': gymStatusReviewRef,
        members: membersListRef,
        subscriptions: subsListRef,
        payments: paymentsListRef,
        attendance: attendanceListRef,
      } as const;
      const el = refMap[target].current;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
      }
      return false;
    },
    []
  );

  useEffect(() => {
    const target = pendingScrollTargetRef.current;
    if (!target || loading) return;
    const raf = window.requestAnimationFrame(() => {
      if (scrollToTarget(target)) {
        pendingScrollTargetRef.current = null;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeTab, activePaymentSection, loading, scrollToTarget]);

  const navigateAndScroll = (
    tab: OwnerTabId,
    target:
      | 'platform-sub'
      | 'gym-review'
      | 'members'
      | 'subscriptions'
      | 'payments'
      | 'attendance'
  ) => {
    if (target === 'platform-sub') {
      setActivePaymentSection('platform');
    } else if (target === 'payments') {
      setActivePaymentSection('members');
    }
    if (activeTab === tab) {
      if (!scrollToTarget(target)) {
        pendingScrollTargetRef.current = target;
      }
    } else {
      pendingScrollTargetRef.current = target;
      setDashboardTab(tab);
    }
  };

  const handleNavigateToPlatformSubscribe = () => {
    setActivePaymentSection('platform');
    navigateAndScroll('payments', 'platform-sub');
  };

  const handleNavigateToGymReview = () => {
    navigateAndScroll('gym', 'gym-review');
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === notifId ? { ...n, read: true } : n)));
    await markNotificationAsRead(notifId).catch(() => {});
  };

  const handleSaveGym = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !canAct) return;
    setFeedback(null);

    const err =
      validateGymName(gymName) ||
      validateCity(city) ||
      validateAddress(address) ||
      validatePhone(phone) ||
      validateOptionalHttpsUrl(imageUrl);

    if (err) {
      const msg =
        err === 'url_invalid' ? t.common.validation.url_invalid : t.login.validation[err];
      setFeedback({ type: 'err', text: msg });
      return;
    }

    setBusyId('gym:save');
    try {
      if (!gym) {
        const created = await createGymForOwner(profile, {
          name: gymName,
          city,
          address,
          phone,
          description,
          imageUrl,
        });
        setGym(created);
        syncGymForm(created);
        await refreshProfile();
      } else {
        await updateGymDetails(gym, {
          name: gymName,
          city,
          address,
          phone,
          description,
          imageUrl,
        });
        await loadData();
      }
      setFeedback({ type: 'ok', text: t.ownerDashboard.gymSavedNote });
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyCode = async () => {
    if (!gym) return;
    try {
      await navigator.clipboard.writeText(gym.inviteCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleSubmitPlatformPayment = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !canAct) return;
    const selectedPlan = getPlatformPlanSpec(ppCycle);
    const refIssue = validateReceiptReference(ppReference);
    if (refIssue) {
      const refMsg =
        refIssue === 'reference_required'
          ? t.paymentsSystem.receiptNumberRequired
          : refIssue === 'reference_too_short'
            ? t.paymentsSystem.receiptNumberTooShort
            : t.paymentsSystem.receiptNumberTooLong;
      setFeedback({ type: 'err', text: refMsg });
      return;
    }
    const normalized = normalizePlatformPaymentConfig(paymentConfig);
    const chosenMethod = normalized.find((m) => m.id === ppMethod);
    const methodLabel = chosenMethod
      ? getMethodDisplayName(chosenMethod, locale)
      : (t.common.paymentMethods as Record<string, string>)[ppMethod] || ppMethod;

    setBusyId('ppay:submit');
    setFeedback(null);
    const paymentId = makePaymentDocId('ppay');
    try {
      await submitPlatformPaymentForGym(gym, {
        paymentId,
        requesterName: profile.displayName,
        requesterRole: profile.role,
        planCycle: selectedPlan.cycle,
        amount: selectedPlan.priceIqd,
        currency: PLATFORM_CURRENCY,
        method: ppMethod,
        methodLabel,
        reference: ppReference.trim(),
        ...(ppReceiptImageDataUrl ? { receiptImageDataUrl: ppReceiptImageDataUrl } : {}),
      });
      setPpReference('');
      setPpReceiptImageDataUrl('');
      setFeedback({ type: 'ok', text: t.ownerDashboard.platformSubSentNote });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleAddMember = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !canAct) return;
    const err = validateDisplayName(memName) || validatePhone(memPhone);
    if (err) {
      setFeedback({ type: 'err', text: t.login.validation[err] });
      return;
    }
    setBusyId('member:add');
    setFeedback(null);
    try {
      await addOfflineMemberToGym(profile, gym.id, {
        displayName: memName,
        phone: memPhone,
        notes: memNotes,
      });
      setMemName('');
      setMemPhone('');
      setMemNotes('');
      setFeedback({ type: 'ok', text: t.ownerDashboard.memberSavedNote });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const openEditMember = (member: GymMembershipRecord) => {
    setEditMemberTarget(member);
    setEditMemName(member.displayName);
    setEditMemPhone(member.phone ?? '');
    setEditMemNotes(member.notes ?? '');
  };

  const handleSaveEditMember = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !canAct || !editMemberTarget) return;
    const nameErr = validateDisplayName(editMemName);
    const phoneErr = validatePhone(editMemPhone);
    if (nameErr) {
      setFeedback({ type: 'err', text: t.login.validation[nameErr] });
      return;
    }
    if (phoneErr) {
      setFeedback({ type: 'err', text: t.login.validation[phoneErr] });
      return;
    }
    setBusyId(`memedit:${editMemberTarget.userId}`);
    setFeedback(null);
    try {
      await updateMembershipDetails(
        gym.id,
        editMemberTarget.userId,
        {
          displayName: editMemName,
          phone: editMemPhone,
          notes: editMemNotes,
        },
        profile
      );
      setEditMemberTarget(null);
      setProfileMember((prev) =>
        prev && prev.userId === editMemberTarget.userId
          ? {
              ...prev,
              displayName: editMemName.trim(),
              phone: editMemPhone.trim(),
              notes: editMemNotes.trim(),
            }
          : prev
      );
      setFeedback({
        type: 'ok',
        text: locale === 'ar' ? 'تم تحديث بيانات العضو بنجاح.' : 'Member details updated.',
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleMemberStatus = async (member: GymMembershipRecord, status: MembershipStatus) => {
    if (!profile || !gym || !canAct) return;
    setBusyId(`mem:${member.userId}`);
    setFeedback(null);
    try {
      await updateMembershipStatus(profile, gym.id, member.userId, status);
      setProfileMember((prev) =>
        prev && prev.userId === member.userId ? { ...prev, status } : prev
      );
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (member: GymMembershipRecord) => {
    if (!profile || !gym || !canAct) return;
    setBusyId(`memdel:${member.userId}`);
    setFeedback(null);
    try {
      await removeGymMember(profile, gym.id, member.userId);
      setRemoveMemberTarget(null);
      setProfileMember((prev) => (prev && prev.userId === member.userId ? null : prev));
      setFeedback({ type: 'ok', text: t.ownerDashboard.memberRemovedNote });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickRenewForMember = (
    member: GymMembershipRecord,
    currentSub: GymSubscriptionRecord | null
  ) => {
    const cycle: SubscriptionCycle = currentSub?.cycle ?? 'monthly';
    const nextDates = computeNextRenewalDates(currentSub, cycle, getTodayDateKey());
    setSubMemberId(member.userId);
    setSubPlanName(currentSub?.planName ?? (locale === 'ar' ? 'اشتراك شهري' : 'Monthly Plan'));
    setSubCycle(cycle);
    setSubAmount(currentSub ? String(currentSub.amount) : '');
    setSubCurrency(currentSub?.currency ?? defaultCurrency);
    setSubStartDate(nextDates.startDate);
    setSubEndDate(nextDates.endDate);
    setSubNote('');
    setRenewingFromSubId(currentSub?.id ?? null);
    setProfileMember(null);
    setDashboardTab('subscriptions');
    setFeedback({
      type: 'info',
      text:
        locale === 'ar'
          ? `تم تجهيز نموذج تجديد الاشتراك للعضو ${member.displayName} (${nextDates.startDate} → ${nextDates.endDate}). سيُحفظ كسجل جديد مع الاحتفاظ بالسجل السابق.`
          : `Renewal form pre-filled for ${member.displayName} (${nextDates.startDate} → ${nextDates.endDate}). It will be saved as a new record keeping full history.`,
    });
  };

  const openEditSub = (sub: GymSubscriptionRecord) => {
    setEditSubTarget(sub);
    setEditSubPlanName(sub.planName);
    setEditSubCycle(sub.cycle);
    setEditSubAmount(String(sub.amount));
    setEditSubCurrency(sub.currency);
    setEditSubStartDate(sub.startDate);
    setEditSubEndDate(sub.endDate);
    setEditSubNote(sub.note ?? '');
  };

  const handleSaveEditSub = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !editSubTarget || !canAct) return;
    const amountNum = Number(editSubAmount);
    if (!editSubPlanName.trim()) {
      setFeedback({ type: 'err', text: t.common.validation.required });
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setFeedback({ type: 'err', text: t.common.validation.amount_invalid });
      return;
    }
    if (editSubEndDate < editSubStartDate) {
      setFeedback({
        type: 'err',
        text:
          locale === 'ar'
            ? 'تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية.'
            : 'End date must be on or after start date.',
      });
      return;
    }
    setBusyId(`subedit:${editSubTarget.id}`);
    setFeedback(null);
    try {
      await updateGymSubscriptionDetails(profile, gym.id, editSubTarget, {
        planName: editSubPlanName,
        cycle: editSubCycle,
        amount: amountNum,
        currency: editSubCurrency,
        startDate: editSubStartDate,
        endDate: editSubEndDate,
        note: editSubNote,
      });
      setEditSubTarget(null);
      setFeedback({
        type: 'ok',
        text: locale === 'ar' ? 'تم تحديث بيانات الاشتراك بنجاح.' : 'Subscription details updated.',
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handlePauseSub = async (sub: GymSubscriptionRecord) => {
    if (!profile || !gym || !canAct) return;
    setBusyId(`subpause:${sub.id}`);
    setFeedback(null);
    try {
      await pauseGymSubscription(profile, gym.id, sub, getTodayDateKey());
      setFeedback({
        type: 'ok',
        text:
          locale === 'ar'
            ? `تم إيقاف اشتراك ${sub.memberName} مؤقتاً وحفظ الأيام المتبقية.`
            : `Paused ${sub.memberName}'s subscription and froze remaining days.`,
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleResumeSub = async (sub: GymSubscriptionRecord) => {
    if (!profile || !gym || !canAct) return;
    setBusyId(`subresume:${sub.id}`);
    setFeedback(null);
    try {
      await resumeGymSubscription(profile, gym.id, sub, getTodayDateKey());
      setFeedback({
        type: 'ok',
        text:
          locale === 'ar'
            ? `تم استئناف اشتراك ${sub.memberName} واستعادة الأيام المتبقية من اليوم.`
            : `Resumed ${sub.memberName}'s subscription with frozen days restored from today.`,
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleAddSub = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !canAct) return;
    const member = members.find((m) => m.userId === subMemberId);
    const amountNum = Number(subAmount);
    if (!member || !subPlanName.trim()) {
      setFeedback({ type: 'err', text: t.common.validation.required });
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setFeedback({ type: 'err', text: t.common.validation.amount_invalid });
      return;
    }
    if (subEndDate < subStartDate) {
      setFeedback({
        type: 'err',
        text:
          locale === 'ar'
            ? 'تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية.'
            : 'End date must be on or after start date.',
      });
      return;
    }
    const overlap = hasOverlappingActiveSubscription(
      subscriptions,
      member.userId,
      subStartDate,
      subEndDate,
      getTodayDateKey()
    );
    if (overlap) {
      const nextDates = computeNextRenewalDates(overlap, subCycle, getTodayDateKey());
      setFeedback({
        type: 'err',
        text:
          locale === 'ar'
            ? `يوجد اشتراك نشط متداخل للعضو (${overlap.planName} حتى ${overlap.endDate}). استخدم زر "تجديد" أو ابدأ من ${nextDates.startDate}.`
            : `An active overlapping subscription exists (${overlap.planName} until ${overlap.endDate}). Use Renew or start from ${nextDates.startDate}.`,
      });
      return;
    }
    setBusyId('sub:add');
    setFeedback(null);
    try {
      await createOrRenewGymSubscription(profile, gym.id, {
        memberId: member.userId,
        memberName: member.displayName,
        planName: subPlanName,
        cycle: subCycle,
        amount: amountNum,
        currency: subCurrency,
        startDate: subStartDate,
        endDate: subEndDate,
        status: 'active',
        note: subNote,
        previousSubscriptionId: renewingFromSubId ?? undefined,
      });
      setSubPlanName('');
      setSubAmount('');
      setSubNote('');
      setRenewingFromSubId(null);
      setFeedback({
        type: 'ok',
        text: renewingFromSubId
          ? locale === 'ar'
            ? 'تم تجديد الاشتراك بنجاح مع الاحتفاظ بالسجل السابق.'
            : 'Subscription renewed and linked to previous record.'
          : t.ownerDashboard.subSavedNote,
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelSub = async (sub: GymSubscriptionRecord) => {
    if (!profile || !gym || !canAct) return;
    setBusyId(`subcancel:${sub.id}`);
    setFeedback(null);
    try {
      await updateGymSubscriptionStatus(gym.id, sub.id, 'cancelled', undefined, profile);
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordPayment = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !canAct) return;
    const member = members.find((m) => m.userId === payMemberId);
    const amountNum = Number(payAmount);
    if (!member || !payPlanName.trim()) {
      setFeedback({ type: 'err', text: t.common.validation.required });
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setFeedback({ type: 'err', text: t.common.validation.amount_invalid });
      return;
    }
    setBusyId('pay:add');
    setFeedback(null);
    try {
      const chosenMethod = normalizePlatformPaymentConfig(paymentConfig).find(
        (m) => m.id === payMethod
      );
      const methodLabel = chosenMethod
        ? getMethodDisplayName(chosenMethod, locale)
        : (t.common.paymentMethods as Record<string, string>)[payMethod] || payMethod;
      await submitGymPayment(profile, gym.id, {
        memberId: member.userId,
        memberName: member.displayName,
        ...(paySubscriptionId ? { subscriptionId: paySubscriptionId } : {}),
        planName: payPlanName,
        cycle: payCycle,
        amount: amountNum,
        currency: payCurrency,
        method: payMethod,
        methodLabel,
        reference: payReference,
        status: 'approved',
      });
      setPayPlanName('');
      setPayAmount('');
      setPayReference('');
      setPaySubscriptionId('');
      setFeedback({ type: 'ok', text: t.ownerDashboard.paymentSavedNote });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleAddExpense = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !canAct) return;
    const amountNum = Number(expAmount);
    if (expTitle.trim().length < 2) {
      setFeedback({ type: 'err', text: t.common.validation.required });
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setFeedback({ type: 'err', text: t.common.validation.amount_invalid });
      return;
    }
    setBusyId('exp:add');
    setFeedback(null);
    try {
      await createGymExpense(profile, gym.id, {
        title: expTitle,
        category: expCategory,
        amount: amountNum,
        currency: expCurrency,
        dateKey: expDate,
        note: expNote,
      });
      setExpTitle('');
      setExpAmount('');
      setExpNote('');
      setFeedback({
        type: 'ok',
        text: locale === 'ar' ? 'تم تسجيل المصروف بنجاح.' : 'Expense recorded.',
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!profile || !gym || !canAct) return;
    setBusyId(`expdel:${expenseId}`);
    try {
      await deleteGymExpense(profile, gym.id, expenseId);
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewPayment = async (
    payment: GymPaymentRecord,
    nextStatus: 'approved' | 'rejected',
    rejectionReason?: string
  ) => {
    if (!profile || !gym || !canAct) return;
    const isReceiptVerified = Boolean(verifiedReceiptIds[payment.id]);
    if (nextStatus === 'approved') {
      const check = canOwnerApprovePayment(payment, isReceiptVerified);
      if (!check.allowed && check.reason === 'receipt_not_verified') {
        setFeedback({
          type: 'err',
          text:
            locale === 'ar'
              ? 'يرجى تأكيد فحص إيصال التحويل والتحقق من وصول المبلغ قبل قبول الدفعة.'
              : 'Please confirm you verified the transfer receipt before approving.',
        });
        return;
      }
    }
    setBusyId(`payrev:${payment.id}`);
    setFeedback(null);
    try {
      await reviewGymPayment(
        profile,
        gym.id,
        payment,
        nextStatus,
        rejectionReason,
        nextStatus === 'approved' && requiresReceiptVerificationBeforeApproval(payment)
          ? { receiptVerified: true }
          : undefined
      );
      const isCash = isCashPaymentMethod(payment.method);
      setRejectTarget(null);
      setVerifiedReceiptIds((prev) => {
        const next = { ...prev };
        delete next[payment.id];
        return next;
      });
      setFeedback({
        type: 'ok',
        text:
          nextStatus === 'approved'
            ? isCash
              ? locale === 'ar'
                ? `تم تأكيد استلام المبلغ النقدي من ${payment.memberName} وتحديث الحالة إلى «مدفوع» وتفعيل الاشتراك.`
                : `Cash payment from ${payment.memberName} confirmed as Paid and subscription activated.`
              : locale === 'ar'
                ? `تم قبول دفعة ${payment.memberName} وتحديث الحالة إلى «مدفوع» وتفعيل الاشتراك.`
                : `Payment from ${payment.memberName} approved as Paid and subscription activated.`
            : isCash
              ? locale === 'ar'
                ? `تم رفض طلب الدفع النقدي للعضو ${payment.memberName}.`
                : `Cash payment request from ${payment.memberName} rejected.`
              : locale === 'ar'
                ? `تم رفض دفعة ${payment.memberName}.`
                : `Payment from ${payment.memberName} rejected.`,
      });
      await loadData();
    } catch (error) {
      if (error instanceof Error && error.message === 'ALREADY_REVIEWED') {
        setFeedback({ type: 'info', text: t.paymentsSystem.alreadyReviewedError });
        setRejectTarget(null);
        await loadData();
      } else {
        setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordAttendance = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !canAct) return;
    const member = members.find((m) => m.userId === attMemberId);
    if (!member) {
      setFeedback({ type: 'err', text: t.common.validation.required });
      return;
    }
    if (member.status !== 'active' && !attNote.trim()) {
      setFeedback({
        type: 'err',
        text:
          locale === 'ar'
            ? `العضو (${member.displayName}) حالته "${member.status === 'suspended' ? 'موقوف' : 'معلق'}". فعّل العضوية أولاً أو اكتب سبباً مبرراً في حقل الملاحظة.`
            : `Member (${member.displayName}) is ${member.status}. Activate membership first or enter a justification note.`,
      });
      return;
    }
    const existingEntry = hasSameDayAttendance(attendance, member.userId, attDate);
    if (existingEntry && (!attOverrideDuplicate || !attNote.trim())) {
      setFeedback({
        type: 'err',
        text:
          locale === 'ar'
            ? `تم تسجيل حضور ${member.displayName} بالفعل في تاريخ ${attDate} الساعة ${existingEntry.checkInTime}. لمنع التكرار، فعّل خيار التجاوز مع ذكر السبب في الملاحظة.`
            : `${member.displayName} already checked in on ${attDate} at ${existingEntry.checkInTime}. Enable override with a reason note to record again.`,
      });
      return;
    }
    setBusyId('att:add');
    setFeedback(null);
    try {
      await recordAttendanceEntry(profile, gym.id, {
        memberId: member.userId,
        memberName: member.displayName,
        dateKey: attDate,
        checkInTime: attTime,
        note: attNote,
      });
      setAttNote('');
      setAttOverrideDuplicate(false);
      setFeedback({ type: 'ok', text: t.ownerDashboard.attendanceSavedNote });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckOutAttendance = async (entry: AttendanceRecord) => {
    if (!profile || !gym || !canAct) return;
    const nowTime = getCurrentTimeHHMM();
    setBusyId(`attout:${entry.id}`);
    setFeedback(null);
    try {
      await recordAttendanceCheckOut(profile, gym.id, entry.id, nowTime);
      setFeedback({
        type: 'ok',
        text:
          locale === 'ar'
            ? `تم تسجيل انصراف ${entry.memberName} الساعة ${nowTime}.`
            : `Check-out recorded for ${entry.memberName} at ${nowTime}.`,
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAttendance = async (entryId: string) => {
    if (!gym || !canAct) return;
    setBusyId(`attdel:${entryId}`);
    try {
      await deleteAttendanceEntry(gym.id, entryId);
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleAddClass = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !canAct) return;
    const cap = Number(clsCapacity);
    if (!clsTitle.trim() || !clsCoach.trim()) {
      setFeedback({ type: 'err', text: t.common.validation.required });
      return;
    }
    if (!Number.isInteger(cap) || cap < 1 || cap > 500) {
      setFeedback({ type: 'err', text: t.common.validation.capacity_invalid });
      return;
    }
    setBusyId('cls:add');
    setFeedback(null);
    try {
      const createdClass = await createGymClass(
        gym.id,
        {
          title: clsTitle,
          coach: clsCoach,
          dayOfWeek: clsDay,
          sessionDate: clsSessionDate,
          startTime: clsStart,
          endTime: clsEnd,
          capacity: cap,
          note: clsNote,
        },
        profile
      );
      void notifyActiveGymMembersAboutClass(profile, gym.id, createdClass, 'class_created');
      setClsTitle('');
      setClsCoach('');
      setClsSessionDate('');
      setClsNote('');
      setFeedback({ type: 'ok', text: t.ownerDashboard.classSavedNote });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const openEditClass = (cls: GymClassRecord) => {
    setEditClassTarget(cls);
    setEditClsTitle(cls.title);
    setEditClsCoach(cls.coach);
    setEditClsDay(cls.dayOfWeek);
    setEditClsDate(cls.sessionDate ?? '');
    setEditClsStart(cls.startTime);
    setEditClsEnd(cls.endTime);
    setEditClsCap(String(cls.capacity));
    setEditClsNote(cls.note ?? '');
  };

  const handleSaveEditClass = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !gym || !canAct || !editClassTarget) return;
    const cap = Number(editClsCap);
    if (!editClsTitle.trim() || !editClsCoach.trim()) {
      setFeedback({ type: 'err', text: t.common.validation.required });
      return;
    }
    if (!Number.isInteger(cap) || cap < 1 || cap > 500) {
      setFeedback({ type: 'err', text: t.common.validation.capacity_invalid });
      return;
    }
    setBusyId(`clsedit:${editClassTarget.id}`);
    setFeedback(null);
    try {
      const prevClass = editClassTarget;
      const nextFields = {
        title: editClsTitle,
        coach: editClsCoach,
        dayOfWeek: editClsDay,
        sessionDate: editClsDate,
        startTime: editClsStart,
        endTime: editClsEnd,
      };
      await updateGymClass(profile, gym.id, editClassTarget.id, {
        ...nextFields,
        capacity: cap,
        note: editClsNote,
      });
      if (hasClassScheduleChanged(prevClass, nextFields)) {
        void notifyActiveGymMembersAboutClass(
          profile,
          gym.id,
          { id: prevClass.id, ...nextFields },
          'class_updated'
        );
      }
      setEditClassTarget(null);
      setFeedback({
        type: 'ok',
        text: locale === 'ar' ? 'تم تحديث بيانات الحصة.' : 'Class updated.',
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const openClassEnrollments = async (cls: GymClassRecord) => {
    if (!gym) return;
    setEnrollmentModalClass(cls);
    setEnrollmentList([]);
    setEnrollmentLoading(true);
    try {
      const list = await listClassEnrollments(gym.id, cls.id);
      setEnrollmentList(list);
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.loadError });
    } finally {
      setEnrollmentLoading(false);
    }
  };

  const handleToggleClass = async (cls: GymClassRecord) => {
    if (!profile || !gym || !canAct) return;
    setBusyId(`clstog:${cls.id}`);
    try {
      await toggleGymClassActive(gym.id, cls.id, !cls.active, profile);
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteClass = async (classId: string) => {
    if (!profile || !gym || !canAct) return;
    setBusyId(`clsdel:${classId}`);
    try {
      await deleteGymClass(gym.id, classId, profile);
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: t.ownerDashboard.updateError });
    } finally {
      setBusyId(null);
    }
  };

  const todayKey = getTodayDateKey();
  const stats = computeOwnerOverviewStats({
    members,
    subscriptions,
    payments,
    attendance,
    todayKey,
  });
  const memberSubCounts = computeMemberSubscriptionCounts(subscriptions, todayKey);
  const expiringSoonCount = memberSubCounts.expiringSoon;
  const suspendedMembersCount = members.filter((m) => m.status === 'suspended').length;
  const approvedPaymentsCount = payments.filter((p) => p.status === 'approved').length;
  const rejectedPaymentsCount = payments.filter((p) => p.status === 'rejected').length;

  const filteredMembers = memberSearch.trim()
    ? filterMembersBySearchAndStatus(members, memberSearch, memberFilter)
    : filterMembersByStatus(members, memberFilter);
  const filteredSubscriptions = sortMemberSubscriptionsNewestFirst(
    filterMemberSubscriptions(subscriptions, subFilter, todayKey)
  );
  const filteredPayments = filterOwnerPaymentQueue(payments, paymentFilter);
  const electronicPaymentsCount = payments.filter((p) => isElectronicPayment(p)).length;
  const cashPaymentsCount = payments.filter((p) => isCashPaymentMethod(p.method)).length;
  const filteredAttendance = filterAttendanceByView(attendance, attendanceFilter, todayKey).filter(
    (entry) =>
      !attSearch.trim() ||
      normalizeSearchText(entry.memberName).includes(normalizeSearchText(attSearch))
  );
  const revenueBreakdown = computeRevenueBreakdown(payments, todayKey);
  const financialReport = computeFinancialReport(payments, expenses, todayKey);
  const attendanceStats = computeAttendanceStats(attendance, todayKey);
  const subBreakdown = computeSubscriptionBreakdown(subscriptions, todayKey);
  const memberSubsForPayment = subscriptions.filter((s) => s.memberId === payMemberId);
  const historyMember = historyMemberId
    ? members.find((m) => m.userId === historyMemberId) ?? null
    : null;
  const historyMemberSubs = historyMemberId
    ? sortMemberSubscriptionsNewestFirst(
        subscriptions.filter((s) => s.memberId === historyMemberId)
      )
    : [];

  const revenueDisplay =
    stats.revenueIqd > 0 && stats.revenueUsd > 0
      ? `${formatCurrencyAmount(stats.revenueIqd, 'IQD', locale)} + ${formatCurrencyAmount(stats.revenueUsd, 'USD', locale)}`
      : stats.revenueUsd > 0
        ? formatCurrencyAmount(stats.revenueUsd, 'USD', locale)
        : formatCurrencyAmount(stats.revenueIqd, 'IQD', locale);

  const paymentMethods = normalizePlatformPaymentConfig(paymentConfig);
  const visiblePaymentMethods = getVisibleMethodsForUsers(paymentMethods);
  const recordPaymentOptions: Array<{ id: string; label: string }> = [
    { id: 'cash', label: t.common.paymentMethods.cash },
  ];
  const resolvePaymentMethodLabel = (method: string, explicitLabel?: string): string => {
    if (isCashInGymMethod(method)) {
      return getGymPaymentMethodDisplayLabel({ method, methodLabel: explicitLabel }, locale);
    }
    if (explicitLabel) return explicitLabel;
    const found = paymentMethods.find((m) => m.id === method);
    if (found) return getMethodDisplayName(found, locale);
    return getGymPaymentMethodDisplayLabel({ method, methodLabel: explicitLabel }, locale);
  };
  const unifiedStatus = resolveUnifiedGymPlatformStatus({
    gym,
    platformSub,
    platformPayments,
    todayKey,
  });
  const subBannerState = unifiedStatus.subState;

  const getGymTabStatusFeedback = (): { type: 'ok' | 'err' | 'info'; text: string } | null => {
    switch (unifiedStatus.gymTabNoticeKind) {
      case 'none':
        return null;
      case 'active':
        return { type: 'ok', text: t.ownerDashboard.gymActiveNotice };
      case 'pending':
        return { type: 'info', text: t.ownerDashboard.gymPendingNotice };
      case 'rejected':
        return { type: 'err', text: t.ownerDashboard.gymRejectedNotice };
      case 'suspended_subscription_paid':
      case 'suspended_legacy_paid':
        return {
          type: 'info',
          text: t.ownerDashboard.gymSuspendedSubscriptionPaidNotice.replace(
            '{endDate}',
            subBannerState.endDate ?? '—'
          ),
        };
      case 'suspended_subscription_pending':
        return { type: 'info', text: t.ownerDashboard.subBannerPendingAutoReactivateHint };
      case 'suspended_subscription_unpaid':
        return { type: 'err', text: t.ownerDashboard.gymSuspendedSubscriptionNotice };
      case 'suspended_admin': {
        const reasonPart = unifiedStatus.suspensionReason
          ? ` ${t.ownerDashboard.subBannerAdminSuspendedReasonPrefix} ${unifiedStatus.suspensionReason}`
          : '';
        const paidPart =
          unifiedStatus.hasActivePaidSubscription && subBannerState.endDate
            ? ` ${t.ownerDashboard.subBannerAdminSuspendedPaidNote.replace('{endDate}', subBannerState.endDate)}`
            : '';
        return {
          type: 'err',
          text: `${t.ownerDashboard.subBannerAdminSuspendedTitle}.${reasonPart}${paidPart}`,
        };
      }
      case 'suspended_unspecified':
      default:
        return { type: 'err', text: t.ownerDashboard.gymSuspendedNotice };
    }
  };

  const handleCopyReviewDetails = async () => {
    if (!gym) return;
    const sourceLabel =
      unifiedStatus.suspensionSource === 'admin'
        ? t.ownerDashboard.reviewPanelSourceAdmin
        : unifiedStatus.suspensionSource === 'subscription'
          ? t.ownerDashboard.reviewPanelSourceSubscription
          : t.ownerDashboard.reviewPanelSourceUnspecified;
    const summaryLines = [
      `VIGORA — ${t.ownerDashboard.reviewPanelTitle}`,
      `${t.adminDashboard.colGym}: ${gym.name}`,
      `${t.ownerDashboard.reviewPanelGymIdLabel}: ${gym.id}`,
      `${t.ownerDashboard.reviewPanelGymStatusLabel}: ${t.statuses[gym.status]}`,
      `${t.ownerDashboard.reviewPanelSourceLabel}: ${sourceLabel}`,
      `${t.ownerDashboard.reviewPanelReasonLabel}: ${unifiedStatus.suspensionReason ?? t.ownerDashboard.reviewPanelNoReason}`,
      `${t.ownerDashboard.reviewPanelSubStatusLabel}: ${
        platformSub
          ? `${t.statuses[platformSub.status]} (${platformSub.startDate} → ${platformSub.endDate})`
          : t.ownerDashboard.platformSubNone
      }`,
    ];
    try {
      await navigator.clipboard.writeText(summaryLines.join('\n'));
      setCopiedReviewDetails(true);
      window.setTimeout(() => setCopiedReviewDetails(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted iframe; fail gracefully without throwing.
    }
  };

  const requireGymBlock = (
    <EmptyState
      title={t.ownerDashboard.noGymYetTitle}
      description={t.ownerDashboard.noGymYetBody}
      action={<Button onClick={() => setDashboardTab('gym')}>{t.ownerDashboard.goToGymTab}</Button>}
    />
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 pb-5 border-b border-[#E3E6E8] sm:flex-row sm:items-end sm:justify-between dark:border-[#232F29]">
        <div className="flex items-start gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('settings')}
            aria-label={t.nav.settings}
            title={locale === 'ar' ? 'الملف الشخصي وتغيير الصورة' : 'Profile & photo settings'}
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
              {t.ownerDashboard.kicker}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B120F] dark:text-[#F4F7F5]">
              {gym ? gym.name : t.ownerDashboard.title}
            </h1>
            <p className="text-sm text-[#596460] dark:text-[#9CA8A3] max-w-2xl">
              {t.ownerDashboard.description}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
          <RefreshCw
            className={`h-4 w-4 shrink-0 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{t.ownerDashboard.refreshButton}</span>
        </Button>
      </header>

      <VerifyEmailBanner
        showSignOut
        title={t.verification.gateTitle}
        body={t.verification.gateBody}
      />

      {!loading && profile?.role === 'gym_owner' ? (
        platformSubLoadError && !platformSub ? (
          <FeedbackBanner feedback={{ type: 'info', text: t.ownerDashboard.platformSubLoadError }} />
        ) : (
          <OwnerPlatformSubBanner
            unifiedStatus={unifiedStatus}
            hasGym={Boolean(gym)}
            onNavigateToSubscribe={handleNavigateToPlatformSubscribe}
            onReviewGymStatus={handleNavigateToGymReview}
          />
        )
      ) : null}

      <PaymentNotificationsPanel
        notifications={notifications}
        onMarkRead={(id) => void handleMarkNotificationRead(id)}
      />

      <DashboardTabs<OwnerTabId>
        ariaLabel={t.ownerDashboard.title}
        activeId={activeTab}
        onChange={setDashboardTab}
        tabs={[
          { id: 'overview', label: t.nav.ownerTabs.overview },
          { id: 'gym', label: t.nav.ownerTabs.gym },
          { id: 'members', label: t.nav.ownerTabs.members, count: stats.pendingRequests },
          { id: 'subscriptions', label: t.nav.ownerTabs.subscriptions },
          { id: 'payments', label: t.nav.ownerTabs.payments, count: stats.pendingPayments },
          { id: 'messages', label: t.nav.ownerTabs.messages, count: unreadMessagesCount },
          { id: 'attendance', label: t.nav.ownerTabs.attendance },
          { id: 'classes', label: t.nav.ownerTabs.classes },
          { id: 'reports', label: t.nav.ownerTabs.reports },
        ]}
      />

      <FeedbackBanner feedback={feedback} />

      {loading ? (
        <Surface className="py-12 text-center text-sm text-[#596460] dark:text-[#9CA8A3]">
          {t.common.loading}
        </Surface>
      ) : null}

      {!loading && activeTab === 'overview' ? (
        !gym ? (
          requireGymBlock
        ) : (
          <div className="space-y-6">
            {unifiedStatus.showSeparateOverviewGymNotice ? (
              <FeedbackBanner
                feedback={{
                  type: gym.status === 'pending' ? 'info' : 'err',
                  text:
                    gym.status === 'pending'
                      ? t.ownerDashboard.gymPendingNotice
                      : gym.status === 'rejected'
                        ? t.ownerDashboard.gymRejectedNotice
                        : t.ownerDashboard.gymSuspendedNotice,
                }}
              />
            ) : null}

            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <KpiCard
                testId="kpi-total-members"
                label={t.ownerDashboard.kpiTotalMembers}
                value={stats.totalMembers}
                ctaLabel={t.ownerDashboard.kpiViewDetails}
                onClick={() => {
                  setMemberFilter('all');
                  navigateAndScroll('members', 'members');
                }}
              />
              <KpiCard
                testId="kpi-active-members"
                label={t.ownerDashboard.kpiActiveMembers}
                value={stats.activeMembers}
                tone="accent"
                ctaLabel={t.ownerDashboard.kpiViewDetails}
                onClick={() => {
                  setMemberFilter('active');
                  navigateAndScroll('members', 'members');
                }}
              />
              <KpiCard
                testId="kpi-pending-members"
                label={t.ownerDashboard.kpiPendingMembers}
                value={stats.pendingRequests}
                tone={stats.pendingRequests > 0 ? 'warning' : 'default'}
                ctaLabel={t.ownerDashboard.kpiViewDetails}
                onClick={() => {
                  setMemberFilter('pending');
                  navigateAndScroll('members', 'members');
                }}
              />
              <KpiCard
                testId="kpi-active-subs"
                label={t.ownerDashboard.kpiActiveSubs}
                value={stats.activeSubscriptions}
                tone="accent"
                ctaLabel={t.ownerDashboard.kpiViewDetails}
                onClick={() => {
                  setSubFilter('active');
                  navigateAndScroll('subscriptions', 'subscriptions');
                }}
              />
              <KpiCard
                testId="kpi-expiring-soon"
                label={t.ownerDashboard.kpiExpiringSoon}
                value={expiringSoonCount}
                tone={expiringSoonCount > 0 ? 'warning' : 'default'}
                ctaLabel={t.ownerDashboard.kpiViewDetails}
                onClick={() => {
                  setSubFilter('expiring_soon');
                  navigateAndScroll('subscriptions', 'subscriptions');
                }}
              />
              <KpiCard
                testId="kpi-monthly-revenue"
                label={t.ownerDashboard.kpiMonthlyRevenue}
                value={revenueDisplay}
                ctaLabel={t.ownerDashboard.kpiViewDetails}
                onClick={() => {
                  setPaymentFilter('approved');
                  navigateAndScroll('payments', 'payments');
                }}
              />
              <KpiCard
                testId="kpi-pending-payments"
                label={t.ownerDashboard.kpiPendingPayments}
                value={stats.pendingPayments}
                tone={stats.pendingPayments > 0 ? 'warning' : 'default'}
                ctaLabel={t.ownerDashboard.kpiViewDetails}
                onClick={() => {
                  setPaymentFilter('pending');
                  navigateAndScroll('payments', 'payments');
                }}
              />
              <KpiCard
                testId="kpi-today-attendance"
                label={t.ownerDashboard.kpiTodayAttendance}
                value={stats.todayAttendance}
                ctaLabel={t.ownerDashboard.kpiViewDetails}
                onClick={() => {
                  setAttendanceFilter('today');
                  navigateAndScroll('attendance', 'attendance');
                }}
              />
            </div>

            <Surface className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {t.ownerDashboard.platformSubHeading}
                  </h2>
                  <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {platformSubLoadError && !platformSub
                      ? t.ownerDashboard.platformSubLoadError
                      : platformSub
                        ? `${t.common.cycles[platformSub.planCycle]} · ${formatCurrencyAmount(platformSub.amount, platformSub.currency, locale)} · ${platformSub.startDate} → ${platformSub.endDate}`
                        : t.ownerDashboard.platformSubNone}
                  </p>
                  {unifiedStatus.overviewSubCardStatus === 'active_but_admin_suspended' ? (
                    <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                      {t.ownerDashboard.platformSubActiveAdminHoldNote}
                    </p>
                  ) : unifiedStatus.overviewSubCardStatus === 'active_but_legacy_suspended' ? (
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                      {t.ownerDashboard.platformSubActiveLegacyHoldNote}
                    </p>
                  ) : null}
                </div>
                {unifiedStatus.overviewSubCardStatus === 'active' && platformSub ? (
                  <StatusText status={platformSub.status} />
                ) : unifiedStatus.overviewSubCardStatus === 'active_but_admin_suspended' ||
                  unifiedStatus.overviewSubCardStatus === 'active_but_legacy_suspended' ? (
                  <Button size="sm" variant="outline" onClick={handleNavigateToGymReview}>
                    {t.ownerDashboard.subBannerAdminReviewCta}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleNavigateToPlatformSubscribe}
                  >
                    {t.ownerDashboard.platformSubSubmitTitle}
                  </Button>
                )}
              </div>
            </Surface>
          </div>
        )
      ) : null}

      {!loading && activeTab === 'gym' ? (
        <div className="space-y-6">
          {gym ? <FeedbackBanner feedback={getGymTabStatusFeedback()} /> : null}

          {gym &&
          (unifiedStatus.suspensionSource === 'admin' ||
            unifiedStatus.hasPaidSuspendedMismatch) ? (
            <div ref={gymStatusReviewRef} id="gym-status-review-section" className="scroll-mt-20">
              <Surface className="space-y-4 border-amber-300/80 dark:border-amber-500/35">
                <div className="flex flex-col gap-3 border-b border-[#E3E6E8] pb-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#232F29]">
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                      {t.ownerDashboard.reviewPanelTitle}
                    </h2>
                    <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.reviewPanelBody}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopyReviewDetails()}
                  >
                    {copiedReviewDetails ? (
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {copiedReviewDetails
                        ? t.ownerDashboard.reviewPanelCopied
                        : t.ownerDashboard.reviewPanelCopyButton}
                    </span>
                  </Button>
                </div>

                <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-lg bg-[#F6F7F8] p-3 dark:bg-[#0B100E]">
                    <dt className="font-medium text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.reviewPanelGymIdLabel}
                    </dt>
                    <dd className="mt-0.5 font-mono-tabular font-semibold text-[#0B120F] dark:text-[#F4F7F5]" dir="ltr">
                      {gym.id}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[#F6F7F8] p-3 dark:bg-[#0B100E]">
                    <dt className="font-medium text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.reviewPanelGymStatusLabel}
                    </dt>
                    <dd className="mt-0.5">
                      <StatusText status={gym.status} />
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[#F6F7F8] p-3 dark:bg-[#0B100E]">
                    <dt className="font-medium text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.reviewPanelSubUntilLabel}
                    </dt>
                    <dd className="mt-0.5 font-mono-tabular font-semibold text-[#064E3B] dark:text-emerald-400" dir="ltr">
                      {subBannerState.endDate ?? '—'}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[#F6F7F8] p-3 dark:bg-[#0B100E]">
                    <dt className="font-medium text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.reviewPanelSourceLabel}
                    </dt>
                    <dd className="mt-0.5 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                      {unifiedStatus.suspensionSource === 'admin'
                        ? t.ownerDashboard.reviewPanelSourceAdmin
                        : unifiedStatus.suspensionSource === 'subscription'
                          ? t.ownerDashboard.reviewPanelSourceSubscription
                          : t.ownerDashboard.reviewPanelSourceUnspecified}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[#F6F7F8] p-3 sm:col-span-2 dark:bg-[#0B100E]">
                    <dt className="font-medium text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.reviewPanelReasonLabel}
                    </dt>
                    <dd className="mt-0.5 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                      {unifiedStatus.suspensionReason ?? t.ownerDashboard.reviewPanelNoReason}
                    </dd>
                  </div>
                </dl>
              </Surface>
            </div>
          ) : null}

          <Surface className="space-y-5">
            <div className="flex flex-col gap-3 border-b border-[#E3E6E8] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#232F29]">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {gym ? t.ownerDashboard.gymProfileHeading : t.ownerDashboard.createGymHeading}
                </h2>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {gym
                    ? `${t.adminDashboard.colStatus}: ${t.statuses[gym.status]}`
                    : t.ownerDashboard.createGymDescription}
                </p>
              </div>
              {gym ? (
                <div className="flex items-center gap-2 rounded-lg border border-[#E3E6E8] bg-[#F6F7F8] px-3 py-2 dark:border-[#232F29] dark:bg-[#0B100E]">
                  <span className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {t.ownerDashboard.inviteCodeLabel}:
                  </span>
                  <span className="font-mono-tabular text-sm font-bold text-[#064E3B] dark:text-emerald-400" dir="ltr">
                    {gym.inviteCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    aria-label={t.ownerDashboard.copyCodeButton}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#3F4A46] hover:bg-[#EFF1F2] dark:text-[#C7D0CC] dark:hover:bg-[#18211D] cursor-pointer"
                  >
                    {copiedCode ? (
                      <Check className="h-3.5 w-3.5 text-[#064E3B] dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ) : null}
            </div>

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

            <form
              onSubmit={(e) => void handleSaveGym(e)}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <Field id="gym-name" label={t.ownerDashboard.gymNameLabel}>
                <input
                  id="gym-name"
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                  placeholder={t.ownerDashboard.gymNamePlaceholder}
                  disabled={!canAct}
                  className={inputClassName}
                />
              </Field>

              <Field id="gym-city" label={t.ownerDashboard.cityLabel}>
                <input
                  id="gym-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={t.ownerDashboard.cityPlaceholder}
                  disabled={!canAct}
                  className={inputClassName}
                />
              </Field>

              <Field id="gym-address" label={t.ownerDashboard.addressLabel}>
                <input
                  id="gym-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={t.ownerDashboard.addressPlaceholder}
                  disabled={!canAct}
                  className={inputClassName}
                />
              </Field>

              <Field id="gym-phone" label={t.ownerDashboard.phoneLabel}>
                <input
                  id="gym-phone"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t.ownerDashboard.phonePlaceholder}
                  disabled={!canAct}
                  className={`${inputClassName} text-start`}
                />
              </Field>

              <div className="sm:col-span-2">
                <Field id="gym-image" label={t.ownerDashboard.imageUrlLabel}>
                  <input
                    id="gym-image"
                    type="url"
                    dir="ltr"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder={t.ownerDashboard.imageUrlPlaceholder}
                    disabled={!canAct}
                    className={`${inputClassName} text-start`}
                  />
                </Field>
              </div>

              <div className="sm:col-span-2">
                <Field id="gym-desc" label={t.ownerDashboard.descriptionLabel}>
                  <textarea
                    id="gym-desc"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t.ownerDashboard.descriptionPlaceholder}
                    disabled={!canAct}
                    className={inputClassName}
                  />
                </Field>
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={!canAct || busyId !== null}>
                  {busyId === 'gym:save'
                    ? t.common.saving
                    : gym
                      ? t.ownerDashboard.saveGymButton
                      : t.ownerDashboard.createGymButton}
                </Button>
                {!canAct ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    {t.ownerDashboard.verifyRequiredNote}
                  </p>
                ) : null}
              </div>
            </form>
          </Surface>

          {gym ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Surface className="flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-[#064E3B] dark:text-emerald-400">
                    <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                      {getOwnerPaymentSectionTitle('platform', locale)}
                    </h2>
                  </div>
                  <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {locale === 'ar'
                      ? 'إدارة اشتراك صالتك في منصة VIGORA، عرض وسائل الدفع المعتمدة من إدارة المنصة، وطلب التجديد ورفع الإيصال.'
                      : 'Manage your VIGORA platform subscription, view official platform payment methods, and submit renewals.'}
                  </p>
                </div>
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleNavigateToPlatformSubscribe}
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{locale === 'ar' ? 'فتح اشتراكي في المنصة' : 'Open platform subscription'}</span>
                  </Button>
                </div>
              </Surface>

              <Surface className="flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-[#064E3B] dark:text-emerald-400">
                    <WalletCards className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                      {getOwnerPaymentSectionTitle('members', locale)}
                    </h2>
                  </div>
                  <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {locale === 'ar'
                      ? 'إدارة اشتراكات الأعضاء مباشرة من تبويب الاشتراكات، وحفظ سجل المدفوعات والمصاريف التاريخي.'
                      : 'Manage member subscriptions directly in the Subscriptions tab, and track the cash/historical financial archive.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDashboardTab('subscriptions')}
                  >
                    <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{locale === 'ar' ? 'إدارة اشتراكات الأعضاء' : 'Manage subscriptions'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setActivePaymentSection('members');
                      setDashboardTab('payments');
                    }}
                  >
                    <Settings2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{locale === 'ar' ? 'سجل مدفوعات الأعضاء' : 'Member payment archive'}</span>
                  </Button>
                </div>
              </Surface>
            </div>
          ) : null}
        </div>
      ) : null}

      {!loading && activeTab === 'members' ? (
        !gym ? (
          requireGymBlock
        ) : (
          <div className="space-y-6">
            <Surface className="space-y-4">
              <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.ownerDashboard.addMemberTitle}
              </h2>
              <form
                onSubmit={(e) => void handleAddMember(e)}
                className="grid grid-cols-1 gap-4 sm:grid-cols-3"
              >
                <Field id="mem-name" label={t.ownerDashboard.memberNameLabel}>
                  <input
                    id="mem-name"
                    value={memName}
                    onChange={(e) => setMemName(e.target.value)}
                    placeholder={t.ownerDashboard.memberNamePlaceholder}
                    disabled={!canAct}
                    className={inputClassName}
                  />
                </Field>
                <Field id="mem-phone" label={t.ownerDashboard.memberPhoneLabel}>
                  <input
                    id="mem-phone"
                    dir="ltr"
                    value={memPhone}
                    onChange={(e) => setMemPhone(e.target.value)}
                    placeholder={t.ownerDashboard.phonePlaceholder}
                    disabled={!canAct}
                    className={`${inputClassName} text-start`}
                  />
                </Field>
                <Field id="mem-notes" label={t.ownerDashboard.memberNotesLabel}>
                  <input
                    id="mem-notes"
                    value={memNotes}
                    onChange={(e) => setMemNotes(e.target.value)}
                    placeholder={t.ownerDashboard.memberNotesPlaceholder}
                    disabled={!canAct}
                    className={inputClassName}
                  />
                </Field>
                <div className="sm:col-span-3">
                  <Button type="submit" disabled={!canAct || busyId !== null}>
                    {busyId === 'member:add' ? t.common.saving : t.ownerDashboard.addMemberButton}
                  </Button>
                </div>
              </form>
            </Surface>

            <div ref={membersListRef} className="scroll-mt-20">
            <Surface padded={false} className="overflow-hidden">
              <div className="space-y-3 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                      {t.ownerDashboard.membersHeading}
                    </h2>
                    <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.membersSubheading}
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search
                      className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-[#596460] dark:text-[#9CA8A3]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder={
                        locale === 'ar'
                          ? 'ابحث بالاسم أو رقم الهاتف...'
                          : 'Search by name or phone...'
                      }
                      aria-label={locale === 'ar' ? 'بحث عن عضو' : 'Search member'}
                      className={`${inputClassName} ps-9`}
                    />
                  </div>
                </div>
                <FilterPills<MemberFilter>
                  ariaLabel={t.ownerDashboard.membersHeading}
                  activeId={memberFilter}
                  onChange={setMemberFilter}
                  options={[
                    { id: 'all', label: t.ownerDashboard.filterAll, count: stats.totalMembers },
                    { id: 'active', label: t.ownerDashboard.filterActive, count: stats.activeMembers },
                    { id: 'pending', label: t.ownerDashboard.filterPending, count: stats.pendingRequests },
                    { id: 'suspended', label: t.ownerDashboard.filterSuspended, count: suspendedMembersCount },
                  ]}
                />
              </div>
              {members.length === 0 ? (
                <div className="p-5">
                  <EmptyState title={t.ownerDashboard.membersEmpty} />
                </div>
              ) : filteredMembers.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    title={t.ownerDashboard.filterEmptyTitle}
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setMemberFilter('all');
                          setMemberSearch('');
                        }}
                      >
                        {t.ownerDashboard.filterShowAllButton}
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] text-start text-sm">
                    <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                      <tr>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colMemberName}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colPhone}</th>
                        <th className="px-4 py-3 text-start">
                          {locale === 'ar' ? 'الاشتراك والانتهاء' : 'Subscription'}
                        </th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colStatus}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                      {filteredMembers.map((m) => {
                        const summary = getMemberProfileSummary(
                          m,
                          subscriptions,
                          payments,
                          attendance,
                          todayKey
                        );
                        return (
                          <tr key={m.userId}>
                            <td className="px-4 py-3.5">
                              <button
                                type="button"
                                onClick={() => setProfileMember(m)}
                                className="cursor-pointer text-start font-semibold text-[#0B120F] hover:text-[#064E3B] hover:underline dark:text-[#F4F7F5] dark:hover:text-[#34D399]"
                              >
                                {m.displayName}
                              </button>
                              <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                                {m.isOfflineMember
                                  ? t.ownerDashboard.memberTypeOffline
                                  : t.ownerDashboard.memberTypeAccount}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 font-mono-tabular text-xs text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                              {m.phone || '—'}
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              {summary.latestSubscription && summary.effectiveSubStatus !== 'none' ? (
                                <div className="space-y-0.5">
                                  <StatusText status={summary.effectiveSubStatus} />
                                  <p className="font-mono-tabular text-[11px] text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                                    {summary.latestSubscription.endDate}
                                  </p>
                                </div>
                              ) : (
                                <span className="text-[#596460] dark:text-[#9CA8A3]">
                                  {locale === 'ar' ? 'بدون اشتراك' : 'None'}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <StatusText status={m.status} />
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label={locale === 'ar' ? 'عرض ملف العضو' : 'View profile'}
                                  title={locale === 'ar' ? 'ملف العضو' : 'Profile'}
                                  onClick={() => setProfileMember(m)}
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#596460] hover:bg-[#ECEFEF] hover:text-[#064E3B] dark:text-[#9CA8A3] dark:hover:bg-[#1A2621] dark:hover:text-[#34D399]"
                                >
                                  <UserRound className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={locale === 'ar' ? 'تعديل العضو' : 'Edit member'}
                                  title={locale === 'ar' ? 'تعديل' : 'Edit'}
                                  disabled={!canAct || busyId !== null}
                                  onClick={() => openEditMember(m)}
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#596460] hover:bg-[#ECEFEF] hover:text-[#0B120F] disabled:opacity-50 dark:text-[#9CA8A3] dark:hover:bg-[#1A2621] dark:hover:text-[#F4F7F5]"
                                >
                                  <Edit3 className="h-4 w-4" aria-hidden="true" />
                                </button>
                                {m.status === 'pending' ? (
                                  <Button
                                    size="sm"
                                    disabled={!canAct || busyId !== null}
                                    onClick={() => void handleMemberStatus(m, 'active')}
                                  >
                                    {t.ownerDashboard.approveButton}
                                  </Button>
                                ) : m.status === 'active' ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={!canAct || busyId !== null}
                                    onClick={() => void handleMemberStatus(m, 'suspended')}
                                  >
                                    {t.ownerDashboard.suspendButton}
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    disabled={!canAct || busyId !== null}
                                    onClick={() => void handleMemberStatus(m, 'active')}
                                  >
                                    {t.ownerDashboard.reactivateButton}
                                  </Button>
                                )}
                                <button
                                  type="button"
                                  aria-label={t.ownerDashboard.removeButton}
                                  title={locale === 'ar' ? 'حذف آمن' : 'Safe remove'}
                                  disabled={!canAct || busyId !== null}
                                  onClick={() => setRemoveMemberTarget(m)}
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#596460] hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:text-[#9CA8A3] dark:hover:bg-red-950/30 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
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
            </div>
          </div>
        )
      ) : null}

      {!loading && activeTab === 'subscriptions' ? (
        !gym ? (
          requireGymBlock
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard
                label={locale === 'ar' ? 'نشط' : 'Active'}
                value={memberSubCounts.active}
                tone="accent"
                onClick={() => setSubFilter('active')}
              />
              <KpiCard
                label={
                  locale === 'ar'
                    ? `قريب الانتهاء (≤ ${MEMBER_SUB_EXPIRING_ALERT_DAYS} أيام)`
                    : `Expiring soon (≤ ${MEMBER_SUB_EXPIRING_ALERT_DAYS}d)`
                }
                value={memberSubCounts.expiringSoon}
                tone={memberSubCounts.expiringSoon > 0 ? 'warning' : 'default'}
                onClick={() => setSubFilter('expiring_soon')}
              />
              <KpiCard
                label={locale === 'ar' ? 'منتهي' : 'Expired'}
                value={memberSubCounts.expired}
                tone={memberSubCounts.expired > 0 ? 'danger' : 'default'}
                onClick={() => setSubFilter('expired')}
              />
              <KpiCard
                label={locale === 'ar' ? 'موقوف مؤقتاً' : 'Paused'}
                value={memberSubCounts.paused}
                onClick={() => setSubFilter('paused')}
              />
            </div>

            <Surface className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {renewingFromSubId
                      ? locale === 'ar'
                        ? 'تجديد اشتراك عضو'
                        : 'Renew Member Subscription'
                      : t.ownerDashboard.addSubTitle}
                  </h2>
                  <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {locale === 'ar'
                      ? 'تسجيل وتجديد وتعديل وإيقاف اشتراكات الأعضاء يتم مباشرة من قبل صاحب الصالة، وتصل تنبيهات تلقائية قبل الانتهاء بـ 3 أيام وعند الانتهاء للعضو وصاحب الصالة.'
                      : 'Member subscriptions are managed directly by the gym owner. Automatic alerts notify both member and owner 3 days before expiry and when expired.'}
                  </p>
                </div>
                {renewingFromSubId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setRenewingFromSubId(null);
                      setSubNote('');
                    }}
                  >
                    {locale === 'ar' ? 'إلغاء وضع التجديد' : 'Cancel renewal mode'}
                  </Button>
                ) : null}
              </div>
              {members.length === 0 ? (
                <EmptyState title={t.ownerDashboard.membersEmpty} />
              ) : (
                <form
                  onSubmit={(e) => void handleAddSub(e)}
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                >
                  <Field id="sub-mem" label={t.ownerDashboard.selectMemberLabel}>
                    <select
                      id="sub-mem"
                      value={subMemberId}
                      onChange={(e) => setSubMemberId(e.target.value)}
                      className={selectClassName}
                    >
                      {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.displayName}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="sub-plan" label={t.ownerDashboard.planNameLabel}>
                    <input
                      id="sub-plan"
                      value={subPlanName}
                      onChange={(e) => setSubPlanName(e.target.value)}
                      placeholder={t.ownerDashboard.planNamePlaceholder}
                      className={inputClassName}
                    />
                  </Field>
                  <Field id="sub-cycle" label={t.ownerDashboard.cycleLabel}>
                    <select
                      id="sub-cycle"
                      value={subCycle}
                      onChange={(e) => setSubCycle(e.target.value as SubscriptionCycle)}
                      className={selectClassName}
                    >
                      <option value="monthly">{t.common.cycles.monthly}</option>
                      <option value="quarterly">{t.common.cycles.quarterly}</option>
                      <option value="yearly">{t.common.cycles.yearly}</option>
                    </select>
                  </Field>
                  <Field id="sub-amount" label={t.ownerDashboard.amountLabel}>
                    <input
                      id="sub-amount"
                      type="number"
                      min="1"
                      dir="ltr"
                      value={subAmount}
                      onChange={(e) => setSubAmount(e.target.value)}
                      className={`${inputClassName} font-mono-tabular text-start`}
                    />
                  </Field>
                  <Field id="sub-currency" label={t.ownerDashboard.currencyLabel}>
                    <select
                      id="sub-currency"
                      value={subCurrency}
                      onChange={(e) => setSubCurrency(e.target.value as 'IQD' | 'USD')}
                      className={selectClassName}
                    >
                      <option value="IQD">{t.settings.currencyIqd}</option>
                      <option value="USD">{t.settings.currencyUsd}</option>
                    </select>
                  </Field>
                  <Field id="sub-start" label={t.ownerDashboard.startDateLabel}>
                    <input
                      id="sub-start"
                      type="date"
                      dir="ltr"
                      value={subStartDate}
                      onChange={(e) => setSubStartDate(e.target.value)}
                      className={`${inputClassName} font-mono-tabular text-start`}
                    />
                  </Field>
                  <Field id="sub-end" label={t.ownerDashboard.endDateLabel}>
                    <input
                      id="sub-end"
                      type="date"
                      dir="ltr"
                      value={subEndDate}
                      onChange={(e) => setSubEndDate(e.target.value)}
                      className={`${inputClassName} font-mono-tabular text-start`}
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field id="sub-note" label={locale === 'ar' ? 'ملاحظة (اختياري)' : 'Note (optional)'}>
                      <input
                        id="sub-note"
                        value={subNote}
                        onChange={(e) => setSubNote(e.target.value)}
                        maxLength={300}
                        placeholder={
                          locale === 'ar'
                            ? 'مثال: دفع نقدي في الاستقبال، عرض خاص...'
                            : 'e.g. Cash at reception, promo...'
                        }
                        className={inputClassName}
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Button type="submit" disabled={!canAct || busyId !== null}>
                      {busyId === 'sub:add'
                        ? t.common.saving
                        : renewingFromSubId
                          ? locale === 'ar'
                            ? 'حفظ التجديد كسجل جديد'
                            : 'Save Renewal'
                          : t.ownerDashboard.addSubButton}
                    </Button>
                  </div>
                </form>
              )}
            </Surface>

            <div ref={subsListRef} className="scroll-mt-20">
            <Surface padded={false} className="overflow-hidden">
              <div className="space-y-3 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {t.ownerDashboard.subsHeading}
                  </h2>
                  <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {t.ownerDashboard.subsSubheading}
                  </p>
                </div>
                <FilterPills<MemberSubFilter>
                  ariaLabel={t.ownerDashboard.subsHeading}
                  activeId={subFilter}
                  onChange={setSubFilter}
                  options={[
                    { id: 'all', label: t.ownerDashboard.filterAll, count: memberSubCounts.total },
                    { id: 'active', label: locale === 'ar' ? 'نشط' : 'Active', count: memberSubCounts.active },
                    {
                      id: 'expiring_soon',
                      label: locale === 'ar' ? 'قريب الانتهاء' : 'Expiring Soon',
                      count: memberSubCounts.expiringSoon,
                    },
                    { id: 'expired', label: locale === 'ar' ? 'منتهي' : 'Expired', count: memberSubCounts.expired },
                    { id: 'paused', label: locale === 'ar' ? 'موقوف مؤقتاً' : 'Paused', count: memberSubCounts.paused },
                  ]}
                />
              </div>
              {subscriptions.length === 0 ? (
                <div className="p-5">
                  <EmptyState title={t.ownerDashboard.subsEmpty} />
                </div>
              ) : filteredSubscriptions.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    title={t.ownerDashboard.filterEmptyTitle}
                    action={
                      <Button size="sm" variant="outline" onClick={() => setSubFilter('all')}>
                        {t.ownerDashboard.filterShowAllButton}
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] text-start text-sm">
                    <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                      <tr>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colMemberName}</th>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colPlan}</th>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colAmount}</th>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colPeriod}</th>
                        <th className="px-4 py-3 text-start">{locale === 'ar' ? 'المدة المتبقية' : 'Remaining'}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colStatus}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                      {filteredSubscriptions.map((sub) => {
                        const subState = resolveMemberSubscriptionState(sub, todayKey);
                        const remainingLabel = formatRemainingDaysLabel(subState, locale);
                        const canPause =
                          subState.status === 'active' || subState.status === 'expiring_soon';
                        const isPaused = subState.status === 'paused';
                        return (
                          <tr key={sub.id}>
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                                {sub.memberName}
                              </p>
                              {sub.note ? (
                                <p className="mt-0.5 max-w-[200px] truncate text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                                  {sub.note}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-4 py-3.5">
                              <p>{sub.planName}</p>
                              <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                                {t.common.cycles[sub.cycle]}
                                {sub.previousSubscriptionId
                                  ? locale === 'ar'
                                    ? ' · تجديد'
                                    : ' · Renewal'
                                  : ''}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 font-mono-tabular whitespace-nowrap" dir="ltr">
                              {formatCurrencyAmount(sub.amount, sub.currency, locale)}
                            </td>
                            <td className="px-4 py-3.5 font-mono-tabular text-xs text-[#596460] dark:text-[#9CA8A3] whitespace-nowrap" dir="ltr">
                              {sub.startDate} → {sub.endDate}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span
                                className={[
                                  'text-xs font-semibold',
                                  subState.status === 'expired'
                                    ? 'text-red-700 dark:text-red-400'
                                    : subState.status === 'expiring_soon'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : subState.status === 'paused'
                                        ? 'text-sky-700 dark:text-sky-400'
                                        : 'text-[#064E3B] dark:text-emerald-400',
                                ].join(' ')}
                              >
                                {remainingLabel}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <StatusText status={subState.status} />
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={!canAct || busyId !== null}
                                  onClick={() => {
                                    const mem = members.find((m) => m.userId === sub.memberId) ?? {
                                      userId: sub.memberId,
                                      gymId: sub.gymId,
                                      displayName: sub.memberName,
                                      status: 'active' as MembershipStatus,
                                    };
                                    handleQuickRenewForMember(mem, sub);
                                  }}
                                >
                                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                  {locale === 'ar' ? 'تجديد' : 'Renew'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={!canAct || busyId !== null}
                                  onClick={() => openEditSub(sub)}
                                >
                                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                  {locale === 'ar' ? 'تعديل' : 'Edit'}
                                </Button>
                                {canPause ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={!canAct || busyId !== null}
                                    onClick={() => void handlePauseSub(sub)}
                                  >
                                    <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    {locale === 'ar' ? 'إيقاف مؤقت' : 'Pause'}
                                  </Button>
                                ) : null}
                                {isPaused ? (
                                  <Button
                                    size="sm"
                                    disabled={!canAct || busyId !== null}
                                    onClick={() => void handleResumeSub(sub)}
                                  >
                                    <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    {locale === 'ar' ? 'استئناف' : 'Resume'}
                                  </Button>
                                ) : null}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setHistoryMemberId(sub.memberId)}
                                >
                                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                                  {locale === 'ar' ? 'السجل' : 'History'}
                                </Button>
                                {canPause ? (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={!canAct || busyId !== null}
                                    onClick={() => void handleCancelSub(sub)}
                                  >
                                    {t.ownerDashboard.cancelSubButton}
                                  </Button>
                                ) : null}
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
            </div>
          </div>
        )
      ) : null}

      {!loading && activeTab === 'payments' ? (
        !gym ? (
          requireGymBlock
        ) : (
          <div className="space-y-6">
            {/* Two strictly separated financial systems switcher */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="tablist" aria-label={locale === 'ar' ? 'أقسام المدفوعات' : 'Payment sections'}>
              <button
                type="button"
                role="tab"
                aria-selected={activePaymentSection === 'platform'}
                onClick={() => setActivePaymentSection('platform')}
                className={[
                  'flex items-start gap-3 rounded-xl border p-4 text-start transition-colors cursor-pointer',
                  activePaymentSection === 'platform'
                    ? 'border-[#064E3B] bg-[#064E3B]/[0.06] dark:border-emerald-500 dark:bg-emerald-500/10'
                    : 'border-[#E3E6E8] bg-white hover:bg-[#F8F9FA] dark:border-[#232F29] dark:bg-[#121916] dark:hover:bg-[#18211D]',
                ].join(' ')}
              >
                <div
                  className={[
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                    activePaymentSection === 'platform'
                      ? 'bg-[#064E3B] text-white dark:bg-emerald-600'
                      : 'bg-[#EFF1F2] text-[#3F4A46] dark:bg-[#18211D] dark:text-[#C7D0CC]',
                  ].join(' ')}
                >
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                      {getOwnerPaymentSectionTitle('platform', locale)}
                    </span>
                    {platformPayments.some((p) => p.status === 'pending') ? (
                      <span className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">
                        {locale === 'ar' ? 'قيد المراجعة' : 'Review'}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                    {locale === 'ar'
                      ? 'اشتراك الصالة في المنصة ووسائل الدفع المعتمدة من إدارة VIGORA فقط.'
                      : 'Gym SaaS subscription & official VIGORA platform payment methods only.'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activePaymentSection === 'members'}
                onClick={() => setActivePaymentSection('members')}
                className={[
                  'flex items-start gap-3 rounded-xl border p-4 text-start transition-colors cursor-pointer',
                  activePaymentSection === 'members'
                    ? 'border-[#064E3B] bg-[#064E3B]/[0.06] dark:border-emerald-500 dark:bg-emerald-500/10'
                    : 'border-[#E3E6E8] bg-white hover:bg-[#F8F9FA] dark:border-[#232F29] dark:bg-[#121916] dark:hover:bg-[#18211D]',
                ].join(' ')}
              >
                <div
                  className={[
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                    activePaymentSection === 'members'
                      ? 'bg-[#064E3B] text-white dark:bg-emerald-600'
                      : 'bg-[#EFF1F2] text-[#3F4A46] dark:bg-[#18211D] dark:text-[#C7D0CC]',
                  ].join(' ')}
                >
                  <WalletCards className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                      {getOwnerPaymentSectionTitle('members', locale)}
                    </span>
                    {stats.pendingPayments > 0 ? (
                      <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                        {stats.pendingPayments}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                    {locale === 'ar'
                      ? 'تسجيل الدفع النقدي المباشر وأرشيف المدفوعات التاريخي ومصاريف الصالة.'
                      : 'Direct cash ledger, read-only historical payments archive, and gym expenses.'}
                  </p>
                </div>
              </button>
            </div>

            {activePaymentSection === 'platform' ? (
              <div ref={platformSubSectionRef} id="platform-subscription-section" className="scroll-mt-20">
                <OwnerPlatformSubscriptionPanel
                  platformSub={platformSub}
                  platformSubLoadError={platformSubLoadError}
                  platformPayments={platformPayments}
                  paymentMethods={paymentMethods}
                  visiblePaymentMethods={visiblePaymentMethods}
                  todayKey={todayKey}
                  canAct={canAct}
                  busyId={busyId}
                  ppCycle={ppCycle}
                  onSelectCycle={setPpCycle}
                  ppMethod={ppMethod}
                  onSelectMethod={setPpMethod}
                  ppReference={ppReference}
                  onChangeReference={setPpReference}
                  ppReceiptImageDataUrl={ppReceiptImageDataUrl}
                  onChangeReceiptImageDataUrl={setPpReceiptImageDataUrl}
                  onSubmitPayment={(e) => void handleSubmitPlatformPayment(e)}
                  resolveMethodLabel={resolvePaymentMethodLabel}
                  onOpenReceiptLightbox={setReceiptLightbox}
                  statusTextRenderer={(status) => <StatusText status={status} />}
                />
              </div>
            ) : (
              <div className="space-y-6">
                <Surface className="space-y-2 border-emerald-300/70 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-950/20">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h2 className="text-sm font-bold text-[#064E3B] dark:text-emerald-300">
                        {locale === 'ar'
                          ? 'إدارة اشتراكات الأعضاء أصبحت مباشرة من صاحب الصالة'
                          : 'Member subscriptions are now managed directly by the gym owner'}
                      </h2>
                      <p className="text-xs leading-relaxed text-[#2D473F] dark:text-[#B9CFC6]">
                        {locale === 'ar'
                          ? 'تمت إزالة واجهات الدفع الإلكتروني وإعدادات QR وكي كارد الخاصة باشتراكات الأعضاء. جميع السجلات والمدفوعات السابقة محفوظة أدناه للقراءة والأرشفة دون فقدان أي بيانات، بينما يظل اشتراكك في منصة VIGORA مستقلاً ويعمل كما هو في القسم المجاور.'
                          : 'Member electronic payment UIs and QR / Qi Card settings have been removed. All historical payment records remain safely archived below, while your VIGORA platform subscription operates independently in the adjacent tab.'}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDashboardTab('subscriptions')}
                    >
                      <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{locale === 'ar' ? 'فتح الاشتراكات' : 'Open Subscriptions'}</span>
                    </Button>
                  </div>
                </Surface>

            <Surface className="space-y-4">
              <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.ownerDashboard.addPaymentTitle}
              </h2>
              {members.length === 0 ? (
                <EmptyState title={t.ownerDashboard.membersEmpty} />
              ) : (
                <form
                  onSubmit={(e) => void handleRecordPayment(e)}
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                >
                  <Field id="pay-mem" label={t.ownerDashboard.selectMemberLabel}>
                    <select
                      id="pay-mem"
                      value={payMemberId}
                      onChange={(e) => setPayMemberId(e.target.value)}
                      className={selectClassName}
                    >
                      {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.displayName}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="pay-plan" label={t.ownerDashboard.planNameLabel}>
                    <input
                      id="pay-plan"
                      value={payPlanName}
                      onChange={(e) => setPayPlanName(e.target.value)}
                      placeholder={t.ownerDashboard.planNamePlaceholder}
                      className={inputClassName}
                    />
                  </Field>
                  <Field id="pay-cycle" label={t.ownerDashboard.cycleLabel}>
                    <select
                      id="pay-cycle"
                      value={payCycle}
                      onChange={(e) => setPayCycle(e.target.value as SubscriptionCycle)}
                      className={selectClassName}
                    >
                      <option value="monthly">{t.common.cycles.monthly}</option>
                      <option value="quarterly">{t.common.cycles.quarterly}</option>
                      <option value="yearly">{t.common.cycles.yearly}</option>
                    </select>
                  </Field>
                  <Field id="pay-amount" label={t.ownerDashboard.amountLabel}>
                    <input
                      id="pay-amount"
                      type="number"
                      min="1"
                      dir="ltr"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className={`${inputClassName} font-mono-tabular text-start`}
                    />
                  </Field>
                  <Field id="pay-currency" label={t.ownerDashboard.currencyLabel}>
                    <select
                      id="pay-currency"
                      value={payCurrency}
                      onChange={(e) => setPayCurrency(e.target.value as 'IQD' | 'USD')}
                      className={selectClassName}
                    >
                      <option value="IQD">{t.settings.currencyIqd}</option>
                      <option value="USD">{t.settings.currencyUsd}</option>
                    </select>
                  </Field>
                  <Field id="pay-method" label={t.ownerDashboard.paymentMethodLabel}>
                    <select
                      id="pay-method"
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className={selectClassName}
                    >
                      {recordPaymentOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="pay-sub" label={locale === 'ar' ? 'ربط باشتراك العضو (اختياري)' : 'Link subscription (optional)'}>
                    <select
                      id="pay-sub"
                      value={paySubscriptionId}
                      onChange={(e) => {
                        const sid = e.target.value;
                        setPaySubscriptionId(sid);
                        const found = memberSubsForPayment.find((s) => s.id === sid);
                        if (found) {
                          setPayPlanName(found.planName);
                          setPayCycle(found.cycle);
                          setPayAmount(String(found.amount));
                          setPayCurrency(found.currency);
                        }
                      }}
                      className={selectClassName}
                    >
                      <option value="">{locale === 'ar' ? 'بدون ربط مباشر' : 'None'}</option>
                      {memberSubsForPayment.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.planName} ({s.endDate})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="sm:col-span-2">
                    <Field id="pay-ref" label={t.ownerDashboard.referenceLabel}>
                      <input
                        id="pay-ref"
                        value={payReference}
                        onChange={(e) => setPayReference(e.target.value)}
                        placeholder={t.ownerDashboard.referencePlaceholder}
                        className={inputClassName}
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Button type="submit" disabled={!canAct || busyId !== null}>
                      {busyId === 'pay:add' ? t.common.saving : t.ownerDashboard.recordPaymentButton}
                    </Button>
                  </div>
                </form>
              )}
              <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                {locale === 'ar'
                  ? 'ملاحظة: هذه الصفحة مخصصة لمدفوعات ومصاريف أعضاء الصالة فقط، ومنفصلة تماماً عن اشتراك الصالة في منصة VIGORA.'
                  : 'Note: This section tracks gym member payments and gym expenses only, strictly separate from your VIGORA platform subscription.'}
              </p>
            </Surface>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <KpiCard
                label={locale === 'ar' ? 'إيرادات الشهر (IQD)' : 'Month Revenue (IQD)'}
                value={formatCurrencyAmount(financialReport.month.revenueIQD, 'IQD', locale)}
                hint={
                  financialReport.month.revenueUSD > 0
                    ? `+ ${formatCurrencyAmount(financialReport.month.revenueUSD, 'USD', locale)}`
                    : undefined
                }
              />
              <KpiCard
                label={locale === 'ar' ? 'مصاريف الشهر (IQD)' : 'Month Expenses (IQD)'}
                value={formatCurrencyAmount(financialReport.month.expensesIQD, 'IQD', locale)}
                hint={
                  financialReport.month.expensesUSD > 0
                    ? `+ ${formatCurrencyAmount(financialReport.month.expensesUSD, 'USD', locale)}`
                    : undefined
                }
              />
              <KpiCard
                label={locale === 'ar' ? 'صافي الشهر (IQD)' : 'Month Net (IQD)'}
                value={formatCurrencyAmount(financialReport.month.netIQD, 'IQD', locale)}
                hint={
                  financialReport.month.netUSD !== 0
                    ? `+ ${formatCurrencyAmount(financialReport.month.netUSD, 'USD', locale)}`
                    : undefined
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <KpiCard
                label={locale === 'ar' ? 'إيرادات الدفع النقدي (الشهر)' : 'Monthly Cash Revenue'}
                value={formatCurrencyAmount(financialReport.month.cashRevenueIQD, 'IQD', locale)}
                hint={
                  locale === 'ar'
                    ? `اليوم: ${formatCurrencyAmount(financialReport.today.cashRevenueIQD, 'IQD', locale)}${financialReport.month.cashRevenueUSD > 0 ? ` · ${formatCurrencyAmount(financialReport.month.cashRevenueUSD, 'USD', locale)}` : ''}`
                    : `Today: ${formatCurrencyAmount(financialReport.today.cashRevenueIQD, 'IQD', locale)}${financialReport.month.cashRevenueUSD > 0 ? ` · ${formatCurrencyAmount(financialReport.month.cashRevenueUSD, 'USD', locale)}` : ''}`
                }
                tone="accent"
              />
              <KpiCard
                label={locale === 'ar' ? 'إيرادات التحويل الإلكتروني (الشهر)' : 'Monthly Electronic Revenue'}
                value={formatCurrencyAmount(financialReport.month.electronicRevenueIQD, 'IQD', locale)}
                hint={
                  locale === 'ar'
                    ? `اليوم: ${formatCurrencyAmount(financialReport.today.electronicRevenueIQD, 'IQD', locale)}${financialReport.month.electronicRevenueUSD > 0 ? ` · ${formatCurrencyAmount(financialReport.month.electronicRevenueUSD, 'USD', locale)}` : ''}`
                    : `Today: ${formatCurrencyAmount(financialReport.today.electronicRevenueIQD, 'IQD', locale)}${financialReport.month.electronicRevenueUSD > 0 ? ` · ${formatCurrencyAmount(financialReport.month.electronicRevenueUSD, 'USD', locale)}` : ''}`
                }
              />
            </div>

            <div ref={paymentsListRef} className="scroll-mt-20 space-y-4">
            {paymentFilter === 'approved' ? (
              <Surface className="space-y-3 border-[#064E3B]/25 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-950/20">
                <h3 className="text-sm font-bold text-[#064E3B] dark:text-emerald-300">
                  {t.ownerDashboard.revenueSummaryHeading}
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-[#E3E6E8] bg-white p-3 dark:border-[#232F29] dark:bg-[#121916]">
                    <p className="text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.revenueTotalApprovedLabel}
                    </p>
                    <p className="mt-1 font-mono-tabular text-base font-bold text-[#064E3B] dark:text-emerald-400" dir="ltr">
                      {revenueDisplay}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E3E6E8] bg-white p-3 dark:border-[#232F29] dark:bg-[#121916]">
                    <p className="text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.revenueCurrentMonthLabel}
                    </p>
                    <p className="mt-1 font-mono-tabular text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]" dir="ltr">
                      {revenueBreakdown.currentMonthIqd > 0 && revenueBreakdown.currentMonthUsd > 0
                        ? `${formatCurrencyAmount(revenueBreakdown.currentMonthIqd, 'IQD', locale)} + ${formatCurrencyAmount(revenueBreakdown.currentMonthUsd, 'USD', locale)}`
                        : revenueBreakdown.currentMonthUsd > 0
                          ? formatCurrencyAmount(revenueBreakdown.currentMonthUsd, 'USD', locale)
                          : formatCurrencyAmount(revenueBreakdown.currentMonthIqd, 'IQD', locale)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E3E6E8] bg-white p-3 dark:border-[#232F29] dark:bg-[#121916]">
                    <p className="text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.revenuePaymentsCountLabel}
                    </p>
                    <p className="mt-1 font-mono-tabular text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                      {revenueBreakdown.approvedCount}
                    </p>
                  </div>
                </div>
              </Surface>
            ) : null}

            <Surface padded={false} className="overflow-hidden">
              <div className="space-y-3 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {t.ownerDashboard.paymentsHeading}
                  </h2>
                  <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {t.ownerDashboard.paymentsSubheading}
                  </p>
                </div>
                <FilterPills<OwnerPaymentQueueFilter>
                  ariaLabel={t.ownerDashboard.paymentsHeading}
                  activeId={paymentFilter}
                  onChange={setPaymentFilter}
                  options={[
                    { id: 'all', label: t.ownerDashboard.filterAll, count: payments.length },
                    { id: 'pending', label: locale === 'ar' ? 'الطلبات الجديدة' : 'Pending', count: stats.pendingPayments },
                    { id: 'electronic', label: locale === 'ar' ? 'التحويل الإلكتروني' : 'Electronic', count: electronicPaymentsCount },
                    { id: 'cash', label: locale === 'ar' ? 'الدفع النقدي' : 'Cash', count: cashPaymentsCount },
                    { id: 'approved', label: locale === 'ar' ? 'مدفوع' : 'Paid', count: approvedPaymentsCount },
                    { id: 'rejected', label: t.ownerDashboard.filterRejected, count: rejectedPaymentsCount },
                  ]}
                />
              </div>
              {payments.length === 0 ? (
                <div className="p-5">
                  <EmptyState title={t.ownerDashboard.paymentsEmpty} />
                </div>
              ) : filteredPayments.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    title={t.ownerDashboard.filterEmptyTitle}
                    action={
                      <Button size="sm" variant="outline" onClick={() => setPaymentFilter('all')}>
                        {t.ownerDashboard.filterShowAllButton}
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[880px] text-start text-sm">
                    <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                      <tr>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colMemberName}</th>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colPlan}</th>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colAmount}</th>
                        <th className="px-4 py-3 text-start">{t.adminDashboard.colMethod}</th>
                        <th className="px-4 py-3 text-start">{t.paymentsSystem.colReceipt}</th>
                        <th className="px-4 py-3 text-start">{t.paymentsSystem.colDate}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colStatus}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                      {filteredPayments.map((p) => {
                        const receiptSrc = getPaymentReceiptSrc(p);
                        const needsVerification =
                          p.status === 'pending' && requiresReceiptVerificationBeforeApproval(p);
                        const isReceiptChecked = Boolean(verifiedReceiptIds[p.id]);
                        return (
                        <tr key={p.id}>
                          <td className="px-4 py-3.5 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                            {p.memberName}
                          </td>
                          <td className="px-4 py-3.5">
                            <p>{p.planName}</p>
                            <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                              {t.common.cycles[p.cycle]}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-mono-tabular whitespace-nowrap" dir="ltr">
                            {formatCurrencyAmount(p.amount, p.currency, locale)}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="text-xs font-medium">
                              {resolvePaymentMethodLabel(p.method, p.methodLabel)}
                            </p>
                            <p className="text-[10px] text-[#596460] dark:text-[#9CA8A3]">
                              {formatPaymentChannelLabel(p.method, locale)}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-col items-start gap-1.5">
                              {isCashPaymentMethod(p.method) && !p.reference ? (
                                <span className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                                  {locale === 'ar' ? 'داخل الصالة' : 'At gym'}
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
                                      title: `${p.memberName} — ${p.planName}`,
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
                          <td className="px-4 py-3.5 text-xs text-[#596460] dark:text-[#9CA8A3] whitespace-nowrap">
                            {formatTimestampForDisplay(p.createdAt, locale)}
                          </td>
                          <td className="px-4 py-3.5 space-y-1">
                            {p.status === 'pending' && isCashPaymentMethod(p.method) ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                                <Banknote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{getGymPaymentStatusLabel(p.status, p.method, locale)}</span>
                              </span>
                            ) : p.status === 'approved' ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                <span>{getGymPaymentStatusLabel(p.status, p.method, locale)}</span>
                              </span>
                            ) : (
                              <StatusText status={p.status} />
                            )}
                            {p.rejectionReason ? (
                              <p className="max-w-[180px] text-[11px] text-red-700 dark:text-red-400">
                                {p.rejectionReason}
                              </p>
                            ) : null}
                            {p.reviewedByName ? (
                              <p className="text-[10px] text-[#596460] dark:text-[#9CA8A3]">
                                {locale === 'ar' ? 'بواسطة:' : 'By:'} {p.reviewedByName}
                              </p>
                            ) : null}
                            {p.reviewedAt ? (
                              <p className="text-[10px] text-[#596460] dark:text-[#9CA8A3]">
                                {t.paymentsSystem.colReviewedAt}:{' '}
                                {formatTimestampForDisplay(p.reviewedAt, locale)}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="space-y-2">
                              {p.status === 'pending' ? (
                                <>
                                  {needsVerification ? (
                                    <label className="flex items-start gap-2 text-[11px] font-medium text-[#3F4A46] cursor-pointer max-w-[220px] dark:text-[#C7D0CC]">
                                      <input
                                        type="checkbox"
                                        checked={isReceiptChecked}
                                        onChange={(e) =>
                                          setVerifiedReceiptIds((prev) => ({
                                            ...prev,
                                            [p.id]: e.target.checked,
                                          }))
                                        }
                                        className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-[#CBD2D6] accent-[#064E3B]"
                                      />
                                      <span>
                                        {locale === 'ar'
                                          ? 'تم فحص إيصال التحويل والتحقق من وصول المبلغ'
                                          : 'Receipt inspected & transfer verified'}
                                      </span>
                                    </label>
                                  ) : null}
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Button
                                      size="sm"
                                      disabled={
                                        !canAct ||
                                        busyId !== null ||
                                        (needsVerification && !isReceiptChecked)
                                      }
                                      onClick={() => void handleReviewPayment(p, 'approved')}
                                    >
                                      {isCashPaymentMethod(p.method)
                                        ? locale === 'ar'
                                          ? 'تأكيد استلام المبلغ'
                                          : 'Confirm cash'
                                        : t.ownerDashboard.approvePaymentButton}
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={!canAct || busyId !== null}
                                      onClick={() => setRejectTarget(p)}
                                    >
                                      {t.ownerDashboard.rejectPaymentButton}
                                    </Button>
                                  </div>
                                </>
                              ) : null}
                              {p.memberId && !p.memberId.startsWith('mem_') ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setChatMemberUid(p.memberId);
                                    setDashboardTab('messages');
                                  }}
                                >
                                  <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>{locale === 'ar' ? 'مراسلة' : 'Message'}</span>
                                </Button>
                              ) : null}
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
            </div>

            <Surface className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {locale === 'ar' ? 'المصاريف التشغيلية للصالة' : 'Gym Operational Expenses'}
                </h2>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {locale === 'ar'
                    ? 'سجّل الإيجار، الكهرباء، الرواتب، الصيانة، أو أي مصروف لحساب صافي الربح بدقة.'
                    : 'Track rent, utilities, salaries, maintenance, and other costs for accurate net profit.'}
                </p>
              </div>
              <form
                onSubmit={(e) => void handleAddExpense(e)}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                <Field id="exp-title" label={locale === 'ar' ? 'وصف المصروف' : 'Expense title'}>
                  <input
                    id="exp-title"
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    placeholder={locale === 'ar' ? 'مثال: وقود المولدة' : 'e.g. Generator fuel'}
                    className={inputClassName}
                  />
                </Field>
                <Field id="exp-cat" label={locale === 'ar' ? 'التصنيف' : 'Category'}>
                  <select
                    id="exp-cat"
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as GymExpenseCategory)}
                    className={selectClassName}
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {locale === 'ar' ? EXPENSE_CATEGORY_LABELS[cat].ar : EXPENSE_CATEGORY_LABELS[cat].en}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="exp-amount" label={t.ownerDashboard.amountLabel}>
                  <input
                    id="exp-amount"
                    type="number"
                    min="1"
                    dir="ltr"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className={`${inputClassName} font-mono-tabular text-start`}
                  />
                </Field>
                <Field id="exp-currency" label={t.ownerDashboard.currencyLabel}>
                  <select
                    id="exp-currency"
                    value={expCurrency}
                    onChange={(e) => setExpCurrency(e.target.value as 'IQD' | 'USD')}
                    className={selectClassName}
                  >
                    <option value="IQD">{t.settings.currencyIqd}</option>
                    <option value="USD">{t.settings.currencyUsd}</option>
                  </select>
                </Field>
                <Field id="exp-date" label={locale === 'ar' ? 'التاريخ' : 'Date'}>
                  <input
                    id="exp-date"
                    type="date"
                    dir="ltr"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className={`${inputClassName} font-mono-tabular text-start`}
                  />
                </Field>
                <Field id="exp-note" label={locale === 'ar' ? 'ملاحظة (اختياري)' : 'Note (optional)'}>
                  <input
                    id="exp-note"
                    value={expNote}
                    onChange={(e) => setExpNote(e.target.value)}
                    className={inputClassName}
                  />
                </Field>
                <div className="sm:col-span-2 lg:col-span-3">
                  <Button type="submit" disabled={!canAct || busyId !== null}>
                    {busyId === 'exp:add'
                      ? t.common.saving
                      : locale === 'ar'
                        ? 'إضافة مصروف'
                        : 'Add Expense'}
                  </Button>
                </div>
              </form>

              {expenses.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {locale === 'ar' ? 'لا توجد مصاريف مسجلة بعد.' : 'No expenses recorded yet.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-start text-sm">
                    <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                      <tr>
                        <th className="px-4 py-2.5 text-start">{locale === 'ar' ? 'الوصف' : 'Title'}</th>
                        <th className="px-4 py-2.5 text-start">{locale === 'ar' ? 'التصنيف' : 'Category'}</th>
                        <th className="px-4 py-2.5 text-start">{t.adminDashboard.colAmount}</th>
                        <th className="px-4 py-2.5 text-start">{locale === 'ar' ? 'التاريخ' : 'Date'}</th>
                        <th className="px-4 py-2.5 text-start">{t.ownerDashboard.colActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                      {expenses.map((exp) => (
                        <tr key={exp.id}>
                          <td className="px-4 py-3 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                            {exp.title}
                            {exp.note ? (
                              <p className="text-[11px] font-normal text-[#596460] dark:text-[#9CA8A3]">
                                {exp.note}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {locale === 'ar'
                              ? EXPENSE_CATEGORY_LABELS[exp.category].ar
                              : EXPENSE_CATEGORY_LABELS[exp.category].en}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular whitespace-nowrap text-amber-700 dark:text-amber-400" dir="ltr">
                            {formatCurrencyAmount(exp.amount, exp.currency, locale)}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-xs" dir="ltr">
                            {exp.dateKey}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              aria-label={t.common.delete}
                              disabled={!canAct || busyId !== null}
                              onClick={() => void handleDeleteExpense(exp.id)}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#596460] hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:text-[#9CA8A3] dark:hover:bg-red-950/30 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Surface>
              </div>
            )}
          </div>
        )
      ) : null}

      {!loading && activeTab === 'attendance' ? (
        !gym ? (
          requireGymBlock
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <KpiCard
                label={locale === 'ar' ? 'حضور اليوم' : 'Today check-ins'}
                value={attendanceStats.todayCount}
              />
              <KpiCard
                label={locale === 'ar' ? 'داخل الصالة الآن' : 'Currently checked in'}
                value={attendanceStats.openCheckInsToday}
              />
              <KpiCard
                label={locale === 'ar' ? 'حضور الشهر' : 'Month check-ins'}
                value={attendanceStats.monthCount}
              />
              <KpiCard
                label={locale === 'ar' ? 'أعضاء فريدون (الشهر)' : 'Unique members (mo)'}
                value={attendanceStats.uniqueMonthCount}
              />
            </div>

            <Surface className="space-y-4">
              <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.ownerDashboard.checkInTitle}
              </h2>
              {members.length === 0 ? (
                <EmptyState title={t.ownerDashboard.membersEmpty} />
              ) : (
                <form
                  onSubmit={(e) => void handleRecordAttendance(e)}
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
                >
                  <Field id="att-mem" label={t.ownerDashboard.selectMemberLabel}>
                    <select
                      id="att-mem"
                      value={attMemberId}
                      onChange={(e) => setAttMemberId(e.target.value)}
                      className={selectClassName}
                    >
                      {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.displayName}
                          {m.status !== 'active'
                            ? ` (${m.status === 'suspended' ? (locale === 'ar' ? 'موقوف' : 'suspended') : locale === 'ar' ? 'معلق' : 'pending'})`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="att-date" label={t.ownerDashboard.checkInDateLabel}>
                    <input
                      id="att-date"
                      type="date"
                      dir="ltr"
                      value={attDate}
                      onChange={(e) => setAttDate(e.target.value)}
                      className={`${inputClassName} font-mono-tabular text-start`}
                    />
                  </Field>
                  <Field id="att-time" label={t.ownerDashboard.checkInTimeLabel}>
                    <input
                      id="att-time"
                      type="time"
                      dir="ltr"
                      value={attTime}
                      onChange={(e) => setAttTime(e.target.value)}
                      className={`${inputClassName} font-mono-tabular text-start`}
                    />
                  </Field>
                  <Field id="att-note" label={locale === 'ar' ? 'ملاحظة / سبب التجاوز' : 'Note / override reason'}>
                    <input
                      id="att-note"
                      value={attNote}
                      onChange={(e) => setAttNote(e.target.value)}
                      placeholder={locale === 'ar' ? 'اختياري' : 'Optional'}
                      className={inputClassName}
                    />
                  </Field>
                  <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#596460] dark:text-[#9CA8A3]">
                      <input
                        type="checkbox"
                        checked={attOverrideDuplicate}
                        onChange={(e) => setAttOverrideDuplicate(e.target.checked)}
                        className="h-4 w-4 rounded border-[#CBD2D6] accent-[#064E3B]"
                      />
                      <span>
                        {locale === 'ar'
                          ? 'السماح بتسجيل دخول مكرر في نفس اليوم (مع ذكر السبب)'
                          : 'Allow duplicate same-day check-in (with reason note)'}
                      </span>
                    </label>
                    <Button type="submit" disabled={!canAct || busyId !== null}>
                      {busyId === 'att:add' ? t.common.saving : t.ownerDashboard.checkInButton}
                    </Button>
                  </div>
                </form>
              )}
            </Surface>

            <div ref={attendanceListRef} className="scroll-mt-20">
            <Surface padded={false} className="overflow-hidden">
              <div className="space-y-3 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                      {t.ownerDashboard.attendanceHeading}
                    </h2>
                    <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {t.ownerDashboard.attendanceSubheading}
                    </p>
                  </div>
                  <div className="relative w-full sm:w-60">
                    <Search
                      className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-[#596460] dark:text-[#9CA8A3]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={attSearch}
                      onChange={(e) => setAttSearch(e.target.value)}
                      placeholder={locale === 'ar' ? 'بحث باسم العضو...' : 'Search member...'}
                      className={`${inputClassName} ps-9`}
                    />
                  </div>
                </div>
                <FilterPills<AttendanceFilter>
                  ariaLabel={t.ownerDashboard.attendanceHeading}
                  activeId={attendanceFilter}
                  onChange={setAttendanceFilter}
                  options={[
                    { id: 'all', label: t.ownerDashboard.filterAll, count: attendance.length },
                    { id: 'today', label: t.ownerDashboard.filterToday, count: stats.todayAttendance },
                  ]}
                />
              </div>
              {attendance.length === 0 ? (
                <div className="p-5">
                  <EmptyState title={t.ownerDashboard.attendanceEmpty} />
                </div>
              ) : filteredAttendance.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    title={t.ownerDashboard.filterEmptyTitle}
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setAttendanceFilter('all');
                          setAttSearch('');
                        }}
                      >
                        {t.ownerDashboard.filterShowAllButton}
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-start text-sm">
                    <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                      <tr>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colMemberName}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.checkInDateLabel}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.checkInTimeLabel}</th>
                        <th className="px-4 py-3 text-start">
                          {locale === 'ar' ? 'الانصراف' : 'Check-out'}
                        </th>
                        <th className="px-4 py-3 text-start">
                          {locale === 'ar' ? 'ملاحظة' : 'Note'}
                        </th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                      {filteredAttendance.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-4 py-3 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                            {entry.memberName}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-xs" dir="ltr">
                            {entry.dateKey}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-xs" dir="ltr">
                            {entry.checkInTime}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-xs" dir="ltr">
                            {entry.checkOutTime || '—'}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#596460] dark:text-[#9CA8A3]">
                            {entry.note || '—'}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              {!entry.checkOutTime ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={!canAct || busyId !== null}
                                  onClick={() => void handleCheckOutAttendance(entry)}
                                >
                                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                                  {locale === 'ar' ? 'انصراف' : 'Check out'}
                                </Button>
                              ) : null}
                              <button
                                type="button"
                                aria-label={t.common.delete}
                                disabled={!canAct || busyId !== null}
                                onClick={() => void handleDeleteAttendance(entry.id)}
                                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#596460] hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:text-[#9CA8A3] dark:hover:bg-red-950/30 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Surface>
            </div>
          </div>
        )
      ) : null}

      {!loading && activeTab === 'classes' ? (
        !gym ? (
          requireGymBlock
        ) : (
          <div className="space-y-6">
            <Surface className="space-y-4">
              <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {t.ownerDashboard.addClassTitle}
              </h2>
              <form
                onSubmit={(e) => void handleAddClass(e)}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                <Field id="cls-title" label={t.ownerDashboard.classTitleLabel}>
                  <input
                    id="cls-title"
                    value={clsTitle}
                    onChange={(e) => setClsTitle(e.target.value)}
                    placeholder={t.ownerDashboard.classTitlePlaceholder}
                    className={inputClassName}
                  />
                </Field>
                <Field id="cls-coach" label={t.ownerDashboard.coachNameLabel}>
                  <input
                    id="cls-coach"
                    value={clsCoach}
                    onChange={(e) => setClsCoach(e.target.value)}
                    placeholder={t.ownerDashboard.coachNamePlaceholder}
                    className={inputClassName}
                  />
                </Field>
                <Field id="cls-day" label={t.ownerDashboard.dayLabel}>
                  <select
                    id="cls-day"
                    value={clsDay}
                    onChange={(e) => setClsDay(e.target.value as ClassDayOfWeek)}
                    className={selectClassName}
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {t.common.daysOfWeek[d]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="cls-start" label={t.ownerDashboard.timeLabel}>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      id="cls-start"
                      type="time"
                      dir="ltr"
                      value={clsStart}
                      onChange={(e) => setClsStart(e.target.value)}
                      className={`${inputClassName} font-mono-tabular text-start`}
                    />
                    <input
                      id="cls-end"
                      type="time"
                      dir="ltr"
                      value={clsEnd}
                      onChange={(e) => setClsEnd(e.target.value)}
                      className={`${inputClassName} font-mono-tabular text-start`}
                    />
                  </div>
                </Field>
                <Field id="cls-cap" label={t.ownerDashboard.capacityLabel}>
                  <input
                    id="cls-cap"
                    type="number"
                    min="1"
                    max="500"
                    dir="ltr"
                    value={clsCapacity}
                    onChange={(e) => setClsCapacity(e.target.value)}
                    className={`${inputClassName} font-mono-tabular text-start`}
                  />
                </Field>
                <Field id="cls-date" label={locale === 'ar' ? 'تاريخ محدد (اختياري)' : 'Specific date (optional)'}>
                  <input
                    id="cls-date"
                    type="date"
                    dir="ltr"
                    value={clsSessionDate}
                    onChange={(e) => setClsSessionDate(e.target.value)}
                    className={`${inputClassName} font-mono-tabular text-start`}
                  />
                </Field>
                <div className="sm:col-span-2 lg:col-span-2">
                  <Field id="cls-note" label={locale === 'ar' ? 'ملاحظات الحصة (اختياري)' : 'Class note (optional)'}>
                    <input
                      id="cls-note"
                      value={clsNote}
                      onChange={(e) => setClsNote(e.target.value)}
                      className={inputClassName}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <Button type="submit" disabled={!canAct || busyId !== null}>
                    {busyId === 'cls:add' ? t.common.saving : t.ownerDashboard.addClassButton}
                  </Button>
                </div>
              </form>
            </Surface>

            <Surface padded={false} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {t.ownerDashboard.classesHeading}
                  </h2>
                  <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {t.ownerDashboard.classesSubheading}
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-[#E3E6E8] bg-[#F6F7F8] p-1 dark:border-[#232F29] dark:bg-[#0B100E]">
                  <button
                    type="button"
                    onClick={() => setClsViewMode('weekly')}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold ${
                      clsViewMode === 'weekly'
                        ? 'bg-white text-[#064E3B] shadow-xs dark:bg-[#16211D] dark:text-[#34D399]'
                        : 'text-[#596460] dark:text-[#9CA8A3]'
                    }`}
                  >
                    {locale === 'ar' ? 'الجدول الأسبوعي' : 'Weekly'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setClsViewMode('table')}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold ${
                      clsViewMode === 'table'
                        ? 'bg-white text-[#064E3B] shadow-xs dark:bg-[#16211D] dark:text-[#34D399]'
                        : 'text-[#596460] dark:text-[#9CA8A3]'
                    }`}
                  >
                    {locale === 'ar' ? 'جدول تفصيلي' : 'Table'}
                  </button>
                </div>
              </div>
              {classes.length === 0 ? (
                <div className="p-5">
                  <EmptyState title={t.ownerDashboard.classesEmpty} />
                </div>
              ) : clsViewMode === 'weekly' ? (
                <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 lg:grid-cols-3">
                  {groupClassesByDayOfWeek(classes)
                    .filter((b) => b.classes.length > 0)
                    .map((bucket) => (
                      <div
                        key={bucket.day}
                        className="space-y-2.5 rounded-xl border border-[#E3E6E8] bg-[#F6F7F8]/60 p-3.5 dark:border-[#232F29] dark:bg-[#0B100E]"
                      >
                        <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#064E3B] dark:text-[#34D399]">
                          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                          {t.common.daysOfWeek[bucket.day]}
                        </h3>
                        <div className="space-y-2">
                          {bucket.classes.map((cls) => (
                            <div
                              key={cls.id}
                              className="space-y-2 rounded-lg border border-[#E3E6E8] bg-white p-3 dark:border-[#232F29] dark:bg-[#111916]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                                    {cls.title}
                                  </p>
                                  <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                                    {cls.coach}
                                    {cls.sessionDate ? ` · ${cls.sessionDate}` : ''}
                                  </p>
                                </div>
                                <StatusText status={cls.active ? 'active' : 'suspended'} />
                              </div>
                              <div className="flex items-center justify-between text-xs font-mono-tabular" dir="ltr">
                                <span>
                                  {cls.startTime} – {cls.endTime}
                                </span>
                                <span className="font-semibold text-[#064E3B] dark:text-[#34D399]">
                                  {cls.enrolledCount ?? 0}/{cls.capacity}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  title={locale === 'ar' ? 'المسجلون' : 'Enrolled'}
                                  onClick={() => void openClassEnrollments(cls)}
                                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-[#E3E6E8] px-2 text-[11px] font-medium hover:bg-[#F6F7F8] dark:border-[#232F29] dark:hover:bg-[#1A2621]"
                                >
                                  <Users className="h-3 w-3" aria-hidden="true" />
                                  {cls.enrolledCount ?? 0}
                                </button>
                                <button
                                  type="button"
                                  title={locale === 'ar' ? 'تعديل' : 'Edit'}
                                  disabled={!canAct || busyId !== null}
                                  onClick={() => openEditClass(cls)}
                                  className="inline-flex h-7 cursor-pointer items-center justify-center rounded-md border border-[#E3E6E8] px-2 text-[#596460] hover:bg-[#F6F7F8] disabled:opacity-50 dark:border-[#232F29] dark:hover:bg-[#1A2621]"
                                >
                                  <Edit3 className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={!canAct || busyId !== null}
                                  onClick={() => void handleToggleClass(cls)}
                                  className="inline-flex h-7 cursor-pointer items-center rounded-md border border-[#E3E6E8] px-2 text-[11px] font-medium hover:bg-[#F6F7F8] disabled:opacity-50 dark:border-[#232F29] dark:hover:bg-[#1A2621]"
                                >
                                  {cls.active
                                    ? locale === 'ar'
                                      ? 'إلغاء'
                                      : 'Cancel'
                                    : locale === 'ar'
                                      ? 'تفعيل'
                                      : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  aria-label={t.common.delete}
                                  disabled={!canAct || busyId !== null}
                                  onClick={() => void handleDeleteClass(cls.id)}
                                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#596460] hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-start text-sm">
                    <thead className="border-b border-[#E3E6E8] bg-[#F6F7F8] text-xs font-semibold text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
                      <tr>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.classTitleLabel}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.coachNameLabel}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.dayLabel}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.timeLabel}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.capacityLabel}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colStatus}</th>
                        <th className="px-4 py-3 text-start">{t.ownerDashboard.colActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
                      {classes.map((cls) => (
                        <tr key={cls.id}>
                          <td className="px-4 py-3 font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                            {cls.title}
                            {cls.sessionDate ? (
                              <p className="font-mono-tabular text-[11px] font-normal text-[#596460]" dir="ltr">
                                {cls.sessionDate}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3">{cls.coach}</td>
                          <td className="px-4 py-3">{t.common.daysOfWeek[cls.dayOfWeek]}</td>
                          <td className="px-4 py-3 font-mono-tabular text-xs" dir="ltr">
                            {cls.startTime} – {cls.endTime}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular" dir="ltr">
                            <button
                              type="button"
                              onClick={() => void openClassEnrollments(cls)}
                              className="cursor-pointer font-semibold text-[#064E3B] hover:underline dark:text-[#34D399]"
                            >
                              {cls.enrolledCount ?? 0}/{cls.capacity}
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <StatusText status={cls.active ? 'active' : 'suspended'} />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label={locale === 'ar' ? 'تعديل' : 'Edit'}
                                disabled={!canAct || busyId !== null}
                                onClick={() => openEditClass(cls)}
                                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#596460] hover:bg-[#ECEFEF] disabled:opacity-50 dark:hover:bg-[#1A2621]"
                              >
                                <Edit3 className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!canAct || busyId !== null}
                                onClick={() => void handleToggleClass(cls)}
                              >
                                {t.ownerDashboard.toggleActiveButton}
                              </Button>
                              <button
                                type="button"
                                aria-label={t.common.delete}
                                disabled={!canAct || busyId !== null}
                                onClick={() => void handleDeleteClass(cls.id)}
                                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#596460] hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:text-[#9CA8A3] dark:hover:bg-red-950/30 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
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

      {!loading && activeTab === 'reports' ? (
        !gym ? (
          requireGymBlock
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <KpiCard
                label={locale === 'ar' ? 'إجمالي الأعضاء / النشطون' : 'Total / Active members'}
                value={`${stats.totalMembers} / ${stats.activeMembers}`}
              />
              <KpiCard
                label={locale === 'ar' ? 'اشتراكات نشطة / منتهية' : 'Active / Expired subs'}
                value={`${subBreakdown.active} / ${subBreakdown.expired}`}
                hint={
                  subBreakdown.expiringSoon > 0
                    ? locale === 'ar'
                      ? `${subBreakdown.expiringSoon} تنتهي خلال 7 أيام`
                      : `${subBreakdown.expiringSoon} expiring soon`
                    : undefined
                }
              />
              <KpiCard
                label={locale === 'ar' ? `إيرادات اليوم (${reportCurrency})` : `Today revenue (${reportCurrency})`}
                value={formatCurrencyAmount(
                  reportCurrency === 'USD' ? financialReport.today.revenueUSD : financialReport.today.revenueIQD,
                  reportCurrency,
                  locale
                )}
              />
              <KpiCard
                label={locale === 'ar' ? `صافي الشهر (${reportCurrency})` : `Month net (${reportCurrency})`}
                value={formatCurrencyAmount(
                  reportCurrency === 'USD' ? financialReport.month.netUSD : financialReport.month.netIQD,
                  reportCurrency,
                  locale
                )}
                hint={
                  locale === 'ar'
                    ? `المصاريف: ${formatCurrencyAmount(reportCurrency === 'USD' ? financialReport.month.expensesUSD : financialReport.month.expensesIQD, reportCurrency, locale)}`
                    : `Expenses: ${formatCurrencyAmount(reportCurrency === 'USD' ? financialReport.month.expensesUSD : financialReport.month.expensesIQD, reportCurrency, locale)}`
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label={locale === 'ar' ? `نقداً اليوم (${reportCurrency})` : `Cash today (${reportCurrency})`}
                value={formatCurrencyAmount(
                  reportCurrency === 'USD' ? financialReport.today.cashRevenueUSD : financialReport.today.cashRevenueIQD,
                  reportCurrency,
                  locale
                )}
                tone="accent"
              />
              <KpiCard
                label={locale === 'ar' ? `تحويلات اليوم (${reportCurrency})` : `Electronic today (${reportCurrency})`}
                value={formatCurrencyAmount(
                  reportCurrency === 'USD' ? financialReport.today.electronicRevenueUSD : financialReport.today.electronicRevenueIQD,
                  reportCurrency,
                  locale
                )}
              />
              <KpiCard
                label={locale === 'ar' ? `نقداً الشهر (${reportCurrency})` : `Cash this month (${reportCurrency})`}
                value={formatCurrencyAmount(
                  reportCurrency === 'USD' ? financialReport.month.cashRevenueUSD : financialReport.month.cashRevenueIQD,
                  reportCurrency,
                  locale
                )}
                tone="accent"
              />
              <KpiCard
                label={locale === 'ar' ? `تحويلات الشهر (${reportCurrency})` : `Electronic this month (${reportCurrency})`}
                value={formatCurrencyAmount(
                  reportCurrency === 'USD' ? financialReport.month.electronicRevenueUSD : financialReport.month.electronicRevenueIQD,
                  reportCurrency,
                  locale
                )}
              />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Surface className="space-y-4 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                      {locale === 'ar' ? 'الإيرادات مقابل المصاريف (آخر 6 أشهر)' : 'Revenue vs Expenses (6 months)'}
                    </h2>
                    <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {locale === 'ar'
                        ? 'يُحتسب فقط من الدفعات المعتمدة والمصاريف المسجلة فعلياً.'
                        : 'Calculated strictly from approved member payments and recorded expenses.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-[#E3E6E8] bg-[#F6F7F8] p-1 dark:border-[#232F29] dark:bg-[#0B100E]">
                    {(['IQD', 'USD'] as const).map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => setReportCurrency(cur)}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold ${
                          reportCurrency === cur
                            ? 'bg-white text-[#064E3B] shadow-xs dark:bg-[#16211D] dark:text-[#34D399]'
                            : 'text-[#596460] dark:text-[#9CA8A3]'
                        }`}
                      >
                        {cur}
                      </button>
                    ))}
                  </div>
                </div>
                <RevenueExpensesChart
                  series={financialReport.monthlySeries}
                  currency={reportCurrency}
                  locale={locale}
                />
              </Surface>

              <Surface className="space-y-4">
                <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {locale === 'ar' ? 'توزيع الاشتراكات' : 'Subscription breakdown'}
                </h2>
                <SubscriptionDistributionBar breakdown={subBreakdown} locale={locale} />
              </Surface>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Surface className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                    {locale === 'ar' ? 'حركة الحضور (آخر 7 أيام)' : 'Attendance trend (7 days)'}
                  </h2>
                  <span className="font-mono-tabular text-xs text-[#596460] dark:text-[#9CA8A3]">
                    {locale === 'ar'
                      ? `الشهر: ${attendanceStats.monthCount}`
                      : `Month: ${attendanceStats.monthCount}`}
                  </span>
                </div>
                <AttendanceTrendChart points={attendanceStats.last7Days} locale={locale} />
              </Surface>

              <Surface className="space-y-4">
                <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {locale === 'ar'
                    ? `توزيع مصاريف الشهر (${reportCurrency})`
                    : `Monthly expenses by category (${reportCurrency})`}
                </h2>
                <div className="space-y-2.5">
                  {EXPENSE_CATEGORIES.map((cat) => {
                    const val =
                      reportCurrency === 'USD'
                        ? financialReport.expenseByCategoryUSD[cat]
                        : financialReport.expenseByCategoryIQD[cat];
                    const monthExpTotal = Math.max(
                      1,
                      reportCurrency === 'USD'
                        ? financialReport.month.expensesUSD
                        : financialReport.month.expensesIQD
                    );
                    const pct = Math.round((val / monthExpTotal) * 100);
                    return (
                      <div key={cat} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span>
                            {locale === 'ar' ? EXPENSE_CATEGORY_LABELS[cat].ar : EXPENSE_CATEGORY_LABELS[cat].en}
                          </span>
                          <span className="font-mono-tabular font-semibold" dir="ltr">
                            {formatCurrencyAmount(val, reportCurrency, locale)}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECEFEF] dark:bg-[#1A2621]">
                          <div
                            className="h-full rounded-full bg-amber-500 transition-all dark:bg-amber-400"
                            style={{ width: `${val > 0 ? Math.max(pct, 3) : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Surface>
            </div>
          </div>
        )
      ) : null}

      <MemberProfileModal
        open={Boolean(profileMember)}
        member={profileMember}
        subscriptions={subscriptions}
        payments={payments}
        attendance={attendance}
        todayKey={todayKey}
        canAct={canAct}
        busy={busyId !== null}
        onClose={() => setProfileMember(null)}
        onEdit={(m) => openEditMember(m)}
        onUpdateStatus={(m, status) => void handleMemberStatus(m, status)}
        onRequestRemove={(m) => setRemoveMemberTarget(m)}
        onQuickRenew={(m, currentSub) => handleQuickRenewForMember(m, currentSub)}
      />

      {editSubTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditSubTarget(null)}
        >
          <form
            onSubmit={(e) => void handleSaveEditSub(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-[#E3E6E8] bg-white p-5 shadow-2xl dark:border-[#232F29] dark:bg-[#111916]"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {locale === 'ar' ? 'تعديل الاشتراك' : 'Edit Subscription'}
                </h3>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {editSubTarget.memberName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditSubTarget(null)}
                className="cursor-pointer rounded-lg p-1 text-[#596460] hover:bg-[#F6F7F8] dark:hover:bg-[#1A2621]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="edit-sub-plan" label={t.ownerDashboard.planNameLabel}>
                <input
                  id="edit-sub-plan"
                  value={editSubPlanName}
                  onChange={(e) => setEditSubPlanName(e.target.value)}
                  className={inputClassName}
                />
              </Field>
              <Field id="edit-sub-cycle" label={t.ownerDashboard.cycleLabel}>
                <select
                  id="edit-sub-cycle"
                  value={editSubCycle}
                  onChange={(e) => setEditSubCycle(e.target.value as SubscriptionCycle)}
                  className={selectClassName}
                >
                  <option value="monthly">{t.common.cycles.monthly}</option>
                  <option value="quarterly">{t.common.cycles.quarterly}</option>
                  <option value="yearly">{t.common.cycles.yearly}</option>
                </select>
              </Field>
              <Field id="edit-sub-amount" label={t.ownerDashboard.amountLabel}>
                <input
                  id="edit-sub-amount"
                  type="number"
                  min="1"
                  dir="ltr"
                  value={editSubAmount}
                  onChange={(e) => setEditSubAmount(e.target.value)}
                  className={`${inputClassName} font-mono-tabular text-start`}
                />
              </Field>
              <Field id="edit-sub-currency" label={t.ownerDashboard.currencyLabel}>
                <select
                  id="edit-sub-currency"
                  value={editSubCurrency}
                  onChange={(e) => setEditSubCurrency(e.target.value as 'IQD' | 'USD')}
                  className={selectClassName}
                >
                  <option value="IQD">{t.settings.currencyIqd}</option>
                  <option value="USD">{t.settings.currencyUsd}</option>
                </select>
              </Field>
              <Field id="edit-sub-start" label={t.ownerDashboard.startDateLabel}>
                <input
                  id="edit-sub-start"
                  type="date"
                  dir="ltr"
                  value={editSubStartDate}
                  onChange={(e) => setEditSubStartDate(e.target.value)}
                  className={`${inputClassName} font-mono-tabular text-start`}
                />
              </Field>
              <Field id="edit-sub-end" label={t.ownerDashboard.endDateLabel}>
                <input
                  id="edit-sub-end"
                  type="date"
                  dir="ltr"
                  value={editSubEndDate}
                  onChange={(e) => setEditSubEndDate(e.target.value)}
                  className={`${inputClassName} font-mono-tabular text-start`}
                />
              </Field>
            </div>
            <Field id="edit-sub-note" label={locale === 'ar' ? 'ملاحظة (اختياري)' : 'Note (optional)'}>
              <input
                id="edit-sub-note"
                value={editSubNote}
                onChange={(e) => setEditSubNote(e.target.value)}
                maxLength={300}
                className={inputClassName}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setEditSubTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={!canAct || busyId !== null}>
                {busyId === `subedit:${editSubTarget.id}`
                  ? t.common.saving
                  : locale === 'ar'
                    ? 'حفظ التعديلات'
                    : 'Save changes'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {historyMemberId ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setHistoryMemberId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto space-y-4 rounded-2xl border border-[#E3E6E8] bg-white p-5 shadow-2xl dark:border-[#232F29] dark:bg-[#111916]"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {locale === 'ar' ? 'سجل اشتراكات وتجديدات العضو' : 'Member Subscription History'}
                </h3>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {historyMember?.displayName ?? historyMemberSubs[0]?.memberName ?? historyMemberId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryMemberId(null)}
                className="cursor-pointer rounded-lg p-1 text-[#596460] hover:bg-[#F6F7F8] dark:hover:bg-[#1A2621]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {historyMemberSubs.length === 0 ? (
              <EmptyState title={t.ownerDashboard.subsEmpty} />
            ) : (
              <div className="space-y-2.5">
                {historyMemberSubs.map((item) => {
                  const itemState = resolveMemberSubscriptionState(item, todayKey);
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[#E3E6E8] bg-[#F8F9FA] p-3.5 text-xs dark:border-[#232F29] dark:bg-[#0B100E]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                          {item.planName} · {t.common.cycles[item.cycle]}
                          {item.previousSubscriptionId
                            ? locale === 'ar'
                              ? ' (تجديد)'
                              : ' (Renewal)'
                            : ''}
                        </p>
                        <StatusText status={itemState.status} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[#596460] dark:text-[#9CA8A3]">
                        <span className="font-mono-tabular" dir="ltr">
                          {item.startDate} → {item.endDate}
                        </span>
                        <span className="font-mono-tabular font-semibold text-[#0B120F] dark:text-[#F4F7F5]" dir="ltr">
                          {formatCurrencyAmount(item.amount, item.currency, locale)}
                        </span>
                      </div>
                      <p className="mt-1 font-medium text-[#3F4A46] dark:text-[#C7D0CC]">
                        {formatRemainingDaysLabel(itemState, locale)}
                      </p>
                      {item.note ? (
                        <p className="mt-1 text-[#596460] dark:text-[#9CA8A3]">{item.note}</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {editMemberTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditMemberTarget(null)}
        >
          <form
            onSubmit={(e) => void handleSaveEditMember(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#E3E6E8] bg-white p-5 shadow-2xl dark:border-[#232F29] dark:bg-[#111916]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {locale === 'ar' ? 'تعديل بيانات العضو' : 'Edit Member Details'}
              </h3>
              <button
                type="button"
                onClick={() => setEditMemberTarget(null)}
                className="cursor-pointer rounded-lg p-1 text-[#596460] hover:bg-[#F6F7F8] dark:hover:bg-[#1A2621]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <Field id="edit-mem-name" label={t.ownerDashboard.memberNameLabel}>
              <input
                id="edit-mem-name"
                value={editMemName}
                onChange={(e) => setEditMemName(e.target.value)}
                className={inputClassName}
              />
            </Field>
            <Field id="edit-mem-phone" label={t.ownerDashboard.memberPhoneLabel}>
              <input
                id="edit-mem-phone"
                dir="ltr"
                value={editMemPhone}
                onChange={(e) => setEditMemPhone(e.target.value)}
                className={`${inputClassName} text-start`}
              />
            </Field>
            <Field id="edit-mem-notes" label={t.ownerDashboard.memberNotesLabel}>
              <input
                id="edit-mem-notes"
                value={editMemNotes}
                onChange={(e) => setEditMemNotes(e.target.value)}
                className={inputClassName}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditMemberTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={busyId !== null}>
                {busyId === `memedit:${editMemberTarget.userId}`
                  ? t.common.saving
                  : locale === 'ar'
                    ? 'حفظ التغييرات'
                    : 'Save changes'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {removeMemberTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setRemoveMemberTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#E3E6E8] bg-white p-5 shadow-2xl dark:border-[#232F29] dark:bg-[#111916]"
          >
            <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {locale === 'ar'
                ? `تأكيد إزالة العضو: ${removeMemberTarget.displayName}`
                : `Confirm removing ${removeMemberTarget.displayName}`}
            </h3>
            <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
              {locale === 'ar'
                ? 'سيتم إزالة العضو من قائمة العضوية النشطة فقط، مع الاحتفاظ الكامل بجميع سجلاته المالية (الدفعات والاشتراكات) وسجل الحضور لأغراض التدقيق والتقارير. يمكنك أيضاً إيقاف العضو مؤقتاً بدلاً من الإزالة.'
                : 'This removes the member from the active roster while strictly preserving all financial records (payments, subscriptions) and attendance history for auditing and reports. You may also suspend the member instead.'}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setRemoveMemberTarget(null)}>
                {t.common.cancel}
              </Button>
              {removeMemberTarget.status !== 'suspended' ? (
                <Button
                  variant="outline"
                  disabled={busyId !== null}
                  onClick={() => {
                    const target = removeMemberTarget;
                    setRemoveMemberTarget(null);
                    void handleMemberStatus(target, 'suspended');
                  }}
                >
                  {locale === 'ar' ? 'إيقاف بدلاً من الحذف' : 'Suspend instead'}
                </Button>
              ) : null}
              <Button
                variant="danger"
                disabled={busyId !== null}
                onClick={() => void handleRemoveMember(removeMemberTarget)}
              >
                {busyId === `memdel:${removeMemberTarget.userId}`
                  ? t.common.saving
                  : locale === 'ar'
                    ? 'إزالة آمنة'
                    : 'Confirm remove'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {editClassTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditClassTarget(null)}
        >
          <form
            onSubmit={(e) => void handleSaveEditClass(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-[#E3E6E8] bg-white p-5 shadow-2xl dark:border-[#232F29] dark:bg-[#111916]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {locale === 'ar' ? 'تعديل الحصة التدريبية' : 'Edit Training Class'}
              </h3>
              <button
                type="button"
                onClick={() => setEditClassTarget(null)}
                className="cursor-pointer rounded-lg p-1 text-[#596460] hover:bg-[#F6F7F8] dark:hover:bg-[#1A2621]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="ecls-title" label={t.ownerDashboard.classTitleLabel}>
                <input
                  id="ecls-title"
                  value={editClsTitle}
                  onChange={(e) => setEditClsTitle(e.target.value)}
                  className={inputClassName}
                />
              </Field>
              <Field id="ecls-coach" label={t.ownerDashboard.coachNameLabel}>
                <input
                  id="ecls-coach"
                  value={editClsCoach}
                  onChange={(e) => setEditClsCoach(e.target.value)}
                  className={inputClassName}
                />
              </Field>
              <Field id="ecls-day" label={t.ownerDashboard.dayLabel}>
                <select
                  id="ecls-day"
                  value={editClsDay}
                  onChange={(e) => setEditClsDay(e.target.value as ClassDayOfWeek)}
                  className={selectClassName}
                >
                  {DAYS_OF_WEEK.map((d) => (
                    <option key={d} value={d}>
                      {t.common.daysOfWeek[d]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="ecls-date" label={locale === 'ar' ? 'تاريخ محدد' : 'Date'}>
                <input
                  id="ecls-date"
                  type="date"
                  dir="ltr"
                  value={editClsDate}
                  onChange={(e) => setEditClsDate(e.target.value)}
                  className={`${inputClassName} font-mono-tabular text-start`}
                />
              </Field>
              <Field id="ecls-time" label={t.ownerDashboard.timeLabel}>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="time"
                    dir="ltr"
                    value={editClsStart}
                    onChange={(e) => setEditClsStart(e.target.value)}
                    className={`${inputClassName} font-mono-tabular text-start`}
                  />
                  <input
                    type="time"
                    dir="ltr"
                    value={editClsEnd}
                    onChange={(e) => setEditClsEnd(e.target.value)}
                    className={`${inputClassName} font-mono-tabular text-start`}
                  />
                </div>
              </Field>
              <Field id="ecls-cap" label={t.ownerDashboard.capacityLabel}>
                <input
                  id="ecls-cap"
                  type="number"
                  min="1"
                  max="500"
                  dir="ltr"
                  value={editClsCap}
                  onChange={(e) => setEditClsCap(e.target.value)}
                  className={`${inputClassName} font-mono-tabular text-start`}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field id="ecls-note" label={locale === 'ar' ? 'ملاحظات' : 'Note'}>
                  <input
                    id="ecls-note"
                    value={editClsNote}
                    onChange={(e) => setEditClsNote(e.target.value)}
                    className={inputClassName}
                  />
                </Field>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditClassTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={busyId !== null}>
                {busyId === `clsedit:${editClassTarget.id}`
                  ? t.common.saving
                  : locale === 'ar'
                    ? 'حفظ'
                    : 'Save'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {enrollmentModalClass ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setEnrollmentModalClass(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#E3E6E8] bg-white p-5 shadow-2xl dark:border-[#232F29] dark:bg-[#111916]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {locale === 'ar' ? 'الأعضاء المسجلون في الحصة' : 'Enrolled Members'}
                </h3>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {enrollmentModalClass.title} · {enrollmentModalClass.enrolledCount ?? 0}/
                  {enrollmentModalClass.capacity}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnrollmentModalClass(null)}
                className="cursor-pointer rounded-lg p-1 text-[#596460] hover:bg-[#F6F7F8] dark:hover:bg-[#1A2621]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {enrollmentLoading ? (
              <p className="py-6 text-center text-xs text-[#596460]">{t.common.loading}</p>
            ) : enrollmentList.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#596460] dark:text-[#9CA8A3]">
                {locale === 'ar' ? 'لا يوجد أعضاء مسجلون بعد.' : 'No members enrolled yet.'}
              </p>
            ) : (
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {enrollmentList.map((en) => (
                  <li
                    key={en.memberId}
                    className="flex items-center justify-between rounded-lg border border-[#E3E6E8] px-3 py-2 text-sm dark:border-[#232F29]"
                  >
                    <span className="font-medium">{en.memberName}</span>
                    <span className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                      {formatTimestampForDisplay(en.createdAt, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      {!loading && activeTab === 'messages' ? (
        !gym || !profile ? (
          requireGymBlock
        ) : (
          <GymConversationPanel
            mode="owner"
            actor={profile}
            gymId={gym.id}
            gymName={gym.name}
            payments={payments}
            initialMemberUid={chatMemberUid}
            onUnreadCountChange={setUnreadMessagesCount}
          />
        )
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
            ? `${rejectTarget.memberName} · ${formatCurrencyAmount(rejectTarget.amount, rejectTarget.currency, locale)}`
            : undefined
        }
        busy={rejectTarget ? busyId === `payrev:${rejectTarget.id}` : false}
        onCancel={() => setRejectTarget(null)}
        onConfirm={(reason) => {
          if (rejectTarget) {
            void handleReviewPayment(rejectTarget, 'rejected', reason);
          }
        }}
      />
    </div>
  );
}
