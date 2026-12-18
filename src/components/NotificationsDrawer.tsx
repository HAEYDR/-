import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Info,
  RefreshCw,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  countUnreadNotifications,
  filterNotificationsByMode,
} from '../lib/subscription-logic';
import type { AppLang } from '../i18n/translations';
import { formatDateTime } from '../i18n/translations';
import type { NotificationItem } from '../types/auth';

interface NotificationsDrawerProps {
  lang: AppLang;
  onNavigate?: (targetTab: string, notification: NotificationItem) => void;
}

function inferNotificationTargetTab(item: NotificationItem): string {
  const hay = `${item.title} ${item.message}`.toLowerCase();
  if (hay.includes('تذكرة') || hay.includes('ticket')) {
    return item.targetScope === 'super_admin' ? 'tickets' : 'support';
  }
  if (hay.includes('صالة جديدة') || hay.includes('انضمام الصالة')) {
    return item.targetScope === 'super_admin' ? 'gyms' : 'overview';
  }
  if (hay.includes('منصة') || hay.includes('كي كارد') || hay.includes('platform')) {
    return item.targetScope === 'super_admin' ? 'payments' : 'platform';
  }
  if (hay.includes('اشتراك') || hay.includes('باقة') || hay.includes('subscription')) {
    return item.targetScope === 'member' ? 'subscriptions' : 'finance';
  }
  if (hay.includes('حصة') || hay.includes('حجز') || hay.includes('class')) return 'classes';
  if (hay.includes('حضور') || hay.includes('check')) return 'attendance';
  return 'overview';
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  lang,
  onNavigate,
}) => {
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = useMemo(() => countUnreadNotifications(items), [items]);
  const visibleItems = useMemo(
    () => filterNotificationsByMode(items, filterMode),
    [items, filterMode],
  );

  const loadNotifications = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/api/notifications',
      );
      setItems(data.notifications || []);
    } catch (err) {
      if (!silent) {
        setError(
          err instanceof Error
            ? err.message
            : lang === 'ar'
              ? 'تعذر الاتصال لجلب الإشعارات.'
              : 'Failed to load notifications.',
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    void loadNotifications();

    const intervalId = setInterval(() => {
      void loadNotifications(true);
    }, 20000);

    const handleFocus = () => {
      void loadNotifications(true);
    };
    const handleChanged = () => {
      void loadNotifications(true);
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('gm:notifications-changed', handleChanged);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('gm:notifications-changed', handleChanged);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadNotifications();
    }
  };

  const handleMarkRead = async (item: NotificationItem) => {
    if (!item.isRead) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      try {
        await apiFetch(`/api/notifications/${item.id}/read`, { method: 'PATCH' });
      } catch {
        void loadNotifications(true);
      }
    }
    if (onNavigate) {
      onNavigate(inferNotificationTargetTab(item), item);
      setOpen(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update notifications.');
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={lang === 'ar' ? 'فتح مركز الإشعارات' : 'Open notifications'}
        aria-expanded={open}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -end-1 min-w-5 h-5 px-1 rounded-full bg-rose-600 text-[11px] font-bold text-white flex items-center justify-center tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={lang === 'ar' ? 'مركز الإشعارات' : 'Notifications Center'}
          className="fixed inset-x-3 top-16 sm:inset-x-auto sm:absolute sm:top-12 sm:end-0 z-50 w-auto sm:w-96 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5.5rem)] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        >
          <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'ar' ? 'مركز الإشعارات' : 'Notifications'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {lang === 'ar' ? `${unreadCount} غير مقروء` : `${unreadCount} unread`}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 transition whitespace-nowrap"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>{lang === 'ar' ? 'قراءة الكل' : 'Mark all'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadNotifications()}
                  disabled={loading}
                  aria-label={lang === 'ar' ? 'تحديث الإشعارات' : 'Refresh notifications'}
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-950 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`rounded-md py-1 transition ${
                  filterMode === 'all'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {lang === 'ar' ? `الكل (${items.length})` : `All (${items.length})`}
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('unread')}
                className={`rounded-md py-1 transition ${
                  filterMode === 'unread'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {lang === 'ar' ? `غير المقروءة (${unreadCount})` : `Unread (${unreadCount})`}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {loading && items.length === 0 ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="animate-pulse space-y-2">
                    <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800/60" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="p-5 text-center space-y-3">
                <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
                <button
                  type="button"
                  onClick={() => void loadNotifications()}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
                </button>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="p-8 text-center">
                <Bell className="mx-auto h-8 w-8 text-slate-400 mb-2" />
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {filterMode === 'unread'
                    ? (lang === 'ar' ? 'لا توجد إشعارات غير مقروءة.' : 'No unread notifications.')
                    : (lang === 'ar' ? 'لا توجد إشعارات جديدة حالياً.' : 'No notifications right now.')}
                </p>
              </div>
            ) : (
              visibleItems.map((item) => {
                const Icon =
                  item.type === 'warning' || item.type === 'alert'
                    ? AlertTriangle
                    : item.type === 'success'
                      ? CheckCircle2
                      : Info;
                const iconColor =
                  item.type === 'alert'
                    ? 'text-rose-500'
                    : item.type === 'warning'
                      ? 'text-amber-500'
                      : item.type === 'success'
                        ? 'text-emerald-500'
                        : 'text-sky-500';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleMarkRead(item)}
                    className={`w-full text-start p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition flex items-start gap-3 ${
                      item.isRead ? 'opacity-75' : 'bg-emerald-500/5'
                    }`}
                  >
                    <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${iconColor}`} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </p>
                        {!item.isRead && (
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                            {lang === 'ar' ? 'جديد' : 'New'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.message}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {formatDateTime(item.createdAt, lang)}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
