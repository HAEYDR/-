import React, { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Send, X } from 'lucide-react';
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

interface SupportHelpModalProps {
  open: boolean;
  lang: AppLang;
  onClose: () => void;
}

export const SupportHelpModal: React.FC<SupportHelpModalProps> = ({ open, lang, onClose }) => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(false);
  const [subject, setSubject] = useState('');
  const [priority, setPriority] = useState('normal');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ tickets: SupportTicket[] }>('/api/support-tickets');
      setTickets(res.tickets || []);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load tickets.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void load();
    }
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch('/api/support-tickets', {
        method: 'POST',
        body: JSON.stringify({ subject, priority, message }),
      });
      setSubject('');
      setMessage('');
      setPriority('normal');
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم إرسال طلب المساعدة بنجاح.' : 'Support request submitted.',
      });
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await load();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Submission failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'ar' ? 'المساعدة والدعم الفني' : 'Help & Technical Support'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
    >
      <div className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <LifeBuoy className="h-5 w-5 text-emerald-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar' ? 'المساعدة والدعم الفني' : 'Help & Technical Support'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          {feedback && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                feedback.type === 'ok'
                  ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {lang === 'ar' ? 'إرسال تذكرة مساعدة جديدة' : 'Submit a New Support Ticket'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                minLength={3}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={lang === 'ar' ? 'موضوع المشكلة أو الاستفسار' : 'Subject'}
                className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              />
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                aria-label={lang === 'ar' ? 'الأولوية' : 'Priority'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="low">{lang === 'ar' ? 'منخفضة' : 'Low'}</option>
                <option value="normal">{lang === 'ar' ? 'عادية' : 'Normal'}</option>
                <option value="high">{lang === 'ar' ? 'عالية' : 'High'}</option>
                <option value="urgent">{lang === 'ar' ? 'عاجلة' : 'Urgent'}</option>
              </select>
            </div>
            <textarea
              rows={3}
              required
              minLength={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={lang === 'ar' ? 'اكتب تفاصيل استفسارك هنا...' : 'Describe how we can help...'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? (lang === 'ar' ? 'جاري الإرسال...' : 'Sending...') : (lang === 'ar' ? 'إرسال' : 'Submit')}</span>
            </button>
          </form>

          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'طلباتي السابقة' : 'My Previous Requests'}
            </h4>
            {loading ? (
              <p className="text-xs text-slate-500">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</p>
            ) : tickets.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                {lang === 'ar' ? 'لا توجد طلبات دعم مسجلة بعد.' : 'No support tickets yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {tickets.map((t) => (
                  <div key={t.id} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{t.subject}</span>
                      <span className="text-xs font-semibold text-slate-500">{trStatus(t.status, lang)}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{t.message}</p>
                    {t.adminReply && (
                      <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5 text-xs">
                        <strong className="text-emerald-600 dark:text-emerald-400">
                          {lang === 'ar' ? 'رد الدعم: ' : 'Support Reply: '}
                        </strong>
                        {t.adminReply}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(t.createdAt, lang)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
