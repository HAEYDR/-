export interface CalendarExportBooking {
  id: number;
  classId: number;
  classTitle: string;
  classDescription?: string | null;
  trainerName: string;
  gymName: string;
  gymAddress?: string | null;
  gymCity?: string | null;
  bookingDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  status: string;
  createdAt?: string | Date | null;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldIcsLine(line: string): string {
  const maxBytes = 74;
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  for (const ch of line) {
    if (encoder.encode(current + ch).length > maxBytes) {
      parts.push(current);
      current = ' ' + ch;
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  return parts.join('\r\n');
}

function formatUtcTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

function formatLocalBaghdadDateTime(dateStr: string, timeStr: string): string {
  const cleanDate = dateStr.replace(/[^0-9]/g, '').slice(0, 8);
  const [rawH = '09', rawM = '00'] = timeStr.split(':');
  const h = rawH.replace(/[^0-9]/g, '').padStart(2, '0').slice(0, 2);
  const m = rawM.replace(/[^0-9]/g, '').padStart(2, '0').slice(0, 2);
  return `${cleanDate}T${h}${m}00`;
}

export function generateIcsCalendarString(
  bookings: CalendarExportBooking[],
  calendarName = 'Gym Manager Classes',
): string {
  const nowStamp = formatUtcTimestamp(new Date());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gym Manager Iraq//Class Schedule//AR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    foldIcsLine(`X-WR-CALNAME:${escapeIcsText(calendarName)}`),
    'X-WR-TIMEZONE:Asia/Baghdad',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Baghdad',
    'X-LIC-LOCATION:Asia/Baghdad',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0300',
    'TZOFFSETTO:+0300',
    'TZNAME:+03',
    'DTSTART:19700101T000000',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  for (const booking of bookings) {
    const dtStart = formatLocalBaghdadDateTime(booking.bookingDate, booking.startTime);
    const dtEnd = formatLocalBaghdadDateTime(booking.bookingDate, booking.endTime);
    const location = [booking.gymName, booking.gymAddress, booking.gymCity]
      .filter(Boolean)
      .join(' - ');
    const descriptionParts = [
      `الحصة: ${booking.classTitle}`,
      `المدرب: ${booking.trainerName}`,
      `الصالة: ${booking.gymName}`,
      booking.classDescription ? `الوصف: ${booking.classDescription}` : '',
      `الحالة: ${booking.status}`,
    ].filter(Boolean);

    const statusLine =
      booking.status === 'cancelled' ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED';
    const seq = Math.max(1, Math.floor(Date.now() / 60000) % 100000);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:gymmanager-booking-${booking.id}@gymmanager.iq`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`LAST-MODIFIED:${nowStamp}`);
    lines.push(`SEQUENCE:${seq}`);
    lines.push(`DTSTART;TZID=Asia/Baghdad:${dtStart}`);
    lines.push(`DTEND;TZID=Asia/Baghdad:${dtEnd}`);
    lines.push(foldIcsLine(`SUMMARY:${escapeIcsText(`${booking.classTitle} — ${booking.gymName}`)}`));
    if (location) {
      lines.push(foldIcsLine(`LOCATION:${escapeIcsText(location)}`));
    }
    lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`));
    lines.push(statusLine);
    lines.push('BEGIN:VALARM');
    lines.push('TRIGGER:-PT30M');
    lines.push('ACTION:DISPLAY');
    lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(booking.classTitle)}`));
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function buildGoogleCalendarUrl(booking: CalendarExportBooking): string {
  const dtStart = formatLocalBaghdadDateTime(booking.bookingDate, booking.startTime);
  const dtEnd = formatLocalBaghdadDateTime(booking.bookingDate, booking.endTime);
  const location = [booking.gymName, booking.gymAddress, booking.gymCity]
    .filter(Boolean)
    .join(' - ');
  const details = [
    `المدرب: ${booking.trainerName}`,
    `الصالة: ${booking.gymName}`,
    booking.classDescription || '',
  ]
    .filter(Boolean)
    .join('\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${booking.classTitle} — ${booking.gymName}`,
    dates: `${dtStart}/${dtEnd}`,
    ctz: 'Asia/Baghdad',
    details,
    location,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
