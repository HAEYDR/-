import { useEffect, useState } from 'react';
import {
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  Edit3,
  Phone,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { getMemberProfileSummary } from '../../core/gym/managementHelpers';
import { MEMBER_SUB_EXPIRING_ALERT_DAYS } from '../../core/gym/memberSubscriptions';
import { formatCurrencyAmount } from '../../core/gym/metrics';
import type {
  AttendanceRecord,
  GymMembershipRecord,
  GymPaymentRecord,
  GymSubscriptionRecord,
  MembershipStatus,
} from '../../types/auth';
import { Button } from '../ui/Button';
import { StatusText } from '../../features/dashboards/DashboardUI';

interface MemberProfileModalProps {
  open: boolean;
  member: GymMembershipRecord | null;
  subscriptions: readonly GymSubscriptionRecord[];
  payments: readonly GymPaymentRecord[];
  attendance: readonly AttendanceRecord[];
  todayKey: string;
  canAct: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: (member: GymMembershipRecord) => void;
  onUpdateStatus: (member: GymMembershipRecord, status: MembershipStatus) => void;
  onRequestRemove: (member: GymMembershipRecord) => void;
  onQuickRenew: (member: GymMembershipRecord, currentSub: GymSubscriptionRecord | null) => void;
}

type ProfileSection = 'subscriptions' | 'payments' | 'attendance';

export function MemberProfileModal({
  open,
  member,
  subscriptions,
  payments,
  attendance,
  todayKey,
  canAct,
  busy,
  onClose,
  onEdit,
  onUpdateStatus,
  onRequestRemove,
  onQuickRenew,
}: MemberProfileModalProps) {
  const { locale, dir } = useApp();
  const isAr = locale === 'ar';
  const [section, setSection] = useState<ProfileSection>('subscriptions');

  useEffect(() => {
    if (!open) return;
    setSection('subscriptions');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || !member) return null;

  const summary = getMemberProfileSummary(
    member,
    subscriptions,
    payments,
    attendance,
    todayKey,
    MEMBER_SUB_EXPIRING_ALERT_DAYS
  );
  const effectiveSubLabel = (status: typeof summary.effectiveSubStatus) => {
    if (status === 'active') return isAr ? 'نشط' : 'Active';
    if (status === 'paused') return isAr ? 'موقوف مؤقتاً' : 'Paused';
    if (status === 'expired') return isAr ? 'منتهي' : 'Expired';
    if (status === 'pending') return isAr ? 'معلق' : 'Pending';
    if (status === 'cancelled') return isAr ? 'ملغي' : 'Cancelled';
    return isAr ? 'بدون اشتراك' : 'No subscription';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? `ملف العضو ${member.displayName}` : `Member profile ${member.displayName}`}
      onClick={onClose}
    >
      <div
        dir={dir}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E3E6E8] bg-white shadow-2xl dark:border-[#232F29] dark:bg-[#111916]"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#E3E6E8] bg-white/95 px-5 py-4 backdrop-blur-xs dark:border-[#232F29] dark:bg-[#111916]/95">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {member.displayName}
              </h2>
              <StatusText status={member.status} />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#596460] dark:text-[#9CA8A3]">
              {member.phone ? (
                <span className="inline-flex items-center gap-1 font-mono-tabular" dir="ltr">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  {member.phone}
                </span>
              ) : null}
              <span>
                {member.isOfflineMember
                  ? isAr
                    ? 'عضو مسجل يدوياً'
                    : 'Offline member'
                  : isAr
                    ? 'حساب عضو مرتبط'
                    : 'Linked account'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E3E6E8] text-[#596460] hover:bg-[#F6F7F8] dark:border-[#232F29] dark:text-[#9CA8A3] dark:hover:bg-[#1A2621]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {member.notes ? (
            <div className="rounded-xl border border-[#E3E6E8] bg-[#F6F7F8] px-3.5 py-2.5 text-xs text-[#3D4642] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#C7D0CC]">
              <span className="font-semibold">{isAr ? 'ملاحظات: ' : 'Notes: '}</span>
              {member.notes}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E3E6E8] p-3 dark:border-[#232F29]">
              <p className="text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3]">
                {isAr ? 'حالة الاشتراك' : 'Subscription'}
              </p>
              <p className="mt-1 text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {effectiveSubLabel(summary.effectiveSubStatus)}
              </p>
              {summary.latestSubscription ? (
                <p className="mt-0.5 font-mono-tabular text-[11px] text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                  {summary.latestSubscription.endDate}
                </p>
              ) : null}
            </div>

            <div className="rounded-xl border border-[#E3E6E8] p-3 dark:border-[#232F29]">
              <p className="text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3]">
                {isAr ? 'المدفوع (IQD)' : 'Paid (IQD)'}
              </p>
              <p className="mt-1 font-mono-tabular text-sm font-bold text-[#064E3B] dark:text-[#34D399]" dir="ltr">
                {formatCurrencyAmount(summary.paidIQD, 'IQD', locale)}
              </p>
              {summary.paidUSD > 0 ? (
                <p className="mt-0.5 font-mono-tabular text-[11px] text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                  + {formatCurrencyAmount(summary.paidUSD, 'USD', locale)}
                </p>
              ) : null}
            </div>

            <div className="rounded-xl border border-[#E3E6E8] p-3 dark:border-[#232F29]">
              <p className="text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3]">
                {isAr ? 'إجمالي الحضور' : 'Total visits'}
              </p>
              <p className="mt-1 font-mono-tabular text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {summary.totalVisits}
              </p>
              {summary.lastAttendanceDate ? (
                <p className="mt-0.5 font-mono-tabular text-[11px] text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                  {summary.lastAttendanceDate}
                </p>
              ) : null}
            </div>

            <div className="rounded-xl border border-[#E3E6E8] p-3 dark:border-[#232F29]">
              <p className="text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3]">
                {isAr ? 'المدة المتبقية' : 'Days left'}
              </p>
              <p
                className={`mt-1 font-mono-tabular text-sm font-bold ${
                  summary.isExpiringSoon
                    ? 'text-amber-600 dark:text-amber-400'
                    : summary.effectiveSubStatus === 'expired'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-[#0B120F] dark:text-[#F4F7F5]'
                }`}
              >
                {summary.daysRemaining === null
                  ? '—'
                  : summary.daysRemaining >= 0
                    ? isAr
                      ? `${summary.daysRemaining} يوم`
                      : `${summary.daysRemaining}d`
                    : isAr
                      ? `منتهي (${Math.abs(summary.daysRemaining)} يوم)`
                      : `Expired (${Math.abs(summary.daysRemaining)}d)`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={!canAct || busy}
              onClick={() => onQuickRenew(member, summary.activeSubscription ?? summary.latestSubscription)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {isAr ? 'تجديد / اشتراك جديد' : 'Renew / New Sub'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canAct || busy}
              onClick={() => onEdit(member)}
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              {isAr ? 'تعديل البيانات' : 'Edit'}
            </Button>
            {member.status !== 'active' ? (
              <Button
                size="sm"
                variant="outline"
                disabled={!canAct || busy}
                onClick={() => onUpdateStatus(member, 'active')}
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {isAr ? 'تفعيل العضو' : 'Activate'}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={!canAct || busy}
                onClick={() => onUpdateStatus(member, 'suspended')}
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {isAr ? 'إيقاف العضو' : 'Suspend'}
              </Button>
            )}
            <Button
              size="sm"
              variant="danger"
              disabled={!canAct || busy}
              onClick={() => onRequestRemove(member)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {isAr ? 'حذف آمن' : 'Safe remove'}
            </Button>
          </div>

          <div className="flex items-center gap-1 border-b border-[#E3E6E8] dark:border-[#232F29]">
            {(
              [
                {
                  id: 'subscriptions' as const,
                  label: isAr
                    ? `الاشتراكات (${summary.subscriptions.length})`
                    : `Subscriptions (${summary.subscriptions.length})`,
                  icon: CreditCard,
                },
                {
                  id: 'payments' as const,
                  label: isAr
                    ? `الدفعات (${summary.payments.length})`
                    : `Payments (${summary.payments.length})`,
                  icon: Receipt,
                },
                {
                  id: 'attendance' as const,
                  label: isAr
                    ? `الحضور (${summary.attendance.length})`
                    : `Attendance (${summary.attendance.length})`,
                  icon: ClipboardCheck,
                },
              ]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[#064E3B] text-[#064E3B] dark:border-[#34D399] dark:text-[#34D399]'
                      : 'border-transparent text-[#596460] hover:text-[#0B120F] dark:text-[#9CA8A3] dark:hover:text-[#F4F7F5]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {section === 'subscriptions' ? (
            summary.subscriptions.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#596460] dark:text-[#9CA8A3]">
                {isAr ? 'لا توجد اشتراكات مسجلة لهذا العضو.' : 'No subscriptions recorded for this member.'}
              </p>
            ) : (
              <div className="space-y-2">
                {summary.subscriptions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3E6E8] p-3 text-xs dark:border-[#232F29]"
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold text-[#0B120F] dark:text-[#F4F7F5]">{sub.planName}</p>
                      <p className="font-mono-tabular text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                        {sub.startDate} → {sub.endDate}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-tabular font-semibold" dir="ltr">
                        {formatCurrencyAmount(sub.amount, sub.currency, locale)}
                      </span>
                      <StatusText status={sub.status} />
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}

          {section === 'payments' ? (
            summary.payments.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#596460] dark:text-[#9CA8A3]">
                {isAr ? 'لا توجد دفعات مسجلة لهذا العضو.' : 'No payments recorded for this member.'}
              </p>
            ) : (
              <div className="space-y-2">
                {summary.payments.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3E6E8] p-3 text-xs dark:border-[#232F29]"
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold text-[#0B120F] dark:text-[#F4F7F5]">{pay.planName}</p>
                      <p className="text-[#596460] dark:text-[#9CA8A3]">
                        {pay.methodLabel || pay.method}
                        {pay.reference ? ` · #${pay.reference}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-tabular font-semibold" dir="ltr">
                        {formatCurrencyAmount(pay.amount, pay.currency, locale)}
                      </span>
                      <StatusText status={pay.status} />
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}

          {section === 'attendance' ? (
            summary.attendance.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#596460] dark:text-[#9CA8A3]">
                {isAr ? 'لا توجد سجلات حضور لهذا العضو.' : 'No attendance records for this member.'}
              </p>
            ) : (
              <div className="space-y-2">
                {summary.attendance.slice(0, 30).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3E6E8] p-3 text-xs dark:border-[#232F29]"
                  >
                    <div className="flex items-center gap-2 font-mono-tabular" dir="ltr">
                      <CalendarClock className="h-3.5 w-3.5 text-[#596460]" aria-hidden="true" />
                      <span className="font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                        {entry.dateKey}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono-tabular text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                      <span>{isAr ? `دخول ${entry.checkInTime}` : `In ${entry.checkInTime}`}</span>
                      <span>
                        {entry.checkOutTime
                          ? isAr
                            ? `خروج ${entry.checkOutTime}`
                            : `Out ${entry.checkOutTime}`
                          : isAr
                            ? 'لم يُسجّل خروج'
                            : 'No check-out'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
