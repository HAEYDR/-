import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { attendance, classBookings } from '../../db/schema.ts';

export type WeeklyPeriod = 'this_week' | 'last_week' | 'last_4_weeks';

const baghdadDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Baghdad',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const arMonthFmt = new Intl.DateTimeFormat('ar-IQ', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const enMonthFmt = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const arShortMonthFmt = new Intl.DateTimeFormat('ar-IQ', { month: 'short', timeZone: 'UTC' });
const enShortMonthFmt = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });

const DAY_LABELS: Array<{ ar: string; en: string }> = [
  { ar: 'السبت', en: 'Sat' },
  { ar: 'الأحد', en: 'Sun' },
  { ar: 'الإثنين', en: 'Mon' },
  { ar: 'الثلاثاء', en: 'Tue' },
  { ar: 'الأربعاء', en: 'Wed' },
  { ar: 'الخميس', en: 'Thu' },
  { ar: 'الجمعة', en: 'Fri' },
];

export function toBaghdadDateStr(date: Date): string {
  return baghdadDateFormatter.format(date);
}

function parseIsoUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function addDaysIso(dateStr: string, deltaDays: number): string {
  const dt = parseIsoUtc(dateStr);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Returns Saturday=0 .. Friday=6
function getIraqDayIndex(dateStr: string): number {
  const jsDay = parseIsoUtc(dateStr).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 1) % 7;
}

function getIraqWeekStartIso(dateStr: string): string {
  const idx = getIraqDayIndex(dateStr);
  return addDaysIso(dateStr, -idx);
}

function isValidMonthKey(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(val.trim());
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 100);
}

export async function computeMemberAnalytics(params: {
  gymId: number;
  gymMemberId: number;
  weeklyPeriod?: string;
  monthlyMonth?: string;
}) {
  const { gymId, gymMemberId } = params;
  const weeklyPeriod: WeeklyPeriod =
    params.weeklyPeriod === 'last_week' || params.weeklyPeriod === 'last_4_weeks'
      ? params.weeklyPeriod
      : 'this_week';

  const now = new Date();
  const todayStr = toBaghdadDateStr(now);
  const currentMonthKey = todayStr.slice(0, 7);
  const selectedMonth = isValidMonthKey(params.monthlyMonth)
    ? params.monthlyMonth.trim()
    : currentMonthKey;

  const [attRows, bookingRows] = await Promise.all([
    db
      .select({
        id: attendance.id,
        classId: attendance.classId,
        checkInAt: attendance.checkInAt,
      })
      .from(attendance)
      .where(and(eq(attendance.gymId, gymId), eq(attendance.gymMemberId, gymMemberId))),
    db
      .select({
        id: classBookings.id,
        classId: classBookings.classId,
        bookingDate: classBookings.bookingDate,
        status: classBookings.status,
      })
      .from(classBookings)
      .where(and(eq(classBookings.gymId, gymId), eq(classBookings.gymMemberId, gymMemberId))),
  ]);

  // Index attendance by local Baghdad YYYY-MM-DD
  const visitsByDate = new Map<string, number>();
  const classAttendancePairs = new Set<string>(); // `${date}:${classId}`
  const visitsByMonth = new Map<string, number>();
  const classIdsByMonth = new Map<string, Set<number>>();

  for (const row of attRows) {
    const dateKey = toBaghdadDateStr(new Date(row.checkInAt));
    const monthKey = dateKey.slice(0, 7);
    visitsByDate.set(dateKey, (visitsByDate.get(dateKey) ?? 0) + 1);
    visitsByMonth.set(monthKey, (visitsByMonth.get(monthKey) ?? 0) + 1);
    if (row.classId !== null) {
      classAttendancePairs.add(`${dateKey}:${row.classId}`);
      if (!classIdsByMonth.has(monthKey)) classIdsByMonth.set(monthKey, new Set<number>());
      classIdsByMonth.get(monthKey)!.add(row.classId);
    }
  }

  // Classify non-cancelled bookings accurately
  type ClassifiedBooking = {
    id: number;
    classId: number;
    bookingDate: string;
    monthKey: string;
    isAttended: boolean;
    isMissed: boolean;
  };

  const classifiedBookings: ClassifiedBooking[] = [];
  const bookingsByDate = new Map<string, ClassifiedBooking[]>();
  const bookingsByMonth = new Map<string, ClassifiedBooking[]>();

  for (const b of bookingRows) {
    if (b.status === 'cancelled') continue;
    const pairKey = `${b.bookingDate}:${b.classId}`;
    const isAttended = b.status === 'attended' || classAttendancePairs.has(pairKey);
    const isMissed = !isAttended && b.bookingDate < todayStr;
    const item: ClassifiedBooking = {
      id: b.id,
      classId: b.classId,
      bookingDate: b.bookingDate,
      monthKey: b.bookingDate.slice(0, 7),
      isAttended,
      isMissed,
    };
    classifiedBookings.push(item);

    if (!bookingsByDate.has(b.bookingDate)) bookingsByDate.set(b.bookingDate, []);
    bookingsByDate.get(b.bookingDate)!.push(item);

    if (!bookingsByMonth.has(item.monthKey)) bookingsByMonth.set(item.monthKey, []);
    bookingsByMonth.get(item.monthKey)!.push(item);

    if (isAttended) {
      if (!classIdsByMonth.has(item.monthKey)) classIdsByMonth.set(item.monthKey, new Set<number>());
      classIdsByMonth.get(item.monthKey)!.add(b.classId);
    }
  }

  // ==============================
  // 1. WEEKLY ANALYTICS
  // ==============================
  const thisWeekStart = getIraqWeekStartIso(todayStr);
  const lastWeekStart = addDaysIso(thisWeekStart, -7);

  let weeklyRangeStart = thisWeekStart;
  let weeklyRangeEnd = addDaysIso(thisWeekStart, 6);
  let weeklySeries: Array<{
    key: string;
    labelAr: string;
    labelEn: string;
    attendedVisits: number;
    attendedClasses: number;
    bookedClasses: number;
    missedClasses: number;
  }> = [];

  if (weeklyPeriod === 'last_4_weeks') {
    weeklyRangeStart = addDaysIso(thisWeekStart, -21);
    weeklyRangeEnd = addDaysIso(thisWeekStart, 6);

    for (let w = 0; w < 4; w++) {
      const wStart = addDaysIso(thisWeekStart, (w - 3) * 7);
      const wEnd = addDaysIso(wStart, 6);
      let attendedVisits = 0;
      let attendedClasses = 0;
      let bookedClasses = 0;
      let missedClasses = 0;

      for (let d = 0; d < 7; d++) {
        const dIso = addDaysIso(wStart, d);
        attendedVisits += visitsByDate.get(dIso) ?? 0;
        const dayBookings = bookingsByDate.get(dIso) ?? [];
        bookedClasses += dayBookings.length;
        attendedClasses += dayBookings.filter((b) => b.isAttended).length;
        missedClasses += dayBookings.filter((b) => b.isMissed).length;
      }

      const startShort = wStart.slice(5);
      const endShort = wEnd.slice(5);
      weeklySeries.push({
        key: wStart,
        labelAr: w === 3 ? 'هذا الأسبوع' : `${startShort} → ${endShort}`,
        labelEn: w === 3 ? 'This Week' : `${startShort}..${endShort}`,
        attendedVisits,
        attendedClasses,
        bookedClasses,
        missedClasses,
      });
    }
  } else {
    const startIso = weeklyPeriod === 'last_week' ? lastWeekStart : thisWeekStart;
    weeklyRangeStart = startIso;
    weeklyRangeEnd = addDaysIso(startIso, 6);

    for (let d = 0; d < 7; d++) {
      const dIso = addDaysIso(startIso, d);
      const dayBookings = bookingsByDate.get(dIso) ?? [];
      weeklySeries.push({
        key: dIso,
        labelAr: DAY_LABELS[d].ar,
        labelEn: DAY_LABELS[d].en,
        attendedVisits: visitsByDate.get(dIso) ?? 0,
        attendedClasses: dayBookings.filter((b) => b.isAttended).length,
        bookedClasses: dayBookings.length,
        missedClasses: dayBookings.filter((b) => b.isMissed).length,
      });
    }
  }

  // Sum stats across weeklyRangeStart..weeklyRangeEnd
  let weeklyTotalVisits = 0;
  let weeklyActiveDays = 0;
  let weeklyBookedClasses = 0;
  let weeklyAttendedClasses = 0;
  let weeklyMissedClasses = 0;
  const rangeSpanDays =
    weeklyPeriod === 'last_4_weeks' ? 28 : 7;

  for (let i = 0; i < rangeSpanDays; i++) {
    const dIso = addDaysIso(weeklyRangeStart, i);
    const v = visitsByDate.get(dIso) ?? 0;
    weeklyTotalVisits += v;
    if (v > 0) weeklyActiveDays += 1;
    const dayB = bookingsByDate.get(dIso) ?? [];
    weeklyBookedClasses += dayB.length;
    weeklyAttendedClasses += dayB.filter((b) => b.isAttended).length;
    weeklyMissedClasses += dayB.filter((b) => b.isMissed).length;
  }

  const prevPeriodStart = addDaysIso(weeklyRangeStart, -rangeSpanDays);
  let prevWeeklyVisits = 0;
  for (let i = 0; i < rangeSpanDays; i++) {
    prevWeeklyVisits += visitsByDate.get(addDaysIso(prevPeriodStart, i)) ?? 0;
  }

  // ==============================
  // 2. MONTHLY ANALYTICS
  // ==============================
  const [currYearNum, currMonthNum] = currentMonthKey.split('-').map(Number);
  const availableMonths: Array<{ monthKey: string; labelAr: string; labelEn: string }> = [];
  for (let offset = 5; offset >= 0; offset--) {
    const ref = new Date(Date.UTC(currYearNum, currMonthNum - 1 - offset, 1));
    const y = ref.getUTCFullYear();
    const m = String(ref.getUTCMonth() + 1).padStart(2, '0');
    const mk = `${y}-${m}`;
    availableMonths.push({
      monthKey: mk,
      labelAr: arMonthFmt.format(ref),
      labelEn: enMonthFmt.format(ref),
    });
  }

  // Ensure selectedMonth is included if user requested an older valid month
  if (!availableMonths.some((m) => m.monthKey === selectedMonth)) {
    const [sy, sm] = selectedMonth.split('-').map(Number);
    const ref = new Date(Date.UTC(sy, sm - 1, 1));
    availableMonths.unshift({
      monthKey: selectedMonth,
      labelAr: arMonthFmt.format(ref),
      labelEn: enMonthFmt.format(ref),
    });
  }

  const sixMonthSeries = availableMonths.slice(-6).map((m) => {
    const ref = new Date(Date.UTC(Number(m.monthKey.slice(0, 4)), Number(m.monthKey.slice(5, 7)) - 1, 1));
    const mBookings = bookingsByMonth.get(m.monthKey) ?? [];
    return {
      monthKey: m.monthKey,
      labelAr: arShortMonthFmt.format(ref),
      labelEn: enShortMonthFmt.format(ref),
      visits: visitsByMonth.get(m.monthKey) ?? 0,
      distinctClasses: classIdsByMonth.get(m.monthKey)?.size ?? 0,
      bookedClasses: mBookings.length,
      attendedClasses: mBookings.filter((b) => b.isAttended).length,
      missedClasses: mBookings.filter((b) => b.isMissed).length,
    };
  });

  const [selYear, selMonth] = selectedMonth.split('-').map(Number);
  const daysInSelectedMonth = new Date(Date.UTC(selYear, selMonth, 0)).getUTCDate();
  const dailySeries: Array<{ day: number; label: string; visits: number }> = [];
  let selectedMonthActiveDays = 0;

  const weeksBreakdownMap = new Map<
    number,
    {
      weekIndex: number;
      labelAr: string;
      labelEn: string;
      visits: number;
      bookedClasses: number;
      attendedClasses: number;
      missedClasses: number;
    }
  >();

  for (let d = 1; d <= daysInSelectedMonth; d++) {
    const dStr = `${selectedMonth}-${String(d).padStart(2, '0')}`;
    const v = visitsByDate.get(dStr) ?? 0;
    if (v > 0) selectedMonthActiveDays += 1;
    dailySeries.push({ day: d, label: String(d), visits: v });

    const weekIdx = Math.min(5, Math.floor((d - 1) / 7) + 1);
    if (!weeksBreakdownMap.has(weekIdx)) {
      const startDay = (weekIdx - 1) * 7 + 1;
      const endDay = Math.min(daysInSelectedMonth, weekIdx * 7);
      weeksBreakdownMap.set(weekIdx, {
        weekIndex: weekIdx,
        labelAr: `الأسبوع ${weekIdx} (${startDay}-${endDay})`,
        labelEn: `Week ${weekIdx} (${startDay}-${endDay})`,
        visits: 0,
        bookedClasses: 0,
        attendedClasses: 0,
        missedClasses: 0,
      });
    }
    const bucket = weeksBreakdownMap.get(weekIdx)!;
    bucket.visits += v;
    const dayB = bookingsByDate.get(dStr) ?? [];
    bucket.bookedClasses += dayB.length;
    bucket.attendedClasses += dayB.filter((b) => b.isAttended).length;
    bucket.missedClasses += dayB.filter((b) => b.isMissed).length;
  }

  const weeksBreakdown = Array.from(weeksBreakdownMap.values()).sort(
    (a, b) => a.weekIndex - b.weekIndex,
  );

  const selectedMonthVisits = visitsByMonth.get(selectedMonth) ?? 0;
  const selectedMonthBookings = bookingsByMonth.get(selectedMonth) ?? [];
  const selectedMonthAttendedBookings = selectedMonthBookings.filter((b) => b.isAttended).length;
  const selectedMonthMissedBookings = selectedMonthBookings.filter((b) => b.isMissed).length;
  const dueOrCompletedInMonth = selectedMonthAttendedBookings + selectedMonthMissedBookings;

  let commitmentRatePct: number | null = null;
  let commitmentBasis: 'due_bookings' | 'all_month_bookings' | 'none' = 'none';
  if (dueOrCompletedInMonth > 0) {
    commitmentRatePct = Math.round((selectedMonthAttendedBookings / dueOrCompletedInMonth) * 100);
    commitmentBasis = 'due_bookings';
  } else if (selectedMonthBookings.length > 0) {
    commitmentRatePct = Math.round(
      (selectedMonthAttendedBookings / selectedMonthBookings.length) * 100,
    );
    commitmentBasis = 'all_month_bookings';
  }

  const prevMonthRef = new Date(Date.UTC(selYear, selMonth - 2, 1));
  const prevMonthKey = `${prevMonthRef.getUTCFullYear()}-${String(prevMonthRef.getUTCMonth() + 1).padStart(2, '0')}`;
  const prevMonthVisits = visitsByMonth.get(prevMonthKey) ?? 0;

  // ==============================
  // 3. ATHLETIC PROGRESS ("تطور نشاطك الرياضي")
  // ==============================
  const completedKeys = new Set<string>();
  for (const p of classAttendancePairs) completedKeys.add(p);
  for (const b of classifiedBookings) {
    if (b.isAttended) completedKeys.add(`${b.bookingDate}:${b.classId}`);
  }

  let activeWeeksLast4 = 0;
  let last4WeeksTotalVisits = 0;
  for (let w = 0; w < 4; w++) {
    const wStart = addDaysIso(thisWeekStart, (w - 3) * 7);
    let wVisits = 0;
    for (let d = 0; d < 7; d++) {
      wVisits += visitsByDate.get(addDaysIso(wStart, d)) ?? 0;
    }
    last4WeeksTotalVisits += wVisits;
    if (wVisits > 0) activeWeeksLast4 += 1;
  }

  let current30DaysVisits = 0;
  let previous30DaysVisits = 0;
  for (let i = 0; i < 30; i++) {
    current30DaysVisits += visitsByDate.get(addDaysIso(todayStr, -i)) ?? 0;
    previous30DaysVisits += visitsByDate.get(addDaysIso(todayStr, -(i + 30))) ?? 0;
  }

  const periodDeltaVisits = current30DaysVisits - previous30DaysVisits;
  const periodDeltaPct = computeDeltaPct(current30DaysVisits, previous30DaysVisits);
  let trendDirection: 'improving' | 'declining' | 'steady' | 'no_data' = 'no_data';
  if (current30DaysVisits === 0 && previous30DaysVisits === 0) {
    trendDirection = 'no_data';
  } else if (periodDeltaVisits > 0) {
    trendDirection = 'improving';
  } else if (periodDeltaVisits < 0) {
    trendDirection = 'declining';
  } else {
    trendDirection = 'steady';
  }

  return {
    todayStr,
    weekly: {
      period: weeklyPeriod,
      range: { start: weeklyRangeStart, end: weeklyRangeEnd },
      series: weeklySeries,
      summary: {
        totalVisits: weeklyTotalVisits,
        activeDays: weeklyActiveDays,
        bookedClasses: weeklyBookedClasses,
        attendedClasses: weeklyAttendedClasses,
        missedClasses: weeklyMissedClasses,
        prevPeriodVisits: prevWeeklyVisits,
        deltaVisits: weeklyTotalVisits - prevWeeklyVisits,
        deltaPct: computeDeltaPct(weeklyTotalVisits, prevWeeklyVisits),
      },
    },
    monthly: {
      selectedMonth,
      availableMonths,
      sixMonthSeries,
      dailySeries,
      weeksBreakdown,
      summary: {
        totalVisits: selectedMonthVisits,
        activeDays: selectedMonthActiveDays,
        distinctClassesAttended: classIdsByMonth.get(selectedMonth)?.size ?? 0,
        bookedClassesInMonth: selectedMonthBookings.length,
        attendedClassesInMonth: selectedMonthAttendedBookings,
        missedClassesInMonth: selectedMonthMissedBookings,
        commitmentRatePct,
        commitmentBasis,
        previousMonth: {
          monthKey: prevMonthKey,
          labelAr: arMonthFmt.format(prevMonthRef),
          labelEn: enMonthFmt.format(prevMonthRef),
          visits: prevMonthVisits,
          deltaVisits: selectedMonthVisits - prevMonthVisits,
          deltaPct: computeDeltaPct(selectedMonthVisits, prevMonthVisits),
        },
      },
    },
    athleticProgress: {
      totalAttendedVisits: attRows.length,
      totalCompletedClasses: completedKeys.size,
      activeWeeksLast4,
      consistencyRatePct: Math.round((activeWeeksLast4 / 4) * 100),
      weeklyAverageLast4Weeks: Number((last4WeeksTotalVisits / 4).toFixed(1)),
      current30DaysVisits,
      previous30DaysVisits,
      periodDeltaVisits,
      periodDeltaPct,
      trendDirection,
    },
  };
}
