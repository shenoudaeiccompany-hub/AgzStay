import type {
  AreaDemandMetric,
  Chalet,
  MarketDemandInsights,
  SmartPricingInsight,
} from '@/types/chalet';

function median(sortedAsc: number[]): number {
  if (sortedAsc.length === 0) return 0;
  const mid = Math.floor(sortedAsc.length / 2);
  if (sortedAsc.length % 2 === 1) return sortedAsc[mid];
  return Math.round((sortedAsc[mid - 1] + sortedAsc[mid]) / 2);
}

/**
 * Compares an owner's unit price against comparable active units in the same city/governorate
 * and property type, returning an actionable Egyptian market pricing recommendation.
 */
export function computeSmartPricingInsight(
  unit: Chalet,
  allActiveUnits: Chalet[]
): SmartPricingInsight {
  const poolSameCityAndType = allActiveUnits.filter(
    (other) =>
      other.id !== unit.id &&
      other.availabilityStatus === 'active' &&
      other.pricePerNight > 0 &&
      other.propertyType === unit.propertyType &&
      other.city === unit.city
  );

  const poolSameGovAndType = allActiveUnits.filter(
    (other) =>
      other.id !== unit.id &&
      other.availabilityStatus === 'active' &&
      other.pricePerNight > 0 &&
      other.propertyType === unit.propertyType &&
      other.governorate === unit.governorate
  );

  const poolSameGov = allActiveUnits.filter(
    (other) =>
      other.id !== unit.id &&
      other.availabilityStatus === 'active' &&
      other.pricePerNight > 0 &&
      other.governorate === unit.governorate
  );

  let comparables = poolSameCityAndType;
  let scopeLabel = `${unit.propertyType} في ${unit.city || unit.governorate}`;

  if (comparables.length < 2 && poolSameGovAndType.length >= 2) {
    comparables = poolSameGovAndType;
    scopeLabel = `${unit.propertyType} في ${unit.governorate}`;
  } else if (comparables.length === 0 && poolSameGov.length > 0) {
    comparables = poolSameGov;
    scopeLabel = `الوحدات المشابهة في ${unit.governorate}`;
  }

  if (comparables.length === 0 || unit.pricePerNight <= 0) {
    return {
      chaletId: unit.id,
      sampleSize: 0,
      marketAverage: unit.pricePerNight,
      marketMedian: unit.pricePerNight,
      recommendedMin: Math.round(unit.pricePerNight * 0.9),
      recommendedMax: Math.round(unit.pricePerNight * 1.1),
      deltaPercent: 0,
      status: 'insufficient_data',
      scopeLabel,
      headlineAr: 'لا توجد عينات كافية بعد في نفس النطاق للمقارنة التلقائية.',
      adviceAr:
        'استمر بمراجعة أسعار القرى المجاورة مع إضافة تسعير الويك إند والمواسم لرفع العائد.',
    };
  }

  const prices = comparables.map((c) => c.pricePerNight).sort((a, b) => a - b);
  const avg = Math.round(prices.reduce((acc, p) => acc + p, 0) / prices.length);
  const med = median(prices);
  const baseline = med > 0 ? med : avg;

  const recommendedMin = Math.max(100, Math.round((baseline * 0.9) / 50) * 50);
  const recommendedMax = Math.max(recommendedMin + 100, Math.round((baseline * 1.1) / 50) * 50);
  const deltaPercent = Math.round(((unit.pricePerNight - baseline) / baseline) * 100);

  if (deltaPercent >= 18) {
    return {
      chaletId: unit.id,
      sampleSize: comparables.length,
      marketAverage: avg,
      marketMedian: med,
      recommendedMin,
      recommendedMax,
      deltaPercent,
      status: 'above_market',
      scopeLabel,
      headlineAr: `سعرك أعلى من متوسط السوق بـ ${deltaPercent.toLocaleString('ar-EG')}٪`,
      adviceAr: `النطاق السعري الأنسب لسرعة الحجز يتراوح بين ${recommendedMin.toLocaleString('ar-EG')} و${recommendedMax.toLocaleString('ar-EG')} ج.م — تقريب السعر قليلاً قد يضاعف استفسارات الواتساب.`,
    };
  }

  if (deltaPercent <= -18) {
    return {
      chaletId: unit.id,
      sampleSize: comparables.length,
      marketAverage: avg,
      marketMedian: med,
      recommendedMin,
      recommendedMax,
      deltaPercent,
      status: 'below_market',
      scopeLabel,
      headlineAr: `سعرك أقل من متوسط السوق بـ ${Math.abs(deltaPercent).toLocaleString('ar-EG')}٪`,
      adviceAr: `سعرك تنافسي جداً ويمكنك رفعه بأمان نحو ${recommendedMin.toLocaleString('ar-EG')} – ${recommendedMax.toLocaleString('ar-EG')} ج.م أو تفعيل سعر الويك إند لزيادة العائد.`,
    };
  }

  return {
    chaletId: unit.id,
    sampleSize: comparables.length,
    marketAverage: avg,
    marketMedian: med,
    recommendedMin,
    recommendedMax,
    deltaPercent,
    status: 'competitive',
    scopeLabel,
    headlineAr: 'تسعيرك متوازن ومنافس جداً في السوق الحالي',
    adviceAr: `سعرك يقع داخل النطاق الذهبي (${recommendedMin.toLocaleString('ar-EG')} – ${recommendedMax.toLocaleString('ar-EG')} ج.م) لـ ${scopeLabel}.`,
  };
}

/**
 * Portfolio-level market demand & area average pricing analytics for the Owner/Broker dashboard.
 */
export function computeMarketDemandInsights(
  allActiveUnits: Chalet[],
  ownerUnits: Chalet[]
): MarketDemandInsights {
  const activePool = allActiveUnits.filter(
    (u) => u.availabilityStatus === 'active' && u.pricePerNight > 0
  );

  const areaBuckets = new Map<
    string,
    { governorate: string; cityLabel: string; prices: number[]; verifiedCount: number; reviews: number }
  >();

  for (const unit of activePool) {
    const cityLabel = (unit.city || unit.governorate || 'مصر').trim();
    const key = `${unit.governorate}::${cityLabel}`;
    const existing = areaBuckets.get(key) ?? {
      governorate: unit.governorate,
      cityLabel,
      prices: [],
      verifiedCount: 0,
      reviews: 0,
    };
    existing.prices.push(unit.pricePerNight);
    if (unit.ownerVerified || unit.isFeatured) existing.verifiedCount += 1;
    existing.reviews += Number(unit.ratingCount ?? 0);
    areaBuckets.set(key, existing);
  }

  const topAreas: AreaDemandMetric[] = Array.from(areaBuckets.values())
    .map((bucket) => {
      const sorted = [...bucket.prices].sort((a, b) => a - b);
      const sum = sorted.reduce((acc, p) => acc + p, 0);
      const avg = Math.round(sum / sorted.length);
      const demandScore =
        sorted.length * 12 + bucket.verifiedCount * 6 + Math.min(40, bucket.reviews * 2);
      const demandLabel =
        demandScore >= 60 ? 'طلب مرتفع جداً' : demandScore >= 30 ? 'طلب نشط' : 'نمو متصاعد';

      return {
        governorate: bucket.governorate,
        cityLabel: bucket.cityLabel,
        unitCount: sorted.length,
        averageNightlyPrice: avg,
        minNightlyPrice: sorted[0] ?? 0,
        maxNightlyPrice: sorted[sorted.length - 1] ?? 0,
        demandScore,
        demandLabel,
      };
    })
    .sort((a, b) => b.demandScore - a.demandScore)
    .slice(0, 5);

  const pricedOwnerUnits = ownerUnits.filter((u) => u.pricePerNight > 0);
  const portfolioAveragePrice =
    pricedOwnerUnits.length > 0
      ? Math.round(
          pricedOwnerUnits.reduce((acc, u) => acc + u.pricePerNight, 0) / pricedOwnerUnits.length
        )
      : 0;

  let aboveMarketCount = 0;
  let belowMarketCount = 0;
  let competitiveCount = 0;
  const alerts: MarketDemandInsights['alerts'] = [];

  for (const unit of pricedOwnerUnits) {
    const insight = computeSmartPricingInsight(unit, activePool);
    if (insight.status === 'above_market') {
      aboveMarketCount += 1;
      alerts.push({
        chaletId: unit.id,
        title: unit.title,
        unitPrice: unit.pricePerNight,
        marketAverage: insight.marketAverage,
        deltaPercent: insight.deltaPercent,
        direction: 'above_market',
        adviceAr: insight.headlineAr,
      });
    } else if (insight.status === 'below_market') {
      belowMarketCount += 1;
      alerts.push({
        chaletId: unit.id,
        title: unit.title,
        unitPrice: unit.pricePerNight,
        marketAverage: insight.marketAverage,
        deltaPercent: insight.deltaPercent,
        direction: 'below_market',
        adviceAr: insight.headlineAr,
      });
    } else if (insight.status === 'competitive') {
      competitiveCount += 1;
    }
  }

  return {
    topAreas,
    portfolioAveragePrice,
    aboveMarketCount,
    belowMarketCount,
    competitiveCount,
    alerts,
  };
}

/**
 * Determines whether a listing qualifies for the "Resort / Area Ambassador"
 * ("خبير المنطقة المعتمد") distinction.
 * - Real Supabase listings qualify when `chalet.ownerId` is in `ambassadorOwnerIds`
 *   (active `pro` / `enterprise` subscription + verified profile) AND the listing has verification/featured flags.
 * - Demo showcase units with verified broker + featured status also showcase the badge safely.
 */
export function isResortAmbassadorUnit(
  chalet: Chalet,
  ambassadorOwnerIds?: ReadonlySet<string> | string[]
): boolean {
  if (!chalet.ownerVerified) return false;

  if (chalet.ownerId && ambassadorOwnerIds) {
    const hasMatch = Array.isArray(ambassadorOwnerIds)
      ? ambassadorOwnerIds.includes(chalet.ownerId)
      : ambassadorOwnerIds.has(chalet.ownerId);
    if (hasMatch) return true;
  }

  // Verified broker showcase fallback for demo catalog items
  return Boolean(
    chalet.isDemo &&
      chalet.isFeatured &&
      chalet.advertiserRole === 'مكتب / وسيط' &&
      chalet.ownerVerified
  );
}

