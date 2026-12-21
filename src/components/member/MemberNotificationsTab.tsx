import { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  CreditCard,
  Info,
  MessageSquare,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import type { SubscriptionExpiryReminder } from '../../core/gym/memberHelpers';
import { formatTimestampForDisplay } from '../../core/payments/config';
import type { NotificationRecord } from '../../types/auth';
import { Button } from '../ui/Button';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Surface } from '../ui/Surface';
import { EmptyState } from '../../features/dashboards/DashboardUI';

export interface MemberNotificationsTabProps {
  notifications: NotificationRecord[];
  expiryReminder: SubscriptionExpiryReminder | null;
  onMarkRead: (notifId: string) => void;
  onMarkAllRead: () => void;
  onRenewSubscription: () => void;
  busy: boolean;
}

function getNotificationIcon(type: NotificationRecord['type']) {
  if (type === 'payment_message') {
    return MessageSquare;
  }
  if (type === 'payment_approved' || type === 'payment_rejected' || type === 'payment_requested') {
    return CreditCard;
  }
  if (
    type === 'class_created' ||
    type === 'class_updated' ||
    type === 'class_enrolled' ||
    type === 'class_cancelled'
  ) {
    return CalendarClock;
  }
  return Bell;
}

export function MemberNotificationsTab({
  notifications,
  expiryReminder,
  onMarkRead,
  onMarkAllRead,
  onRenewSubscription,
  busy,
}: MemberNotificationsTabProps) {
  const { t, locale } = useApp();
  const isAr = locale === 'ar';
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const unreadCount = notifications.filter((n) => !n.read).length;
  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-start gap-2.5 rounded-xl border border-[#E3E6E8] bg-[#F6F7F8] p-3.5 text-xs leading-relaxed text-[#596460] dark:border-[#232F29] dark:bg-[#0B100E] dark:text-[#9CA8A3]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#064E3B] dark:text-emerald-400" aria-hidden="true" />
        <span>{t.memberDashboard.inAppNotifDisclaimer}</span>
      </div>

      {expiryReminder ? (
        <div
          className={[
            'flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between',
            expiryReminder.kind === 'expired'
              ? 'border-red-300/80 bg-red-50/80 dark:border-red-500/30 dark:bg-red-950/30'
              : 'border-amber-300/80 bg-amber-50/80 dark:border-amber-500/30 dark:bg-amber-950/30',
          ].join(' ')}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className={[
                'mt-0.5 h-5 w-5 shrink-0',
                expiryReminder.kind === 'expired'
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-amber-700 dark:text-amber-400',
              ].join(' ')}
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p
                className={[
                  'text-sm font-bold',
                  expiryReminder.kind === 'expired'
                    ? 'text-red-800 dark:text-red-300'
                    : 'text-amber-900 dark:text-amber-300',
                ].join(' ')}
              >
                {expiryReminder.kind === 'expired'
                  ? t.memberDashboard.subExpiredAlertTitle
                  : t.memberDashboard.subExpiringAlertTitle}
              </p>
              <p className="text-xs leading-relaxed text-[#3F4A46] dark:text-[#C7D0CC]">
                {expiryReminder.kind === 'expired'
                  ? isAr
                    ? `انتهى اشتراك "${expiryReminder.planName}" بتاريخ ${expiryReminder.endDate}.`
                    : `Your "${expiryReminder.planName}" subscription expired on ${expiryReminder.endDate}.`
                  : isAr
                    ? `متبقي ${expiryReminder.daysRemaining} يوم على انتهاء اشتراك "${expiryReminder.planName}" (${expiryReminder.endDate}).`
                    : `${expiryReminder.daysRemaining} day(s) left before "${expiryReminder.planName}" expires (${expiryReminder.endDate}).`}
              </p>
            </div>
          </div>
          <Button size="sm" onClick={onRenewSubscription}>
            {t.memberDashboard.requestRenewalButton}
          </Button>
        </div>
      ) : null}

      <Surface padded={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E6E8] px-5 py-4 dark:border-[#232F29]">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#064E3B] dark:text-emerald-400" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.memberDashboard.notificationsTabHeading}
            </h2>
            {unreadCount > 0 ? (
              <span className="font-mono-tabular rounded-full bg-[#064E3B] px-2 py-0.5 text-[11px] font-bold text-white dark:bg-emerald-500 dark:text-[#0B120F]">
                {unreadCount}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl<'all' | 'unread'>
              ariaLabel={t.memberDashboard.notificationsTabHeading}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: isAr ? 'الكل' : 'All' },
                { value: 'unread', label: isAr ? 'غير مقروءة' : 'Unread' },
              ]}
            />
            {unreadCount > 0 ? (
              <Button size="sm" variant="outline" disabled={busy} onClick={onMarkAllRead}>
                <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t.memberDashboard.markAllReadButton}</span>
              </Button>
            ) : null}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title={
                filter === 'unread'
                  ? t.memberDashboard.notificationsUnreadEmpty
                  : t.memberDashboard.notificationsEmpty
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-[#E3E6E8] dark:divide-[#232F29]">
            {visible.map((n) => {
              const Icon = getNotificationIcon(n.type);
              const isDanger =
                n.type === 'payment_rejected' ||
                n.type === 'class_cancelled' ||
                n.type === 'subscription_expired';
              const isWarn = n.type === 'subscription_expiring';
              return (
                <li
                  key={n.id}
                  className={[
                    'flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between transition-colors',
                    n.read ? 'bg-transparent' : 'bg-emerald-50/40 dark:bg-emerald-950/20',
                  ].join(' ')}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={[
                        'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                        isDanger
                          ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400'
                          : isWarn
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400'
                            : 'bg-emerald-900/10 text-[#064E3B] dark:bg-emerald-500/15 dark:text-emerald-300',
                      ].join(' ')}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                        {isAr ? n.titleAr : n.titleEn}
                      </p>
                      <p className="text-xs leading-relaxed text-[#3F4A46] dark:text-[#C7D0CC]">
                        {isAr ? n.bodyAr : n.bodyEn}
                      </p>
                      <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                        {formatTimestampForDisplay(n.createdAt, locale)}
                      </p>
                    </div>
                  </div>

                  {!n.read ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onMarkRead(n.id)}
                      className="shrink-0 self-start"
                    >
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.paymentsSystem.markReadButton}</span>
                    </Button>
                  ) : (
                    <span className="shrink-0 text-[11px] font-medium text-[#596460] dark:text-[#9CA8A3]">
                      {isAr ? 'مقروء' : 'Read'}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Surface>
    </div>
  );
}
