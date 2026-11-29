import type { Chalet } from '@/types/chalet';
import { addDaysIso, formatIsoDate } from '@/utils/bookingPricing';

function parseIcsDateToken(rawValue: string): string | null {
  const cleaned = rawValue.trim();
  const match = cleaned.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  return iso;
}

function expandRangeIso(startIso: string, endIso: string): string[] {
  const startMs = Date.parse(`${startIso}T00:00:00Z`);
  const endMs = Date.parse(`${endIso}T00:00:00Z`);
  if (!Number.isFinite(startMs)) return [];
  const effectiveEnd = Number.isFinite(endMs) && endMs > startMs ? endMs : startMs + 86400000;
  const days = Math.min(365, Math.max(1, Math.round((effectiveEnd - startMs) / 86400000)));
  const out: string[] = [];
  for (let i = 0; i < days; i += 1) {
    out.push(new Date(startMs + i * 86400000).toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Parses an RFC-5545 `.ics` string into sorted `YYYY-MM-DD` dates from `todayIso` onwards.
 */
export function parseIcsBlockedDates(
  icsText: string,
  minDateIso: string = formatIsoDate(new Date())
): string[] {
  if (!icsText || !icsText.includes('VCALENDAR')) {
    return [];
  }

  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const dates = new Set<string>();

  let inEvent = false;
  let dtStart: string | null = null;
  let dtEnd: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      inEvent = true;
      dtStart = null;
      dtEnd = null;
      continue;
    }
    if (trimmed === 'END:VEVENT') {
      if (inEvent && dtStart) {
        const range = expandRangeIso(dtStart, dtEnd || dtStart);
        for (const d of range) {
          if (!minDateIso || d >= minDateIso) {
            dates.add(d);
          }
        }
      }
      inEvent = false;
      dtStart = null;
      dtEnd = null;
      continue;
    }
    if (!inEvent) continue;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const propKey = trimmed.slice(0, colonIdx).split(';')[0].toUpperCase();
    const propVal = trimmed.slice(colonIdx + 1);
    if (propKey === 'DTSTART') {
      dtStart = parseIcsDateToken(propVal);
    } else if (propKey === 'DTEND') {
      dtEnd = parseIcsDateToken(propVal);
    }
  }

  return Array.from(dates).sort();
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Generates an RFC-5545 `.ics` string for a chalet's blocked dates so it can be downloaded
 * or shared with external booking platforms.
 */
export function generateChaletIcsString(
  chalet: Pick<Chalet, 'id' | 'title' | 'blockedDates'>
): string {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const sortedDates = Array.from(new Set(chalet.blockedDates ?? []))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();

  const events = sortedDates.map((dateIso) => {
    const nextIso = addDaysIso(dateIso, 1);
    return [
      'BEGIN:VEVENT',
      `UID:agzstay-${chalet.id}-${dateIso}@agzstay.com`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;VALUE=DATE:${dateIso.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${nextIso.replace(/-/g, '')}`,
      `SUMMARY:${escapeIcsText(`غير متاح - ${chalet.title}`)}`,
      'STATUS:CONFIRMED',
      'END:VEVENT',
    ].join('\r\n');
  });

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AgzStay//Availability Calendar//AR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(chalet.title)}`,
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function getChaletIcalExportUrl(chaletId: string): string {
  try {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://agzstay.com';
    return `${origin}/api/ical-export?id=${encodeURIComponent(chaletId)}`;
  } catch {
    return `https://agzstay.com/api/ical-export?id=${encodeURIComponent(chaletId)}`;
  }
}

export async function fetchAndParseRemoteIcalUrl(
  url: string
): Promise<{ dates: string[] | null; error: string | null }> {
  const trimmed = url.trim();
  if (!trimmed) {
    return { dates: null, error: 'يرجى إدخال رابط ملف .ics الخارجي أولاً.' };
  }
  try {
    const response = await fetch('/api/ical-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: trimmed }),
    });
    const json = (await response.json()) as { dates?: string[]; error?: string };
    if (!response.ok || !Array.isArray(json.dates)) {
      return {
        dates: null,
        error: json.error ?? 'تعذر استيراد ملف التقويم (.ics) من الرابط المحدد.',
      };
    }
    return { dates: json.dates, error: null };
  } catch {
    return {
      dates: null,
      error: 'تعذر الاتصال بخدمة مزامنة التقويم حالياً. يمكنك رفع ملف .ics مباشرة من جهازك.',
    };
  }
}
