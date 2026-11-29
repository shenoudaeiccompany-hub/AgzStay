import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponse extends ServerResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): this;
  send(body: string): void;
}

interface IcalFeedPayload {
  id: string;
  title?: string;
  location?: string;
  blocked_dates?: string[];
  booking_ranges?: Array<{
    check_in: string;
    check_out: string;
    status?: string;
  }>;
}

function readChaletId(req: VercelRequest): string {
  const fromQuery = req.query?.id;
  if (typeof fromQuery === 'string' && fromQuery.trim()) return fromQuery.trim();
  if (Array.isArray(fromQuery) && fromQuery[0]) return fromQuery[0].trim();
  try {
    const parsed = new URL(req.url ?? '/', 'https://agzstay.com');
    return (parsed.searchParams.get('id') || '').trim();
  } catch {
    return '';
  }
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toCompactIcsDate(iso: string): string {
  return iso.replace(/-/g, '');
}

function addOneDayIso(iso: string): string {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms + 86400000).toISOString().slice(0, 10);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const chaletId = readChaletId(req);
  if (!chaletId) {
    res.status(400);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send('Missing id parameter');
    return;
  }

  const supabaseUrl = (
    process.env.VITE_SUPABASE_URL ||
    process.env.VITE_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).replace(/\/+$/, '');
  const supabaseKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    '';

  let feed: IcalFeedPayload = {
    id: chaletId,
    title: 'وحدة AgzStay',
    blocked_dates: [],
    booking_ranges: [],
  };

  if (supabaseUrl && supabaseKey) {
    try {
      const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/get_chalet_ical_feed`, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ p_chalet_id: chaletId }),
      });

      if (rpcRes.ok) {
        const json = (await rpcRes.json()) as IcalFeedPayload | null;
        if (json && json.id) {
          feed = json;
        }
      }
    } catch {
      // Fallback to minimal empty calendar if upstream is unreachable
    }
  }

  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const events: string[] = [];

  for (const dateIso of feed.blocked_dates ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) continue;
    const nextIso = addOneDayIso(dateIso);
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:blocked-${chaletId}-${dateIso}@agzstay.com`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toCompactIcsDate(dateIso)}`,
        `DTEND;VALUE=DATE:${toCompactIcsDate(nextIso)}`,
        `SUMMARY:${escapeIcsText(`غير متاح - ${feed.title || 'AgzStay'}`)}`,
        'STATUS:CONFIRMED',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  for (const range of feed.booking_ranges ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(range.check_in) || !/^\d{4}-\d{2}-\d{2}$/.test(range.check_out)) {
      continue;
    }
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:booking-${chaletId}-${range.check_in}-${range.check_out}@agzstay.com`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toCompactIcsDate(range.check_in)}`,
        `DTEND;VALUE=DATE:${toCompactIcsDate(range.check_out)}`,
        `SUMMARY:${escapeIcsText(`حجز AgzStay - ${feed.title || chaletId}`)}`,
        'STATUS:CONFIRMED',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AgzStay//Availability Calendar//AR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(feed.title || 'AgzStay Unit Calendar')}`,
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');

  res.status(200);
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `inline; filename="agzstay-${chaletId.replace(/[^a-zA-Z0-9_-]/g, '')}.ics"`);
  res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
  res.send(ics);
}
