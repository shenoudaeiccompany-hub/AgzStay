import { afterEach, describe, expect, it } from 'vitest';
import type { Chalet } from '@/types/chalet';
import {
  DEFAULT_FILTERS,
  filterAndSortChalets,
  findNearbySimilarAlternatives,
  hasInstantAvailability,
  matchesGuestPolicy,
  matchesProximity,
} from '@/utils/chaletFilters';
import { generateChaletIcsString, parseIcsBlockedDates } from '@/utils/icalSync';
import { computeSmartPricingInsight } from '@/utils/pricingInsights';
import {
  PROTECTED_HOLD_WINDOW_MS,
  buildWhatsAppGroupPollMessage,
  calculateSplitCostPerPerson,
} from '@/utils/groupPollAndHold';
import {
  BOOKING_EXPIRATION_STORAGE_KEY,
  registerPendingBookingExpiration,
} from '@/utils/bookingExpiration';
import { formatIsoDate, addDaysIso } from '@/utils/bookingPricing';

function makeUnit(overrides: Partial<Chalet> = {}): Chalet {
  return {
    id: overrides.id ?? 'u-1',
    title: overrides.title ?? 'شاليه صف أول في الساحل',
    description: overrides.description ?? 'شاليه عائلي مكيف بالكامل',
    governorate: overrides.governorate ?? 'مطروح',
    city: overrides.city ?? 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
    areaOrVillage: overrides.areaOrVillage ?? 'مراسي',
    propertyType: overrides.propertyType ?? 'شاليه',
    advertiserRole: overrides.advertiserRole ?? 'مالك مباشر',
    ownerName: overrides.ownerName ?? 'أحمد علي',
    ownerVerified: overrides.ownerVerified ?? true,
    verifiedLivePhotos: overrides.verifiedLivePhotos ?? true,
    isFeatured: overrides.isFeatured ?? false,
    depositType: 'percent',
    depositValue: 20,
    pricePerNight: overrides.pricePerNight ?? 3500,
    bedrooms: overrides.bedrooms ?? 3,
    bathrooms: overrides.bathrooms ?? 2,
    maxGuests: overrides.maxGuests ?? 6,
    coordinates: overrides.coordinates ?? { lat: 30.97, lng: 28.75 },
    images: ['https://example.com/1.webp'],
    amenities: overrides.amenities ?? ['ac', 'wifi', 'beachfront'],
    blockedDates: overrides.blockedDates ?? [],
    rules: overrides.rules ?? [],
    availabilityStatus: overrides.availabilityStatus ?? 'active',
    ...overrides,
  };
}

describe('Pro Marketplace Suite & DB Column Alignment', () => {
  afterEach(() => {
    try {
      window.localStorage.removeItem(BOOKING_EXPIRATION_STORAGE_KEY);
    } catch {
      // ignore
    }
  });

  it('filters instantAvailability accurately based on chalets.blocked_dates', () => {
    const today = formatIsoDate(new Date());
    const tomorrow = addDaysIso(today, 1);

    const readyNow = makeUnit({ id: 'ready', blockedDates: [addDaysIso(today, 10)] });
    const blockedToday = makeUnit({ id: 'blocked-today', blockedDates: [today] });
    const blockedTomorrow = makeUnit({ id: 'blocked-tmrw', blockedDates: [tomorrow] });
    const monthlyApt = makeUnit({ id: 'monthly', propertyType: 'شقة فاضية', blockedDates: [] });

    expect(hasInstantAvailability(readyNow, today)).toBe(true);
    expect(hasInstantAvailability(blockedToday, today)).toBe(false);
    expect(hasInstantAvailability(blockedTomorrow, today)).toBe(false);
    expect(hasInstantAvailability(monthlyApt, today)).toBe(false);

    const res = filterAndSortChalets(
      [readyNow, blockedToday, blockedTomorrow, monthlyApt],
      { ...DEFAULT_FILTERS, instantAvailability: true },
      []
    );
    expect(res.map((c) => c.id)).toEqual(['ready']);
  });

  it('respects explicit guestType, viewType, and includesPasses columns in filters', () => {
    const familyUnit = makeUnit({
      id: 'fam',
      guestType: 'families_only',
      viewType: 'compound-pool',
      includesPasses: true,
      amenities: ['ac'],
    });
    const youthUnit = makeUnit({
      id: 'yuth',
      guestType: 'youth_allowed',
      viewType: 'beachfront',
      includesPasses: false,
      amenities: ['ac'],
    });

    expect(matchesGuestPolicy(familyUnit, 'family')).toBe(true);
    expect(matchesGuestPolicy(familyUnit, 'youth')).toBe(false);
    expect(matchesGuestPolicy(youthUnit, 'youth')).toBe(true);
    expect(matchesProximity(familyUnit, 'compound-pool')).toBe(true);
    expect(matchesProximity(youthUnit, 'beachfront')).toBe(true);

    const passRes = filterAndSortChalets(
      [familyUnit, youthUnit],
      { ...DEFAULT_FILTERS, amenities: ['free-beach-access'] },
      []
    );
    expect(passRes.map((c) => c.id)).toEqual(['fam']);
  });

  it('parses and generates RFC-5545 iCal (.ics) blocked dates cleanly', () => {
    const futureYear = new Date().getFullYear() + 1;
    const icsSample = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      `DTSTART;VALUE=DATE:${futureYear}0710`,
      `DTEND;VALUE=DATE:${futureYear}0713`,
      'SUMMARY:Reserved',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const parsed = parseIcsBlockedDates(icsSample, `${futureYear}-01-01`);
    expect(parsed).toEqual([
      `${futureYear}-07-10`,
      `${futureYear}-07-11`,
      `${futureYear}-07-12`,
    ]);

    const exported = generateChaletIcsString({
      id: 'ch-99',
      title: 'شاليه مراسي',
      blockedDates: parsed,
    });
    expect(exported).toContain('BEGIN:VCALENDAR');
    expect(exported).toContain(`DTSTART;VALUE=DATE:${futureYear}0710`);
    expect(exported).toContain(`DTEND;VALUE=DATE:${futureYear}0713`);
  });

  it('computes nearby similar alternatives when strict filters yield zero results', () => {
    const units = [
      makeUnit({
        id: 'alt-1',
        governorate: 'مطروح',
        city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
        areaOrVillage: 'هاسيندا باي',
        pricePerNight: 4200,
      }),
      makeUnit({
        id: 'alt-2',
        governorate: 'السويس',
        city: 'العين السخنة',
        areaOrVillage: 'بورتو السخنة',
        pricePerNight: 2800,
      }),
    ];

    const strict = filterAndSortChalets(
      units,
      { ...DEFAULT_FILTERS, governorate: 'مطروح', areaOrVillage: 'مراسي', maxPrice: 3500 },
      []
    );
    expect(strict).toHaveLength(0);

    const alternatives = findNearbySimilarAlternatives(units, {
      ...DEFAULT_FILTERS,
      governorate: 'مطروح',
      areaOrVillage: 'مراسي',
      maxPrice: 3500,
    });
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives[0].chalet.id).toBe('alt-1');
  });

  it('computes Smart Pricing Insights against market comparables', () => {
    const target = makeUnit({ id: 'target', pricePerNight: 5500 });
    const peers = [
      makeUnit({ id: 'p1', pricePerNight: 3200 }),
      makeUnit({ id: 'p2', pricePerNight: 3600 }),
      makeUnit({ id: 'p3', pricePerNight: 3400 }),
    ];

    const insight = computeSmartPricingInsight(target, [target, ...peers]);
    expect(insight.status).toBe('above_market');
    expect(insight.sampleSize).toBe(3);
    expect(insight.marketMedian).toBe(3400);
  });

  it('computes Group Split Cost, WhatsApp Poll text, and 24h Protected Hold expiration', () => {
    const unit = makeUnit({ pricePerNight: 3000, cleaningFee: 600 });
    const split = calculateSplitCostPerPerson({
      totalWithFees: 9600,
      subtotal: 9000,
      nights: 3,
      groupSize: 6,
    });
    expect(split.perPersonTotal).toBe(1600);
    expect(split.perPersonPerNight).toBe(534);

    const pollMsg = buildWhatsAppGroupPollMessage({
      primaryChalet: unit,
      checkIn: '2026-07-10',
      checkOut: '2026-07-13',
      nights: 3,
      groupSize: 6,
      splitCost: split,
    });
    expect(pollMsg).toContain('تصويت جروب الحجز');
    expect(pollMsg).toContain('AgzStay');

    const now = 1_700_000_000_000;
    const entry = registerPendingBookingExpiration(
      {
        id: 'bk-hold-24',
        chaletId: 'u-1',
        status: 'pending',
        createdAt: new Date(now).toISOString(),
      },
      PROTECTED_HOLD_WINDOW_MS,
      now
    );
    expect(entry).not.toBeNull();
    expect(entry!.expiresAt - entry!.startedAt).toBe(PROTECTED_HOLD_WINDOW_MS);
  });
});
