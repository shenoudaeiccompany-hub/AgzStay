import type { IncomingMessage, ServerResponse } from 'node:http';
import { lookup } from 'node:dns/promises';
import net from 'node:net';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): this;
  json(data: unknown): void;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;

  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrBlockedIp(normalized.slice(7));
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('رابط التقويم (.ics) غير صالح.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('يجب أن يبدأ رابط التقويم بـ https://');
  }
  if (parsed.username || parsed.password) {
    throw new Error('الرابط غير مسموح بتضمين بيانات اعتماد.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('نطاق الرابط غير مسموح لأسباب أمنية.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('عنوان IP غير مسموح لأسباب أمنية.');
    }
    return parsed;
  }

  const records = await lookup(host, { all: true });
  if (!records.length || records.some((r) => isPrivateOrBlockedIp(r.address))) {
    throw new Error('تعذر التحقق من أمان نطاق رابط التقويم.');
  }

  return parsed;
}

function parseIcalDateToken(rawValue: string): string | null {
  const cleaned = rawValue.trim();
  const match = cleaned.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  return iso;
}

function expandIsoDatesRange(startIso: string, endIso: string): string[] {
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

function extractBlockedDatesFromIcs(icsText: string): string[] {
  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const todayIso = new Date().toISOString().slice(0, 10);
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
        const range = expandIsoDatesRange(dtStart, dtEnd || dtStart);
        for (const d of range) {
          if (d >= todayIso) dates.add(d);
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
      dtStart = parseIcalDateToken(propVal);
    } else if (propKey === 'DTEND') {
      dtEnd = parseIcalDateToken(propVal);
    }
  }

  return Array.from(dates).sort();
}

async function readJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405);
    res.setHeader('Allow', 'POST');
    res.json({ error: 'طريقة الطلب غير مدعومة.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    res.status(400);
    res.json({ error: 'صيغة الطلب غير صالحة.' });
    return;
  }

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  if (!rawUrl) {
    res.status(400);
    res.json({ error: 'يرجى إدخال رابط ملف .ics أولاً.' });
    return;
  }

  let safeUrl: URL;
  try {
    safeUrl = await assertSafePublicUrl(rawUrl);
  } catch (err) {
    res.status(400);
    res.json({ error: err instanceof Error ? err.message : 'رابط التقويم غير مسموح.' });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'error',
      headers: {
        Accept: 'text/calendar, text/plain, */*',
        'User-Agent': 'AgzStay-iCal-Sync/1.0',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      res.status(502);
      res.json({ error: `تعذر جلب ملف التقويم من المصدر الخارجي (HTTP ${response.status}).` });
      return;
    }

    const rawText = await response.text();
    if (rawText.length > 1024 * 1024) {
      res.status(413);
      res.json({ error: 'حجم ملف التقويم يتجاوز الحد المسموح (١ ميجابايت).' });
      return;
    }
    if (!rawText.includes('BEGIN:VCALENDAR')) {
      res.status(422);
      res.json({ error: 'الملف المستلم ليس تقويم iCal (.ics) صالحاً.' });
      return;
    }

    const dates = extractBlockedDatesFromIcs(rawText);
    res.status(200);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ dates, count: dates.length });
  } catch {
    res.status(502);
    res.json({ error: 'تعذر الاتصال برابط التقويم الخارجي أو انقضت المهلة.' });
  } finally {
    clearTimeout(timeout);
  }
}
