import React, { useCallback, useEffect, useState } from 'react';
import { BellPlus, Send } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AppLang } from '../i18n/translations';
import { formatDateTime } from '../i18n/translations';

interface SentNotificationRow {
  id: number;
  title: string;
  message: string;
  type: string;
  targetScope: string;
  recipientUserId: number | null;
  createdAt: string;
}

interface MemberSelectItem {
  id: number;
  fullName: string;
  memberCode: string;
  userId: number | null;
}

export const GymNotificationsTab: React.FC<{ lang: AppLang }> = ({ lang }) => {
  const [sentList, setSentList] = useState<SentNotificationRow[]>([]);
  const [members, setMembers] = useState<MemberSelectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState<'info' | 'warning' | 'success' | 'alert'>('info');
  const [audience, setAudience] = useState<'all_members' | 'single_member' | 'trainers' | 'all_gym'>('all_members');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sentRes, membersRes] = await Promise.all([
        apiFetch<{ notifications: SentNotificationRow[] }>('/api/gym/notifications/sent'),
        apiFetch<{ members: MemberSelectItem[] }>('/api/gym/members'),
      ]);
      setSentList(sentRes.notifications || []);
      setMembers((membersRes.members || []).filter((m) => Boolean(m.userId)));
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load notifications.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch('/api/gym/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          title,
          message,
          type,
          audience,
          gymMemberId: audience === 'single_member' && selectedMemberId ? Number(selectedMemberId) : undefined,
        }),
      });
      setTitle('');
      setMessage('');
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم إرسال الإشعار للمستهدفين بنجاح.' : 'Notification sent successfully.',
      });
      window.dispatchEvent(new Event('gm:notifications-changed'));
      await load();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to send notification.' });
    } finally {
      setSubmitting(false);
    }
  };

  const scopeLabel = (n: SentNotificationRow) => {
    if (n.recipientUserId) return lang === 'ar' ? 'عضو محدد' : 'Specific Member';
    if (n.targetScope === 'trainer') return lang === 'ar' ? 'المدربون' : 'Trainers';
    if (n.targetScope === 'gym_all') return lang === 'ar' ? 'جميع منتسبي الصالة' : 'Everyone in Gym';
    return lang === 'ar' ? 'جميع الأعضاء' : 'All Members';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 self-start">
        <div className="flex items-center gap-2">
          <BellPlus className="h-5 w-5 text-emerald-500" />
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'إرسال إشعار لأعضاء الصالة' : 'Send Gym Notification'}
          </h3>
        </div>

        {feedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleBroadcast} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'الجمهور المستهدف' : 'Target Audience'}
            </span>
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as typeof audience)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="all_members">{lang === 'ar' ? 'جميع أعضاء الصالة' : 'All Gym Members'}</option>
              <option value="single_member">{lang === 'ar' ? 'عضو محدد' : 'Specific Member'}</option>
              <option value="trainers">{lang === 'ar' ? 'جميع المدربين' : 'All Trainers'}</option>
              <option value="all_gym">{lang === 'ar' ? 'الجميع (الأعضاء والمدربون والموظفون)' : 'Everyone in Gym'}</option>
            </select>
          </label>

          {audience === 'single_member' && (
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'اختر العضو (المرتبط بحساب تطبيق)' : 'Select Member'}
              </span>
              <select
                required
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">{lang === 'ar' ? 'اختر عضواً...' : 'Choose member...'}</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.memberCode})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'نوع الإشعار' : 'Notification Type'}
            </span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="info">{lang === 'ar' ? 'إعلان / معلومة' : 'Announcement (Info)'}</option>
              <option value="warning">{lang === 'ar' ? 'تنبيه هام' : 'Reminder (Warning)'}</option>
              <option value="success">{lang === 'ar' ? 'تأكيد / عرض جديد' : 'Good News (Success)'}</option>
              <option value="alert">{lang === 'ar' ? 'تحذير / عاجل' : 'Urgent (Alert)'}</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'عنوان الإشعار' : 'Title'}
            </span>
            <input
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'ar' ? 'مثال: جدول ساعات الدوام في العيد' : 'e.g. Holiday Hours Update'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'نص الإشعار' : 'Message'}
            </span>
            <textarea
              rows={4}
              required
              minLength={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={lang === 'ar' ? 'اكتب الرسالة التي ستصل فوراً لتطبيق الأعضاء...' : 'Write notification message...'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{submitting ? (lang === 'ar' ? 'جاري الإرسال...' : 'Sending...') : (lang === 'ar' ? 'إرسال الإشعار الآن' : 'Broadcast Notification')}</span>
          </button>
        </form>
      </div>

      <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {lang === 'ar' ? 'سجل الإشعارات المرسلة لأعضاء الصالة' : 'Sent Gym Notifications Log'}
        </h3>
        {loading ? (
          <p className="text-sm text-slate-500">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</p>
        ) : sentList.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            {lang === 'ar' ? 'لم يتم إرسال أي إشعارات مخصصة للأعضاء بعد.' : 'No notifications broadcast yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {sentList.map((n) => (
              <div key={n.id} className="py-3.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{n.title}</h4>
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {scopeLabel(n)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{n.message}</p>
                <p className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(n.createdAt, lang)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
