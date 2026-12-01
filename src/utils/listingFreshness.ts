import type { Chalet, MySubscriptionSummary, UserProfile } from '@/types/chalet';

export interface ListingFreshnessInfo {
  hasTimestamp: boolean;
  daysSinceUpdate: number;
  isStale: boolean;
  isRecentlyConfirmed: boolean;
  formattedDate: string;
  statusLabel: string;
}

/** Units untouched for > 21 days trigger an owner stale-calendar reminder */
export const STALE_LISTING_THRESHOLD_DAYS = 21;

/** Units confirmed within the last 14 days display a public "Recently Confirmed" badge */
export const RECENTLY_CONFIRMED_DAYS = 14;

export function getListingFreshnessInfo(
  updatedAt?: string | null,
  createdAt?: string | null,
  nowMs: number = Date.now(),
  lang: 'ar' | 'en' = 'ar'
): ListingFreshnessInfo {
  const isEn = lang === 'en';
  const effectiveRaw = updatedAt || createdAt || '';
  if (!effectiveRaw) {
    return {
      hasTimestamp: false,
      daysSinceUpdate: 0,
      isStale: false,
      isRecentlyConfirmed: false,
      formattedDate: isEn ? 'Not recorded' : 'غير مسجل بعد',
      statusLabel: isEn
        ? 'Confirm pricing & availability periodically'
        : 'يُفضل تأكيد تحديث الأسعار والتوافر دورياً',
    };
  }

  const parsedMs = new Date(effectiveRaw).getTime();
  if (!Number.isFinite(parsedMs)) {
    return {
      hasTimestamp: false,
      daysSinceUpdate: 0,
      isStale: false,
      isRecentlyConfirmed: false,
      formattedDate: isEn ? 'Not recorded' : 'غير مسجل بعد',
      statusLabel: isEn
        ? 'Confirm pricing & availability periodically'
        : 'يُفضل تأكيد تحديث الأسعار والتوافر دورياً',
    };
  }

  const diffMs = Math.max(0, nowMs - parsedMs);
  const daysSinceUpdate = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const isStale = daysSinceUpdate > STALE_LISTING_THRESHOLD_DAYS;
  const isRecentlyConfirmed = daysSinceUpdate <= RECENTLY_CONFIRMED_DAYS;

  let formattedDate = '';
  try {
    formattedDate = new Intl.DateTimeFormat(isEn ? 'en-US' : 'ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(parsedMs));
  } catch {
    formattedDate = new Date(parsedMs).toISOString().slice(0, 10);
  }

  const formattedDays = daysSinceUpdate.toLocaleString(isEn ? 'en-US' : 'ar-EG');
  const statusLabel = isEn
    ? isStale
      ? `Not updated for ${formattedDays} days — refresh calendar & prices`
      : daysSinceUpdate === 0
      ? 'Updated today'
      : `Updated ${formattedDays} day${daysSinceUpdate === 1 ? '' : 's'} ago`
    : isStale
    ? `لم يتم التحديث منذ ${formattedDays} يوماً — يُنصح بتحديث التقويم والأسعار`
    : daysSinceUpdate === 0
    ? 'محدّث اليوم'
    : daysSinceUpdate <= 7
    ? `محدّث منذ ${formattedDays} أيام`
    : `آخر تحديث قبل ${formattedDays} يوماً`;

  return {
    hasTimestamp: true,
    daysSinceUpdate,
    isStale,
    isRecentlyConfirmed,
    formattedDate,
    statusLabel,
  };
}

export function normalizeDuplicateCheckText(value: string | undefined | null): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export interface DuplicateUnitCheckResult {
  kind: 'none' | 'exact_title' | 'similar_specs';
  matchedUnit?: Chalet;
}

export function findPotentialDuplicateUnit(
  candidate: {
    id?: string;
    title: string;
    governorate: string;
    city: string;
    areaOrVillage: string;
    propertyType: string;
    bedrooms: number;
  },
  existingUnits: Chalet[]
): DuplicateUnitCheckResult {
  const normTitle = normalizeDuplicateCheckText(candidate.title);
  const normGov = normalizeDuplicateCheckText(candidate.governorate);
  const normCity = normalizeDuplicateCheckText(candidate.city);
  const normArea = normalizeDuplicateCheckText(candidate.areaOrVillage);
  const normType = normalizeDuplicateCheckText(candidate.propertyType);

  let similarCandidate: Chalet | undefined;

  for (const unit of existingUnits) {
    if (candidate.id && unit.id === candidate.id) continue;

    if (normTitle && normalizeDuplicateCheckText(unit.title) === normTitle) {
      return { kind: 'exact_title', matchedUnit: unit };
    }

    const sameGov = normalizeDuplicateCheckText(unit.governorate) === normGov;
    const sameCity = normalizeDuplicateCheckText(unit.city) === normCity;
    const sameArea =
      normArea !== '' && normalizeDuplicateCheckText(unit.areaOrVillage) === normArea;
    const sameType = normalizeDuplicateCheckText(unit.propertyType) === normType;
    const sameBedrooms = Number(unit.bedrooms) === Number(candidate.bedrooms);

    if (!similarCandidate && sameGov && sameCity && sameArea && sameType && sameBedrooms) {
      similarCandidate = unit;
    }
  }

  if (similarCandidate) {
    return { kind: 'similar_specs', matchedUnit: similarCandidate };
  }

  return { kind: 'none' };
}

export interface OnboardingChecklistStep {
  id: 'profile' | 'first_unit' | 'photos' | 'pricing_calendar' | 'verification';
  completed: boolean;
}

export interface OwnerOnboardingProgress {
  completedCount: number;
  totalCount: number;
  percent: number;
  isAllDone: boolean;
  steps: OnboardingChecklistStep[];
}

export function computeOwnerOnboardingChecklist(params: {
  profile: UserProfile | null;
  units: Chalet[];
  verificationStatus?: string;
  subSummary?: MySubscriptionSummary | null;
}): OwnerOnboardingProgress {
  const hasProfile = Boolean(
    params.profile?.name?.trim() &&
      params.profile.name.trim().length >= 2 &&
      params.profile?.phone?.trim() &&
      params.profile.phone.replace(/\D/g, '').length >= 10
  );
  const hasUnit = params.units.length > 0;
  const hasFivePhotos = params.units.some((u) => (u.images?.length ?? 0) >= 5);
  const hasPricingOrCalendar = params.units.some(
    (u) =>
      u.pricePerNight > 0 &&
      (u.blockedDates.length > 0 ||
        Boolean(u.lastConfirmedAt) ||
        Boolean(u.weekendPrice) ||
        Boolean(u.seasonalPrice) ||
        Boolean(u.monthlyPrice))
  );
  const effVer = params.verificationStatus || params.profile?.verificationStatus || 'unverified';
  const isVerified = effVer === 'verified' || effVer === 'pending';

  const steps: OnboardingChecklistStep[] = [
    { id: 'profile', completed: hasProfile },
    { id: 'first_unit', completed: hasUnit },
    { id: 'photos', completed: hasFivePhotos },
    { id: 'pricing_calendar', completed: hasPricingOrCalendar },
    { id: 'verification', completed: isVerified },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  const totalCount = steps.length;
  const percent = Math.round((completedCount / totalCount) * 100);

  return {
    completedCount,
    totalCount,
    percent,
    isAllDone: completedCount === totalCount,
    steps,
  };
}
