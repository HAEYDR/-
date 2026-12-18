import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Eye,
  ExternalLink,
  PauseCircle,
  QrCode,
  Receipt,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  downloadAuthenticatedFile,
  isNativeCapacitorApp,
  openExternalUrl,
} from '../lib/api';
import { buildGoogleCalendarUrl } from '../lib/calendar-export';
import {
  CLASS_CATEGORIES,
  CLASS_CATEGORY_META,
  normalizeClassCategory,
  resolveClassImageDescription,
} from '../lib/class-categories';
import { compressImageFileToDataUrl } from '../lib/image-compression';
import type { AppLang } from '../i18n/translations';
import { formatDateTime, formatIqd, formatShortDate, trStatus } from '../i18n/translations';
import { MemberAttendanceChart, type MonthlyAttendancePoint } from './MemberAttendanceChart';
import { ProtectedImage } from './ProtectedImage';

interface MemberOverviewPayload {
  gym: { id: number; name: string; city: string; address: string | null } | null;
  member: { id: number; memberCode: string; fullName: string; phone: string; status: string };
  subscriptions: Array<{
    id: number;
    planNameAr: string;
    planNameEn: string;
    status: string;
    startDate: string | null;
    endDate: string | null;
    frozenAt?: string | null;
    frozenUntil?: string | null;
    remainingDaysAtFreeze?: number | null;
    pricePaidIqd: number;
    paymentMethod: string;
    rejectionReason: string | null;
    receiptId: number | null;
    receiptFileName?: string | null;
    createdAt: string;
  }>;
  paymentHistory: Array<{
    id: number;
    amountIqd: number;
    paymentMethod: string;
    paymentStatus: string;
    receiptNumber: string | null;
    paidAt: string;
    notes: string | null;
  }>;
  plans: Array<{
    id: number;
    nameAr: string;
    nameEn: string;
    durationDays: number;
    priceIqd: number;
    discountIqd: number;
  }>;
  paymentMethods: Array<{
    id: number;
    methodKey: string;
    labelAr: string;
    labelEn: string;
    accountDetails: string | null;
    instructions: string | null;
    qrImageDataUrl: string | null;
    requiresReceipt: boolean;
  }>;
  classes: Array<{
    id: number;
    title: string;
    description: string | null;
    trainerName: string;
    daysOfWeek: string;
    startTime: string;
    endTime: string;
    capacity: number;
    bookedCount: number;
    category: string;
    imageUrl: string | null;
    imageDescription: string | null;
    bookingRules: string | null;
  }>;
  bookings: Array<{
    id: number;
    classId: number;
    classTitle: string;
    classDescription: string | null;
    trainerName: string;
    gymName: string;
    gymAddress: string | null;
    gymCity: string | null;
    bookingDate: string;
    startTime: string;
    endTime: string;
    status: string;
  }>;
  attendance: Array<{ id: number; checkInAt: string; checkOutAt: string | null }>;
  attendanceSummary?: {
    totalVisits: number;
    monthVisits: number;
    monthBookedClasses: number;
    monthAttendedClasses: number;
    monthMissedClasses: number;
    commitmentRatePct: number | null;
  };
}

interface AnalyticsPayload {
  monthlySeries: MonthlyAttendancePoint[];
  summary: {
    totalVisitsLast6Months: number;
    currentMonthVisits: number;
    monthlyTarget: number;
  };
}

export const MemberAppDashboard: React.FC<{
  lang: AppLang;
  activeTab: string;
  onTabChange: (tab: string) => void;
}> = ({ lang, activeTab, onTabChange }) => {
  const [data, setData] = useState<MemberOverviewPayload | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Class booking state
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [bookingDates, setBookingDates] = useState<Record<number, string>>({});
  const [includeCancelledIcs, setIncludeCancelledIcs] = useState(false);

  // Self renewal state
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [selectedMethodKey, setSelectedMethodKey] = useState('');
  const [txRef, setTxRef] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState('');
  const [submittingSub, setSubmittingSub] = useState(false);
  const [busyBookingClassId, setBusyBookingClassId] = useState<number | null>(null);
  const [busyCancelBookingId, setBusyCancelBookingId] = useState<number | null>(null);
  const [busyCancelSubId, setBusyCancelSubId] = useState<number | null>(null);
  const [receiptPreviewSubId, setReceiptPreviewSubId] = useState<number | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, an] = await Promise.all([
        apiFetch<MemberOverviewPayload>('/api/member/overview'),
        apiFetch<AnalyticsPayload>('/api/member/analytics'),
      ]);
      setData(ov);
      setAnalytics(an);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load portal.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!data) return;
    if (data.plans.length > 0 && !selectedPlanId) {
      setSelectedPlanId(String(data.plans[0].id));
    }
    if (data.paymentMethods.length > 0 && !selectedMethodKey) {
      setSelectedMethodKey(data.paymentMethods[0].methodKey);
    }
  }, [data, selectedPlanId, selectedMethodKey]);

  const handleBookClass = async (classId: number) => {
    if (busyBookingClassId === classId) return;
    setFeedback(null);
    setBusyBookingClassId(classId);
    const bookingDate = bookingDates[classId] || todayIso;
    try {
      await apiFetch('/api/member/bookings', {
        method: 'POST',
        body: JSON.stringify({ classId, bookingDate }),
      });
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? `تم حجز الحصة ليوم ${bookingDate} بنجاح.` : `Class booked for ${bookingDate}.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Booking failed.' });
    } finally {
      setBusyBookingClassId(null);
    }
  };

  const handleCancelBooking = async (bookingId: number) => {
    if (busyCancelBookingId === bookingId) return;
    setBusyCancelBookingId(bookingId);
    try {
      await apiFetch(`/api/member/bookings/${bookingId}/cancel`, { method: 'PATCH' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Cancel failed.' });
    } finally {
      setBusyCancelBookingId(null);
    }
  };

  const handleDownloadIcs = async (bookingId?: number) => {
    const params = new URLSearchParams();
    if (bookingId) params.set('bookingId', String(bookingId));
    if (includeCancelledIcs) params.set('includeCancelled', 'true');
    const url = `/api/member/bookings/export.ics${params.toString() ? `?${params.toString()}` : ''}`;

    try {
      await downloadAuthenticatedFile(
        url,
        bookingId ? `gym-class-${bookingId}.ics` : 'gym-schedule.ics',
      );
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر تصدير ملف التقويم.' : 'Calendar export failed.'),
      });
    }
  };

  const handleReceiptPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, { maxDimension: 1200, maxBytes: 700 * 1024 });
      setReceiptDataUrl(compressed.dataUrl);
      setReceiptName(compressed.fileName);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invalid receipt file.' });
    }
  };

  const handleSubmitRenewal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingSub(true);
    setFeedback(null);
    try {
      await apiFetch('/api/member/subscriptions/request', {
        method: 'POST',
        body: JSON.stringify({
          planId: Number(selectedPlanId),
          paymentMethod: selectedMethodKey,
          transactionReference: txRef || undefined,
          receiptDataUrl,
          receiptFileName: receiptName || undefined,
        }),
      });
      setTxRef('');
      setReceiptDataUrl(null);
      setReceiptName('');
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await loadAll();
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم إرسال طلب الاشتراك لإدارة الصالة.' : 'Subscription request submitted.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Request failed.' });
    } finally {
      setSubmittingSub(false);
    }
  };

  const handleCancelPendingSub = async (subId: number) => {
    if (busyCancelSubId === subId) return;
    setFeedback(null);
    setBusyCancelSubId(subId);
    try {
      await apiFetch(`/api/member/subscriptions/${subId}/cancel`, { method: 'POST' });
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم إلغاء الطلب المعلق.' : 'Pending request cancelled.',
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Cancel failed.' });
    } finally {
      setBusyCancelSubId(null);
    }
  };

  if (loading && !data) {
    return <div className="p-6 text-sm text-slate-500">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>;
  }

  const activeSub = data?.subscriptions.find((s) => s.status === 'active');
  const frozenSub = data?.subscriptions.find((s) => s.status === 'frozen');
  const daysRemaining = activeSub?.endDate
    ? Math.max(0, Math.ceil((new Date(activeSub.endDate).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
    : 0;
  const isExpiringSoon = Boolean(activeSub && daysRemaining > 0 && daysRemaining <= 3);
  const activeMethod = data?.paymentMethods.find((m) => m.methodKey === selectedMethodKey);

  const filteredClasses = (data?.classes || []).filter(
    (c) => categoryFilter === 'all' || c.category === categoryFilter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'overview', ar: 'نظرة عامة وتقدمي', en: 'Overview & Progress' },
            { id: 'classes', ar: 'الحصص والحجز', en: 'Classes & Book' },
            { id: 'bookings', ar: 'حجوزاتي والتقويم', en: 'My Bookings & ICS' },
            { id: 'subscriptions', ar: 'اشتراكي والتجديد', en: 'My Subscription' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTabChange(t.id)}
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

      {activeTab === 'overview' && data && (
        <div className="space-y-6">
          {(data.member.status === 'frozen' || frozenSub) && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-sky-800 dark:text-sky-200">
              <div className="flex items-center gap-2">
                <PauseCircle className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <span>
                  {lang === 'ar'
                    ? `اشتراكك مجمد حالياً${frozenSub?.remainingDaysAtFreeze != null ? ` · الأيام المحفوظة: ${frozenSub.remainingDaysAtFreeze} يوم` : ''}${frozenSub?.frozenUntil ? ` · حتى ${formatShortDate(frozenSub.frozenUntil, lang)}` : ''}.`
                    : `Your membership is currently frozen${frozenSub?.remainingDaysAtFreeze != null ? ` · Saved days: ${frozenSub.remainingDaysAtFreeze}` : ''}${frozenSub?.frozenUntil ? ` · Until ${formatShortDate(frozenSub.frozenUntil, lang)}` : ''}.`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onTabChange('subscriptions')}
                className="font-semibold underline hover:opacity-80"
              >
                {lang === 'ar' ? 'عرض التفاصيل' : 'View Details'}
              </button>
            </div>
          )}

          {isExpiringSoon && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  {lang === 'ar'
                    ? `تنبيه: اشتراكك ينتهي خلال ${daysRemaining} يوم (${formatShortDate(activeSub?.endDate || '', lang)}). يمكنك تجديده الآن.`
                    : `Reminder: Your membership expires in ${daysRemaining} day(s) (${formatShortDate(activeSub?.endDate || '', lang)}).`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onTabChange('subscriptions')}
                className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-500"
              >
                {lang === 'ar' ? 'تجديد الآن' : 'Renew Now'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'كود الدخول الخاص بك' : 'Member Pass Code'}</span>
              <p className="mt-1.5 text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {data.member.memberCode}
              </p>
              <p className="mt-1 text-xs text-slate-500">{data.gym?.name}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'الاشتراك الحالي' : 'Active Plan'}</span>
              <p className="mt-1.5 text-lg font-bold">
                {activeSub
                  ? (lang === 'ar' ? activeSub.planNameAr : activeSub.planNameEn)
                  : frozenSub
                    ? `${lang === 'ar' ? frozenSub.planNameAr : frozenSub.planNameEn} (${trStatus('frozen', lang)})`
                    : (lang === 'ar' ? 'لا يوجد اشتراك نشط' : 'No Active Plan')}
              </p>
              {activeSub?.endDate ? (
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {lang === 'ar' ? `متبقي ${daysRemaining} يوم · ينتهي ` : `${daysRemaining} days left · Ends `}
                  {formatShortDate(activeSub.endDate, lang)}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  {trStatus(data.member.status, lang)}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'تصدير جدول الحصص' : 'Calendar Sync'}</span>
              <button
                type="button"
                onClick={() => void handleDownloadIcs()}
                className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Calendar className="h-4 w-4" />
                <span>{lang === 'ar' ? 'تصدير إلى التقويم (.ics)' : 'Export to Calendar (.ics)'}</span>
              </button>
            </div>
          </div>

          {data.attendanceSummary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">{lang === 'ar' ? 'إجمالي الزيارات' : 'Total Visits'}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {data.attendanceSummary.totalVisits}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">{lang === 'ar' ? 'حضور هذا الشهر' : 'Month Visits'}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {data.attendanceSummary.monthVisits}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">{lang === 'ar' ? 'الحصص المحجوزة / الحاضرة' : 'Classes Booked / Attended'}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-sky-600 dark:text-sky-400">
                  {data.attendanceSummary.monthAttendedClasses} / {data.attendanceSummary.monthBookedClasses}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500">{lang === 'ar' ? 'معدل الالتزام' : 'Commitment Rate'}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {data.attendanceSummary.commitmentRatePct != null
                    ? `${data.attendanceSummary.commitmentRatePct}%`
                    : '—'}
                </p>
              </div>
            </div>
          )}

          {analytics && (
            <MemberAttendanceChart
              data={analytics.monthlySeries}
              lang={lang}
              totalVisits={analytics.summary.totalVisitsLast6Months}
              currentMonthVisits={analytics.summary.currentMonthVisits}
              monthlyTarget={analytics.summary.monthlyTarget}
            />
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-bold">{lang === 'ar' ? 'أحدث زياراتك للصالة' : 'Recent Gym Check-Ins'}</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data.attendance.length === 0 ? (
                <p className="py-4 text-slate-500">{lang === 'ar' ? 'لا توجد زيارات مسجلة بعد.' : 'No visits yet.'}</p>
              ) : (
                data.attendance.slice(0, 6).map((a) => (
                  <div key={a.id} className="py-2.5 flex justify-between">
                    <span>{lang === 'ar' ? 'دخول الصالة' : 'Gym Check-In'}</span>
                    <span className="text-slate-500 tabular-nums">{formatDateTime(a.checkInAt, lang)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'classes' && data && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold border ${
                categoryFilter === 'all'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {lang === 'ar' ? 'الكل' : 'All'}
            </button>
            {CLASS_CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setCategoryFilter(c.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold border ${
                  categoryFilter === c.key
                    ? 'bg-emerald-600 text-white border-transparent'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {lang === 'ar' ? c.labelAr : c.labelEn}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredClasses.map((cls) => {
              const cat = CLASS_CATEGORY_META[normalizeClassCategory(cls.category)];
              const desc = resolveClassImageDescription(cls.category, cls.imageDescription, lang);
              return (
                <div
                  key={cls.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between"
                >
                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {lang === 'ar' ? cat.labelAr : cat.labelEn}
                      </span>
                      <span className="text-slate-500 font-semibold tabular-nums">
                        {cls.bookedCount}/{cls.capacity} {lang === 'ar' ? 'مقعد' : 'seats'}
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">{cls.title}</h4>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{cls.trainerName}</p>
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {cls.description || desc}
                    </p>
                    {cls.bookingRules && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">{cls.bookingRules}</p>
                    )}
                    <p className="text-xs text-slate-500 tabular-nums pt-1">
                      {cls.daysOfWeek} · {cls.startTime}–{cls.endTime}
                    </p>
                  </div>

                  <div className="border-t border-slate-100 dark:border-slate-800 p-3.5 flex items-center gap-2">
                    <input
                      type="date"
                      value={bookingDates[cls.id] || todayIso}
                      min={todayIso}
                      onChange={(e) => setBookingDates((prev) => ({ ...prev, [cls.id]: e.target.value }))}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={busyBookingClassId === cls.id}
                      onClick={() => void handleBookClass(cls.id)}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap disabled:opacity-50"
                    >
                      {busyBookingClassId === cls.id ? (lang === 'ar' ? 'جاري الحجز...' : 'Booking...') : (lang === 'ar' ? 'احجز الآن' : 'Book')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'bookings' && data && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold">
                {lang === 'ar' ? 'جدول الحصص المحجوزة وتصدير التقويم' : 'My Booked Classes & Calendar Export'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'ar'
                  ? 'صدّر جدولك إلى Apple Calendar أو Google Calendar بتوقيت بغداد (Asia/Baghdad).'
                  : 'Export your booked schedule to Apple Calendar or Google Calendar (Asia/Baghdad).'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCancelledIcs}
                  onChange={(e) => setIncludeCancelledIcs(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                <span>{lang === 'ar' ? 'تضمين الحجوزات الملغاة' : 'Include cancelled'}</span>
              </label>
              <button
                type="button"
                onClick={() => void handleDownloadIcs()}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Calendar className="h-4 w-4" />
                <span>{lang === 'ar' ? 'تصدير إلى التقويم (.ics)' : 'Export to Calendar (.ics)'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {data.bookings.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                {lang === 'ar' ? 'لم تقم بحجز أي حصة رياضية بعد.' : 'No class bookings yet.'}
              </div>
            ) : (
              data.bookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <h4 className="text-sm font-bold">{b.classTitle}</h4>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {b.bookingDate} · {b.startTime}–{b.endTime} · {b.trainerName} · {trStatus(b.status, lang)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDownloadIcs(b.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>ICS / Apple</span>
                    </button>
                    <a
                      href={buildGoogleCalendarUrl(b)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (isNativeCapacitorApp()) {
                          e.preventDefault();
                          void openExternalUrl(buildGoogleCalendarUrl(b));
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Google Calendar</span>
                    </a>
                    {b.status === 'booked' && (
                      <button
                        type="button"
                        disabled={busyCancelBookingId === b.id}
                        onClick={() => void handleCancelBooking(b.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'subscriptions' && data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSubmitRenewal}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 self-start"
          >
            <h3 className="text-base font-bold">
              {lang === 'ar' ? 'طلب اشتراك أو تجديد باقة' : 'Request Membership Subscription'}
            </h3>
            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'اختر الباقة' : 'Choose Plan'}</span>
              <select
                required
                value={selectedPlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {data.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {lang === 'ar' ? p.nameAr : p.nameEn} ({p.durationDays} {lang === 'ar' ? 'يوم' : 'd'}) —{' '}
                    {formatIqd(p.priceIqd - (p.discountIqd || 0), lang)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'وسيلة الدفع المعتمدة بالصالة' : 'Payment Method'}</span>
              <select
                required
                value={selectedMethodKey}
                onChange={(e) => setSelectedMethodKey(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {data.paymentMethods.map((m) => (
                  <option key={m.id} value={m.methodKey}>
                    {lang === 'ar' ? m.labelAr : m.labelEn}
                  </option>
                ))}
              </select>
            </label>

            {activeMethod && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs space-y-2.5">
                {activeMethod.accountDetails && (
                  <p className="font-semibold text-slate-800 dark:text-slate-200">{activeMethod.accountDetails}</p>
                )}
                {activeMethod.instructions && <p className="text-slate-500">{activeMethod.instructions}</p>}
                {activeMethod.qrImageDataUrl && (
                  <div className="pt-2 flex flex-col items-center gap-2 border-t border-slate-200 dark:border-slate-800">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <QrCode className="h-3.5 w-3.5" />
                      {lang === 'ar' ? 'امسح رمز QR لإتمام التحويل' : 'Scan Merchant QR to Pay'}
                    </span>
                    <img
                      src={activeMethod.qrImageDataUrl}
                      alt={lang === 'ar' ? 'رمز QR للتاجر' : 'Merchant QR Code'}
                      className="h-44 w-44 rounded-lg border border-slate-200 bg-white p-2 object-contain"
                    />
                  </div>
                )}
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-xs text-slate-500">{lang === 'ar' ? 'رقم العملية / المرجع (إن وجد)' : 'Transaction Reference'}</span>
              <input
                type="text"
                value={txRef}
                onChange={(e) => setTxRef(e.target.value)}
                placeholder="e.g. ZC-98412"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
            </label>

            {activeMethod?.requiresReceipt && (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-4 py-3 text-xs font-semibold">
                <Upload className="h-4 w-4 text-emerald-500" />
                <span>{receiptName || (lang === 'ar' ? 'رفع صورة إيصال الدفع (مطلوب)' : 'Upload Receipt (Required)')}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleReceiptPick} className="hidden" />
              </label>
            )}

            <button
              type="submit"
              disabled={submittingSub || !selectedPlanId || !selectedMethodKey}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {submittingSub ? (lang === 'ar' ? 'جاري الإرسال...' : 'Submitting...') : (lang === 'ar' ? 'إرسال طلب الاشتراك' : 'Submit Renewal Request')}
            </button>
          </form>

          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h3 className="text-base font-bold">{lang === 'ar' ? 'سجل اشتراكاتي' : 'Subscription History'}</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.subscriptions.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">
                    {lang === 'ar' ? 'لا توجد اشتراكات مسجلة بعد.' : 'No subscriptions yet.'}
                  </p>
                ) : (
                  data.subscriptions.map((s) => (
                    <div key={s.id} className="py-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-sm">{lang === 'ar' ? s.planNameAr : s.planNameEn}</strong>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {trStatus(s.status, lang)}
                        </span>
                      </div>
                      <p className="text-slate-500 tabular-nums">
                        {formatIqd(s.pricePaidIqd, lang)} · {s.paymentMethod}
                        {s.startDate ? ` · ${formatShortDate(s.startDate, lang)}` : ''}
                        {s.endDate ? ` → ${formatShortDate(s.endDate, lang)}` : ''}
                      </p>
                      {s.status === 'frozen' && (
                        <p className="text-sky-600 dark:text-sky-400">
                          {lang === 'ar'
                            ? `مجمد (${s.remainingDaysAtFreeze ?? 0} يوم متبقي${s.frozenUntil ? ` · حتى ${formatShortDate(s.frozenUntil, lang)}` : ''})`
                            : `Frozen (${s.remainingDaysAtFreeze ?? 0}d left${s.frozenUntil ? ` · Until ${formatShortDate(s.frozenUntil, lang)}` : ''})`}
                        </p>
                      )}
                      {s.rejectionReason && (
                        <p className="text-rose-500">{s.rejectionReason}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {s.receiptId && (
                          <button
                            type="button"
                            onClick={() => setReceiptPreviewSubId(s.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{lang === 'ar' ? 'عرض الإيصال' : 'View Receipt'}</span>
                          </button>
                        )}
                        {s.status === 'pending' && (
                          <button
                            type="button"
                            disabled={busyCancelSubId === s.id}
                            onClick={() => void handleCancelPendingSub(s.id)}
                            className="rounded-md border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                          >
                            {lang === 'ar' ? 'إلغاء الطلب المعلق' : 'Cancel Pending Request'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-emerald-500" />
                <h3 className="text-base font-bold">{lang === 'ar' ? 'سجل مدفوعاتي' : 'Payment History'}</h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(!data.paymentHistory || data.paymentHistory.length === 0) ? (
                  <p className="py-4 text-xs text-slate-500">
                    {lang === 'ar' ? 'لا توجد عمليات دفع مؤكدة بعد.' : 'No confirmed payments yet.'}
                  </p>
                ) : (
                  data.paymentHistory.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatIqd(p.amountIqd, lang)}
                        </p>
                        <p className="text-slate-500 tabular-nums">
                          {p.paymentMethod}
                          {p.receiptNumber ? ` · #${p.receiptNumber}` : ''}
                        </p>
                      </div>
                      <div className="text-end">
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {trStatus(p.paymentStatus, lang)}
                        </span>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {formatShortDate(p.paidAt, lang)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {receiptPreviewSubId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold">
                {lang === 'ar' ? 'صورة إيصال التحويل' : 'Payment Receipt'}
              </h4>
              <button
                type="button"
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                onClick={() => setReceiptPreviewSubId(null)}
                className="p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <ProtectedImage
              src={`/api/member-subscriptions/${receiptPreviewSubId}/receipt`}
              alt={lang === 'ar' ? 'إيصال الدفع' : 'Payment receipt'}
              className="w-full max-h-[65vh] rounded-lg"
              objectFit="contain"
              fallbackLabel={lang === 'ar' ? 'تعذر تحميل صورة الإيصال' : 'Unable to load receipt image'}
            />
          </div>
        </div>
      )}
    </div>
  );
};
