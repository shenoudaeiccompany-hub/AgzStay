import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BadgeCheck,
  BedDouble,
  Briefcase,
  Building2,
  Compass,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Megaphone,
  Navigation,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Umbrella,
  Users,
  Waves,
  Zap,
} from 'lucide-react';
import { ArabicDateRangeField } from '@/components/ArabicCalendarPicker';
import { ADVERTISER_ROLES, AMENITIES, PROPERTY_TYPES, formatEGP } from '@/data/chalets';
import {
  ALL_GOVERNORATE_NAMES,
  getAreasForCity,
  getCitiesForGovernorate,
} from '@/data/egyptLocations';
import {
  ESSENTIAL_FILTER_AMENITIES,
  GUEST_POLICY_OPTIONS,
  INFRASTRUCTURE_AMENITIES,
  PROXIMITY_OPTIONS,
  computeHeroFilterFacetCounts,
  formatArabicUnitCount,
} from '@/utils/chaletFilters';
import type {
  AdvertiserRoleLabel,
  AmenityId,
  Chalet,
  FilterState,
  GuestPolicyFilter,
  PropertyType,
  ProximityFilter,
  RentalSegment,
  SortOption,
  ViewMode,
} from '@/types/chalet';

interface HeroSearchProps {
  allChalets?: Chalet[];
  favorites?: string[];
  filters: FilterState;
  viewMode: ViewMode;
  totalResults: number;
  totalAvailable: number;
  onSearchChange: (val: string) => void;
  onRentalSegmentChange: (segment: RentalSegment) => void;
  onGovernorateChange: (gov: string) => void;
  onCityChange: (city: string) => void;
  onAreaChange: (area: string) => void;
  onQuickDestinationSelect?: (gov: string, city: string) => void;
  onPropertyTypeChange: (type: PropertyType | 'الكل') => void;
  onAdvertiserRoleChange: (role: AdvertiserRoleLabel | 'الكل') => void;
  onGuestPolicyChange: (policy: GuestPolicyFilter) => void;
  onProximityChange: (proximity: ProximityFilter) => void;
  onMaxPriceChange: (maxPrice: number | null) => void;
  onMinBedroomsChange: (minBedrooms: number | null) => void;
  onMinGuestsChange: (minGuests: number | null) => void;
  onToggleAmenity: (amenity: AmenityId) => void;
  onVerifiedOnlyChange: (verifiedOnly: boolean) => void;
  onInstantAvailabilityChange: (instantOnly: boolean) => void;
  onDateRangeChange: (checkIn: string, checkOut: string) => void;
  onSortChange: (sort: SortOption) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onReset: () => void;
  onOpenRentalRequest?: () => void;
}

const MAX_BUDGET_SLIDER = 30000;

const QUICK_DESTINATIONS: {
  id: string;
  label: string;
  subtitle: string;
  governorate: string;
  city: string;
}[] = [
  {
    id: 'sahel',
    label: 'الساحل الشمالي',
    subtitle: 'العلمين • سيدي عبد الرحمن',
    governorate: 'مطروح',
    city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
  },
  {
    id: 'sokhna',
    label: 'العين السخنة',
    subtitle: 'شاليهات وفيلات بحر',
    governorate: 'السويس',
    city: 'العين السخنة',
  },
  {
    id: 'gouna',
    label: 'الجونة',
    subtitle: 'لاجون ومارينا البحر الأحمر',
    governorate: 'البحر الأحمر',
    city: 'الجونة',
  },
  {
    id: 'matrouh',
    label: 'مرسى مطروح',
    subtitle: 'عجيبة • شاطئ الغرام',
    governorate: 'مطروح',
    city: 'مرسى مطروح',
  },
  {
    id: 'alex',
    label: 'الإسكندرية',
    subtitle: 'سان ستيفانو • المعمورة',
    governorate: 'الإسكندرية',
    city: 'الكل',
  },
];

export function HeroSearch({
  allChalets = [],
  favorites = [],
  filters,
  viewMode,
  totalResults,
  totalAvailable,
  onSearchChange,
  onRentalSegmentChange,
  onGovernorateChange,
  onCityChange,
  onAreaChange,
  onQuickDestinationSelect,
  onPropertyTypeChange,
  onAdvertiserRoleChange,
  onGuestPolicyChange,
  onProximityChange,
  onMaxPriceChange,
  onMinBedroomsChange,
  onMinGuestsChange,
  onToggleAmenity,
  onVerifiedOnlyChange,
  onInstantAvailabilityChange,
  onDateRangeChange,
  onSortChange,
  onViewModeChange,
  onReset,
  onOpenRentalRequest,
}: HeroSearchProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const cities = getCitiesForGovernorate(filters.governorate);
  const areas = getAreasForCity(filters.governorate, filters.city);

  const segmentPropertyTypes =
    filters.rentalSegment === 'vacation'
      ? PROPERTY_TYPES.filter((t) => t !== 'شقة فاضية')
      : filters.rentalSegment === 'monthly'
      ? (['الكل', 'شقة فاضية'] as const)
      : PROPERTY_TYPES;

  const facetCounts = useMemo(
    () =>
      computeHeroFilterFacetCounts(allChalets, filters, favorites, {
        governorates: ALL_GOVERNORATE_NAMES,
        cities: cities.map((c) => c.name),
        areas,
        quickDestinations: QUICK_DESTINATIONS,
        propertyTypes: PROPERTY_TYPES,
        advertiserRoles: ADVERTISER_ROLES,
        amenityIds: AMENITIES.map((a) => a.id),
      }),
    [allChalets, areas, cities, favorites, filters]
  );

  const advancedFiltersCount =
    (filters.minBedrooms !== null ? 1 : 0) +
    (filters.minGuests !== null ? 1 : 0) +
    (filters.verifiedOnly ? 1 : 0) +
    (filters.instantAvailability ? 1 : 0) +
    (filters.guestPolicy !== 'all' ? 1 : 0) +
    (filters.proximity !== 'all' ? 1 : 0) +
    filters.amenities.length;

  const hasAnyFilter =
    filters.rentalSegment !== 'all' ||
    filters.searchQuery.trim() !== '' ||
    filters.governorate !== 'الكل' ||
    filters.city !== 'الكل' ||
    filters.areaOrVillage !== 'الكل' ||
    filters.propertyType !== 'الكل' ||
    filters.advertiserRole !== 'الكل' ||
    filters.guestPolicy !== 'all' ||
    filters.proximity !== 'all' ||
    filters.maxPrice !== null ||
    filters.instantAvailability ||
    advancedFiltersCount > 0 ||
    filters.checkInDate !== '' ||
    filters.checkOutDate !== '' ||
    filters.favoritesOnly;

  const sliderVal =
    filters.maxPrice !== null
      ? Math.min(MAX_BUDGET_SLIDER, Math.max(500, filters.maxPrice))
      : MAX_BUDGET_SLIDER;

  return (
    <section className="border-b border-stone-200/70 bg-[#FAF9F6] py-10 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Serene Minimalist Hero Heading */}
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-stone-200/70 bg-white px-4 py-1.5 text-xs font-semibold text-[#1E3A5F] shadow-xs">
            ٢٧ محافظة مصرية • إيجار يومي وأسبوعي وشهري • تواصل مباشر عبر واتساب
          </span>
          <h1 className="mt-5 text-2xl font-bold leading-snug text-[#1E3A5F] sm:text-4xl">
            AgzStay - إجازة ستاي | شاليهات، شقق مفروشة، وشقق فاضية للإيجار في مصر
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#6B7280] sm:text-base">
            منصة هادئة وشفافة لحجز الشاليهات والشقق المفروشة والشقق الفاضية والفيلات في كل محافظات مصر مباشرة مع المُلاك والمكاتب العقارية بدون عمولات خفية.
          </p>
        </div>

        {/* Above-the-Fold Quick Destinations + Anti-Fake-Ads Trust Strip */}
        <div className="mx-auto mt-7 max-w-6xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E3A5F]">
              <Compass className="h-4 w-4 text-[#C5A880]" />
              <span>وجهات سريعة: اختر وجهتك بضغطة واحدة</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>بلا إعلانات وهمية: فحص مستندات المُلاك ومطابقة الأسعار الفعلية</span>
              </span>
              {onOpenRentalRequest && (
                <button
                  type="button"
                  data-testid="open-rental-request-btn"
                  onClick={onOpenRentalRequest}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#C5A880] bg-[#1E3A5F] px-3.5 py-1 text-[11px] font-bold text-white shadow-xs transition hover:bg-[#172E4D]"
                >
                  <Megaphone className="h-3.5 w-3.5 text-[#C5A880]" />
                  <span>اطلب وحدتك ونحن نرشحها لك</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {QUICK_DESTINATIONS.map((dest) => {
              const isSelected =
                filters.governorate === dest.governorate &&
                (dest.city === 'الكل' || filters.city === dest.city);
              return (
                <button
                  key={dest.id}
                  type="button"
                  onClick={() => {
                    if (onQuickDestinationSelect) {
                      onQuickDestinationSelect(dest.governorate, dest.city);
                    } else {
                      onGovernorateChange(dest.governorate);
                      onCityChange(dest.city);
                    }
                  }}
                  aria-pressed={isSelected}
                  className={`flex flex-col items-start rounded-2xl border p-3.5 text-right transition ${
                    isSelected
                      ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white shadow-sm'
                      : 'border-stone-200/80 bg-white text-[#1F2937] shadow-2xs hover:border-[#C5A880] hover:bg-[#FAF6F0]/60'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span className="text-xs font-extrabold sm:text-sm">{dest.label}</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isSelected
                          ? 'bg-white/15 text-[#FAF9F6]'
                          : 'bg-[#FAF6F0] text-[#1E3A5F]'
                      }`}
                    >
                      {formatArabicUnitCount(facetCounts.quickDestinations[dest.id] ?? 0)}
                    </span>
                  </div>
                  <span
                    className={`mt-1 line-clamp-1 text-[10px] font-medium ${
                      isSelected ? 'text-stone-200' : 'text-[#6B7280]'
                    }`}
                  >
                    {dest.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Unified White Search & Filter Card */}
        <div className="mx-auto mt-6 max-w-6xl rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6">
          {/* Segmented Mode Tabs: All / Vacation Daily / Monthly Residential */}
          <div
            role="tablist"
            aria-label="تصنيف نوع الإيجار"
            className="mb-5 flex flex-wrap items-center gap-2 border-b border-stone-100 pb-4"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filters.rentalSegment === 'all'}
              onClick={() => onRentalSegmentChange('all')}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
                filters.rentalSegment === 'all'
                  ? 'bg-[#1E3A5F] text-white shadow-xs'
                  : 'border border-stone-200/70 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880]'
              }`}
            >
              <LayoutGrid className="h-4 w-4 text-[#C5A880]" />
              <span>كل الوحدات</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  filters.rentalSegment === 'all'
                    ? 'bg-white/15 text-white'
                    : 'bg-white text-[#1E3A5F]'
                }`}
              >
                {facetCounts.rentalSegments.all.toLocaleString('ar-EG')}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filters.rentalSegment === 'vacation'}
              onClick={() => onRentalSegmentChange('vacation')}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
                filters.rentalSegment === 'vacation'
                  ? 'bg-[#1E3A5F] text-white shadow-xs'
                  : 'border border-stone-200/70 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880]'
              }`}
            >
              <Umbrella className="h-4 w-4 text-[#C5A880]" />
              <span>مصايف وإيجار يومي</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  filters.rentalSegment === 'vacation'
                    ? 'bg-white/15 text-white'
                    : 'bg-white text-[#1E3A5F]'
                }`}
              >
                {facetCounts.rentalSegments.vacation.toLocaleString('ar-EG')}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filters.rentalSegment === 'monthly'}
              onClick={() => onRentalSegmentChange('monthly')}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
                filters.rentalSegment === 'monthly'
                  ? 'bg-[#1E3A5F] text-white shadow-xs'
                  : 'border border-stone-200/70 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880]'
              }`}
            >
              <Building2 className="h-4 w-4 text-[#C5A880]" />
              <span>إيجار شهري وسكني</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  filters.rentalSegment === 'monthly'
                    ? 'bg-white/15 text-white'
                    : 'bg-white text-[#1E3A5F]'
                }`}
              >
                {facetCounts.rentalSegments.monthly.toLocaleString('ar-EG')}
              </span>
            </button>
          </div>

          {/* Row 1: 3 Cascading Locations + Keyword Search */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {/* Level 1: Governorate */}
            <div>
              <label
                htmlFor="hero-gov"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                المحافظة
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                <select
                  id="hero-gov"
                  value={filters.governorate}
                  onChange={(e) => onGovernorateChange(e.target.value)}
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] pl-3 pr-9 text-xs font-semibold text-[#1F2937] transition focus:border-[#1E3A5F] focus:bg-white focus:outline-none sm:text-sm"
                >
                  <option value="الكل">
                    كل المحافظات - {formatArabicUnitCount(facetCounts.allGovernorates)}
                  </option>
                  {ALL_GOVERNORATE_NAMES.map((gov) => (
                    <option key={gov} value={gov}>
                      {gov} - {formatArabicUnitCount(facetCounts.governorates[gov] ?? 0)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Level 2: City */}
            <div>
              <label
                htmlFor="hero-city"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                المدينة / المركز
              </label>
              <div className="relative">
                <Navigation className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                <select
                  id="hero-city"
                  value={filters.city}
                  disabled={cities.length === 0}
                  onChange={(e) => onCityChange(e.target.value)}
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] pl-3 pr-9 text-xs font-semibold text-[#1F2937] transition focus:border-[#1E3A5F] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                >
                  <option value="الكل">
                    كل المدن - {formatArabicUnitCount(facetCounts.allCities)}
                  </option>
                  {cities.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} - {formatArabicUnitCount(facetCounts.cities[c.name] ?? 0)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Level 3: Area / Village / Resort */}
            <div>
              <label
                htmlFor="hero-area"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                القرية / المنطقة
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                <select
                  id="hero-area"
                  value={filters.areaOrVillage}
                  disabled={areas.length === 0}
                  onChange={(e) => onAreaChange(e.target.value)}
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] pl-3 pr-9 text-xs font-semibold text-[#1F2937] transition focus:border-[#1E3A5F] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                >
                  <option value="الكل">
                    كل القرى والمناطق - {formatArabicUnitCount(facetCounts.allAreas)}
                  </option>
                  {areas.map((a) => (
                    <option key={a} value={a}>
                      {a} - {formatArabicUnitCount(facetCounts.areas[a] ?? 0)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Keyword search */}
            <div>
              <label
                htmlFor="hero-search"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                كلمة بحث
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                <input
                  id="hero-search"
                  type="text"
                  value={filters.searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="مثال: مراسي، السخنة، التجمع..."
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] pl-3 pr-9 text-xs text-[#1F2937] placeholder:text-[#6B7280]/70 transition focus:border-[#1E3A5F] focus:bg-white focus:outline-none sm:text-sm"
                />
              </div>
            </div>
          </div>

          {/* Row 2: Property Type + Advertiser Role + Max Price + Dates */}
          <div className="mt-4 grid grid-cols-1 gap-3.5 border-t border-stone-100 pt-4 sm:grid-cols-2 lg:grid-cols-5">
            {/* Property Type */}
            <div>
              <label
                htmlFor="filter-property-type"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                نوع الوحدة
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                <select
                  id="filter-property-type"
                  value={filters.propertyType}
                  onChange={(e) => onPropertyTypeChange(e.target.value as PropertyType | 'الكل')}
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] pl-3 pr-9 text-xs font-semibold text-[#1F2937] transition focus:border-[#1E3A5F] focus:bg-white focus:outline-none sm:text-sm"
                >
                  {segmentPropertyTypes.map((type) => (
                    <option key={type} value={type}>
                      {type === 'الكل' ? 'كل أنواع الوحدات' : type} -{' '}
                      {formatArabicUnitCount(facetCounts.propertyTypes[type] ?? 0)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Advertiser Role */}
            <div>
              <label
                htmlFor="filter-advertiser-role"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                صفة المعلن
              </label>
              <div className="relative">
                <Briefcase className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                <select
                  id="filter-advertiser-role"
                  value={filters.advertiserRole}
                  onChange={(e) =>
                    onAdvertiserRoleChange(e.target.value as AdvertiserRoleLabel | 'الكل')
                  }
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] pl-3 pr-9 text-xs font-semibold text-[#1F2937] transition focus:border-[#1E3A5F] focus:bg-white focus:outline-none sm:text-sm"
                >
                  {ADVERTISER_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role === 'الكل' ? 'كل المعلنين' : role} -{' '}
                      {formatArabicUnitCount(facetCounts.advertiserRoles[role] ?? 0)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Max Price Slider */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="filter-max-price" className="font-semibold text-[#6B7280]">
                  {filters.rentalSegment === 'monthly'
                    ? 'الحد الأقصى للإيجار الشهري'
                    : filters.rentalSegment === 'vacation'
                    ? 'الحد الأقصى لسعر الليلة'
                    : 'الحد الأقصى للسعر'}
                </label>
                <span className="font-bold text-[#1E3A5F]">
                  {filters.maxPrice === null ? 'الكل' : formatEGP(sliderVal)}
                </span>
              </div>
              <div className="flex h-11 items-center rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3">
                <input
                  id="filter-max-price"
                  type="range"
                  min={500}
                  max={MAX_BUDGET_SLIDER}
                  step={500}
                  value={sliderVal}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onMaxPriceChange(val >= MAX_BUDGET_SLIDER ? null : val);
                  }}
                  className="w-full accent-[#1E3A5F]"
                />
              </div>
            </div>

            {/* Visual Calendar Range Picker: Check-in & Check-out */}
            <div className="sm:col-span-2 lg:col-span-2">
              {filters.rentalSegment === 'monthly' ? (
                <div className="flex h-full min-h-[68px] items-center gap-2.5 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-4 py-2.5 text-xs text-[#4B5563]">
                  <Building2 className="h-4 w-4 shrink-0 text-[#C5A880]" />
                  <span>
                    وضع الإيجار الشهري والسكني: تُعرض الشقق المتاحة بعقود شهرية أو سنوية — اختر المحافظة والميزانية وحدد موعد المعاينة من صفحة الوحدة.
                  </span>
                </div>
              ) : (
                <ArabicDateRangeField
                  checkInDate={filters.checkInDate}
                  checkOutDate={filters.checkOutDate}
                  onChange={onDateRangeChange}
                />
              )}
            </div>
          </div>

          {/* Specialized Egyptian Market Quick Filters Strip */}
          <div className="mt-4 space-y-3 border-t border-stone-100 pt-4">
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-12">
              {/* Guest Policy Filter */}
              <div className="lg:col-span-5">
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]">
                  <Users className="h-3.5 w-3.5 text-[#C5A880]" />
                  <span>نوع النزلاء</span>
                </span>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label="نوع النزلاء">
                  {GUEST_POLICY_OPTIONS.map((opt) => {
                    const active = filters.guestPolicy === opt.id;
                    const count = facetCounts.guestPolicies[opt.id] ?? 0;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onGuestPolicyChange(opt.id)}
                        aria-pressed={active}
                        className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition sm:text-xs ${
                          active
                            ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white shadow-xs'
                            : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            active ? 'bg-white/15 text-white' : 'bg-white text-[#1E3A5F]'
                          }`}
                        >
                          {count.toLocaleString('ar-EG')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Unit Location & Proximity */}
              <div className="lg:col-span-4">
                <label
                  htmlFor="filter-proximity"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]"
                >
                  <Waves className="h-3.5 w-3.5 text-[#C5A880]" />
                  <span>موقع وقرب الوحدة</span>
                </label>
                <select
                  id="filter-proximity"
                  value={filters.proximity}
                  onChange={(e) => onProximityChange(e.target.value as ProximityFilter)}
                  className="h-10 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs font-semibold text-[#1F2937] transition focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                >
                  {PROXIMITY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} - {formatArabicUnitCount(facetCounts.proximities[opt.id] ?? 0)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Verified Hosts & Instant Availability Quick Toggles */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-3">
                <button
                  type="button"
                  onClick={() => onVerifiedOnlyChange(!filters.verifiedOnly)}
                  aria-pressed={filters.verifiedOnly}
                  className={`flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition ${
                    filters.verifiedOnly
                      ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                      : 'border-stone-200/80 bg-[#FAF9F6] text-[#1E3A5F] hover:border-emerald-500'
                  }`}
                >
                  <BadgeCheck className="h-4 w-4 shrink-0" />
                  <span>موثقة فقط</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      filters.verifiedOnly ? 'bg-white/20 text-white' : 'bg-white text-emerald-700'
                    }`}
                  >
                    {facetCounts.verifiedOnly.toLocaleString('ar-EG')}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="instant-availability-toggle"
                  onClick={() => onInstantAvailabilityChange(!filters.instantAvailability)}
                  aria-pressed={filters.instantAvailability}
                  title="البحث عن الوحدات المتاحة فوراً اليوم وغداً حسب تقويم blocked_dates دون انتظار حجز مسبق طويل"
                  className={`flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition ${
                    filters.instantAvailability
                      ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white shadow-xs'
                      : 'border-stone-200/80 bg-[#FAF9F6] text-[#1E3A5F] hover:border-[#C5A880]'
                  }`}
                >
                  <Zap
                    className={`h-3.5 w-3.5 shrink-0 ${
                      filters.instantAvailability ? 'text-[#C5A880]' : 'text-[#C5A880]'
                    }`}
                  />
                  <span>حجز فوري</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      filters.instantAvailability
                        ? 'bg-white/15 text-white'
                        : 'bg-white text-[#1E3A5F]'
                    }`}
                  >
                    {facetCounts.instantAvailability.toLocaleString('ar-EG')}
                  </span>
                </button>
              </div>
            </div>

            {/* Essential Amenities Quick Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#6B7280]">
                <Sparkles className="h-3.5 w-3.5 text-[#C5A880]" />
                تجهيزات أساسية:
              </span>
              {ESSENTIAL_FILTER_AMENITIES.map((item) => {
                const active = filters.amenities.includes(item.id);
                const count = facetCounts.amenities[item.id] ?? 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onToggleAmenity(item.id)}
                    aria-pressed={active}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1 text-[11px] font-semibold transition sm:text-xs ${
                      active
                        ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white shadow-xs'
                        : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        active ? 'bg-white/15 text-white' : 'bg-white text-[#1E3A5F]'
                      }`}
                    >
                      {count.toLocaleString('ar-EG')}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Infrastructure & Remote-Work Reliability Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#6B7280]">
                <Zap className="h-3.5 w-3.5 text-[#C5A880]" />
                موثوقية البنية التحتية والعمل:
              </span>
              {INFRASTRUCTURE_AMENITIES.map((item) => {
                const active = filters.amenities.includes(item.id);
                const count = facetCounts.amenities[item.id] ?? 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.description}
                    onClick={() => onToggleAmenity(item.id)}
                    aria-pressed={active}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1 text-[11px] font-semibold transition sm:text-xs ${
                      active
                        ? 'border-emerald-700 bg-emerald-700 text-white shadow-xs'
                        : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-emerald-500'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-emerald-700'
                      }`}
                    >
                      {count.toLocaleString('ar-EG')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 3: Quick Property Pills + Result Count + Sort + Reset + View Switch */}
          <div className="mt-4 flex flex-col gap-3 border-t border-stone-100 pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
              {segmentPropertyTypes.map((type) => {
                const active = filters.propertyType === type;
                const count = facetCounts.propertyTypes[type] ?? 0;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => onPropertyTypeChange(type)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-[#1E3A5F] text-white shadow-xs'
                        : 'border border-stone-200/70 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880]'
                    }`}
                  >
                    <span>{type}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        active ? 'bg-white/15 text-white' : 'bg-white text-[#1E3A5F]'
                      }`}
                    >
                      {count.toLocaleString('ar-EG')}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-end">
              <button
                type="button"
                onClick={() => setShowAdvanced((prev) => !prev)}
                aria-expanded={showAdvanced}
                className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition ${
                  showAdvanced || advancedFiltersCount > 0
                    ? 'border-[#1E3A5F] bg-[#1E3A5F]/5 text-[#1E3A5F]'
                    : 'border-stone-200/70 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#C5A880]" />
                <span>فلاتر متقدمة</span>
                {advancedFiltersCount > 0 && (
                  <span className="rounded-full bg-[#1E3A5F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {advancedFiltersCount}
                  </span>
                )}
              </button>

              <span className="inline-flex h-10 items-center rounded-xl bg-[#FAF9F6] px-3.5 text-xs font-semibold text-[#6B7280]">
                النتائج:{' '}
                <strong className="mx-1 text-[#1E3A5F]">
                  {totalResults.toLocaleString('ar-EG')}
                </strong>
                من {totalAvailable.toLocaleString('ar-EG')}
              </span>

              <div className="flex h-10 items-center gap-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3">
                <ArrowUpDown className="h-3.5 w-3.5 text-[#6B7280]" />
                <select
                  aria-label="ترتيب الوحدات"
                  value={filters.sortBy}
                  onChange={(e) => onSortChange(e.target.value as SortOption)}
                  className="bg-transparent text-xs font-semibold text-[#1F2937] focus:outline-none"
                >
                  <option value="featured">المميزة أولاً</option>
                  <option value="rating-desc">الأعلى تقييماً</option>
                  <option value="price-asc">الأقل سعراً</option>
                  <option value="price-desc">الأعلى سعراً</option>
                </select>
              </div>

              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={onReset}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#C5A880] bg-[#FAF9F6] px-3.5 text-xs font-semibold text-[#1E3A5F] transition hover:bg-[#C5A880]/15"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>إعادة ضبط</span>
                </button>
              )}

              <div
                className="inline-flex h-10 items-center rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-1"
                role="group"
                aria-label="طريقة العرض"
              >
                <button
                  type="button"
                  onClick={() => onViewModeChange('grid')}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-semibold transition ${
                    viewMode === 'grid'
                      ? 'bg-white text-[#1E3A5F] shadow-xs'
                      : 'text-[#6B7280] hover:text-[#1F2937]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>شبكة</span>
                </button>
                <button
                  type="button"
                  onClick={() => onViewModeChange('map')}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-semibold transition ${
                    viewMode === 'map'
                      ? 'bg-[#1E3A5F] text-white shadow-xs'
                      : 'text-[#6B7280] hover:text-[#1F2937]'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  <span>خريطة</span>
                </button>
              </div>
            </div>
          </div>

          {/* Expandable Advanced Filters Panel */}
          {showAdvanced && (
            <div className="mt-4 space-y-4 border-t border-stone-100 pt-4">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="filter-min-bedrooms"
                    className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
                  >
                    الحد الأدنى لغرف النوم
                  </label>
                  <div className="relative">
                    <BedDouble className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                    <select
                      id="filter-min-bedrooms"
                      value={filters.minBedrooms ?? ''}
                      onChange={(e) =>
                        onMinBedroomsChange(e.target.value ? Number(e.target.value) : null)
                      }
                      className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] pl-3 pr-9 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none sm:text-sm"
                    >
                      <option value="">
                        أي عدد غرف - {formatArabicUnitCount(facetCounts.minBedrooms.any)}
                      </option>
                      <option value="1">
                        ١ غرفة فأكثر - {formatArabicUnitCount(facetCounts.minBedrooms['1'])}
                      </option>
                      <option value="2">
                        ٢ غرف فأكثر - {formatArabicUnitCount(facetCounts.minBedrooms['2'])}
                      </option>
                      <option value="3">
                        ٣ غرف فأكثر - {formatArabicUnitCount(facetCounts.minBedrooms['3'])}
                      </option>
                      <option value="4">
                        ٤ غرف فأكثر - {formatArabicUnitCount(facetCounts.minBedrooms['4'])}
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="filter-min-guests"
                    className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
                  >
                    سعة الأفراد المطلوبة
                  </label>
                  <div className="relative">
                    <Users className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                    <select
                      id="filter-min-guests"
                      value={filters.minGuests ?? ''}
                      onChange={(e) =>
                        onMinGuestsChange(e.target.value ? Number(e.target.value) : null)
                      }
                      className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] pl-3 pr-9 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none sm:text-sm"
                    >
                      <option value="">
                        أي عدد أفراد - {formatArabicUnitCount(facetCounts.minGuests.any)}
                      </option>
                      <option value="2">
                        ٢ أفراد فأكثر - {formatArabicUnitCount(facetCounts.minGuests['2'])}
                      </option>
                      <option value="4">
                        ٤ أفراد فأكثر - {formatArabicUnitCount(facetCounts.minGuests['4'])}
                      </option>
                      <option value="6">
                        ٦ أفراد فأكثر - {formatArabicUnitCount(facetCounts.minGuests['6'])}
                      </option>
                      <option value="8">
                        ٨ أفراد فأكثر - {formatArabicUnitCount(facetCounts.minGuests['8'])}
                      </option>
                    </select>
                  </div>
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => onVerifiedOnlyChange(!filters.verifiedOnly)}
                    aria-pressed={filters.verifiedOnly}
                    className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 text-xs font-bold transition sm:text-sm ${
                      filters.verifiedOnly
                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                        : 'border-stone-200/80 bg-[#FAF9F6] text-[#1E3A5F] hover:border-emerald-500'
                    }`}
                  >
                    <BadgeCheck className="h-4 w-4" />
                    <span>الملاك الموثقون فقط</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        filters.verifiedOnly ? 'bg-white/20 text-white' : 'bg-white text-emerald-700'
                      }`}
                    >
                      {facetCounts.verifiedOnly.toLocaleString('ar-EG')}
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <span className="mb-2 block text-xs font-semibold text-[#6B7280]">
                  المرافق والمميزات المطلوبة
                </span>
                <div className="flex flex-wrap gap-2">
                  {AMENITIES.map((amenity) => {
                    const active = filters.amenities.includes(amenity.id);
                    const count = facetCounts.amenities[amenity.id] ?? 0;
                    return (
                      <button
                        key={amenity.id}
                        type="button"
                        onClick={() => onToggleAmenity(amenity.id)}
                        aria-pressed={active}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white shadow-xs'
                            : 'border-stone-200/70 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880]'
                        }`}
                      >
                        <span>{amenity.label}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            active ? 'bg-white/15 text-white' : 'bg-white text-[#1E3A5F]'
                          }`}
                        >
                          {count.toLocaleString('ar-EG')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
