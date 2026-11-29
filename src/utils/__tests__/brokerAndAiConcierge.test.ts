import { describe, expect, it } from 'vitest';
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

describe('Broker Suite (/b/:slug) and social copy utilities', () => {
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
});
