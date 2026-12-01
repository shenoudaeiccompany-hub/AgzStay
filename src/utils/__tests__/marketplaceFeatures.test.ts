import { describe, expect, it } from 'vitest';
import type {
  AiLeadInquiryRecord,
  Chalet,
  ListingReportRecord,
  OwnerVerificationRecord,
  SubscriptionRecord,
  SupportTicketRecord,
} from '@/types/chalet';
import {
  LOCAL_REVIEWS_STORAGE_KEY,
  hasRecentLocalReviewForChalet,
  saveLocalChaletReview,
} from '@/utils/chaletRatings';
import {
  buildLeadAlertSummary,
  buildReportAlertSummary,
  buildSubscriptionAlertSummary,
  buildTelegramShareUrl,
  buildTicketAlertSummary,
  buildVerificationAlertSummary,
} from '@/utils/instantAlerts';
import {
  STALE_LISTING_THRESHOLD_DAYS,
  getListingFreshnessInfo,
} from '@/utils/listingFreshness';
import {
  computeMarketDemandInsights,
  isResortAmbassadorUnit,
} from '@/utils/pricingInsights';
import { estimateTripTotalCost } from '@/utils/tripCostEstimator';

function makeUnit(overrides: Partial<Chalet> = {}): Chalet {
  return {
    id: overrides.id ?? 'u-100',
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
    amenities: overrides.amenities ?? ['ac', 'wifi'],
    blockedDates: overrides.blockedDates ?? [],
    rules: overrides.rules ?? [],
    availabilityStatus: overrides.availabilityStatus ?? 'active',
    ...overrides,
  };
}

describe('Marketplace Growth & Feature Helpers', () => {
  describe('getListingFreshnessInfo (Stale Listing Indicator)', () => {
    const fixedNow = new Date('2026-06-15T12:00:00Z').getTime();

    it('marks units updated within 21 days as fresh and within 14 days as recently confirmed', () => {
      const recent = new Date(fixedNow - 10 * 24 * 60 * 60 * 1000).toISOString();
      const info = getListingFreshnessInfo(recent, null, fixedNow);

      expect(info.hasTimestamp).toBe(true);
      expect(info.daysSinceUpdate).toBe(10);
      expect(info.isStale).toBe(false);
      expect(info.isRecentlyConfirmed).toBe(true);
    });

    it('marks units untouched for more than 21 days as stale', () => {
      const stale = new Date(
        fixedNow - (STALE_LISTING_THRESHOLD_DAYS + 5) * 24 * 60 * 60 * 1000
      ).toISOString();
      const info = getListingFreshnessInfo(stale, null, fixedNow);

      expect(info.hasTimestamp).toBe(true);
      expect(info.daysSinceUpdate).toBe(26);
      expect(info.isStale).toBe(true);
      expect(info.isRecentlyConfirmed).toBe(false);
      expect(info.statusLabel).toContain('٢٦');
    });

    it('falls back gracefully when timestamps are missing or malformed', () => {
      const missing = getListingFreshnessInfo('', '', fixedNow);
      const invalid = getListingFreshnessInfo('not-a-date', '', fixedNow);

      expect(missing.hasTimestamp).toBe(false);
      expect(missing.isStale).toBe(false);
      expect(invalid.hasTimestamp).toBe(false);
      expect(invalid.isStale).toBe(false);
    });
  });

  describe('estimateTripTotalCost (Trip Cost Estimator)', () => {
    it('calculates total cost from Cairo by car including cleaning and beach passes', () => {
      const unit = makeUnit({
        governorate: 'مطروح',
        city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
        cleaningFee: 400,
        includesPasses: false,
      });

      const estimate = estimateTripTotalCost({
        chalet: unit,
        accommodationSubtotal: 10500,
        nights: 3,
        guests: 4,
        departureCity: 'القاهرة',
        transportMode: 'car',
        includeBeachPasses: true,
      });

      expect(estimate.distanceKmOneWay).toBe(285);
      expect(estimate.cleaningFee).toBe(400);
      expect(estimate.beachPassesFee).toBe(350 * 4);
      expect(estimate.estimatedTransportFee).toBeGreaterThan(800);
      expect(estimate.totalEstimatedCost).toBe(
        10500 + 400 + 1400 + estimate.estimatedTransportFee
      );
      expect(estimate.perPersonCost).toBe(Math.round(estimate.totalEstimatedCost / 4));
    });

    it('respects includesPasses=true and computes lower transport cost from Alexandria to North Coast', () => {
      const unit = makeUnit({
        governorate: 'مطروح',
        city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
        cleaningFee: 0,
        includesPasses: true,
      });

      const fromCairoBus = estimateTripTotalCost({
        chalet: unit,
        accommodationSubtotal: 7000,
        nights: 2,
        guests: 2,
        departureCity: 'القاهرة',
        transportMode: 'bus',
        includeBeachPasses: true,
      });
      const fromAlexBus = estimateTripTotalCost({
        chalet: unit,
        accommodationSubtotal: 7000,
        nights: 2,
        guests: 2,
        departureCity: 'الإسكندرية',
        transportMode: 'bus',
        includeBeachPasses: true,
      });

      expect(fromAlexBus.beachPassesFee).toBe(0);
      expect(fromAlexBus.distanceKmOneWay).toBe(135);
      expect(fromAlexBus.estimatedTransportFee).toBeLessThan(fromCairoBus.estimatedTransportFee);
    });
  });

  describe('computeMarketDemandInsights & isResortAmbassadorUnit', () => {
    it('aggregates top in-demand Egyptian areas and flags units priced above or below market', () => {
      const pool: Chalet[] = [
        makeUnit({ id: 'm1', pricePerNight: 3000, ratingCount: 12 }),
        makeUnit({ id: 'm2', pricePerNight: 3200, ratingCount: 8 }),
        makeUnit({ id: 'm3', pricePerNight: 3400, ratingCount: 5 }),
        makeUnit({
          id: 's1',
          governorate: 'السويس',
          city: 'العين السخنة',
          areaOrVillage: 'بورتو السخنة',
          pricePerNight: 2200,
        }),
        makeUnit({ id: 'own-high', pricePerNight: 5200 }),
        makeUnit({ id: 'own-low', pricePerNight: 1800 }),
      ];

      const insights = computeMarketDemandInsights(pool, [pool[4], pool[5]]);

      expect(insights.topAreas.length).toBeGreaterThanOrEqual(2);
      expect(insights.topAreas[0].cityLabel).toContain('الساحل الشمالي');
      expect(insights.portfolioAveragePrice).toBe(3500);
      expect(insights.aboveMarketCount).toBe(1);
      expect(insights.belowMarketCount).toBe(1);
      expect(insights.alerts.some((a) => a.chaletId === 'own-high' && a.direction === 'above_market')).toBe(
        true
      );
      expect(insights.alerts.some((a) => a.chaletId === 'own-low' && a.direction === 'below_market')).toBe(
        true
      );
    });

    it('awards Resort Ambassador status strictly to verified owners in ambassadorOwnerIds or verified featured demo brokers', () => {
      const verifiedBrokerUnit = makeUnit({ ownerId: 'owner-pro-1', ownerVerified: true });
      const unverifiedUnit = makeUnit({ ownerId: 'owner-pro-1', ownerVerified: false });
      const demoBroker = makeUnit({
        id: 'demo-1',
        isDemo: true,
        isFeatured: true,
        ownerVerified: true,
        advertiserRole: 'مكتب / وسيط',
      });

      expect(isResortAmbassadorUnit(verifiedBrokerUnit, ['owner-pro-1'])).toBe(true);
      expect(isResortAmbassadorUnit(unverifiedUnit, ['owner-pro-1'])).toBe(false);
      expect(isResortAmbassadorUnit(verifiedBrokerUnit, ['other-owner'])).toBe(false);
      expect(isResortAmbassadorUnit(demoBroker, [])).toBe(true);
    });
  });

  describe('instantAlerts helpers', () => {
    it('builds valid Telegram share URLs and readable Arabic alert summaries', () => {
      const lead: AiLeadInquiryRecord = {
        id: 'lead-1',
        chaletId: 'u-1',
        chaletTitle: 'شاليه هاسيندا باي',
        visitorName: 'كريم حسن',
        visitorPhone: '01012345678',
        checkIn: '2026-07-10',
        checkOut: '2026-07-13',
        nights: 3,
        guests: 4,
        estimatedTotal: 10500,
        summaryText: 'يفضل الساعة ٤ عصراً',
        source: 'video_tour',
        status: 'new',
        createdAt: '2026-06-15T10:00:00Z',
      };

      const leadSummary = buildLeadAlertSummary(lead);
      expect(leadSummary).toContain('طلب معاينة فيديو مباشرة');
      expect(leadSummary).toContain('شاليه هاسيندا باي');
      expect(leadSummary).toContain('01012345678');
      expect(leadSummary).toContain('تاريخ الطلب: 2026-06-15');

      const tgUrl = buildTelegramShareUrl(leadSummary);
      expect(tgUrl.startsWith('https://t.me/share/url?')).toBe(true);
      expect(tgUrl).toContain('text=');

      const sub: SubscriptionRecord = {
        id: 'sub-1',
        ownerName: 'مكتب الساحل العقاري',
        ownerPhone: '01112345678',
        planId: 'pro',
        planName: 'باقة البروكر المحترف',
        price: 750,
        maxUnits: 10,
        status: 'pending',
        createdAt: '2026-06-15T10:00:00Z',
      };
      const subSummary = buildSubscriptionAlertSummary(sub);
      expect(subSummary).toContain('باقة البروكر المحترف');
      expect(subSummary).toContain('2026-06-15');

      const ver: OwnerVerificationRecord = {
        id: 'ver-1',
        ownerId: 'owner-1',
        ownerName: 'أحمد سمير',
        phone: '01212345678',
        documentType: 'national-id',
        documentNumber: '29001011234567',
        documentPath: 'verifications/doc.webp',
        status: 'pending',
        rejectionReason: '',
        submittedAt: '2026-06-15T10:00:00Z',
      };
      const verSummary = buildVerificationAlertSummary(ver);
      expect(verSummary).toContain('29001011234567');
      expect(verSummary).toContain('2026-06-15');

      const report: ListingReportRecord = {
        id: 'rep-1',
        chaletId: 'u-1',
        chaletTitle: 'شاليه مراسي',
        reason: 'بيانات غير دقيقة',
        details: 'السعر مختلف عند التواصل',
        status: 'open',
        createdAt: '2026-06-15T10:00:00Z',
      };
      const reportSummary = buildReportAlertSummary(report);
      expect(reportSummary).toContain('شاليه مراسي');
      expect(reportSummary).toContain('بيانات غير دقيقة');

      const ticket: SupportTicketRecord = {
        id: 'tkt-1',
        ticketCode: 'SUP-2026-001',
        contactName: 'سارة محمود',
        contactEmail: 'sara@example.com',
        contactPhone: '01512345678',
        category: 'inquiry',
        subject: 'استفسار عن الحجز',
        message: 'أحتاج مساعدة في تأكيد الحجز',
        status: 'open',
        createdAt: '2026-06-15T10:00:00Z',
      };
      const ticketSummary = buildTicketAlertSummary(ticket);
      expect(ticketSummary).toContain('سارة محمود');
      expect(ticketSummary).toContain('استفسار عن الحجز');
    });
  });

  describe('hasRecentLocalReviewForChalet (Verified Review Duplicate Cooldown)', () => {
    it('prevents duplicate demo reviews within 30 days while allowing unreviewed units', () => {
      const store = new Map<string, string>();
      const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, val: string) => {
            store.set(key, val);
          },
          removeItem: (key: string) => {
            store.delete(key);
          },
          clear: () => {
            store.clear();
          },
        },
      });

      try {
        expect(hasRecentLocalReviewForChalet('demo-chalet-1')).toBe(false);

        saveLocalChaletReview({
          chaletId: 'demo-chalet-1',
          reviewerName: 'محمود',
          rating: 5,
          comment: 'وحدة ممتازة ونظيفة جداً',
          isVerifiedInteraction: true,
          interactionSource: 'local_interaction',
        });

        expect(store.has(LOCAL_REVIEWS_STORAGE_KEY)).toBe(true);
        expect(hasRecentLocalReviewForChalet('demo-chalet-1', Date.now())).toBe(true);
        expect(
          hasRecentLocalReviewForChalet('demo-chalet-1', Date.now() + 31 * 24 * 60 * 60 * 1000)
        ).toBe(false);
        expect(hasRecentLocalReviewForChalet('demo-chalet-2', Date.now())).toBe(false);
      } finally {
        if (originalDescriptor) {
          Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
        } else {
          delete (globalThis as { localStorage?: unknown }).localStorage;
        }
      }
    });
  });
});
