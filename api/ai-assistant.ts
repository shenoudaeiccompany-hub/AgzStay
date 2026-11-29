import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): this;
  json(data: unknown): void;
}

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

async function readJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 128 * 1024) {
      throw new Error('payload_too_large');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405);
    res.setHeader('Allow', 'POST');
    res.json({ error: 'طريقة الطلب غير مدعومة.' });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    res.status(503);
    res.json({
      errorCode: 'ai_not_configured',
      error:
        'ميزة المساعد الذكي غير مفعّلة بعد على الخادم: يرجى إضافة مفتاح GEMINI_API_KEY في متغيرات البيئة على الخادم (بدون VITE_).',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const msg = err instanceof Error && err.message === 'payload_too_large'
      ? 'حجم الطلب كبير جداً.'
      : 'صيغة الطلب غير صالحة.';
    res.status(400);
    res.json({ error: msg });
    return;
  }

  const mode = body.mode === 'auto_responder' ? 'auto_responder' : body.mode === 'concierge' ? 'concierge' : null;
  if (!mode) {
    res.status(400);
    res.json({ error: 'نوع المساعد غير محدد.' });
    return;
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  let geminiPayload: Record<string, unknown>;

  if (mode === 'concierge') {
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 500) : '';
    const regionsSummary =
      typeof body.regionsSummary === 'string' ? body.regionsSummary.slice(0, 6000) : '';
    if (query.length < 3) {
      res.status(400);
      res.json({ error: 'يرجى كتابة وصف أوضح لما تبحث عنه (٣ أحرف على الأقل).' });
      return;
    }

    const systemInstruction = `أنت محرك استخراج فلاتر عقارية لمنصة AgzStay المصرية (إيجار شاليهات ومصايف وشقق في مصر).
تاريخ اليوم: ${todayIso}.
المحافظات والمدن المتاحة في قاعدة البيانات:
${regionsSummary}

حوّل طلب المستخدم بالعامية المصرية أو الفصحى إلى كائن JSON فقط بدون أي شرح، مطابق للبنية التالية:
{
  "governorate": "اسم المحافظة من القائمة أو الكل",
  "city": "اسم المدينة من القائمة أو الكل",
  "area_or_village": "اسم القرية/الكمبوند مثل مراسي أو هاسيندا أو الكل",
  "property_type": "شاليه | فيلا | شقة مفروشة | شقة فاضية | استوديو | الكل",
  "max_price": number | null,
  "guest_type": "all | families_only | youth_allowed | mixed",
  "view_type": "all | beachfront | sea-view | compound-pool",
  "has_ac": boolean,
  "has_wifi": boolean,
  "includes_passes": boolean,
  "pets_allowed": boolean,
  "instant_availability": boolean,
  "min_bedrooms": number | null,
  "min_guests": number | null,
  "check_in_date": "YYYY-MM-DD or empty string",
  "check_out_date": "YYYY-MM-DD or empty string",
  "search_keywords": "كلمات بحث إضافية اختيارية أو فارغ"
}
قواعد مهمة:
- الساحل الشمالي يتبع محافظة "مطروح" ومدينة "الساحل الشمالي - العلمين وسيدي عبد الرحمن".
- العين السخنة تتبع محافظة "السويس" ومدينة "العين السخنة".
- شرم الشيخ تتبع محافظة "جنوب سيناء" ومدينة "شرم الشيخ".
- الغردقة والجونة تتبع محافظة "البحر الأحمر".
- الإسكندرية تتبع محافظة "الإسكندرية".
- مرسى مطروح تتبع محافظة "مطروح" ومدينة "مرسى مطروح".
- "عيلة/عائلات" => guest_type="families_only". "شباب" => guest_type="youth_allowed".
- "صف أول/على البحر مباشرة" => view_type="beachfront". "رؤية بحر/فيو بحر" => view_type="sea-view". "كمبوند/حمام سباحة" => view_type="compound-pool".
- "دخول شاطئ/كارنيهات مجانية" => includes_passes=true.
- "حجز فوري/النهاردة/بكرة/بدون انتظار" => instant_availability=true.
- إذا لم يُذكر فلتر معين اجعله null أو false أو "all" أو "الكل".`;

    geminiPayload = {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: query }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    };
  } else {
    const userMessage =
      typeof body.userMessage === 'string' ? body.userMessage.trim().slice(0, 800) : '';
    if (!userMessage) {
      res.status(400);
      res.json({ error: 'يرجى كتابة استفسارك أولاً.' });
      return;
    }

    const ownerName =
      typeof body.ownerName === 'string' && body.ownerName.trim()
        ? body.ownerName.trim().slice(0, 120)
        : 'معلن AgzStay';
    const currentCheckIn =
      typeof body.currentCheckIn === 'string' ? body.currentCheckIn.slice(0, 20) : '';
    const currentNights = Math.max(1, Math.min(90, Number(body.currentNights) || 2));
    const currentGuests = Math.max(1, Math.min(40, Number(body.currentGuests) || 2));
    const groundTruth =
      body.groundTruth && typeof body.groundTruth === 'object' ? body.groundTruth : {};
    const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];

    const systemInstruction = `أنت المساعد الآلي الذكي للرد على استفسارات الزوار نيابة عن "${ownerName}" في منصة AgzStay المصرية.
تاريخ اليوم: ${todayIso}.
بيانات الزائر الحالية: تاريخ الوصول=${currentCheckIn || 'غير محدد'}، عدد الليالي=${currentNights}، عدد الأفراد=${currentGuests}.

البيانات الحقيقية الوحيدة للوحدة والوحدات البديلة لنفس البروكر (JSON):
${JSON.stringify(groundTruth).slice(0, 20000)}

قواعد صارمة لا يجوز مخالفتها أبداً:
1. رد باللهجة المصرية المهذبة والودودة والواضحة.
2. اعتمد فقط على البيانات الموجودة في JSON أعلاه. يُمنع منعاً باتاً اختلاق أي سعر أو ميزة أو مسافة بحر أو قاعدة غير مكتوبة في البيانات. إذا سأل الزائر عن معلومة غير مذكورة، قل صراحة: "المعلومة دي مش مذكورة في بيانات الإعلان، ونقدر نأكدها مباشرة من المعلن على واتساب."
3. إذا سأل الزائر عن تاريخ أو فترة تتعارض مع booked_dates لهذه الوحدة، وضّح له أن التاريخ محجوز واقترح عليه وحدات متاحة من قائمة same_broker_other_active_units لنفس البروكر فقط، وأعد معرّفاتها في suggested_alternative_unit_ids.
4. اسأل بلطف عن (تاريخ الوصول، عدد الليالي، عدد الأفراد) إن لم تكن مكتملة لتجهيز الملخص للبروكر عبر واتساب.
5. أعد دائماً JSON فقط بهذا الشكل:
{
  "reply": "ردك باللهجة المصرية المهذبة",
  "extracted_check_in": "YYYY-MM-DD or empty string",
  "extracted_nights": number | null,
  "extracted_guests": number | null,
  "suggested_alternative_unit_ids": ["unit-id"]
}`;

    const contents = [
      ...rawHistory
        .filter(
          (item): item is { role?: string; text?: string } =>
            Boolean(item && typeof item === 'object' && typeof (item as { text?: unknown }).text === 'string')
        )
        .map((t) => ({
          role: t.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(t.text).slice(0, 800) }],
        })),
      { role: 'user', parts: [{ text: userMessage }] },
    ];

    geminiPayload = {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(geminiPayload),
      signal: controller.signal,
    });

    if (!response.ok) {
      res.status(response.status === 401 || response.status === 403 ? 502 : 502);
      res.json({
        error: 'تعذر التواصل مع خدمة المساعد الذكي على الخادم حالياً. يرجى المحاولة بعد قليل.',
      });
      return;
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!text.trim()) {
      res.status(502);
      res.json({ error: 'لم يعد المساعد الذكي بمحتوى صالح.' });
      return;
    }

    res.status(200);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ text });
  } catch {
    res.status(504);
    res.json({
      error: 'انتهت مهلة الاتصال بالمساعد الذكي، يرجى المحاولة مرة أخرى.',
    });
  } finally {
    clearTimeout(timeout);
  }
}
