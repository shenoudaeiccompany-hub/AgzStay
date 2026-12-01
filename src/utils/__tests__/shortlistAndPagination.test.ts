import { describe, expect, it } from 'vitest';
import type { Chalet } from '@/types/chalet';
import {
  buildBrokerShortlistUrl,
  buildShortlistWhatsAppMessage,
  parseBrokerShortlistFromLocation,
  sanitizeShortlistIds,
} from '@/utils/brokerShortlist';
import {
  FACILITY_AMENITY_IDS,
  formatLocalizedUnitCount,
  SPEC_STRUCTURAL_AMENITY_IDS,
} from '@/utils/chaletFilters';
import indexHtmlSource from '../../../index.html?raw';

function makeSampleChalet(overrides: Partial<Chalet> = {}): Chalet {
  return {
    id: 'chalet-1',
    title: 'شاليه صف أول بمراسي',
    description: 'شاليه مميز مطل على اللاجون',
    governorate: 'مطروح',
    city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
    areaOrVillage: 'مراسي',
    propertyType: 'شاليه',
    advertiserRole: 'مكتب / وسيط',
    ownerName: 'أحمد سمسار الساحل',
    isFeatured: true,
    isVerified: true,
    depositType: 'percent',
    depositValue: 20,
    pricePerNight: 6500,
    bedrooms: 3,
    bathrooms: 2,
    maxGuests: 6,
    coordinates: { lat: 30.97, lng: 28.75 },
    images: ['https://example.com/1.jpg'],
    amenities: ['ac', 'wifi', 'pool'],
    blockedDates: [],
    rules: [],
    availabilityStatus: 'active',
    ratingAvg: 4.9,
    ratingCount: 12,
    createdAt: '2026-06-01T00:00:00Z',
    ...overrides,
  };
}

describe('Broker Smart Shortlist utilities', () => {
  it('trims, deduplicates, and caps shortlist IDs at 12', () => {
    const raw = [
      '  unit-1 ',
      '',
      'unit-2',
      'unit-1',
      'unit-3',
      'unit-4',
      'unit-5',
      'unit-6',
      'unit-7',
      'unit-8',
      'unit-9',
      'unit-10',
      'unit-11',
      'unit-12',
      'unit-13',
      'unit-14',
    ];
    const sanitized = sanitizeShortlistIds(raw);
    expect(sanitized).toHaveLength(12);
    expect(sanitized[0]).toBe('unit-1');
    expect(sanitized[11]).toBe('unit-12');
    expect(sanitized).not.toContain('unit-13');
  });

  it('round-trips buildBrokerShortlistUrl and parseBrokerShortlistFromLocation', () => {
    const shareUrl = buildBrokerShortlistUrl(
      {
        ids: ['u-101', 'u-102', 'u-101', 'u-103'],
        title: 'North Coast Picks',
        brokerName: 'Karim Broker',
      },
      'https://agzstay.com'
    );
    const parsedUrl = new URL(shareUrl);
    expect(parsedUrl.pathname).toBe('/shortlist');

    const payload = parseBrokerShortlistFromLocation(parsedUrl.pathname, parsedUrl.search);
    expect(payload).toEqual({
      ids: ['u-101', 'u-102', 'u-103'],
      title: 'North Coast Picks',
      brokerName: 'Karim Broker',
    });

    expect(parseBrokerShortlistFromLocation('/chalets', '?ids=u-101')).toBeNull();
    expect(parseBrokerShortlistFromLocation('/', '?shortlist=u-101,u-102')).toEqual({
      ids: ['u-101', 'u-102'],
      title: '',
      brokerName: '',
    });
  });

  it('formats shortlist WhatsApp messages cleanly in both EN and AR', () => {
    const chalets = [
      makeSampleChalet({ id: 'u-1', title: 'Marassi Lagoon Chalet', pricePerNight: 7000, bedrooms: 3 }),
      makeSampleChalet({
        id: 'u-2',
        title: 'Zayed Unfurnished Apartment',
        governorate: 'الجيزة',
        city: 'الشيخ زايد',
        areaOrVillage: 'بيفرلي هيلز',
        propertyType: 'شقة فاضية',
        pricePerNight: 28000,
        bedrooms: 2,
      }),
    ];

    const enMsg = buildShortlistWhatsAppMessage({
      chalets,
      shareUrl: 'https://agzstay.com/shortlist?ids=u-1,u-2',
      title: 'Weekend Family Selection',
      brokerName: 'Nour Real Estate',
      lang: 'en',
    });
    expect(enMsg).toContain('Curated Recommendations: Weekend Family Selection');
    expect(enMsg).toContain('Prepared by: Nour Real Estate');
    expect(enMsg).toContain('Marassi Lagoon Chalet (Chalet)');
    expect(enMsg).toContain('7,000 EGP / Per Night');
    expect(enMsg).toContain('28,000 EGP / Monthly Rent');
    expect(enMsg).toContain('https://agzstay.com/shortlist?ids=u-1,u-2');

    const arMsg = buildShortlistWhatsAppMessage({
      chalets,
      shareUrl: 'https://agzstay.com/shortlist?ids=u-1,u-2',
      title: 'ترشيحات الساحل',
      brokerName: 'مكتب النور',
      lang: 'ar',
    });
    expect(arMsg).toContain('ترشيحات خاصة لك: ترشيحات الساحل');
    expect(arMsg).toContain('مقدمة من: مكتب النور');
    expect(arMsg).toContain('Marassi Lagoon Chalet (شاليه)');
    expect(arMsg).toContain('https://agzstay.com/shortlist?ids=u-1,u-2');
  });
});

describe('Filter grouping & localized unit counts', () => {
  it('keeps structural specs and facility amenities disjoint without guest policy or beachfront duplicates', () => {
    const specSet = new Set(SPEC_STRUCTURAL_AMENITY_IDS);
    const facilitySet = new Set(FACILITY_AMENITY_IDS);

    for (const id of SPEC_STRUCTURAL_AMENITY_IDS) {
      expect(facilitySet.has(id)).toBe(false);
    }
    for (const id of FACILITY_AMENITY_IDS) {
      expect(specSet.has(id)).toBe(false);
    }

    const combined = new Set([...SPEC_STRUCTURAL_AMENITY_IDS, ...FACILITY_AMENITY_IDS]);
    for (const excluded of ['family', 'youth-allowed', 'mixed-guests', 'beachfront', 'sea-view'] as const) {
      expect(combined.has(excluded)).toBe(false);
    }
  });

  it('formats localized unit counts accurately in EN and AR', () => {
    expect(formatLocalizedUnitCount(0, 'en')).toBe('0 units');
    expect(formatLocalizedUnitCount(1, 'en')).toBe('1 unit');
    expect(formatLocalizedUnitCount(5, 'en')).toBe('5 units');
    expect(formatLocalizedUnitCount(15, 'en')).toBe('15 units');

    expect(formatLocalizedUnitCount(0, 'ar')).toBe('٠ وحدة');
    expect(formatLocalizedUnitCount(1, 'ar')).toBe('وحدة واحدة');
    expect(formatLocalizedUnitCount(2, 'ar')).toBe('وحدتان');
    expect(formatLocalizedUnitCount(5, 'ar')).toContain('وحدات');
    expect(formatLocalizedUnitCount(15, 'ar')).toContain('وحدة');
  });
});

describe('Lighthouse SEO, RTL, async Microsoft Clarity & 375px overflow baseline', () => {
  it('configures Arabic RTL defaults, essential SEO meta tags, and async guarded Clarity script in index.html', () => {
    expect(indexHtmlSource).toMatch(/<html[^>]*lang="ar"[^>]*dir="rtl"/i);
    expect(indexHtmlSource).toMatch(/<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1\.0/i);
    expect(indexHtmlSource).toMatch(/<title>[^<]{10,}<\/title>/i);
    expect(indexHtmlSource).toMatch(/<meta[\s\S]*?name="description"[\s\S]*?content="[^"]{30,}"/i);
    expect(indexHtmlSource).toContain('https://www.clarity.ms/tag/');
    expect(indexHtmlSource).toContain('t.async = 1');
    expect(indexHtmlSource).toContain('%VITE_CLARITY_PROJECT_ID%');
  });
});

