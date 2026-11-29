import type { Chalet, SmartPricingInsight } from '@/types/chalet';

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
