import { Bell, Check } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import type { NotificationRecord } from '../../types/auth';
import { Button } from '../ui/Button';

export interface PaymentNotificationsPanelProps {
  notifications: NotificationRecord[];
  onMarkRead: (notifId: string) => void;
}

export function PaymentNotificationsPanel({
  notifications,
  onMarkRead,
}: PaymentNotificationsPanelProps) {
  const { t, locale } = useApp();
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return null;

  return (
    <div className="space-y-2 rounded-xl border border-emerald-300/70 bg-emerald-50/70 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-950/30">
      <div className="flex items-center gap-2 text-xs font-bold text-[#064E3B] dark:text-emerald-300">
        <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{t.paymentsSystem.notificationsHeading}</span>
      </div>
      <div className="space-y-2">
        {unread.slice(0, 4).map((n) => (
          <div
            key={n.id}
            className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2.5 dark:border-emerald-500/20 dark:bg-[#121916]"
          >
            <div className="space-y-0.5 min-w-0">
              <p
                className={[
                  'text-xs font-bold',
                  n.type === 'payment_rejected'
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-[#064E3B] dark:text-emerald-400',
                ].join(' ')}
              >
                {locale === 'ar' ? n.titleAr : n.titleEn}
              </p>
              <p className="text-xs leading-relaxed text-[#3F4A46] dark:text-[#C7D0CC]">
                {locale === 'ar' ? n.bodyAr : n.bodyEn}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onMarkRead(n.id)}
            >
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.paymentsSystem.markReadButton}</span>
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
