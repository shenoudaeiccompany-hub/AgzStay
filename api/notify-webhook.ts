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
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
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

async function assertSafeWebhookUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('رابط Webhook غير صالح.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('يجب أن يستخدم رابط Webhook بروتوكول https:// الآمن.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('لا يُسمح بتضمين بيانات اعتماد داخل رابط Webhook.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('نطاق Webhook غير مسموح لأسباب أمنية.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('عنوان IP غير مسموح لرابط Webhook.');
    }
    return parsed;
  }
  const records = await lookup(host, { all: true });
  if (!records.length || records.some((r) => isPrivateOrBlockedIp(r.address))) {
    throw new Error('نطاق Webhook يشير إلى عنوان داخلي غير مسموح.');
  }
  return parsed;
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

  const supabaseUrl = (
    process.env.VITE_SUPABASE_URL ||
    process.env.VITE_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).replace(/\/+$/, '');
  const supabaseAnonKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    '';

  const authHeader = String(req.headers.authorization ?? '');
  if (!authHeader.startsWith('Bearer ') || !supabaseUrl || !supabaseAnonKey) {
    res.status(401);
    res.json({ error: 'يتطلب إرسال تنبيه Webhook جلسة مستخدم موثّقة.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  let userId = '';
  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!userRes.ok) {
      res.status(401);
      res.json({ error: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً.' });
      return;
    }
    const userData = (await userRes.json()) as { id?: string };
    userId = userData.id ?? '';
  } catch {
    res.status(401);
    res.json({ error: 'تعذر التحقق من جلسة المستخدم.' });
    return;
  }

  if (!userId) {
    res.status(401);
    res.json({ error: 'هوية المستخدم غير صالحة.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    res.status(400);
    res.json({ error: 'بيانات الإشعار غير صالحة.' });
    return;
  }

  const explicitUrl = typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : '';
  let targetUrl = explicitUrl;

  if (!targetUrl) {
    try {
      const whRes = await fetch(
        `${supabaseUrl}/rest/v1/notification_webhooks?user_id=eq.${encodeURIComponent(userId)}&select=webhook_url,is_enabled&limit=1`,
        {
          headers: {
            apikey: supabaseAnonKey,
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        }
      );
      if (whRes.ok) {
        const rows = (await whRes.json()) as Array<{ webhook_url?: string; is_enabled?: boolean }>;
        if (rows[0]?.is_enabled && rows[0]?.webhook_url) {
          targetUrl = rows[0].webhook_url.trim();
        }
      }
    } catch {
      // ignore
    }
  }

  if (!targetUrl) {
    res.status(200);
    res.json({ sent: false, reason: 'no_webhook_configured' });
    return;
  }

  let safeUrl: URL;
  try {
    safeUrl = await assertSafeWebhookUrl(targetUrl);
  } catch (err) {
    res.status(400);
    res.json({ error: err instanceof Error ? err.message : 'رابط Webhook غير آمن.' });
    return;
  }

  const eventType = typeof body.eventType === 'string' ? body.eventType.slice(0, 50) : 'test';
  const title = typeof body.title === 'string' ? body.title.slice(0, 140) : 'تنبيه فوري من AgzStay';
  const message = typeof body.message === 'string' ? body.message.slice(0, 600) : '';

  const payload = {
    source: 'AgzStay',
    event: eventType,
    title,
    text: `${title}\n${message}`.trim(),
    message,
    timestamp: new Date().toISOString(),
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const whResponse = await fetch(safeUrl.toString(), {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!whResponse.ok) {
      res.status(502);
      res.json({ error: `رفض خادم Webhook الطلب (HTTP ${whResponse.status}).` });
      return;
    }

    res.status(200);
    res.json({ sent: true });
  } catch {
    res.status(502);
    res.json({ error: 'تعذر إرسال التنبيه عبر Webhook حالياً.' });
  } finally {
    clearTimeout(timeout);
  }
}
