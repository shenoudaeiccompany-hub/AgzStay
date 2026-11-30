import { describe, expect, it } from 'vitest';
import type { Chalet } from '@/types/chalet';
import {
  buildSmartWhatsAppInquiryMessage,
  calculateInformationalQuote,
} from '@/utils/bookingPricing';
import {
  DEFAULT_FILTERS,
  buildFilterSearchQuery,
  computeHeroFilterFacetCounts,
  extractChaletFeesFromRules,
  filterAndSortChalets,
  formatArabicUnitCount,
  formatExtraFeeRuleLines,
  hasActiveSearchFilters,
  isAdvertiserMatch,
  matchesGuestPolicy,
  matchesProximity,
  parseFiltersFromSearch,
  resolveChaletGuestPolicy,
  sanitizePriceBounds,
} from '@/utils/chaletFilters';

function makeUnit(overrides: Partial<Chalet> = {}): Chalet {
  return {
    id: 'unit-1',
    title: 'شاليه في مراسي',
    description: 'شاليه متكامل التجهيز',
    governorate: 'مطروح',
    city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
    areaOrVillage: 'مراسي',
    propertyType: 'شاليه',
    advertiserRole: 'مالك مباشر',
    ownerId: 'owner-1',
    ownerName: 'كريم الشناوي',
    ownerVerified: true,
    isFeatured: true,
    depositType: 'percent',
    depositValue: 20,
    pricePerNight: 3000,
    weekendPrice: 3800,
    cleaningFee: 400,
    securityDeposit: 2000,
    bedrooms: 3,
    bathrooms: 2,
    maxGuests: 6,
    coordinates: { lat: 30.97, lng: 28.78 },
    images: ['https://example.com/1.jpg'],
    amenities: ['ac', 'wifi', 'family', 'beachfront', 'free-beach-access'],
    blockedDates: [],
    rules: ['الالتزام بهدوء القرية', 'رسوم النظافة: 400 ج.م', 'التأمين المسترد: 2000 ج.م'],
    availabilityStatus: 'active',
    ratingAvg: 4.8,
    ratingCount: 15,
    ...overrides,
  };
}

describe('Egyptian market filters, extra fees, verified host matching, and smart WhatsApp', () => {
  it('extracts cleaningFee and securityDeposit cleanly from rules and supports Arabic digits', () => {
    const parsed = extractChaletFeesFromRules([
      'ممنوع التدخين داخل الغرف',
      'رسوم النظافة: ٤٥٠ ج.م',
      'التأمين المسترد: 2,500 ج.م',
    ]);
    expect(parsed.cleaningFee).toBe(450);
    expect(parsed.securityDeposit).toBe(2500);
    expect(parsed.displayRules).toEqual(['ممنوع التدخين داخل الغرف']);

    const formatted = formatExtraFeeRuleLines(parsed.cleaningFee, parsed.securityDeposit);
    expect(formatted).toEqual(['رسوم النظافة: 450 ج.م', 'التأمين المسترد: 2500 ج.م']);
  });

  it('filters by Egyptian guest policy (family / youth / mixed)', () => {
    const familyOnly = makeUnit({ id: 'u-fam', amenities: ['family', 'ac'] });
    const youthOk = makeUnit({ id: 'u-youth', amenities: ['youth-allowed', 'ac'] });
    const mixed = makeUnit({ id: 'u-mix', amenities: ['mixed-guests', 'ac'] });

    expect(resolveChaletGuestPolicy(familyOnly)).toBe('family');
    expect(resolveChaletGuestPolicy(youthOk)).toBe('youth');
    expect(resolveChaletGuestPolicy(mixed)).toBe('mixed');

    expect(matchesGuestPolicy(familyOnly, 'family')).toBe(true);
    expect(matchesGuestPolicy(familyOnly, 'youth')).toBe(false);
    expect(matchesGuestPolicy(youthOk, 'youth')).toBe(true);
    expect(matchesGuestPolicy(youthOk, 'family')).toBe(false);
    expect(matchesGuestPolicy(mixed, 'family')).toBe(true);
    expect(matchesGuestPolicy(mixed, 'youth')).toBe(true);
    expect(matchesGuestPolicy(mixed, 'mixed')).toBe(true);
  });

  it('filters by unit location proximity (beachfront, sea-view, compound-pool)', () => {
    const beachfront = makeUnit({ id: 'u-bf', amenities: ['beachfront'], beachDistanceMeters: 30 });
    const seaView = makeUnit({ id: 'u-sv', amenities: ['sea-view'], title: 'شاليه بإطلالة على البحر' });
    const compound = makeUnit({
      id: 'u-cp',
      amenities: ['pool'],
      title: 'شاليه داخل كمبوند بحمامات سباحة',
    });

    expect(matchesProximity(beachfront, 'beachfront')).toBe(true);
    expect(matchesProximity(beachfront, 'sea-view')).toBe(true);
    expect(matchesProximity(seaView, 'beachfront')).toBe(false);
    expect(matchesProximity(seaView, 'sea-view')).toBe(true);
    expect(matchesProximity(compound, 'compound-pool')).toBe(true);
    expect(matchesProximity(compound, 'beachfront')).toBe(false);
  });

  it('filters units by essential amenities, verifiedOnly, and guest policy in filterAndSortChalets', () => {
    const units = [
      makeUnit({
        id: 'u-1',
        ownerVerified: true,
        amenities: ['ac', 'wifi', 'free-beach-access', 'pets-allowed', 'beachfront', 'family'],
      }),
      makeUnit({
        id: 'u-2',
        ownerVerified: false,
        amenities: ['ac', 'wifi', 'youth-allowed', 'pool'],
        title: 'فيلا في كمبوند',
      }),
    ];

    const filtered = filterAndSortChalets(
      units,
      {
        ...DEFAULT_FILTERS,
        verifiedOnly: true,
        guestPolicy: 'family',
        proximity: 'beachfront',
        amenities: ['ac', 'wifi', 'free-beach-access', 'pets-allowed'],
      },
      []
    );
    expect(filtered.map((u) => u.id)).toEqual(['u-1']);
  });

  it('matches advertiser profile by ownerId first, falling back to normalized ownerName', () => {
    const u1 = makeUnit({ ownerId: 'id-abc', ownerName: 'مكتب الساحل' });
    const u2 = makeUnit({ ownerId: undefined, ownerName: 'مكتب الساحل' });

    expect(isAdvertiserMatch(u1, { ownerId: 'id-abc', ownerName: 'اسم آخر' })).toBe(true);
    expect(isAdvertiserMatch(u1, { ownerId: 'id-xyz', ownerName: 'مكتب الساحل' })).toBe(false);
    expect(isAdvertiserMatch(u2, { ownerId: 'id-abc', ownerName: ' مكتب الساحل ' })).toBe(true);
  });

  it('includes cleaningFee & securityDeposit in calculateInformationalQuote and smart WhatsApp message', () => {
    const unit = makeUnit({
      pricePerNight: 2000,
      weekendPrice: 3000,
      cleaningFee: 350,
      securityDeposit: 1500,
      depositType: 'percent',
      depositValue: 20,
    });

    // 2026-07-01 (Wed: 2000) + 2026-07-02 (Thu: 3000) = 5000 stay + 350 cleaning = 5350
    const quote = calculateInformationalQuote(unit, 2, '2026-07-01');
    expect(quote.subtotal).toBe(5000);
    expect(quote.cleaningFee).toBe(350);
    expect(quote.securityDeposit).toBe(1500);
    expect(quote.estimatedTotalWithFees).toBe(5350);
    expect(quote.estimatedTotalWithDeposit).toBe(6850);
    expect(quote.depositAmount).toBe(Math.round((5350 * 20) / 100));

    const msg = buildSmartWhatsAppInquiryMessage(unit, {
      checkIn: '2026-07-01',
      checkOut: '2026-07-03',
      guests: 4,
      quote,
    });
    expect(msg).toContain(unit.title);
    expect(msg).toContain('01/07/2026');
    expect(msg).toContain('03/07/2026');
    expect(msg).toContain('نظافة');
    expect(msg).toContain('التأمين المسترد عند الاستلام');
  });

  it('formats Arabic unit counts cleanly with Arabic numerals and proper pluralization', () => {
    expect(formatArabicUnitCount(0)).toBe('٠ وحدة');
    expect(formatArabicUnitCount(1)).toBe('١ وحدة');
    expect(formatArabicUnitCount(3)).toBe('٣ وحدات');
    expect(formatArabicUnitCount(10)).toBe('١٠ وحدات');
    expect(formatArabicUnitCount(45)).toBe('٤٥ وحدة');
  });

  it('computes live contextual HeroSearch facet counts across locations, quick destinations, and toggles', () => {
    const units = [
      makeUnit({
        id: 'sahel-1',
        governorate: 'مطروح',
        city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
        areaOrVillage: 'مراسي',
        propertyType: 'شاليه',
        advertiserRole: 'مالك مباشر',
        ownerVerified: true,
        blockedDates: [],
        bedrooms: 3,
        maxGuests: 6,
        amenities: ['ac', 'wifi', 'family', 'beachfront'],
      }),
      makeUnit({
        id: 'sokhna-1',
        governorate: 'السويس',
        city: 'العين السخنة',
        areaOrVillage: 'بورتو السخنة',
        propertyType: 'فيلا',
        advertiserRole: 'مكتب / وسيط',
        ownerVerified: false,
        bedrooms: 4,
        maxGuests: 8,
        amenities: ['ac', 'pool', 'youth-allowed', 'sea-view'],
      }),
      makeUnit({
        id: 'cairo-monthly',
        governorate: 'القاهرة',
        city: 'القاهرة الجديدة',
        areaOrVillage: 'التجمع الخامس',
        propertyType: 'شقة فاضية',
        advertiserRole: 'مكتب / وسيط',
        ownerVerified: true,
        bedrooms: 2,
        maxGuests: 4,
        amenities: ['ac', 'elevator'],
      }),
      makeUnit({
        id: 'hidden-unit',
        governorate: 'مطروح',
        city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
        areaOrVillage: 'هاسيندا',
        availabilityStatus: 'hidden',
      }),
    ];

    const counts = computeHeroFilterFacetCounts(
      units,
      {
        ...DEFAULT_FILTERS,
        governorate: 'مطروح',
        city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
      },
      [],
      {
        governorates: ['مطروح', 'السويس', 'القاهرة', 'الإسكندرية'],
        cities: ['الساحل الشمالي - العلمين وسيدي عبد الرحمن', 'مرسى مطروح'],
        areas: ['مراسي', 'هاسيندا'],
        quickDestinations: [
          {
            id: 'sahel',
            governorate: 'مطروح',
            city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
          },
          { id: 'sokhna', governorate: 'السويس', city: 'العين السخنة' },
        ],
        propertyTypes: ['الكل', 'شاليه', 'فيلا', 'شقة فاضية'],
        advertiserRoles: ['الكل', 'مالك مباشر', 'مكتب / وسيط'],
        amenityIds: ['ac', 'wifi', 'pool', 'beachfront'],
      }
    );

    // Rental segments ignore rentalSegment & keep current location (Sahel has 1 active vacation unit)
    expect(counts.rentalSegments).toEqual({ all: 1, vacation: 1, monthly: 0 });
    // Governorates ignore governorate/city/area so user sees all active governorate totals
    expect(counts.allGovernorates).toBe(3);
    expect(counts.governorates['مطروح']).toBe(1);
    expect(counts.governorates['السويس']).toBe(1);
    expect(counts.governorates['القاهرة']).toBe(1);
    expect(counts.governorates['الإسكندرية']).toBe(0);
    // Cities within selected governorate (مطروح)
    expect(counts.allCities).toBe(1);
    expect(counts.cities['الساحل الشمالي - العلمين وسيدي عبد الرحمن']).toBe(1);
    expect(counts.cities['مرسى مطروح']).toBe(0);
    // Areas within selected city (paused-unit in هاسيندا is excluded)
    expect(counts.allAreas).toBe(1);
    expect(counts.areas['مراسي']).toBe(1);
    expect(counts.areas['هاسيندا']).toBe(0);
    // Quick destinations count vacation units globally while preserving non-location filters
    expect(counts.quickDestinations.sahel).toBe(1);
    expect(counts.quickDestinations.sokhna).toBe(1);
    // Property types, guest policies, verified, instant, and amenities reflect current Sahel filter
    expect(counts.propertyTypes['الكل']).toBe(1);
    expect(counts.propertyTypes['شاليه']).toBe(1);
    expect(counts.propertyTypes['فيلا']).toBe(0);
    expect(counts.guestPolicies).toEqual({ all: 1, family: 1, youth: 0, mixed: 0 });
    expect(counts.proximities).toEqual({
      all: 1,
      beachfront: 1,
      'sea-view': 1,
      'compound-pool': 0,
    });
    expect(counts.verifiedOnly).toBe(1);
    expect(counts.instantAvailability).toBe(1);
    expect(counts.amenities.ac).toBe(1);
    expect(counts.amenities.wifi).toBe(1);
    expect(counts.amenities.pool).toBe(0);
    expect(counts.minBedrooms['3']).toBe(1);
    expect(counts.minBedrooms['4']).toBe(0);
    expect(counts.minGuests['6']).toBe(1);
    expect(counts.minGuests['8']).toBe(0);
  });

  it('filters by minPrice, maxPrice, minBathrooms, minRating and sorts by newest createdAt', () => {
    const units = [
      makeUnit({
        id: 'old-cheap',
        pricePerNight: 1200,
        bathrooms: 1,
        ratingAvg: 3.9,
        createdAt: '2026-01-10T10:00:00Z',
        isFeatured: true,
      }),
      makeUnit({
        id: 'mid-new',
        pricePerNight: 2800,
        bathrooms: 2,
        ratingAvg: 4.6,
        createdAt: '2026-06-15T10:00:00Z',
        isFeatured: false,
      }),
      makeUnit({
        id: 'expensive-newest',
        pricePerNight: 6500,
        bathrooms: 3,
        ratingAvg: 4.9,
        createdAt: '2026-07-01T10:00:00Z',
        isFeatured: false,
      }),
    ];

    const filtered = filterAndSortChalets(
      units,
      {
        ...DEFAULT_FILTERS,
        minPrice: 2000,
        maxPrice: 7000,
        minBathrooms: 2,
        minRating: 4.5,
        sortBy: 'newest',
      },
      []
    );

    expect(filtered.map((u) => u.id)).toEqual(['expensive-newest', 'mid-new']);
  });

  it('sanitizes reversed price bounds, detects active filters, and round-trips URL query params', () => {
    expect(sanitizePriceBounds(5000, 1500)).toEqual({
      minPrice: 1500,
      maxPrice: 5000,
      swapped: true,
    });
    expect(sanitizePriceBounds(-100, 3000)).toEqual({
      minPrice: null,
      maxPrice: 3000,
      swapped: false,
    });

    expect(hasActiveSearchFilters(DEFAULT_FILTERS)).toBe(false);

    const populated = {
      ...DEFAULT_FILTERS,
      rentalSegment: 'vacation' as const,
      governorate: 'مطروح',
      minPrice: 1500,
      maxPrice: 5000,
      minBedrooms: 2,
      minBathrooms: 2,
      minRating: 4.5,
      verifiedOnly: true,
      amenities: ['ac' as const, 'wifi' as const],
      sortBy: 'newest' as const,
    };

    expect(hasActiveSearchFilters(populated)).toBe(true);
    const query = buildFilterSearchQuery(populated);
    expect(parseFiltersFromSearch(query)).toEqual(populated);
    expect(buildFilterSearchQuery(DEFAULT_FILTERS)).toBe('');
  });
});
