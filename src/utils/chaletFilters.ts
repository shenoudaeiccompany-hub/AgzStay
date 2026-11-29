import type {
  AmenityId,
  Chalet,
  FilterState,
  GuestPolicyFilter,
  NearbyAlternativeRecommendation,
  ProximityFilter,
} from '@/types/chalet';
import { addDaysIso, calculateNightsBetween, formatIsoDate, isChaletAvailableForRange } from '@/utils/bookingPricing';

export const DEFAULT_FILTERS: FilterState = {
  rentalSegment: 'all',
  searchQuery: '',
  governorate: 'الكل',
  city: 'الكل',
  areaOrVillage: 'الكل',
  propertyType: 'الكل',
  advertiserRole: 'الكل',
  guestPolicy: 'all',
  proximity: 'all',
  maxPrice: null,
  minBedrooms: null,
  minGuests: null,
  amenities: [],
  verifiedOnly: false,
  instantAvailability: false,
  checkInDate: '',
  checkOutDate: '',
  sortBy: 'featured',
  favoritesOnly: false,
};

export const ESSENTIAL_FILTER_AMENITIES: { id: AmenityId; label: string }[] = [
  { id: 'ac', label: 'تكييف بكل الغرف' },
  { id: 'wifi', label: 'واي فاي' },
  { id: 'free-beach-access', label: 'دخول مجاني للشاطئ والكارنيهات' },
  { id: 'pets-allowed', label: 'مسموح بالحيوانات الأليفة' },
];

export const INFRASTRUCTURE_AMENITIES: {
  id: AmenityId;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'generator-solar',
    label: 'مولد كهرباء / طاقة شمسية',
    shortLabel: 'طاقة احتياطية',
    description: 'كهرباء مستقرة ضد الانقطاع الصيفي',
  },
  {
    id: 'fiber-work',
    label: 'إنترنت فايبر / عمل عن بُعد',
    shortLabel: 'فايبر للعمل',
    description: 'اتصال سريع مناسب للاجتماعات والعمل عن بُعد',
  },
  {
    id: 'near-services',
    label: 'قرب خدمات أساسية (سوبر ماركت / صيدلية)',
    shortLabel: 'قريب للخدمات',
    description: 'خطوات من السوبر ماركت والصيدلية والمطاعم',
  },
];

export const GUEST_POLICY_OPTIONS: { id: GuestPolicyFilter; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'family', label: 'عائلات فقط' },
  { id: 'youth', label: 'شباب مسموح' },
  { id: 'mixed', label: 'مختلط' },
];

export const PROXIMITY_OPTIONS: { id: ProximityFilter; label: string }[] = [
  { id: 'all', label: 'أي موقع' },
  { id: 'beachfront', label: 'صف أول على البحر' },
  { id: 'sea-view', label: 'رؤية بحر' },
  { id: 'compound-pool', label: 'داخل كمبوند بحمامات سباحة' },
];

const CLEANING_FEE_RULE_REGEX = /^رسوم النظافة:\s*([\d.,٠-٩]+)\s*ج\.م?$/i;
const SECURITY_DEPOSIT_RULE_REGEX =
  /^(?:التأمين المسترد|تأمين مسترد عند الاستلام):\s*([\d.,٠-٩]+)\s*ج\.م?$/i;

function parseLocalizedNumber(raw: string): number {
  const normalized = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/,/g, '')
    .trim();
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}

export function extractChaletFeesFromRules(rules: string[]): {
  cleaningFee: number;
  securityDeposit: number;
  displayRules: string[];
} {
  let cleaningFee = 0;
  let securityDeposit = 0;
  const displayRules: string[] = [];

  for (const rule of rules) {
    const trimmed = rule.trim();
    if (!trimmed) continue;

    const cleanMatch = trimmed.match(CLEANING_FEE_RULE_REGEX);
    if (cleanMatch) {
      cleaningFee = parseLocalizedNumber(cleanMatch[1]);
      continue;
    }

    const secMatch = trimmed.match(SECURITY_DEPOSIT_RULE_REGEX);
    if (secMatch) {
      securityDeposit = parseLocalizedNumber(secMatch[1]);
      continue;
    }

    displayRules.push(trimmed);
  }

  return { cleaningFee, securityDeposit, displayRules };
}

export function formatExtraFeeRuleLines(
  cleaningFee?: number,
  securityDeposit?: number
): string[] {
  const lines: string[] = [];
  if (cleaningFee && cleaningFee > 0) {
    lines.push(`رسوم النظافة: ${Math.round(cleaningFee)} ج.م`);
  }
  if (securityDeposit && securityDeposit > 0) {
    lines.push(`التأمين المسترد: ${Math.round(securityDeposit)} ج.م`);
  }
  return lines;
}

export function resolveChaletGuestPolicy(
  chalet: Pick<Chalet, 'amenities' | 'rules' | 'description' | 'guestType'>
): Exclude<GuestPolicyFilter, 'all'> {
  if (chalet.guestType === 'families_only' || chalet.guestType === 'family') return 'family';
  if (chalet.guestType === 'youth_allowed' || chalet.guestType === 'youth') return 'youth';
  if (chalet.guestType === 'mixed') return 'mixed';

  if (chalet.amenities.includes('youth-allowed')) return 'youth';
  if (chalet.amenities.includes('mixed-guests')) return 'mixed';
  if (chalet.amenities.includes('family')) return 'family';

  const text = `${chalet.description} ${(chalet.rules ?? []).join(' ')}`;
  if (/شباب\s*فقط|شباب\s*مسموح|متاح\s*للشباب/i.test(text)) return 'youth';
  if (/عائلات\s*فقط|للعائلات\s*فقط/i.test(text)) return 'family';
  return 'mixed';
}

export function getGuestPolicyLabel(policy: Exclude<GuestPolicyFilter, 'all'>): string {
  switch (policy) {
    case 'family':
      return 'عائلات فقط';
    case 'youth':
      return 'شباب مسموح';
    case 'mixed':
      return 'مختلط (عائلات وشباب)';
  }
}

export function matchesGuestPolicy(
  chalet: Pick<Chalet, 'amenities' | 'rules' | 'description' | 'guestType'>,
  filter: GuestPolicyFilter
): boolean {
  if (filter === 'all') return true;
  const resolved = resolveChaletGuestPolicy(chalet);
  if (filter === 'family') {
    return resolved === 'family' || resolved === 'mixed';
  }
  if (filter === 'youth') {
    return resolved === 'youth' || resolved === 'mixed';
  }
  return resolved === 'mixed';
}

export function matchesProximity(
  chalet: Pick<Chalet, 'amenities' | 'beachDistanceMeters' | 'title' | 'description' | 'viewType'>,
  filter: ProximityFilter
): boolean {
  if (filter === 'all') return true;
  if (chalet.viewType && chalet.viewType !== 'all' && chalet.viewType === filter) {
    return true;
  }
  const text = `${chalet.title} ${chalet.description}`;
  if (filter === 'beachfront') {
    return (
      chalet.amenities.includes('beachfront') ||
      (chalet.beachDistanceMeters !== undefined &&
        chalet.beachDistanceMeters > 0 &&
        chalet.beachDistanceMeters <= 100) ||
      text.includes('صف أول')
    );
  }
  if (filter === 'sea-view') {
    return (
      chalet.amenities.includes('sea-view') ||
      chalet.amenities.includes('beachfront') ||
      text.includes('بحر') ||
      text.includes('لاجون')
    );
  }
  if (filter === 'compound-pool') {
    return (
      chalet.amenities.includes('pool') ||
      text.includes('كمبوند') ||
      text.includes('حمام سباحة') ||
      text.includes('حمامات سباحة')
    );
  }
  return true;
}

/**
 * Checks `chalets.blocked_dates` to determine whether a unit supports immediate / instant availability
 * (no advance booking wait required: available starting today and tomorrow).
 */
export function hasInstantAvailability(
  chalet: Pick<Chalet, 'propertyType' | 'blockedDates' | 'availabilityStatus'>,
  referenceDateIso?: string
): boolean {
  if (chalet.availabilityStatus !== 'active') return false;
  if (chalet.propertyType === 'شقة فاضية') return false;
  const todayIso = referenceDateIso || formatIsoDate(new Date());
  const tomorrowIso = addDaysIso(todayIso, 1);
  const blocked = new Set(chalet.blockedDates ?? []);
  return !blocked.has(todayIso) && !blocked.has(tomorrowIso);
}

export function isAdvertiserMatch(
  chalet: Pick<Chalet, 'ownerId' | 'ownerName'>,
  target: { ownerId?: string; ownerName: string }
): boolean {
  if (target.ownerId && chalet.ownerId) {
    return chalet.ownerId === target.ownerId;
  }
  return chalet.ownerName.trim() === target.ownerName.trim();
}

export function filterAndSortChalets(
  allChalets: Chalet[],
  filters: FilterState,
  favorites: string[]
): Chalet[] {
  const query = filters.searchQuery.trim().toLowerCase();
  const hasValidDateRange =
    Boolean(filters.checkInDate && filters.checkOutDate) &&
    calculateNightsBetween(filters.checkInDate, filters.checkOutDate) > 0;

  const list = allChalets.filter((chalet) => {
    if (chalet.availabilityStatus !== 'active') return false;
    if (filters.rentalSegment === 'vacation' && chalet.propertyType === 'شقة فاضية') {
      return false;
    }
    if (filters.rentalSegment === 'monthly' && chalet.propertyType !== 'شقة فاضية') {
      return false;
    }
    if (filters.instantAvailability && !hasInstantAvailability(chalet)) {
      return false;
    }
    if (
      hasValidDateRange &&
      chalet.propertyType !== 'شقة فاضية' &&
      !isChaletAvailableForRange(chalet, filters.checkInDate, filters.checkOutDate)
    ) {
      return false;
    }
    if (filters.favoritesOnly && !favorites.includes(chalet.id)) return false;
    if (filters.governorate !== 'الكل' && chalet.governorate !== filters.governorate) {
      return false;
    }
    if (filters.city !== 'الكل' && chalet.city !== filters.city) {
      return false;
    }
    if (filters.areaOrVillage !== 'الكل' && chalet.areaOrVillage !== filters.areaOrVillage) {
      return false;
    }
    if (filters.propertyType !== 'الكل' && chalet.propertyType !== filters.propertyType) {
      return false;
    }
    if (
      filters.advertiserRole !== 'الكل' &&
      chalet.advertiserRole !== filters.advertiserRole
    ) {
      return false;
    }
    if (!matchesGuestPolicy(chalet, filters.guestPolicy)) {
      return false;
    }
    if (!matchesProximity(chalet, filters.proximity)) {
      return false;
    }
    if (filters.maxPrice !== null && chalet.pricePerNight > filters.maxPrice) {
      return false;
    }
    if (filters.minBedrooms !== null && chalet.bedrooms < filters.minBedrooms) {
      return false;
    }
    if (filters.minGuests !== null && chalet.maxGuests < filters.minGuests) {
      return false;
    }
    if (filters.verifiedOnly && !chalet.ownerVerified) {
      return false;
    }
    if (
      filters.amenities.length > 0 &&
      !filters.amenities.every((a) => {
        if (a === 'free-beach-access' && chalet.includesPasses) return true;
        return chalet.amenities.includes(a);
      })
    ) {
      return false;
    }
    if (query) {
      const haystack =
        `${chalet.title} ${chalet.governorate} ${chalet.city} ${chalet.areaOrVillage} ${chalet.propertyType} ${chalet.description} ${chalet.ownerName}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return [...list].sort((a, b) => {
    switch (filters.sortBy) {
      case 'rating-desc': {
        const avgDiff = (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0);
        if (avgDiff !== 0) return avgDiff;
        const cntDiff = (b.ratingCount ?? 0) - (a.ratingCount ?? 0);
        if (cntDiff !== 0) return cntDiff;
        return Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
      }
      case 'price-asc':
        return a.pricePerNight - b.pricePerNight;
      case 'price-desc':
        return b.pricePerNight - a.pricePerNight;
      case 'featured':
      default:
        return Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
    }
  });
}

/**
 * Computes "Nearby Similar Alternatives" when strict filters return 0 results.
 * Relaxes area/strict budget/exact dates while prioritizing availability, same region,
 * comparable budget (+35%), and matching amenities/guest policy.
 */
export function findNearbySimilarAlternatives(
  allChalets: Chalet[],
  filters: FilterState,
  limit = 6
): NearbyAlternativeRecommendation[] {
  const activePool = allChalets.filter((c) => c.availabilityStatus === 'active');
  if (activePool.length === 0) return [];

  const hasValidDates =
    Boolean(filters.checkInDate && filters.checkOutDate) &&
    calculateNightsBetween(filters.checkInDate, filters.checkOutDate) > 0;

  const scored: NearbyAlternativeRecommendation[] = [];

  for (const chalet of activePool) {
    if (
      filters.rentalSegment === 'vacation' &&
      chalet.propertyType === 'شقة فاضية'
    ) {
      continue;
    }
    if (
      filters.rentalSegment === 'monthly' &&
      chalet.propertyType !== 'شقة فاضية'
    ) {
      continue;
    }

    let score = 0;
    const reasons: string[] = [];

    const availableForDates =
      !hasValidDates ||
      chalet.propertyType === 'شقة فاضية' ||
      isChaletAvailableForRange(chalet, filters.checkInDate, filters.checkOutDate);

    if (hasValidDates && availableForDates) {
      score += 35;
      reasons.push('متاحة في نفس التواريخ');
    } else if (hasValidDates && !availableForDates) {
      score -= 10;
    }

    if (filters.governorate !== 'الكل' && chalet.governorate === filters.governorate) {
      score += 24;
      if (filters.city !== 'الكل' && chalet.city === filters.city) {
        score += 18;
        reasons.push(`في ${chalet.areaOrVillage || chalet.city}`);
      } else {
        reasons.push(`بديل قريب في ${chalet.governorate}`);
      }
    }

    if (filters.propertyType !== 'الكل' && chalet.propertyType === filters.propertyType) {
      score += 12;
    }

    if (filters.maxPrice !== null && filters.maxPrice > 0) {
      if (chalet.pricePerNight <= filters.maxPrice) {
        score += 15;
        reasons.push('ضمن ميزانيتك');
      } else if (chalet.pricePerNight <= Math.round(filters.maxPrice * 1.35)) {
        score += 8;
        reasons.push('بسعر قريب من ميزانيتك');
      }
    }

    if (filters.guestPolicy !== 'all' && matchesGuestPolicy(chalet, filters.guestPolicy)) {
      score += 10;
    }

    if (filters.proximity !== 'all' && matchesProximity(chalet, filters.proximity)) {
      score += 10;
    }

    if (filters.amenities.length > 0) {
      const matchedAmenitiesCount = filters.amenities.filter((a) =>
        chalet.amenities.includes(a)
      ).length;
      if (matchedAmenitiesCount > 0) {
        score += matchedAmenitiesCount * 6;
        if (reasons.length === 0) reasons.push('تجهيزات ومرافق مشابهة');
      }
    }

    if (chalet.ownerVerified) score += 4;
    if (chalet.isFeatured) score += 3;

    if (score > 0 || filters.governorate === 'الكل') {
      scored.push({
        chalet,
        reasonTag: reasons[0] || `خيار مقترح في ${chalet.city || chalet.governorate}`,
        score,
      });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.chalet.pricePerNight - b.chalet.pricePerNight)
    .slice(0, limit);
}
