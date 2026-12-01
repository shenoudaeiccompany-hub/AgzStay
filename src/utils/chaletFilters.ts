import type {
  AdvertiserRoleLabel,
  AmenityId,
  Chalet,
  FilterState,
  GuestPolicyFilter,
  NearbyAlternativeRecommendation,
  PropertyType,
  ProximityFilter,
  RentalSegment,
  SortOption,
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
  minPrice: null,
  maxPrice: null,
  minBedrooms: null,
  minBathrooms: null,
  minGuests: null,
  minRating: null,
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

/** Structural specs rendered exclusively inside Filter Group 2 (Property Specifications). */
export const SPEC_STRUCTURAL_AMENITY_IDS: readonly AmenityId[] = [
  'elevator',
  'garden',
  'parking',
];

/** Facility chips rendered exclusively inside Filter Group 3 (Amenities & Facilities — no guest policies or beachfront duplicates). */
export const FACILITY_AMENITY_IDS: readonly AmenityId[] = [
  'ac',
  'wifi',
  'free-beach-access',
  'pets-allowed',
  'pool',
  'generator-solar',
  'fiber-work',
  'near-services',
];

export function formatLocalizedUnitCount(count: number, lang: 'ar' | 'en'): string {
  if (lang === 'en') {
    return count === 1 ? '1 unit' : `${count.toLocaleString('en-US')} units`;
  }
  const num = count.toLocaleString('ar-EG');
  if (count === 0) return '٠ وحدة';
  if (count === 1) return 'وحدة واحدة';
  if (count === 2) return 'وحدتان';
  if (count >= 3 && count <= 10) return `${num} وحدات`;
  return `${num} وحدة`;
}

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

export function formatArabicUnitCount(count: number): string {
  const safe = Math.max(0, Math.round(count));
  const formatted = safe.toLocaleString('ar-EG');
  const unitWord = safe >= 3 && safe <= 10 ? 'وحدات' : 'وحدة';
  return `${formatted} ${unitWord}`;
}

type FilterIgnoreFlag =
  | 'rentalSegment'
  | 'governorate'
  | 'city'
  | 'areaOrVillage'
  | 'propertyType'
  | 'advertiserRole'
  | 'guestPolicy'
  | 'proximity'
  | 'verifiedOnly'
  | 'instantAvailability'
  | 'minBedrooms'
  | 'minBathrooms'
  | 'minGuests'
  | 'minRating';

function matchesAmenityRequirement(chalet: Chalet, amenity: AmenityId): boolean {
  if (amenity === 'free-beach-access' && chalet.includesPasses) return true;
  return chalet.amenities.includes(amenity);
}

function matchesChaletFilters(
  chalet: Chalet,
  filters: FilterState,
  favorites: string[],
  options?: {
    ignore?: Partial<Record<FilterIgnoreFlag, boolean>>;
    hasValidDateRange?: boolean;
    normalizedQuery?: string;
  }
): boolean {
  if (chalet.availabilityStatus !== 'active') return false;
  const ignore = options?.ignore;
  const query = options?.normalizedQuery ?? filters.searchQuery.trim().toLowerCase();
  const hasValidDateRange =
    options?.hasValidDateRange ??
    (Boolean(filters.checkInDate && filters.checkOutDate) &&
      calculateNightsBetween(filters.checkInDate, filters.checkOutDate) > 0);

  if (!ignore?.rentalSegment) {
    if (filters.rentalSegment === 'vacation' && chalet.propertyType === 'شقة فاضية') {
      return false;
    }
    if (filters.rentalSegment === 'monthly' && chalet.propertyType !== 'شقة فاضية') {
      return false;
    }
  }
  if (!ignore?.instantAvailability && filters.instantAvailability && !hasInstantAvailability(chalet)) {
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
  if (!ignore?.governorate && filters.governorate !== 'الكل' && chalet.governorate !== filters.governorate) {
    return false;
  }
  if (!ignore?.city && filters.city !== 'الكل' && chalet.city !== filters.city) {
    return false;
  }
  if (
    !ignore?.areaOrVillage &&
    filters.areaOrVillage !== 'الكل' &&
    chalet.areaOrVillage !== filters.areaOrVillage
  ) {
    return false;
  }
  if (
    !ignore?.propertyType &&
    filters.propertyType !== 'الكل' &&
    chalet.propertyType !== filters.propertyType
  ) {
    return false;
  }
  if (
    !ignore?.advertiserRole &&
    filters.advertiserRole !== 'الكل' &&
    chalet.advertiserRole !== filters.advertiserRole
  ) {
    return false;
  }
  if (!ignore?.guestPolicy && !matchesGuestPolicy(chalet, filters.guestPolicy)) {
    return false;
  }
  if (!ignore?.proximity && !matchesProximity(chalet, filters.proximity)) {
    return false;
  }
  if (filters.minPrice !== null && chalet.pricePerNight < filters.minPrice) {
    return false;
  }
  if (filters.maxPrice !== null && chalet.pricePerNight > filters.maxPrice) {
    return false;
  }
  if (!ignore?.minBedrooms && filters.minBedrooms !== null && chalet.bedrooms < filters.minBedrooms) {
    return false;
  }
  if (!ignore?.minBathrooms && filters.minBathrooms !== null && chalet.bathrooms < filters.minBathrooms) {
    return false;
  }
  if (!ignore?.minGuests && filters.minGuests !== null && chalet.maxGuests < filters.minGuests) {
    return false;
  }
  if (!ignore?.minRating && filters.minRating !== null && (chalet.ratingAvg ?? 0) < filters.minRating) {
    return false;
  }
  if (!ignore?.verifiedOnly && filters.verifiedOnly && !chalet.ownerVerified) {
    return false;
  }
  if (
    filters.amenities.length > 0 &&
    !filters.amenities.every((a) => matchesAmenityRequirement(chalet, a))
  ) {
    return false;
  }
  if (query) {
    const haystack =
      `${chalet.title} ${chalet.governorate} ${chalet.city} ${chalet.areaOrVillage} ${chalet.propertyType} ${chalet.description} ${chalet.ownerName}`.toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  return true;
}

export interface HeroFilterFacetCounts {
  rentalSegments: Record<'all' | 'vacation' | 'monthly', number>;
  allGovernorates: number;
  governorates: Record<string, number>;
  allCities: number;
  cities: Record<string, number>;
  allAreas: number;
  areas: Record<string, number>;
  quickDestinations: Record<string, number>;
  propertyTypes: Record<string, number>;
  advertiserRoles: Record<string, number>;
  guestPolicies: Record<GuestPolicyFilter, number>;
  proximities: Record<ProximityFilter, number>;
  verifiedOnly: number;
  instantAvailability: number;
  amenities: Record<AmenityId, number>;
  minBedrooms: Record<'any' | '1' | '2' | '3' | '4', number>;
  minBathrooms: Record<'any' | '1' | '2' | '3', number>;
  minGuests: Record<'any' | '2' | '4' | '6' | '8', number>;
  minRating: Record<'any' | '4' | '4.5', number>;
}

export function computeHeroFilterFacetCounts(
  allChalets: Chalet[],
  filters: FilterState,
  favorites: string[],
  options: {
    governorates: readonly string[];
    cities: readonly string[];
    areas: readonly string[];
    quickDestinations: readonly { id: string; governorate: string; city: string }[];
    propertyTypes: readonly string[];
    advertiserRoles: readonly string[];
    amenityIds: readonly AmenityId[];
  }
): HeroFilterFacetCounts {
  const activePool = allChalets.filter((c) => c.availabilityStatus === 'active');
  const normalizedQuery = filters.searchQuery.trim().toLowerCase();
  const hasValidDateRange =
    Boolean(filters.checkInDate && filters.checkOutDate) &&
    calculateNightsBetween(filters.checkInDate, filters.checkOutDate) > 0;
  const shared = { normalizedQuery, hasValidDateRange };

  const rentalSegments: Record<'all' | 'vacation' | 'monthly', number> = {
    all: 0,
    vacation: 0,
    monthly: 0,
  };
  const governorates: Record<string, number> = Object.fromEntries(
    options.governorates.map((g) => [g, 0])
  );
  let allGovernorates = 0;

  const cities: Record<string, number> = Object.fromEntries(options.cities.map((c) => [c, 0]));
  let allCities = 0;

  const areas: Record<string, number> = Object.fromEntries(options.areas.map((a) => [a, 0]));
  let allAreas = 0;

  const quickDestinations: Record<string, number> = Object.fromEntries(
    options.quickDestinations.map((d) => [d.id, 0])
  );
  const propertyTypes: Record<string, number> = Object.fromEntries(
    options.propertyTypes.map((p) => [p, 0])
  );
  const advertiserRoles: Record<string, number> = Object.fromEntries(
    options.advertiserRoles.map((r) => [r, 0])
  );
  const guestPolicies: Record<GuestPolicyFilter, number> = {
    all: 0,
    family: 0,
    youth: 0,
    mixed: 0,
  };
  const proximities: Record<ProximityFilter, number> = {
    all: 0,
    beachfront: 0,
    'sea-view': 0,
    'compound-pool': 0,
  };
  let verifiedOnly = 0;
  let instantAvailability = 0;
  const amenities = Object.fromEntries(
    options.amenityIds.map((id) => [id, 0])
  ) as Record<AmenityId, number>;

  const minBedrooms: Record<'any' | '1' | '2' | '3' | '4', number> = {
    any: 0,
    '1': 0,
    '2': 0,
    '3': 0,
    '4': 0,
  };
  const minBathrooms: Record<'any' | '1' | '2' | '3', number> = {
    any: 0,
    '1': 0,
    '2': 0,
    '3': 0,
  };
  const minGuests: Record<'any' | '2' | '4' | '6' | '8', number> = {
    any: 0,
    '2': 0,
    '4': 0,
    '6': 0,
    '8': 0,
  };
  const minRating: Record<'any' | '4' | '4.5', number> = {
    any: 0,
    '4': 0,
    '4.5': 0,
  };

  for (const chalet of activePool) {
    if (matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { rentalSegment: true } })) {
      rentalSegments.all += 1;
      if (chalet.propertyType === 'شقة فاضية') {
        rentalSegments.monthly += 1;
      } else {
        rentalSegments.vacation += 1;
      }
    }

    if (
      matchesChaletFilters(chalet, filters, favorites, {
        ...shared,
        ignore: { governorate: true, city: true, areaOrVillage: true },
      })
    ) {
      allGovernorates += 1;
      if (chalet.governorate in governorates) {
        governorates[chalet.governorate] += 1;
      }
    }

    if (
      matchesChaletFilters(chalet, filters, favorites, {
        ...shared,
        ignore: { city: true, areaOrVillage: true },
      })
    ) {
      allCities += 1;
      if (chalet.city in cities) {
        cities[chalet.city] += 1;
      }
    }

    if (
      matchesChaletFilters(chalet, filters, favorites, {
        ...shared,
        ignore: { areaOrVillage: true },
      })
    ) {
      allAreas += 1;
      if (chalet.areaOrVillage in areas) {
        areas[chalet.areaOrVillage] += 1;
      }
    }

    if (
      chalet.propertyType !== 'شقة فاضية' &&
      matchesChaletFilters(chalet, filters, favorites, {
        ...shared,
        ignore: { rentalSegment: true, governorate: true, city: true, areaOrVillage: true },
      })
    ) {
      for (const dest of options.quickDestinations) {
        if (
          chalet.governorate === dest.governorate &&
          (dest.city === 'الكل' || chalet.city === dest.city)
        ) {
          quickDestinations[dest.id] += 1;
        }
      }
    }

    if (matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { propertyType: true } })) {
      if ('الكل' in propertyTypes) {
        propertyTypes['الكل'] += 1;
      }
      if (chalet.propertyType in propertyTypes) {
        propertyTypes[chalet.propertyType] += 1;
      }
    }

    if (matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { advertiserRole: true } })) {
      if ('الكل' in advertiserRoles) {
        advertiserRoles['الكل'] += 1;
      }
      if (chalet.advertiserRole in advertiserRoles) {
        advertiserRoles[chalet.advertiserRole] += 1;
      }
    }

    if (matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { guestPolicy: true } })) {
      guestPolicies.all += 1;
      if (matchesGuestPolicy(chalet, 'family')) guestPolicies.family += 1;
      if (matchesGuestPolicy(chalet, 'youth')) guestPolicies.youth += 1;
      if (matchesGuestPolicy(chalet, 'mixed')) guestPolicies.mixed += 1;
    }

    if (matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { proximity: true } })) {
      proximities.all += 1;
      if (matchesProximity(chalet, 'beachfront')) proximities.beachfront += 1;
      if (matchesProximity(chalet, 'sea-view')) proximities['sea-view'] += 1;
      if (matchesProximity(chalet, 'compound-pool')) proximities['compound-pool'] += 1;
    }

    if (
      chalet.ownerVerified &&
      matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { verifiedOnly: true } })
    ) {
      verifiedOnly += 1;
    }

    if (
      hasInstantAvailability(chalet) &&
      matchesChaletFilters(chalet, filters, favorites, {
        ...shared,
        ignore: { instantAvailability: true },
      })
    ) {
      instantAvailability += 1;
    }

    if (matchesChaletFilters(chalet, filters, favorites, shared)) {
      for (const amenityId of options.amenityIds) {
        if (matchesAmenityRequirement(chalet, amenityId)) {
          amenities[amenityId] += 1;
        }
      }
    }

    if (matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { minBedrooms: true } })) {
      minBedrooms.any += 1;
      if (chalet.bedrooms >= 1) minBedrooms['1'] += 1;
      if (chalet.bedrooms >= 2) minBedrooms['2'] += 1;
      if (chalet.bedrooms >= 3) minBedrooms['3'] += 1;
      if (chalet.bedrooms >= 4) minBedrooms['4'] += 1;
    }

    if (matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { minBathrooms: true } })) {
      minBathrooms.any += 1;
      if (chalet.bathrooms >= 1) minBathrooms['1'] += 1;
      if (chalet.bathrooms >= 2) minBathrooms['2'] += 1;
      if (chalet.bathrooms >= 3) minBathrooms['3'] += 1;
    }

    if (matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { minGuests: true } })) {
      minGuests.any += 1;
      if (chalet.maxGuests >= 2) minGuests['2'] += 1;
      if (chalet.maxGuests >= 4) minGuests['4'] += 1;
      if (chalet.maxGuests >= 6) minGuests['6'] += 1;
      if (chalet.maxGuests >= 8) minGuests['8'] += 1;
    }

    if (matchesChaletFilters(chalet, filters, favorites, { ...shared, ignore: { minRating: true } })) {
      minRating.any += 1;
      if ((chalet.ratingAvg ?? 0) >= 4) minRating['4'] += 1;
      if ((chalet.ratingAvg ?? 0) >= 4.5) minRating['4.5'] += 1;
    }
  }

  return {
    rentalSegments,
    allGovernorates,
    governorates,
    allCities,
    cities,
    allAreas,
    areas,
    quickDestinations,
    propertyTypes,
    advertiserRoles,
    guestPolicies,
    proximities,
    verifiedOnly,
    instantAvailability,
    amenities,
    minBedrooms,
    minBathrooms,
    minGuests,
    minRating,
  };
}

export function filterAndSortChalets(
  allChalets: Chalet[],
  filters: FilterState,
  favorites: string[]
): Chalet[] {
  const normalizedQuery = filters.searchQuery.trim().toLowerCase();
  const hasValidDateRange =
    Boolean(filters.checkInDate && filters.checkOutDate) &&
    calculateNightsBetween(filters.checkInDate, filters.checkOutDate) > 0;

  const list = allChalets.filter((chalet) =>
    matchesChaletFilters(chalet, filters, favorites, { normalizedQuery, hasValidDateRange })
  );

  return [...list].sort((a, b) => {
    switch (filters.sortBy) {
      case 'newest': {
        const tsA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tsB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (tsB !== tsA) return tsB - tsA;
        return Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
      }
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

export function sanitizePriceBounds(
  minPrice: number | null,
  maxPrice: number | null
): { minPrice: number | null; maxPrice: number | null; swapped: boolean } {
  const cleanMin =
    minPrice !== null && Number.isFinite(minPrice) && minPrice > 0 ? Math.round(minPrice) : null;
  const cleanMax =
    maxPrice !== null && Number.isFinite(maxPrice) && maxPrice > 0 ? Math.round(maxPrice) : null;
  if (cleanMin !== null && cleanMax !== null && cleanMin > cleanMax) {
    return { minPrice: cleanMax, maxPrice: cleanMin, swapped: true };
  }
  return { minPrice: cleanMin, maxPrice: cleanMax, swapped: false };
}

export function hasActiveSearchFilters(filters: FilterState): boolean {
  return (
    filters.rentalSegment !== 'all' ||
    filters.searchQuery.trim() !== '' ||
    filters.governorate !== 'الكل' ||
    filters.city !== 'الكل' ||
    filters.areaOrVillage !== 'الكل' ||
    filters.propertyType !== 'الكل' ||
    filters.advertiserRole !== 'الكل' ||
    filters.guestPolicy !== 'all' ||
    filters.proximity !== 'all' ||
    filters.minPrice !== null ||
    filters.maxPrice !== null ||
    filters.minBedrooms !== null ||
    filters.minBathrooms !== null ||
    filters.minGuests !== null ||
    filters.minRating !== null ||
    filters.amenities.length > 0 ||
    filters.verifiedOnly ||
    filters.instantAvailability ||
    filters.checkInDate !== '' ||
    filters.checkOutDate !== '' ||
    filters.favoritesOnly ||
    filters.sortBy !== 'featured'
  );
}

const VALID_SEGMENTS = new Set<RentalSegment>(['all', 'vacation', 'monthly']);
const VALID_GUEST_POLICIES = new Set<GuestPolicyFilter>(['all', 'family', 'youth', 'mixed']);
const VALID_PROXIMITIES = new Set<ProximityFilter>([
  'all',
  'beachfront',
  'sea-view',
  'compound-pool',
]);
const VALID_SORTS = new Set<SortOption>([
  'featured',
  'newest',
  'price-asc',
  'price-desc',
  'rating-desc',
]);

function parsePositiveNum(raw: string | null): number | null {
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function parseFiltersFromSearch(search: string): FilterState {
  try {
    const params = new URLSearchParams(search);
    const segment = params.get('segment') as RentalSegment | null;
    const guestPolicy = params.get('guestPolicy') as GuestPolicyFilter | null;
    const proximity = params.get('view') as ProximityFilter | null;
    const sortBy = params.get('sort') as SortOption | null;
    const rawMin = parsePositiveNum(params.get('minPrice'));
    const rawMax = parsePositiveNum(params.get('maxPrice'));
    const priceBounds = sanitizePriceBounds(rawMin, rawMax);
    const amenitiesRaw = params.get('amenities');

    return {
      ...DEFAULT_FILTERS,
      rentalSegment: segment && VALID_SEGMENTS.has(segment) ? segment : 'all',
      searchQuery: params.get('q') ?? '',
      governorate: params.get('gov') || 'الكل',
      city: params.get('city') || 'الكل',
      areaOrVillage: params.get('area') || 'الكل',
      propertyType: (params.get('type') as PropertyType | 'الكل' | null) || 'الكل',
      advertiserRole:
        (params.get('role') as AdvertiserRoleLabel | 'الكل' | null) || 'الكل',
      guestPolicy:
        guestPolicy && VALID_GUEST_POLICIES.has(guestPolicy) ? guestPolicy : 'all',
      proximity: proximity && VALID_PROXIMITIES.has(proximity) ? proximity : 'all',
      minPrice: priceBounds.minPrice,
      maxPrice: priceBounds.maxPrice,
      minBedrooms: parsePositiveNum(params.get('beds')),
      minBathrooms: parsePositiveNum(params.get('baths')),
      minGuests: parsePositiveNum(params.get('guests')),
      minRating: parsePositiveNum(params.get('rating')),
      amenities: amenitiesRaw
        ? (amenitiesRaw.split(',').filter(Boolean) as AmenityId[])
        : [],
      verifiedOnly: params.get('verified') === '1',
      instantAvailability: params.get('instant') === '1',
      checkInDate: params.get('checkIn') ?? '',
      checkOutDate: params.get('checkOut') ?? '',
      sortBy: sortBy && VALID_SORTS.has(sortBy) ? sortBy : 'featured',
      favoritesOnly: params.get('fav') === '1',
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}

export function buildFilterSearchQuery(filters: FilterState): string {
  const params = new URLSearchParams();
  if (filters.rentalSegment !== 'all') params.set('segment', filters.rentalSegment);
  if (filters.searchQuery.trim()) params.set('q', filters.searchQuery.trim());
  if (filters.governorate !== 'الكل') params.set('gov', filters.governorate);
  if (filters.city !== 'الكل') params.set('city', filters.city);
  if (filters.areaOrVillage !== 'الكل') params.set('area', filters.areaOrVillage);
  if (filters.propertyType !== 'الكل') params.set('type', filters.propertyType);
  if (filters.advertiserRole !== 'الكل') params.set('role', filters.advertiserRole);
  if (filters.guestPolicy !== 'all') params.set('guestPolicy', filters.guestPolicy);
  if (filters.proximity !== 'all') params.set('view', filters.proximity);
  if (filters.minPrice !== null) params.set('minPrice', String(filters.minPrice));
  if (filters.maxPrice !== null) params.set('maxPrice', String(filters.maxPrice));
  if (filters.minBedrooms !== null) params.set('beds', String(filters.minBedrooms));
  if (filters.minBathrooms !== null) params.set('baths', String(filters.minBathrooms));
  if (filters.minGuests !== null) params.set('guests', String(filters.minGuests));
  if (filters.minRating !== null) params.set('rating', String(filters.minRating));
  if (filters.amenities.length > 0) params.set('amenities', filters.amenities.join(','));
  if (filters.verifiedOnly) params.set('verified', '1');
  if (filters.instantAvailability) params.set('instant', '1');
  if (filters.checkInDate) params.set('checkIn', filters.checkInDate);
  if (filters.checkOutDate) params.set('checkOut', filters.checkOutDate);
  if (filters.sortBy !== 'featured') params.set('sort', filters.sortBy);
  if (filters.favoritesOnly) params.set('fav', '1');
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}
