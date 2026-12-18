import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppLang } from '../i18n/translations';

export interface MonthlyAttendancePoint {
  key: string;
  labelAr: string;
  labelEn: string;
  visits: number;
  classesBooked: number;
  target: number;
}

interface MemberAttendanceChartProps {
  data: MonthlyAttendancePoint[];
  lang: AppLang;
  totalVisits: number;
  currentMonthVisits: number;
  monthlyTarget: number;
}

export const MemberAttendanceChart: React.FC<MemberAttendanceChartProps> = ({
  data,
  lang,
  totalVisits,
  currentMonthVisits,
  monthlyTarget,
}) => {
  const chartData = data.map((d) => ({
    month: lang === 'ar' ? d.labelAr : d.labelEn,
    visits: d.visits,
    classesBooked: d.classesBooked,
  })) as Array<Record<string, unknown>>;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'تقدمك الرياضي — وتيرة الحضور الشهرية' : 'Your Athletic Progress — Monthly Attendance'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar'
              ? 'مقارنة الزيارات الفعلية والحصص المحجوزة خلال آخر 6 أشهر'
              : 'Recorded gym check-ins and booked classes over the past 6 months'}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs tabular-nums">
          <div>
            <span className="text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'هذا الشهر:' : 'This Month:'}
            </span>{' '}
            <strong className="text-emerald-600 dark:text-emerald-400">
              {currentMonthVisits} / {monthlyTarget}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'الإجمالي (6 أشهر):' : '6M Total:'}
            </span>{' '}
            <strong className="text-slate-900 dark:text-slate-100">{totalVisits}</strong>
          </div>
        </div>
      </div>

      <div className="h-64 w-full" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
            <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#94a3b8' }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#94a3b8' }} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0f172a',
                borderColor: '#334155',
                borderRadius: '0.5rem',
                color: '#f8fafc',
                fontSize: '12px',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <ReferenceLine
              y={monthlyTarget}
              stroke="#f59e0b"
              strokeDasharray="4 4"
              label={{
                value: lang === 'ar' ? `الهدف ${monthlyTarget}` : `Goal ${monthlyTarget}`,
                fill: '#f59e0b',
                fontSize: 11,
                position: 'insideTopRight',
              }}
            />
            <Bar
              dataKey="visits"
              name={lang === 'ar' ? 'زيارات الصالة' : 'Gym Visits'}
              fill="#10b981"
              radius={[6, 6, 0, 0]}
            />
            <Bar
              dataKey="classesBooked"
              name={lang === 'ar' ? 'حصص محجوزة' : 'Classes Booked'}
              fill="#0ea5e9"
              radius={[6, 6, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
