import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): this;
  json(data: unknown): void;
}

const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
] as const;

function sanitizeApiKey(raw: string | undefined): string {
  return (raw || '')
    .trim()
    .replace(/^["']+/, '')
    .replace(/["']+$/, '')
    .trim();
}

function buildCandidateUrls(model: string, apiKey: string): string[] {
  if (apiKey.startsWith('AQ.')) {
    return [
      `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent`,
      `https://aiplatform.googleapis.com/v1beta1/publishers/google/models/${model}:generateContent`,
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    ];
  }
  return [`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`];
}

async function discoverAvailableGeminiModel(apiKey: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const candidates = (json.models ?? [])
      .filter(
        (m) =>
          typeof m.name === 'string' &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          m.name.includes('gemini')
      )
      .map((m) => m.name!.replace(/^models\//, ''));
    const flash = candidates.find((n) => n.includes('flash'));
    return flash ?? candidates[0] ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeAutoResponderContents(
  rawHistory: unknown[],
  userMessage: string
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  const normalized: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

  for (const item of rawHistory) {
    if (!item || typeof item !== 'object') continue;
    const rawText = (item as { text?: unknown }).text;
    if (typeof rawText !== 'string' || !rawText.trim()) continue;
    const role: 'user' | 'model' =
      (item as { role?: unknown }).role === 'assistant' ||
      (item as { role?: unknown }).role === 'model'
        ? 'model'
        : 'user';

    // Gemini REST API requires conversation history to start with a 'user' turn
    if (normalized.length === 0 && role === 'model') {
      continue;
    }

    const text = rawText.trim().slice(0, 800);
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text = `${prev.parts[0].text}\n${text}`.slice(0, 1400);
    } else {
      normalized.push({ role, parts: [{ text }] });
    }
  }

  const prev = normalized[normalized.length - 1];
  if (prev && prev.role === 'user') {
    prev.parts[0].text = `${prev.parts[0].text}\n${userMessage}`.slice(0, 1400);
  } else {
    normalized.push({ role: 'user', parts: [{ text: userMessage }] });
  }

  return normalized;
}

function mapGeminiErrorToArabic(status: number, rawBodyText: string): {
  errorCode: string;
  message: string;
  retryableWithNextModel: boolean;
} {
  let detail = '';
  let apiStatus = '';
  try {
    const parsed = JSON.parse(rawBodyText) as {
      error?: { message?: string; status?: string };
    };
    detail = parsed.error?.message || '';
    apiStatus = parsed.error?.status || '';
  } catch {
    detail = rawBodyText.slice(0, 200);
  }

  const lower = `${apiStatus} ${detail}`.toLowerCase();
  const safeDetail = detail
    .replace(/AIza[0-9A-Za-z_-]+/g, '[KEY]')
    .replace(/AQ\.[0-9A-Za-z_-]+/g, '[KEY]')
    .trim()
    .slice(0, 180);

  if (
    status === 400 &&
    (lower.includes('api key not valid') ||
      lower.includes('api_key_invalid') ||
      lower.includes('invalid api key'))
  ) {
    return {
      errorCode: 'gemini_invalid_key',
      message:
        'مفتاح GEMINI_API_KEY المضاف على الخادم غير صالح. تأكد من نسخ المفتاح الصحيح من Google AI Studio بدون مسافات أو علامات تنصيص ثم أعد النشر.',
      retryableWithNextModel: false,
    };
  }

  if (status === 401 || status === 403 || lower.includes('permission_denied')) {
    if (lower.includes('referer') || lower.includes('referrer')) {
      return {
        errorCode: 'gemini_referrer_restricted',
        message:
          'مفتاح GEMINI_API_KEY مقيّد بنطاق موقع (HTTP Referrer) لذا يرفض الخادم استخدامه (403). قم بإزالة قيود النطاق من المفتاح في Google Cloud أو أنشئ مفتاحاً غير مقيد ثم أعد النشر.',
        retryableWithNextModel: false,
      };
    }
    return {
      errorCode: 'gemini_permission_denied',
      message: safeDetail
        ? `مفتاح GEMINI_API_KEY مرفوض من جوجل (403): ${safeDetail}`
        : 'مفتاح GEMINI_API_KEY مرفوض من جوجل (403): تأكد من صلاحية المفتاح وتفعيل API المطلوب في مشروع Google Cloud.',
      retryableWithNextModel: false,
    };
  }

  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      errorCode: 'gemini_quota_exceeded',
      message:
        'تم تجاوز الحد المسموح لطلبات Gemini API مؤقتاً (429). يرجى الانتظار دقيقة ثم المحاولة مجدداً أو مراجعة الحصة في Google AI Studio.',
      retryableWithNextModel: true,
    };
  }

  if (status === 404 || lower.includes('not found') || lower.includes('is not supported')) {
    return {
      errorCode: 'gemini_model_unavailable',
      message: safeDetail
        ? `نموذج المساعد الذكي غير متاح لهذا المفتاح حالياً (404): ${safeDetail}`
        : 'نموذج المساعد الذكي غير متاح لهذا المفتاح حالياً (404).',
      retryableWithNextModel: true,
    };
  }

  if (status >= 500) {
    return {
      errorCode: 'gemini_upstream_error',
      message: `خدمة Gemini مزدحمة مؤقتاً (${status}). يرجى المحاولة بعد قليل.`,
      retryableWithNextModel: true,
    };
  }

  return {
    errorCode: 'gemini_bad_request',
    message: `تعذر معالجة طلب المساعد الذكي من خادم Gemini (رمز ${status}).`,
    retryableWithNextModel: false,
  };
}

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

  const apiKey = sanitizeApiKey(process.env.GEMINI_API_KEY);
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
    const msg =
      err instanceof Error && err.message === 'payload_too_large'
        ? 'حجم الطلب كبير جداً.'
        : 'صيغة الطلب غير صالحة.';
    res.status(400);
    res.json({ error: msg });
    return;
  }

  const mode =
    body.mode === 'auto_responder'
      ? 'auto_responder'
      : body.mode === 'concierge'
      ? 'concierge'
      : null;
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

    const contents = normalizeAutoResponderContents(rawHistory, userMessage);

    geminiPayload = {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    };
  }

  interface MappedError {
    errorCode: string;
    message: string;
    retryableWithNextModel: boolean;
    priority: number;
  }

  let bestError: MappedError | null = null;
  const recordError = (mapped: {
    errorCode: string;
    message: string;
    retryableWithNextModel: boolean;
  }, httpStatus: number) => {
    const priority =
      httpStatus === 401 || httpStatus === 403
        ? 4
        : httpStatus === 400
        ? 3
        : httpStatus === 429
        ? 2
        : httpStatus === 404
        ? 1
        : 0;
    if (!bestError || priority > bestError.priority) {
      bestError = { ...mapped, priority };
    }
  };

  for (const model of GEMINI_MODELS) {
    const candidateUrls = buildCandidateUrls(model, apiKey);
    for (const endpointUrl of candidateUrls) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);

      try {
        const response = await fetch(endpointUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(geminiPayload),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errBody = await response.text().catch(() => '');
          const mapped = mapGeminiErrorToArabic(response.status, errBody);
          console.error('[ai-assistant] Gemini upstream error', {
            model,
            endpointHost: new URL(endpointUrl).host,
            status: response.status,
            errorCode: mapped.errorCode,
          });
          recordError(mapped, response.status);
          const hasAnotherEndpoint = endpointUrl !== candidateUrls[candidateUrls.length - 1];
          if (mapped.retryableWithNextModel || hasAnotherEndpoint) {
            continue;
          }
          res.status(502);
          res.json({
            errorCode: mapped.errorCode,
            error: mapped.message,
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
          recordError(
            {
              errorCode: 'gemini_empty_response',
              message: 'لم يعد المساعد الذكي بمحتوى صالح.',
              retryableWithNextModel: true,
            },
            502
          );
          continue;
        }

        res.status(200);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ text });
        return;
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        console.error('[ai-assistant] Fetch exception', {
          model,
          isAbort,
        });
        recordError(
          {
            errorCode: isAbort ? 'gemini_timeout' : 'gemini_network_error',
            message: isAbort
              ? 'انتهت مهلة الاتصال بالمساعد الذكي، يرجى المحاولة مرة أخرى.'
              : 'تعذر الوصول إلى خادم Gemini حالياً. يرجى المحاولة بعد قليل.',
            retryableWithNextModel: true,
          },
          isAbort ? 504 : 502
        );
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  // Last-resort dynamic model discovery via generativelanguage.googleapis.com/v1beta/models
  const discoveredModel = await discoverAvailableGeminiModel(apiKey);
  if (discoveredModel) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${discoveredModel}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(geminiPayload),
          signal: controller.signal,
        }
      );
      if (response.ok) {
        const data = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        if (text.trim()) {
          res.status(200);
          res.setHeader('Cache-Control', 'no-store');
          res.json({ text });
          return;
        }
      }
    } catch {
      // fall through to bestError
    } finally {
      clearTimeout(timeout);
    }
  }

  const finalError = bestError as MappedError | null;
  res.status(502);
  res.json({
    errorCode: finalError?.errorCode ?? 'gemini_unavailable',
    error:
      finalError?.message ??
      'تعذر التواصل مع خدمة المساعد الذكي على الخادم حالياً. يرجى المحاولة بعد قليل.',
  });
}
