import { describe, expect, it } from 'vitest';
import type { Chalet } from '@/types/chalet';
import {
  buildSmartWhatsAppInquiryMessage,
  calculateInformationalQuote,
} from '@/utils/bookingPricing';
import {
  DEFAULT_FILTERS,
  extractChaletFeesFromRules,
  filterAndSortChalets,
  formatExtraFeeRuleLines,
  isAdvertiserMatch,
  matchesGuestPolicy,
  matchesProximity,
  resolveChaletGuestPolicy,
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
});
