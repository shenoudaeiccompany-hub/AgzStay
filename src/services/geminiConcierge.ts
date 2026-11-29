import { ALL_GOVERNORATE_NAMES, EGYPT_GOVERNORATES } from '@/data/egyptLocations';
import { getAmenityLabel } from '@/data/chalets';
import type {
  AiConciergeFilterResult,
  Chalet,
  GuestPolicyFilter,
  PropertyType,
  ProximityFilter,
} from '@/types/chalet';
import {
  calculateInformationalQuote,
  calculateNightsBetween,
  expandStayDates,
  formatArabicDate,
} from '@/utils/bookingPricing';
import {
  extractChaletFeesFromRules,
  getGuestPolicyLabel,
  resolveChaletGuestPolicy,
} from '@/utils/chaletFilters';

const AI_ASSISTANT_API_PATH = '/api/ai-assistant';

export function isGeminiConfigured(): boolean {
  return true;
}

function stripJsonCodeFences(rawText: string): string {
  return rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function normalizeIsoDate(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function matchGovernorate(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text || text === 'الكل') return 'الكل';
  const exact = ALL_GOVERNORATE_NAMES.find((g) => g === text);
  if (exact) return exact;
  if (text.includes('ساحل') || text.includes('مطروح') || text.includes('علمين') || text.includes('مراسي')) {
    return 'مطروح';
  }
  if (text.includes('سخنة') || text.includes('السويس') || text.includes('جلالة')) {
    return 'السويس';
  }
  if (text.includes('شرم') || text.includes('دهب') || text.includes('نويبع')) {
    return 'جنوب سيناء';
  }
  if (text.includes('غردقة') || text.includes('جونة') || text.includes('سهل حشيش') || text.includes('مرسى علم')) {
    return 'البحر الأحمر';
  }
  if (text.includes('إسكندرية') || text.includes('اسكندرية') || text.includes('عجمي') || text.includes('معمورة')) {
    return 'الإسكندرية';
  }
  const partial = ALL_GOVERNORATE_NAMES.find((g) => g.includes(text) || text.includes(g));
  return partial ?? 'الكل';
}

function matchCity(governorate: string, rawCity: unknown): string {
  const text = typeof rawCity === 'string' ? rawCity.trim() : '';
  if (!text || text === 'الكل') return 'الكل';
  if (governorate === 'الكل') {
    for (const gov of EGYPT_GOVERNORATES) {
      const hit = gov.cities.find((c) => c.name === text || c.name.includes(text) || text.includes(c.name));
      if (hit) return hit.name;
    }
    return 'الكل';
  }
  const govObj = EGYPT_GOVERNORATES.find((g) => g.name === governorate);
  if (!govObj) return 'الكل';
  const hit = govObj.cities.find((c) => c.name === text || c.name.includes(text) || text.includes(c.name));
  return hit ? hit.name : 'الكل';
}

function normalizePropertyTypeFilter(raw: unknown): PropertyType | 'الكل' {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const valid: PropertyType[] = ['شاليه', 'فيلا', 'شقة مفروشة', 'شقة فاضية', 'استوديو'];
  if (valid.includes(text as PropertyType)) return text as PropertyType;
  if (text.includes('فيلا')) return 'فيلا';
  if (text.includes('شاليه')) return 'شاليه';
  if (text.includes('فاضية') || text.includes('بدون فرش') || text.includes('شهري')) return 'شقة فاضية';
  if (text.includes('شقة')) return 'شقة مفروشة';
  if (text.includes('استوديو') || text.includes('ستوديو')) return 'استوديو';
  return 'الكل';
}

function normalizeGuestType(raw: unknown): GuestPolicyFilter {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'family' || val === 'families_only' || val.includes('عائل')) return 'family';
  if (val === 'youth' || val === 'youth_allowed' || val.includes('شباب')) return 'youth';
  if (val === 'mixed' || val.includes('مختلط')) return 'mixed';
  return 'all';
}

function normalizeViewType(raw: unknown): ProximityFilter {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'beachfront' || val.includes('صف أول') || val.includes('على البحر مباشرة')) {
    return 'beachfront';
  }
  if (val === 'sea-view' || val === 'sea_view' || val.includes('رؤية بحر') || val.includes('فيو بحر')) {
    return 'sea-view';
  }
  if (val === 'compound-pool' || val === 'compound_pool' || val.includes('كمبوند') || val.includes('حمام')) {
    return 'compound-pool';
  }
  return 'all';
}

/**
 * Normalizes and validates raw Gemini JSON output into strongly typed AgzStay search filters.
 */
export function parseGeminiConciergeJson(rawJsonText: string): AiConciergeFilterResult {
  const cleaned = stripJsonCodeFences(rawJsonText);
  const parsed = JSON.parse(cleaned) as Record<string, unknown>;

  let governorate = matchGovernorate(parsed.governorate ?? parsed.region);
  const rawCity = parsed.city ?? parsed.area ?? parsed.region;
  let city = matchCity(governorate, rawCity);

  if (governorate === 'الكل' && city !== 'الكل') {
    const parent = EGYPT_GOVERNORATES.find((g) => g.cities.some((c) => c.name === city));
    if (parent) governorate = parent.name;
  }
  if (governorate === 'الكل' && typeof parsed.region === 'string') {
    governorate = matchGovernorate(parsed.region);
    city = matchCity(governorate, parsed.region);
  }

  const areaOrVillage =
    typeof parsed.area_or_village === 'string' && parsed.area_or_village.trim()
      ? parsed.area_or_village.trim()
      : 'الكل';

  const propertyType = normalizePropertyTypeFilter(parsed.property_type);
  const maxPriceNum = Number(parsed.max_price);
  const maxPrice =
    Number.isFinite(maxPriceNum) && maxPriceNum > 0 ? Math.round(maxPriceNum) : null;

  const guestType = normalizeGuestType(parsed.guest_type);
  const viewType = normalizeViewType(parsed.view_type);
  const hasAc = Boolean(parsed.has_ac);
  const hasWifi = Boolean(parsed.has_wifi);
  const freeBeachAccess = Boolean(parsed.free_beach_access ?? parsed.includes_passes);
  const petsAllowed = Boolean(parsed.pets_allowed);
  const instantAvailability = Boolean(parsed.instant_availability ?? parsed.instantAvailability);

  const minBedsNum = Number(parsed.min_bedrooms);
  const minBedrooms =
    Number.isFinite(minBedsNum) && minBedsNum > 0 ? Math.min(20, Math.round(minBedsNum)) : null;

  const minGuestsNum = Number(parsed.min_guests);
  const minGuests =
    Number.isFinite(minGuestsNum) && minGuestsNum > 0 ? Math.min(30, Math.round(minGuestsNum)) : null;

  const checkInDate = normalizeIsoDate(parsed.check_in_date);
  const checkOutDate = normalizeIsoDate(parsed.check_out_date);
  const searchQuery =
    typeof parsed.search_keywords === 'string' ? parsed.search_keywords.trim().slice(0, 80) : '';

  const understoodBadges: string[] = [];
  if (propertyType !== 'الكل') understoodBadges.push(`النوع: ${propertyType}`);
  if (governorate !== 'الكل') understoodBadges.push(`المحافظة: ${governorate}`);
  if (city !== 'الكل') understoodBadges.push(`المنطقة: ${city}`);
  if (areaOrVillage !== 'الكل') understoodBadges.push(`القرية/الحي: ${areaOrVillage}`);
  if (maxPrice !== null) {
    understoodBadges.push(`حد أقصى: ${maxPrice.toLocaleString('ar-EG')} ج.م`);
  }
  if (guestType !== 'all') {
    understoodBadges.push(
      guestType === 'family'
        ? 'عائلات فقط'
        : guestType === 'youth'
        ? 'شباب مسموح'
        : 'مختلط'
    );
  }
  if (viewType !== 'all') {
    understoodBadges.push(
      viewType === 'beachfront'
        ? 'صف أول على البحر'
        : viewType === 'sea-view'
        ? 'رؤية بحر'
        : 'داخل كمبوند بحمامات سباحة'
    );
  }
  if (hasAc) understoodBadges.push('تكييف بكل الغرف');
  if (hasWifi) understoodBadges.push('واي فاي');
  if (freeBeachAccess) understoodBadges.push('دخول مجاني للشاطئ');
  if (petsAllowed) understoodBadges.push('مسموح بالحيوانات');
  if (instantAvailability) understoodBadges.push('متاح للحجز الفوري');
  if (minBedrooms !== null) {
    understoodBadges.push(`${minBedrooms.toLocaleString('ar-EG')}+ غرف`);
  }
  if (minGuests !== null) {
    understoodBadges.push(`حتى ${minGuests.toLocaleString('ar-EG')}+ أفراد`);
  }
  if (checkInDate && checkOutDate) {
    understoodBadges.push(
      `من ${formatArabicDate(checkInDate)} إلى ${formatArabicDate(checkOutDate)}`
    );
  }
  if (searchQuery && understoodBadges.length === 0) {
    understoodBadges.push(`بحث: ${searchQuery}`);
  }

  return {
    governorate,
    city,
    areaOrVillage,
    propertyType,
    maxPrice,
    guestType,
    viewType,
    hasAc,
    hasWifi,
    freeBeachAccess,
    petsAllowed,
    instantAvailability,
    minBedrooms,
    minGuests,
    checkInDate,
    checkOutDate,
    searchQuery,
    understoodBadges,
  };
}

async function callServerAiAssistant(payload: Record<string, unknown>): Promise<string> {
  const response = await fetch(AI_ASSISTANT_API_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const rawText = await response.text().catch(() => '');
  let data: {
    text?: string;
    error?: string;
    errorCode?: string;
  } = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText) as {
        text?: string;
        error?: string;
        errorCode?: string;
      };
    } catch {
      data = {};
    }
  }

  if (!response.ok || !data.text) {
    const fallbackMsg =
      response.status === 404
        ? 'نقطة خدمة المساعد الذكي غير متاحة في بيئة التشغيل الحالية. يمكنك استخدام الفلاتر اليدوية أو زر واتساب.'
        : 'تعذر الاتصال بخدمة المساعد الذكي على الخادم حالياً.';
    const err = new Error(data.error || fallbackMsg) as Error & { errorCode?: string };
    err.errorCode = data.errorCode;
    throw err;
  }

  return data.text;
}

/**
 * Feature 1: Egyptian Arabic AI Property Concierge
 * Routes requests safely via server-side `/api/ai-assistant` (never exposing GEMINI_API_KEY in browser).
 */
export async function parseEgyptianSearchQueryWithGemini(
  userQuery: string
): Promise<{ data: AiConciergeFilterResult | null; error: string | null }> {
  const trimmed = userQuery.trim();
  if (trimmed.length < 3) {
    return { data: null, error: 'يرجى كتابة وصف أوضح لما تبحث عنه (٣ أحرف على الأقل).' };
  }

  const regionsSummary = EGYPT_GOVERNORATES.map(
    (g) => `${g.name}: [${g.cities.map((c) => c.name).join('، ')}]`
  ).join('\n');

  try {
    const rawText = await callServerAiAssistant({
      mode: 'concierge',
      query: trimmed,
      regionsSummary,
    });
    const result = parseGeminiConciergeJson(rawText);
    return { data: result, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      data: null,
      error:
        msg ||
        'تعذر تحليل طلبك عبر المساعد الذكي حالياً، يمكنك استخدام الفلاتر اليدوية أو المحاولة مجدداً.',
    };
  }
}

export interface AutoResponderTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AutoResponderResult {
  reply: string;
  extractedCheckIn?: string;
  extractedNights?: number;
  extractedGuests?: number;
  suggestedAlternativeUnitIds: string[];
}

export function serializeUnitGroundTruthForAI(
  chalet: Chalet,
  sameOwnerUnits: Chalet[]
): Record<string, unknown> {
  const fees = extractChaletFeesFromRules(chalet.rules ?? []);
  const quoteSample = calculateInformationalQuote(chalet, 1);
  return {
    id: chalet.id,
    title: chalet.title,
    property_type: chalet.propertyType,
    location: [chalet.governorate, chalet.city, chalet.areaOrVillage].filter(Boolean).join(' - '),
    advertiser_name: chalet.ownerName,
    advertiser_role: chalet.advertiserRole,
    owner_verified: Boolean(chalet.ownerVerified),
    guest_type: getGuestPolicyLabel(resolveChaletGuestPolicy(chalet)),
    price_per_night_egp: chalet.pricePerNight,
    weekend_price_egp: chalet.weekendPrice ?? null,
    seasonal_price_egp: chalet.seasonalPrice ?? null,
    seasonal_label: chalet.seasonalLabel ?? null,
    seasonal_range:
      chalet.seasonalStart && chalet.seasonalEnd
        ? `${chalet.seasonalStart} to ${chalet.seasonalEnd}`
        : null,
    monthly_price_egp: chalet.monthlyPrice ?? null,
    cleaning_fee_egp: chalet.cleaningFee ?? (fees.cleaningFee || null),
    security_deposit_egp: chalet.securityDeposit ?? (fees.securityDeposit || null),
    informational_deposit: quoteSample.hasInformationalDeposit ? quoteSample.depositDisplayText : null,
    bedrooms: chalet.bedrooms,
    bathrooms: chalet.bathrooms,
    max_guests: chalet.maxGuests,
    amenities: chalet.amenities.map((a) => getAmenityLabel(a)),
    rules: fees.displayRules,
    description: chalet.description,
    booked_dates: chalet.blockedDates ?? [],
    same_broker_other_active_units: sameOwnerUnits.slice(0, 8).map((u) => ({
      id: u.id,
      title: u.title,
      location: [u.governorate, u.city, u.areaOrVillage].filter(Boolean).join(' - '),
      price_per_night_egp: u.pricePerNight,
      max_guests: u.maxGuests,
      guest_type: getGuestPolicyLabel(resolveChaletGuestPolicy(u)),
      booked_dates: u.blockedDates ?? [],
    })),
  };
}

export function findAvailableSameBrokerAlternatives(
  sameOwnerUnits: Chalet[],
  checkInIso: string,
  nights: number
): Chalet[] {
  if (!checkInIso || nights <= 0) {
    return sameOwnerUnits.filter((u) => u.availabilityStatus === 'active').slice(0, 3);
  }
  const stayDates = expandStayDates(checkInIso, nights);
  return sameOwnerUnits
    .filter((u) => {
      if (u.availabilityStatus !== 'active') return false;
      const blocked = new Set(u.blockedDates ?? []);
      return stayDates.every((d) => !blocked.has(d));
    })
    .slice(0, 3);
}

/**
 * Feature 2: AI Auto-Responder ("بديل السمسار")
 * Routed safely via `/api/ai-assistant` using ground-truth unit JSON only.
 */
export async function askPropertyAutoResponderWithGemini(params: {
  chalet: Chalet;
  sameOwnerUnits: Chalet[];
  history: AutoResponderTurn[];
  userMessage: string;
  currentCheckIn: string;
  currentCheckOut: string;
  currentGuests: number;
}): Promise<{ data: AutoResponderResult | null; error: string | null }> {
  const currentNights = Math.max(
    1,
    calculateNightsBetween(params.currentCheckIn, params.currentCheckOut) || 2
  );
  const groundTruth = serializeUnitGroundTruthForAI(params.chalet, params.sameOwnerUnits);

  try {
    const rawText = await callServerAiAssistant({
      mode: 'auto_responder',
      ownerName: params.chalet.ownerName,
      userMessage: params.userMessage.trim(),
      currentCheckIn: params.currentCheckIn,
      currentNights,
      currentGuests: params.currentGuests,
      groundTruth,
      history: params.history.slice(-6),
    });

    const parsed = JSON.parse(stripJsonCodeFences(rawText)) as Record<string, unknown>;
    const reply =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : 'أهلاً بحضرتك! تقدر تحدد تاريخ الوصول وعدد الليالي والأفراد وسأجهز لك كل التفاصيل فوراً.';
    const extractedCheckIn = normalizeIsoDate(parsed.extracted_check_in) || undefined;
    const rawNights = Number(parsed.extracted_nights);
    const extractedNights =
      Number.isFinite(rawNights) && rawNights > 0 && rawNights <= 90
        ? Math.round(rawNights)
        : undefined;
    const rawGuests = Number(parsed.extracted_guests);
    const extractedGuests =
      Number.isFinite(rawGuests) && rawGuests > 0 && rawGuests <= 30
        ? Math.round(rawGuests)
        : undefined;

    const validAltIds = new Set(params.sameOwnerUnits.map((u) => u.id));
    const suggestedAlternativeUnitIds = Array.isArray(parsed.suggested_alternative_unit_ids)
      ? parsed.suggested_alternative_unit_ids
          .map((id) => String(id))
          .filter((id) => validAltIds.has(id))
      : [];

    return {
      data: {
        reply,
        extractedCheckIn,
        extractedNights,
        extractedGuests,
        suggestedAlternativeUnitIds,
      },
      error: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      data: null,
      error:
        msg ||
        'تعذر الحصول على رد فوري حالياً. يمكنك استخدام زر التواصل المباشر عبر واتساب.',
    };
  }
}
