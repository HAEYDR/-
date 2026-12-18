import React, { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Send } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AppLang } from '../i18n/translations';
import { formatDateTime, trStatus } from '../i18n/translations';

interface SupportTicket {
  id: number;
  subject: string;
  message: string;
  status: string;
  priority: string;
  adminReply: string | null;
  createdAt: string;
}

export const GymSupportTicketsTab: React.FC<{ lang: AppLang }> = ({ lang }) => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [priority, setPriority] = useState('normal');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ tickets: SupportTicket[] }>('/api/support-tickets');
      setTickets(res.tickets || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tickets.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/support-tickets', {
        method: 'POST',
        body: JSON.stringify({ subject, priority, message }),
      });
      setSubject('');
      setMessage('');
      setPriority('normal');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 self-start">
        <div className="flex items-center gap-2">
          <LifeBuoy className="h-5 w-5 text-emerald-500" />
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'فتح تذكرة دعم جديدة' : 'Open Support Ticket'}
          </h3>
        </div>
        {error && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'الموضوع' : 'Subject'}
            </span>
            <input
              type="text"
              required
              minLength={3}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={lang === 'ar' ? 'مثال: استفسار حول تفعيل الاشتراك' : 'e.g. Billing verification'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'الأولوية' : 'Priority'}
            </span>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="low">{lang === 'ar' ? 'منخفضة' : 'Low'}</option>
              <option value="normal">{lang === 'ar' ? 'عادية' : 'Normal'}</option>
              <option value="high">{lang === 'ar' ? 'عالية' : 'High'}</option>
              <option value="urgent">{lang === 'ar' ? 'عاجلة' : 'Urgent'}</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'التفاصيل' : 'Message'}
            </span>
            <textarea
              rows={4}
              required
              minLength={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{submitting ? (lang === 'ar' ? 'جاري الإرسال...' : 'Sending...') : (lang === 'ar' ? 'إرسال التذكرة' : 'Submit Ticket')}</span>
          </button>
        </form>
      </div>

      <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {lang === 'ar' ? 'تذاكر الدعم السابقة' : 'Support Ticket History'}
        </h3>
        {loading ? (
          <p className="text-sm text-slate-500">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</p>
        ) : tickets.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            {lang === 'ar' ? 'لم يتم إرسال أي تذاكر دعم حتى الآن.' : 'No support tickets submitted yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {tickets.map((t) => (
              <div key={t.id} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t.subject}
                  </h4>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {trStatus(t.status, lang)} · {t.priority}
                  </span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300">{t.message}</p>
                {t.adminReply && (
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-slate-700 dark:text-slate-200">
                    <strong className="block text-emerald-700 dark:text-emerald-400 mb-1">
                      {lang === 'ar' ? 'رد إدارة المنصة:' : 'Platform Reply:'}
                    </strong>
                    {t.adminReply}
                  </div>
                )}
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {formatDateTime(t.createdAt, lang)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
