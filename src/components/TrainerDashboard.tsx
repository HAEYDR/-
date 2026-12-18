import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { CLASS_CATEGORY_META, normalizeClassCategory } from '../lib/class-categories';
import type { AppLang } from '../i18n/translations';
import { formatDateTime, trStatus } from '../i18n/translations';
import { AttendanceManagementTab } from './GymOperationsTabs';

interface TrainerOverview {
  trainer: { fullName: string; specialty: string; workSchedule: string | null } | null;
  classes: Array<{
    id: number;
    title: string;
    category: string;
    daysOfWeek: string;
    startTime: string;
    endTime: string;
    capacity: number;
    imageUrl: string | null;
  }>;
  bookings: Array<{
    id: number;
    memberName: string;
    memberCode: string;
    classTitle: string;
    bookingDate: string;
    status: string;
  }>;
}

export const TrainerDashboard: React.FC<{
  lang: AppLang;
  activeTab: string;
  onTabChange: (tab: string) => void;
}> = ({ lang, activeTab, onTabChange }) => {
  const [data, setData] = useState<TrainerOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<TrainerOverview>('/api/trainer/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trainer overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return <div className="p-6 text-sm text-slate-500">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>;
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'overview', ar: 'جدول حصصي', en: 'My Classes' },
            { id: 'bookings', ar: 'المتدربون المسجلون', en: 'Class Bookings' },
            { id: 'attendance', ar: 'تسجيل الحضور', en: 'Attendance Check-In' },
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

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {data?.classes.map((cls) => {
            const cat = CLASS_CATEGORY_META[normalizeClassCategory(cls.category)];
            return (
              <div
                key={cls.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {lang === 'ar' ? cat.labelAr : cat.labelEn}
                  </p>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">{cls.title}</h4>
                </div>
                <p className="border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs text-slate-500 tabular-nums">
                  {cls.daysOfWeek} · {cls.startTime}–{cls.endTime} · {cls.capacity} {lang === 'ar' ? 'مقعد' : 'seats'}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'bookings' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="py-2.5 pe-4">{lang === 'ar' ? 'المتدرب' : 'Member'}</th>
                <th className="py-2.5 pe-4">{lang === 'ar' ? 'الحصة' : 'Class'}</th>
                <th className="py-2.5 pe-4">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                <th className="py-2.5">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data?.bookings.map((b) => (
                <tr key={b.id}>
                  <td className="py-3 pe-4">
                    <p className="font-semibold">{b.memberName}</p>
                    <p className="text-xs text-slate-500 font-mono">{b.memberCode}</p>
                  </td>
                  <td className="py-3 pe-4 text-xs">{b.classTitle}</td>
                  <td className="py-3 pe-4 text-xs tabular-nums">{b.bookingDate}</td>
                  <td className="py-3 text-xs font-semibold">{trStatus(b.status, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'attendance' && <AttendanceManagementTab lang={lang} />}
    </div>
  );
};
