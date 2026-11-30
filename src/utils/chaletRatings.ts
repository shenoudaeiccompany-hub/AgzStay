import { INITIAL_CHALETS } from '@/data/chalets';
import type { Chalet, ChaletReviewRecord } from '@/types/chalet';

export const LOCAL_REVIEWS_STORAGE_KEY = 'agzstay_local_reviews_v1';

export const ARABIC_STAR_LABELS: Record<number, string> = {
  1: 'تجربة ضعيفة',
  2: 'تجربة مقبولة',
  3: 'تجربة جيدة',
  4: 'تجربة جيدة جداً',
  5: 'تجربة ممتازة',
};

export function getArabicRatingLabel(stars: number): string {
  const rounded = Math.max(1, Math.min(5, Math.round(stars)));
  return ARABIC_STAR_LABELS[rounded] ?? 'تجربة ممتازة';
}

export interface RatingDistributionRow {
  stars: 5 | 4 | 3 | 2 | 1;
  count: number;
  percent: number;
}

export function computeStarDistribution(
  reviews: Pick<ChaletReviewRecord, 'rating'>[]
): RatingDistributionRow[] {
  const total = reviews.length;
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of reviews) {
    const clamped = Math.max(1, Math.min(5, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    counts[clamped] += 1;
  }
  return ([5, 4, 3, 2, 1] as const).map((stars) => ({
    stars,
    count: counts[stars],
    percent: total > 0 ? Math.round((counts[stars] / total) * 100) : 0,
  }));
}

/**
 * Computes combined average rating & count across a baseline (e.g. demo unit seed)
 * plus any newly added local reviews, OR directly from DB reviews when provided.
 */
export function computeCombinedRatingSummary(params: {
  baseAvg?: number;
  baseCount?: number;
  reviews: Pick<ChaletReviewRecord, 'rating'>[];
  treatReviewsAsFullSource: boolean;
}): { ratingAvg: number; ratingCount: number } {
  const { baseAvg = 0, baseCount = 0, reviews, treatReviewsAsFullSource } = params;
  if (treatReviewsAsFullSource) {
    if (reviews.length === 0) {
      return { ratingAvg: baseAvg, ratingCount: baseCount };
    }
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return {
      ratingAvg: Math.round((sum / reviews.length) * 10) / 10,
      ratingCount: reviews.length,
    };
  }

  const safeBaseCount = Math.max(0, Math.round(baseCount));
  const safeBaseSum = safeBaseCount * Math.max(0, baseAvg);
  const extraSum = reviews.reduce((acc, r) => acc + r.rating, 0);
  const totalCount = safeBaseCount + reviews.length;
  if (totalCount === 0) {
    return { ratingAvg: 0, ratingCount: 0 };
  }
  return {
    ratingAvg: Math.round(((safeBaseSum + extraSum) / totalCount) * 10) / 10,
    ratingCount: totalCount,
  };
}

export function getDemoBaselineRating(chalet: Pick<Chalet, 'id' | 'ratingAvg' | 'ratingCount'>): {
  baseAvg: number;
  baseCount: number;
} {
  const seed = INITIAL_CHALETS.find((c) => c.id === chalet.id);
  if (seed) {
    return {
      baseAvg: seed.ratingAvg ?? 0,
      baseCount: seed.ratingCount ?? 0,
    };
  }
  return {
    baseAvg: chalet.ratingAvg ?? 0,
    baseCount: chalet.ratingCount ?? 0,
  };
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return (globalThis as unknown as { localStorage?: Storage }).localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

export function readAllLocalReviewsMap(): Record<string, ChaletReviewRecord[]> {
  const storage = getStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(LOCAL_REVIEWS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const clean: Record<string, ChaletReviewRecord[]> = {};
    for (const [chaletId, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      clean[chaletId] = list
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => ({
          id: String(item.id ?? ''),
          chaletId: String(item.chaletId ?? chaletId),
          reviewerName: String(item.reviewerName ?? 'زائر'),
          rating: Math.max(1, Math.min(5, Math.round(Number(item.rating) || 5))),
          comment: String(item.comment ?? ''),
          isApproved: true,
          isVerifiedInteraction: Boolean(item.isVerifiedInteraction ?? false),
          interactionSource: item.interactionSource ? String(item.interactionSource) : undefined,
          createdAt: String(item.createdAt ?? new Date().toISOString()),
        }))
        .filter((r) => Boolean(r.id));
    }
    return clean;
  } catch {
    return {};
  }
}

export function getLocalReviewsForChalet(chaletId: string): ChaletReviewRecord[] {
  const map = readAllLocalReviewsMap();
  return map[chaletId] ?? [];
}

export function hasRecentLocalReviewForChalet(
  chaletId: string,
  nowMs: number = Date.now()
): boolean {
  const existing = getLocalReviewsForChalet(chaletId);
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  return existing.some((rev) => {
    const ts = new Date(rev.createdAt).getTime();
    return Number.isFinite(ts) && nowMs - ts <= thirtyDaysMs;
  });
}

export function saveLocalChaletReview(params: {
  chaletId: string;
  reviewerName: string;
  rating: number;
  comment: string;
  isVerifiedInteraction?: boolean;
  interactionSource?: string;
}): { review: ChaletReviewRecord; allForChalet: ChaletReviewRecord[] } {
  const map = readAllLocalReviewsMap();
  const existing = map[params.chaletId] ?? [];
  const review: ChaletReviewRecord = {
    id: `local-rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    chaletId: params.chaletId,
    reviewerName: params.reviewerName.trim().slice(0, 60),
    rating: Math.max(1, Math.min(5, Math.round(params.rating))),
    comment: params.comment.trim().slice(0, 600),
    isApproved: true,
    isVerifiedInteraction: Boolean(params.isVerifiedInteraction ?? false),
    interactionSource: params.interactionSource,
    createdAt: new Date().toISOString(),
  };
  const updated = [review, ...existing];
  map[params.chaletId] = updated;
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(LOCAL_REVIEWS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore quota failures
    }
  }
  return { review, allForChalet: updated };
}

export function applyLocalDemoRatingsToChalets(chalets: Chalet[]): Chalet[] {
  const localMap = readAllLocalReviewsMap();
  if (Object.keys(localMap).length === 0) return chalets;
  return chalets.map((chalet) => {
    if (!chalet.isDemo) return chalet;
    const localReviews = localMap[chalet.id];
    if (!localReviews || localReviews.length === 0) return chalet;
    const baseline = getDemoBaselineRating(chalet);
    const combined = computeCombinedRatingSummary({
      baseAvg: baseline.baseAvg,
      baseCount: baseline.baseCount,
      reviews: localReviews,
      treatReviewsAsFullSource: false,
    });
    return {
      ...chalet,
      ratingAvg: combined.ratingAvg,
      ratingCount: combined.ratingCount,
    };
  });
}
