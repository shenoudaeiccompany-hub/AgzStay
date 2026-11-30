import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): this;
  json(data: unknown): void;
}

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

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

  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    res.status(503);
    res.json({
      error: 'ميزة المساعد الذكي غير مفعلة على الخادم حالياً (مفتاح GEMINI_API_KEY غير مضبوط).',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    res.status(400);
    res.json({ error: 'صيغة البيانات المرسلة غير صالحة.' });
    return;
  }

  const query = typeof body.query === 'string' ? body.query.trim().slice(0, 800) : '';
  const context = typeof body.context === 'string' ? body.context.trim().slice(0, 1500) : '';

  if (!query || query.length < 2) {
    res.status(400);
    res.json({ error: 'يرجى كتابة استفسارك بشكل واضح (حرفان على الأقل).' });
    return;
  }

  const systemInstruction =
    'أنت مساعد استشاري ذكي لمنصة AgzStay - إجازة ستاي للإيجار المباشر في مصر (شاليهات، شقق مفروشة، شقق فاضية، وفيلات). أجب باللغة العربية الفصحى السلسة والمختصرة، وقدّم نصائح عملية واضحة حول المناطق المصرية والأسعار والتوافر دون اختلاق أرقام هواتف أو روابط خارجية.';

  const userPrompt = context
    ? `السياق المتاح من المنصة:\n${context}\n\nسؤال المستخدم:\n${query}`
    : query;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent`;

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 512,
        },
      }),
      signal: controller.signal,
    });

    if (!geminiRes.ok) {
      res.status(geminiRes.status === 429 ? 429 : 502);
      res.json({
        error:
          geminiRes.status === 429
            ? 'تم تجاوز الحد المؤقت لطلبات المساعد الذكي، يرجى المحاولة بعد قليل.'
            : `تعذر الحصول على رد من نموذج ${GEMINI_MODEL} حالياً (HTTP ${geminiRes.status}).`,
      });
      return;
    }

    const payload = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const reply =
      payload.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() ?? '';

    if (!reply) {
      res.status(502);
      res.json({ error: 'لم يتمكن المساعد الذكي من تكوين إجابة واضحة، حاول إعادة صياغة سؤالك.' });
      return;
    }

    res.status(200);
    res.json({
      reply,
      model: GEMINI_MODEL,
    });
  } catch {
    res.status(504);
    res.json({ error: 'انتهت مهلة الاتصال بخدمة المساعد الذكي، يرجى المحاولة مجدداً.' });
  } finally {
    clearTimeout(timeout);
  }
}
