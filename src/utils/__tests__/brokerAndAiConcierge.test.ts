import { describe, expect, it } from 'vitest';
import {
  findAvailableSameBrokerAlternatives,
  parseGeminiConciergeJson,
  serializeUnitGroundTruthForAI,
} from '@/services/geminiConcierge';
import type { Chalet } from '@/types/chalet';
import {
  buildBrokerSlug,
  buildDefaultBrokerBio,
  buildSocialMediaListingCopy,
  resolveBrokerTargetFromSlug,
} from '@/utils/brokerCatalog';

function makeBrokerChalet(overrides: Partial<Chalet> = {}): Chalet {
  return {
    id: 'chalet-broker-1',
    ownerId: '11111111-2222-3333-4444-555555555555',
    title: 'شاليه صف أول في مراسي',
    description: 'تشطيب فندقي وإطلالة مباشرة على البحر',
    governorate: 'مطروح',
    city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
    areaOrVillage: 'مراسي',
    propertyType: 'شاليه',
    advertiserRole: 'مكتب / وسيط',
    ownerName: 'مكتب الساحل العقاري',
    ownerVerified: true,
    isFeatured: true,
    depositType: 'percent',
    depositValue: 20,
    pricePerNight: 3800,
    weekendPrice: 4500,
    cleaningFee: 400,
    securityDeposit: 2000,
    bedrooms: 3,
    bathrooms: 2,
    maxGuests: 6,
    coordinates: { lat: 30.97, lng: 28.78 },
    images: ['https://example.com/1.jpg'],
    amenities: ['ac', 'wifi', 'beachfront', 'family'],
    blockedDates: ['2026-07-10', '2026-07-11'],
    rules: ['العائلات فقط'],
    availabilityStatus: 'active',
    ...overrides,
  };
}

describe('AI Concierge JSON parsing, Auto-Responder ground truth, and Broker Suite utilities', () => {
  it('parses colloquial Egyptian Arabic Gemini JSON response into exact AgzStay database filters', () => {
    const rawResponse = `\`\`\`json
    {
      "governorate": "الساحل الشمالي",
      "city": "الساحل",
      "area_or_village": "مراسي",
      "property_type": "شاليه",
      "max_price": 4000,
      "guest_type": "family",
      "view_type": "beachfront",
      "has_ac": true,
      "has_wifi": true,
      "free_beach_access": false,
      "pets_allowed": false,
      "min_bedrooms": 3,
      "min_guests": 6,
      "check_in_date": "2026-07-15",
      "check_out_date": "2026-07-18",
      "search_keywords": ""
    }
    \`\`\``;

    const parsed = parseGeminiConciergeJson(rawResponse);
    expect(parsed.governorate).toBe('مطروح');
    expect(parsed.city).toBe('الساحل الشمالي - العلمين وسيدي عبد الرحمن');
    expect(parsed.areaOrVillage).toBe('مراسي');
    expect(parsed.propertyType).toBe('شاليه');
    expect(parsed.maxPrice).toBe(4000);
    expect(parsed.guestType).toBe('family');
    expect(parsed.viewType).toBe('beachfront');
    expect(parsed.hasAc).toBe(true);
    expect(parsed.hasWifi).toBe(true);
    expect(parsed.minBedrooms).toBe(3);
    expect(parsed.minGuests).toBe(6);
    expect(parsed.understoodBadges).toContain('عائلات فقط');
    expect(parsed.understoodBadges).toContain('صف أول على البحر');
    expect(parsed.understoodBadges).toContain('تكييف بكل الغرف');
  });

  it('serializes strict unit ground truth and finds available same-broker alternatives on booked dates', () => {
    const primary = makeBrokerChalet({
      id: 'u-primary',
      blockedDates: ['2026-07-10', '2026-07-11'],
    });
    const altAvailable = makeBrokerChalet({
      id: 'u-alt-ok',
      title: 'شاليه بديل متاح في هاسيندا',
      blockedDates: ['2026-07-20'],
    });
    const altAlsoBlocked = makeBrokerChalet({
      id: 'u-alt-busy',
      title: 'شاليه محجوز في نفس التاريخ',
      blockedDates: ['2026-07-10'],
    });

    const groundTruth = serializeUnitGroundTruthForAI(primary, [altAvailable, altAlsoBlocked]);
    expect(groundTruth.price_per_night_egp).toBe(3800);
    expect(groundTruth.cleaning_fee_egp).toBe(400);
    expect(groundTruth.security_deposit_egp).toBe(2000);
    expect(groundTruth.booked_dates).toEqual(['2026-07-10', '2026-07-11']);

    const suggested = findAvailableSameBrokerAlternatives(
      [altAvailable, altAlsoBlocked],
      '2026-07-10',
      2
    );
    expect(suggested.map((u) => u.id)).toEqual(['u-alt-ok']);
  });

  it('builds and resolves deterministic /b/:slug broker catalog targets and default bios', () => {
    const u1 = makeBrokerChalet();
    const slug = buildBrokerSlug(u1.ownerName, u1.ownerId);
    expect(slug).toContain('--11111111');

    const resolved = resolveBrokerTargetFromSlug([u1], slug);
    expect(resolved.ownerId).toBe(u1.ownerId);
    expect(resolved.ownerName).toBe(u1.ownerName);

    const bio = buildDefaultBrokerBio(u1.ownerName, [u1], true, true);
    expect(bio).toContain(u1.ownerName);
    expect(bio).toContain('موثّق');
  });

  it('builds formatted social media ad copy with emojis, amenities, fees, and direct URL', () => {
    const unit = makeBrokerChalet();
    const ad = buildSocialMediaListingCopy(unit, 'https://agzstay.com/chalet/chalet-broker-1');
    expect(ad).toContain('🏖️✨');
    expect(ad).toContain(unit.title);
    expect(ad).toContain('رسوم النظافة');
    expect(ad).toContain('التأمين المسترد');
    expect(ad).toContain('https://agzstay.com/chalet/chalet-broker-1');
    expect(ad).toContain('#AgzStay');
  });

  it('handles server AI error diagnostics and non-JSON 404 responses safely in geminiConcierge', async () => {
    const { askPropertyAutoResponderWithGemini, parseEgyptianSearchQueryWithGemini } =
      await import('@/services/geminiConcierge');
    const prevFetch = globalThis.fetch;

    try {
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            errorCode: 'gemini_referrer_restricted',
            error: 'مفتاح GEMINI_API_KEY مقيّد بنطاق موقع (HTTP Referrer)',
          }),
          { status: 502 }
        )) as typeof fetch;

      const conciergeRes = await parseEgyptianSearchQueryWithGemini('شاليه في الساحل 3 غرف');
      expect(conciergeRes.data).toBeNull();
      expect(conciergeRes.error).toContain('HTTP Referrer');

      globalThis.fetch = (async () => new Response('<html>404 Not Found</html>', { status: 404 })) as typeof fetch;

      const unit = makeBrokerChalet();
      const responderRes = await askPropertyAutoResponderWithGemini({
        chalet: unit,
        sameOwnerUnits: [],
        history: [{ role: 'assistant', text: 'أهلاً بك' }],
        userMessage: 'هل متاح غداً؟',
        currentCheckIn: '2026-07-15',
        currentCheckOut: '2026-07-18',
        currentGuests: 4,
      });
      expect(responderRes.data).toBeNull();
      expect(responderRes.error).toContain('غير متاحة');
    } finally {
      globalThis.fetch = prevFetch;
    }
  });
});
