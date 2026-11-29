import { beforeEach, describe, expect, it } from 'vitest';
import { INITIAL_CHALETS } from '@/data/chalets';
import {
  LOCAL_REVIEWS_STORAGE_KEY,
  applyLocalDemoRatingsToChalets,
  computeCombinedRatingSummary,
  computeStarDistribution,
  getArabicRatingLabel,
  getDemoBaselineRating,
  getLocalReviewsForChalet,
  saveLocalChaletReview,
} from '@/utils/chaletRatings';
import appSource from '@/App.tsx?raw';
import propertyCardSource from '@/components/PropertyCard.tsx?raw';
import propertyDetailSource from '@/components/PropertyDetailPage.tsx?raw';
import starRatingSource from '@/components/StarRating.tsx?raw';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe('chaletRatings utilities & UI wiring', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    globalThis.localStorage.removeItem(LOCAL_REVIEWS_STORAGE_KEY);
  });

  it('returns clear Arabic descriptive labels for star ratings 1..5', () => {
    expect(getArabicRatingLabel(1)).toBe('تجربة ضعيفة');
    expect(getArabicRatingLabel(3)).toBe('تجربة جيدة');
    expect(getArabicRatingLabel(5)).toBe('تجربة ممتازة');
    expect(getArabicRatingLabel(10)).toBe('تجربة ممتازة');
    expect(getArabicRatingLabel(0)).toBe('تجربة ضعيفة');
  });

  it('computes 5-to-1 star distribution percentages accurately', () => {
    const dist = computeStarDistribution([
      { rating: 5 },
      { rating: 5 },
      { rating: 4 },
      { rating: 2 },
    ]);
    expect(dist).toEqual([
      { stars: 5, count: 2, percent: 50 },
      { stars: 4, count: 1, percent: 25 },
      { stars: 3, count: 0, percent: 0 },
      { stars: 2, count: 1, percent: 25 },
      { stars: 1, count: 0, percent: 0 },
    ]);
  });

  it('computes combined rating summary from full DB reviews and demo baselines', () => {
    const dbSummary = computeCombinedRatingSummary({
      baseAvg: 3.0,
      baseCount: 1,
      reviews: [{ rating: 5 }, { rating: 4 }],
      treatReviewsAsFullSource: true,
    });
    expect(dbSummary).toEqual({ ratingAvg: 4.5, ratingCount: 2 });

    const demoSummary = computeCombinedRatingSummary({
      baseAvg: 4.0,
      baseCount: 4,
      reviews: [{ rating: 5 }],
      treatReviewsAsFullSource: false,
    });
    // (4*4 + 5) / 5 = 21 / 5 = 4.2
    expect(demoSummary).toEqual({ ratingAvg: 4.2, ratingCount: 5 });
  });

  it('persists local reviews for demo units and updates chalet averages cleanly', () => {
    const targetDemo = INITIAL_CHALETS[0];
    expect(targetDemo).toBeDefined();
    const baseline = getDemoBaselineRating(targetDemo);

    const saved = saveLocalChaletReview({
      chaletId: targetDemo.id,
      reviewerName: 'محمود مصطفى',
      rating: 1,
      comment: 'تجربة اختبارية',
    });

    expect(saved.allForChalet).toHaveLength(1);
    expect(getLocalReviewsForChalet(targetDemo.id)).toHaveLength(1);

    const updated = applyLocalDemoRatingsToChalets([targetDemo])[0];
    expect(updated.ratingCount).toBe(baseline.baseCount + 1);
    const expectedAvg =
      Math.round(
        ((baseline.baseAvg * baseline.baseCount + 1) / (baseline.baseCount + 1)) * 10
      ) / 10;
    expect(updated.ratingAvg).toBe(expectedAvg);
  });

  it('wires StarRatingDisplay, StarRatingPicker, quick-rating in PropertyCard, distribution breakdown in PropertyDetailPage, and App state sync', () => {
    expect(starRatingSource).toContain('StarRatingDisplay');
    expect(starRatingSource).toContain('StarRatingPicker');

    expect(propertyCardSource).toContain('StarRatingDisplay');
    expect(propertyCardSource).toContain('StarRatingPicker');
    expect(propertyCardSource).toContain('card-rate-toggle');
    expect(propertyCardSource).toContain('card-rate-panel');
    expect(propertyCardSource).toContain('onRatingUpdated');

    expect(propertyDetailSource).toContain('StarRatingDisplay');
    expect(propertyDetailSource).toContain('StarRatingPicker');
    expect(propertyDetailSource).toContain('rating-distribution-breakdown');
    expect(propertyDetailSource).toContain('submitChaletReviewRpc');
    expect(propertyDetailSource).toContain('onRatingUpdated');

    expect(appSource).toContain('applyLocalDemoRatingsToChalets');
    expect(appSource).toContain('handleRatingUpdated');
  });
});
