import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BadgeCheck,
  Bath,
  BedDouble,
  Briefcase,
  Building2,
  ChevronDown,
  MapPin,
  Megaphone,
  Navigation,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Umbrella,
  Users,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { ArabicDateRangeField } from '@/components/ArabicCalendarPicker';
import { ADVERTISER_ROLES, AMENITIES, PROPERTY_TYPES } from '@/data/chalets';
import {
  ALL_GOVERNORATE_NAMES,
  getAreasForCity,
  getCitiesForGovernorate,
} from '@/data/egyptLocations';
import {
  DEFAULT_FILTERS,
  FACILITY_AMENITY_IDS,
  GUEST_POLICY_OPTIONS,
  PROXIMITY_OPTIONS,
  SPEC_STRUCTURAL_AMENITY_IDS,
  computeHeroFilterFacetCounts,
  filterAndSortChalets,
  hasActiveSearchFilters,
  sanitizePriceBounds,
} from '@/utils/chaletFilters';
import {
  formatNum,
  localizeAdvertiserRole,
  localizeAmenity,
  localizeCity,
  localizeGovernorate,
  localizeGuestPolicy,
  localizePropertyType,
  localizeProximity,
} from '@/utils/i18nHelpers';
import type {
  AdvertiserRoleLabel,
  AmenityId,
  Chalet,
  FilterState,
  GuestPolicyFilter,
  PropertyType,
  ProximityFilter,
  RentalSegment,
} from '@/types/chalet';
import { useLanguage } from '@/utils/useLanguage';

type AccordionGroupKey = 'location' | 'specs' | 'amenities' | 'policies' | 'trust';

interface HeroSearchProps {
  allChalets?: Chalet[];
  favorites?: string[];
  filters: FilterState;
  onApplyFilters: (nextFilters: FilterState, options?: { scrollToResults?: boolean }) => void;
  onReset: () => void;
  onOpenRentalRequest?: () => void;
}

export function HeroSearch({
  allChalets = [],
  favorites = [],
  filters,
  onApplyFilters,
  onReset,
  onOpenRentalRequest,
}: HeroSearchProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  const [draft, setDraft] = useState<FilterState>(filters);
  const [showAdvancedDesktop, setShowAdvancedDesktop] = useState(false);
  const [showAdvancedMobile, setShowAdvancedMobile] = useState(false);
  const [priceValidationMsg, setPriceValidationMsg] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<AccordionGroupKey, boolean>>({
    location: true,
    specs: false,
    amenities: false,
    policies: false,
    trust: false,
  });

  // Keep draft synced when external filters change (chips removal, destination card, reset, popstate)
  useEffect(() => {
    setDraft(filters);
    setPriceValidationMsg('');
  }, [filters]);

  const cities = useMemo(() => getCitiesForGovernorate(draft.governorate), [draft.governorate]);
  const areas = useMemo(
    () => getAreasForCity(draft.governorate, draft.city),
    [draft.governorate, draft.city]
  );

  const segmentPropertyTypes =
    draft.rentalSegment === 'vacation'
      ? PROPERTY_TYPES.filter((t) => t !== 'شقة فاضية')
      : draft.rentalSegment === 'monthly'
      ? (['الكل', 'شقة فاضية'] as const)
      : PROPERTY_TYPES;

  const facetCounts = useMemo(
    () =>
      computeHeroFilterFacetCounts(allChalets, draft, favorites, {
        governorates: ALL_GOVERNORATE_NAMES,
        cities: cities.map((c) => c.name),
        areas,
        quickDestinations: [],
        propertyTypes: PROPERTY_TYPES,
        advertiserRoles: ADVERTISER_ROLES,
        amenityIds: AMENITIES.map((a) => a.id),
      }),
    [allChalets, areas, cities, draft, favorites]
  );

  const draftPreviewCount = useMemo(() => {
    const bounds = sanitizePriceBounds(draft.minPrice, draft.maxPrice);
    return filterAndSortChalets(
      allChalets,
      { ...draft, minPrice: bounds.minPrice, maxPrice: bounds.maxPrice },
      favorites
    ).length;
  }, [allChalets, draft, favorites]);

  const groupActiveCounts: Record<AccordionGroupKey, number> = {
    location:
      (draft.city !== 'الكل' ? 1 : 0) +
      (draft.areaOrVillage !== 'الكل' ? 1 : 0) +
      (draft.checkInDate !== '' && draft.checkOutDate !== '' ? 1 : 0),
    specs:
      (draft.minBathrooms !== null ? 1 : 0) +
      (draft.minGuests !== null ? 1 : 0) +
      SPEC_STRUCTURAL_AMENITY_IDS.filter((id) => draft.amenities.includes(id)).length,
    amenities: FACILITY_AMENITY_IDS.filter((id) => draft.amenities.includes(id)).length,
    policies: (draft.proximity !== 'all' ? 1 : 0) + (draft.guestPolicy !== 'all' ? 1 : 0),
    trust:
      (draft.advertiserRole !== 'الكل' ? 1 : 0) +
      (draft.minRating !== null ? 1 : 0) +
      (draft.verifiedOnly ? 1 : 0) +
      (draft.instantAvailability ? 1 : 0),
  };

  const advancedFiltersCount =
    groupActiveCounts.location +
    groupActiveCounts.specs +
    groupActiveCounts.amenities +
    groupActiveCounts.policies +
    groupActiveCounts.trust;

  const hasDraftFilters = hasActiveSearchFilters(draft) || hasActiveSearchFilters(filters);

  const updateDraft = (updater: (prev: FilterState) => FilterState) => {
    setDraft((prev) => updater(prev));
  };

  const toggleGroup = (key: AccordionGroupKey) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSegmentTab = (segment: RentalSegment) => {
    const nextPropertyType: PropertyType | 'الكل' =
      segment === 'monthly'
        ? 'الكل'
        : segment === 'vacation' && draft.propertyType === 'شقة فاضية'
        ? 'الكل'
        : draft.propertyType;

    const next: FilterState = {
      ...draft,
      rentalSegment: segment,
      propertyType: nextPropertyType,
      checkInDate: segment === 'monthly' ? '' : draft.checkInDate,
      checkOutDate: segment === 'monthly' ? '' : draft.checkOutDate,
    };
    setDraft(next);
    onApplyFilters(next, { scrollToResults: false });
  };

  const handleApply = (closeMobileDrawer = false) => {
    const bounds = sanitizePriceBounds(draft.minPrice, draft.maxPrice);
    if (bounds.swapped) {
      setPriceValidationMsg(
        isEn
          ? 'Minimum price exceeded maximum price — bounds were adjusted automatically.'
          : 'تم تعديل نطاق السعر تلقائياً ليكون الحد الأدنى أقل من الحد الأقصى.'
      );
    } else {
      setPriceValidationMsg('');
    }
    const validated: FilterState = {
      ...draft,
      minPrice: bounds.minPrice,
      maxPrice: bounds.maxPrice,
    };
    setDraft(validated);
    if (closeMobileDrawer) {
      setShowAdvancedMobile(false);
    }
    onApplyFilters(validated, { scrollToResults: true });
  };

  const handleResetAll = () => {
    setDraft(DEFAULT_FILTERS);
    setPriceValidationMsg('');
    setShowAdvancedMobile(false);
    onReset();
  };

  const toggleAmenity = (amenity: AmenityId) => {
    updateDraft((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(amenity)
        ? prev.amenities.filter((a) => a !== amenity)
        : [...prev.amenities, amenity],
    }));
  };

  const renderAccordionSection = ({
    groupKey,
    title,
    icon,
    children,
  }: {
    groupKey: AccordionGroupKey;
    title: string;
    icon: ReactNode;
    children: ReactNode;
  }) => {
    const isOpen = openGroups[groupKey];
    const activeCount = groupActiveCounts[groupKey];
    return (
      <div
        data-testid={`filter-group-${groupKey}`}
        className="overflow-hidden rounded-2xl border border-stone-200/80 bg-[#FAF9F6]"
      >
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => toggleGroup(groupKey)}
          className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-start transition hover:bg-white/70"
        >
          <span className="flex items-center gap-2 text-xs font-bold text-[#0B3954] sm:text-sm">
            {icon}
            <span>{title}</span>
            {activeCount > 0 && (
              <span className="rounded-full bg-[#0B3954] px-2 py-0.5 text-[10px] font-bold text-white">
                {formatNum(activeCount, lang)}
              </span>
            )}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[#6B7280] transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-[#0B3954]' : ''
            }`}
          />
        </button>

        {isOpen && (
          <div className="border-t border-stone-200/70 bg-white p-4">{children}</div>
        )}
      </div>
    );
  };

  const renderAdvancedFields = () => (
    <div className="space-y-3">
      {/* Group 1: Location & Stay Dates */}
      {renderAccordionSection({
        groupKey: 'location',
        title: isEn ? '1. Location & Stay Dates' : '١. الموقع وتواريخ الإقامة',
        icon: <MapPin className="h-4 w-4 text-[#D4A373]" />,
        children: (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="adv-city"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                {isEn ? 'City / Coastal Area' : 'المدينة / المنطقة'}
              </label>
              <div className="relative">
                <Navigation className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D4A373]" />
                <select
                  id="adv-city"
                  value={draft.city}
                  disabled={cities.length === 0}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      city: e.target.value,
                      areaOrVillage: 'الكل',
                    }))
                  }
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="الكل">
                    {isEn ? 'All Cities' : 'كل المدن'} ({formatNum(facetCounts.allCities, lang)})
                  </option>
                  {cities.map((c) => (
                    <option key={c.name} value={c.name}>
                      {localizeCity(c.name, lang)} ({formatNum(facetCounts.cities[c.name] ?? 0, lang)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="adv-area"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                {isEn ? 'Village / Resort' : 'القرية / المنتجع'}
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                <select
                  id="adv-area"
                  value={draft.areaOrVillage}
                  disabled={areas.length === 0}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, areaOrVillage: e.target.value }))
                  }
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="الكل">
                    {isEn ? 'All Villages & Compounds' : 'كل القرى والمناطق'} (
                    {formatNum(facetCounts.allAreas, lang)})
                  </option>
                  {areas.map((a) => (
                    <option key={a} value={a}>
                      {a} ({formatNum(facetCounts.areas[a] ?? 0, lang)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {draft.rentalSegment !== 'monthly' && (
              <div className="sm:col-span-2">
                <ArabicDateRangeField
                  checkInDate={draft.checkInDate}
                  checkOutDate={draft.checkOutDate}
                  onChange={(checkInDate, checkOutDate) =>
                    updateDraft((prev) => ({ ...prev, checkInDate, checkOutDate }))
                  }
                />
              </div>
            )}
          </div>
        ),
      })}

      {/* Group 2: Property Specifications */}
      {renderAccordionSection({
        groupKey: 'specs',
        title: isEn ? '2. Property Specifications' : '٢. مواصفات الوحدة والمساحة',
        icon: <BedDouble className="h-4 w-4 text-[#D4A373]" />,
        children: (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="adv-bathrooms"
                  className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
                >
                  {isEn ? 'Bathrooms' : 'عدد الحمامات'}
                </label>
                <div className="relative">
                  <Bath className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D4A373]" />
                  <select
                    id="adv-bathrooms"
                    value={draft.minBathrooms ?? ''}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        minBathrooms: e.target.value ? Number(e.target.value) : null,
                      }))
                    }
                    className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                  >
                    <option value="">
                      {isEn ? 'Any Bathrooms' : 'أي عدد حمامات'} (
                      {formatNum(facetCounts.minBathrooms.any, lang)})
                    </option>
                    <option value="1">
                      {isEn ? '1+ Bathrooms' : '١+ حمام'} ({formatNum(facetCounts.minBathrooms['1'], lang)})
                    </option>
                    <option value="2">
                      {isEn ? '2+ Bathrooms' : '٢+ حمام'} ({formatNum(facetCounts.minBathrooms['2'], lang)})
                    </option>
                    <option value="3">
                      {isEn ? '3+ Bathrooms' : '٣+ حمامات'} ({formatNum(facetCounts.minBathrooms['3'], lang)})
                    </option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="adv-guests"
                  className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
                >
                  {isEn ? 'Guest Capacity' : 'سعة الأفراد'}
                </label>
                <div className="relative">
                  <Users className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D4A373]" />
                  <select
                    id="adv-guests"
                    value={draft.minGuests ?? ''}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        minGuests: e.target.value ? Number(e.target.value) : null,
                      }))
                    }
                    className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                  >
                    <option value="">
                      {isEn ? 'Any Guests' : 'أي عدد أفراد'} (
                      {formatNum(facetCounts.minGuests.any, lang)})
                    </option>
                    <option value="2">
                      {isEn ? '2+ Guests' : '٢+ أفراد'} ({formatNum(facetCounts.minGuests['2'], lang)})
                    </option>
                    <option value="4">
                      {isEn ? '4+ Guests' : '٤+ أفراد'} ({formatNum(facetCounts.minGuests['4'], lang)})
                    </option>
                    <option value="6">
                      {isEn ? '6+ Guests' : '٦+ أفراد'} ({formatNum(facetCounts.minGuests['6'], lang)})
                    </option>
                    <option value="8">
                      {isEn ? '8+ Guests' : '٨+ أفراد'} ({formatNum(facetCounts.minGuests['8'], lang)})
                    </option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-semibold text-[#6B7280]">
                {isEn ? 'Property Features' : 'تجهيزات المبنى والملحقات'}
              </span>
              <div className="flex flex-wrap gap-2">
                {SPEC_STRUCTURAL_AMENITY_IDS.map((amenityId) => {
                  const active = draft.amenities.includes(amenityId);
                  const count = facetCounts.amenities[amenityId] ?? 0;
                  return (
                    <button
                      key={amenityId}
                      type="button"
                      onClick={() => toggleAmenity(amenityId)}
                      aria-pressed={active}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-[#0B3954] bg-[#0B3954] text-white shadow-xs'
                          : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#D4A373]'
                      }`}
                    >
                      <span>{localizeAmenity(amenityId, lang)}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          active ? 'bg-white/15 text-white' : 'bg-white text-[#0B3954]'
                        }`}
                      >
                        {formatNum(count, lang)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ),
      })}

      {/* Group 3: Amenities & Facilities (No guest policy / beachfront duplicates) */}
      {renderAccordionSection({
        groupKey: 'amenities',
        title: isEn ? '3. Amenities & Facilities' : '٣. المرافق والخدمات',
        icon: <Sparkles className="h-4 w-4 text-[#D4A373]" />,
        children: (
          <div className="flex flex-wrap gap-2">
            {FACILITY_AMENITY_IDS.map((amenityId) => {
              const active = draft.amenities.includes(amenityId);
              const count = facetCounts.amenities[amenityId] ?? 0;
              return (
                <button
                  key={amenityId}
                  type="button"
                  onClick={() => toggleAmenity(amenityId)}
                  aria-pressed={active}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-[#0B3954] bg-[#0B3954] text-white shadow-xs'
                      : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#D4A373]'
                  }`}
                >
                  <span>{localizeAmenity(amenityId, lang)}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-white/15 text-white' : 'bg-white text-[#0B3954]'
                    }`}
                  >
                    {formatNum(count, lang)}
                  </span>
                </button>
              );
            })}
          </div>
        ),
      })}

      {/* Group 4: View & Guest Policies */}
      {renderAccordionSection({
        groupKey: 'policies',
        title: isEn ? '4. View & Guest Policies' : '٤. الإطلالة ونظام النزلاء',
        icon: <Waves className="h-4 w-4 text-[#D4A373]" />,
        children: (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <label
                htmlFor="adv-view"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                {isEn ? 'View & Beach Proximity' : 'الإطلالة والقرب من البحر'}
              </label>
              <div className="relative">
                <Waves className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D4A373]" />
                <select
                  id="adv-view"
                  value={draft.proximity}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      proximity: e.target.value as ProximityFilter,
                    }))
                  }
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                >
                  {PROXIMITY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {localizeProximity(opt.id, lang)} (
                      {formatNum(facetCounts.proximities[opt.id] ?? 0, lang)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="lg:col-span-7">
              <span className="mb-1.5 block text-xs font-semibold text-[#6B7280]">
                {isEn ? 'Guest Policy' : 'نظام النزلاء المسموح'}
              </span>
              <div
                className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                role="group"
                aria-label={isEn ? 'Guest Policy' : 'نظام النزلاء'}
              >
                {GUEST_POLICY_OPTIONS.map((opt) => {
                  const active = draft.guestPolicy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({ ...prev, guestPolicy: opt.id as GuestPolicyFilter }))
                      }
                      aria-pressed={active}
                      className={`flex min-h-[42px] items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition ${
                        active
                          ? 'border-[#0B3954] bg-[#0B3954] text-white'
                          : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#D4A373]'
                      }`}
                    >
                      <span>{localizeGuestPolicy(opt.id, lang)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ),
      })}

      {/* Group 5: Advertiser & Trust */}
      {renderAccordionSection({
        groupKey: 'trust',
        title: isEn ? '5. Advertiser & Trust' : '٥. المعلن والثقة والتوافر الفوري',
        icon: <ShieldCheck className="h-4 w-4 text-[#D4A373]" />,
        children: (
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
            <div className="lg:col-span-3">
              <label
                htmlFor="adv-role"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                {isEn ? 'Advertiser Type' : 'صفة المعلن'}
              </label>
              <div className="relative">
                <Briefcase className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D4A373]" />
                <select
                  id="adv-role"
                  value={draft.advertiserRole}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      advertiserRole: e.target.value as AdvertiserRoleLabel | 'الكل',
                    }))
                  }
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                >
                  {ADVERTISER_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role === 'الكل'
                        ? isEn
                          ? 'All Advertisers'
                          : 'كل المعلنين'
                        : localizeAdvertiserRole(role, lang)}{' '}
                      ({formatNum(facetCounts.advertiserRoles[role] ?? 0, lang)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="lg:col-span-3">
              <label
                htmlFor="adv-rating"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                {isEn ? 'Minimum Rating' : 'التقييم الأدنى'}
              </label>
              <div className="relative">
                <Star className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D4A373]" />
                <select
                  id="adv-rating"
                  value={draft.minRating ?? ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      minRating: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                >
                  <option value="">
                    {isEn ? 'Any Rating' : 'كل التقييمات'} (
                    {formatNum(facetCounts.minRating.any, lang)})
                  </option>
                  <option value="4">
                    {isEn ? '4.0 ★ & above' : '٤.٠ ★ فأكثر'} (
                    {formatNum(facetCounts.minRating['4'], lang)})
                  </option>
                  <option value="4.5">
                    {isEn ? '4.5 ★ & above' : '٤.٥ ★ فأكثر'} (
                    {formatNum(facetCounts.minRating['4.5'], lang)})
                  </option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-6 lg:items-end">
              <button
                type="button"
                onClick={() =>
                  updateDraft((prev) => ({ ...prev, verifiedOnly: !prev.verifiedOnly }))
                }
                aria-pressed={draft.verifiedOnly}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition ${
                  draft.verifiedOnly
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                    : 'border-stone-200/80 bg-[#FAF9F6] text-[#0B3954] hover:border-emerald-500'
                }`}
              >
                <BadgeCheck className="h-4 w-4 shrink-0" />
                <span>{isEn ? 'Verified Advertisers Only' : 'المعلنون الموثقون فقط'}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    draft.verifiedOnly ? 'bg-white/20 text-white' : 'bg-white text-emerald-700'
                  }`}
                >
                  {formatNum(facetCounts.verifiedOnly, lang)}
                </span>
              </button>

              <button
                type="button"
                data-testid="instant-availability-toggle"
                onClick={() =>
                  updateDraft((prev) => ({
                    ...prev,
                    instantAvailability: !prev.instantAvailability,
                  }))
                }
                aria-pressed={draft.instantAvailability}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition ${
                  draft.instantAvailability
                    ? 'border-[#0B3954] bg-[#0B3954] text-white shadow-xs'
                    : 'border-stone-200/80 bg-[#FAF9F6] text-[#0B3954] hover:border-[#D4A373]'
                }`}
              >
                <Zap className="h-4 w-4 shrink-0 text-[#D4A373]" />
                <span>{isEn ? 'Available Today' : 'متاح للحجز الفوري'}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    draft.instantAvailability ? 'bg-white/20 text-white' : 'bg-white text-[#0B3954]'
                  }`}
                >
                  {formatNum(facetCounts.instantAvailability, lang)}
                </span>
              </button>
            </div>
          </div>
        ),
      })}
    </div>
  );

  return (
    <section className="relative overflow-hidden border-b border-stone-200/80 bg-gradient-to-b from-[#0B3954] via-[#0F4666] to-[#FAF9F6] pb-10 pt-10 sm:pb-12 sm:pt-14">
      {/* Subtle Coastal Sand Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-[680px] -translate-x-1/2 rounded-full bg-[#D4A373]/15 blur-3xl"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        {/* Clean Calm Coastal Hero Heading */}
        <div className="mx-auto max-w-3xl text-center text-white">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            {isEn ? 'Your Vacation Starts Here' : 'إجازتك تبدأ من هنا'}
          </h1>
          <p className="mt-3.5 text-sm leading-relaxed text-slate-200 sm:text-base">
            {isEn
              ? 'Discover the best chalets, apartments, and villas for your holiday across Egypt’s top coastal & city destinations.'
              : 'اكتشف أفضل الشاليهات والشقق والفيلات لقضاء إجازتك في أجمل مناطق مصر.'}
          </p>
        </div>

        {/* ONE Unified Main Search Engine Card */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleApply(false);
          }}
          className="mx-auto mt-8 max-w-6xl rounded-3xl border border-stone-200/80 bg-white p-4 shadow-xl sm:p-6"
        >
          {/* Rental Period Tabs + Request Link */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
            <div
              role="tablist"
              aria-label={isEn ? 'Rental Period' : 'فترة الإيجار'}
              className="flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={draft.rentalSegment === 'all'}
                onClick={() => handleSegmentTab('all')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition sm:text-sm ${
                  draft.rentalSegment === 'all'
                    ? 'bg-[#0B3954] text-white shadow-xs'
                    : 'border border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#D4A373]'
                }`}
              >
                <span>{isEn ? 'All Stays' : 'كل الوحدات'}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    draft.rentalSegment === 'all' ? 'bg-white/15 text-white' : 'bg-white text-[#0B3954]'
                  }`}
                >
                  {formatNum(facetCounts.rentalSegments.all, lang)}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={draft.rentalSegment === 'vacation'}
                onClick={() => handleSegmentTab('vacation')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition sm:text-sm ${
                  draft.rentalSegment === 'vacation'
                    ? 'bg-[#0B3954] text-white shadow-xs'
                    : 'border border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#D4A373]'
                }`}
              >
                <Umbrella className="h-3.5 w-3.5 text-[#D4A373]" />
                <span>{isEn ? 'Daily / Holiday' : 'يومي / مصيفي'}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    draft.rentalSegment === 'vacation'
                      ? 'bg-white/15 text-white'
                      : 'bg-white text-[#0B3954]'
                  }`}
                >
                  {formatNum(facetCounts.rentalSegments.vacation, lang)}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={draft.rentalSegment === 'monthly'}
                onClick={() => handleSegmentTab('monthly')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition sm:text-sm ${
                  draft.rentalSegment === 'monthly'
                    ? 'bg-[#0B3954] text-white shadow-xs'
                    : 'border border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#D4A373]'
                }`}
              >
                <Building2 className="h-3.5 w-3.5 text-[#D4A373]" />
                <span>{isEn ? 'Monthly / Residential' : 'إيجار شهري'}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    draft.rentalSegment === 'monthly'
                      ? 'bg-white/15 text-white'
                      : 'bg-white text-[#0B3954]'
                  }`}
                >
                  {formatNum(facetCounts.rentalSegments.monthly, lang)}
                </span>
              </button>
            </div>

            {onOpenRentalRequest && (
              <button
                type="button"
                data-testid="open-rental-request-btn"
                onClick={onOpenRentalRequest}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D4A373]/70 bg-[#FAF6F0] px-3 py-1.5 text-xs font-bold text-[#0B3954] transition hover:border-[#D4A373] hover:bg-[#F5EFE4]"
              >
                <Megaphone className="h-3.5 w-3.5 text-[#D4A373]" />
                <span>{isEn ? 'Request Custom Match' : 'اطلب وحدتك ونحن نرشحها لك'}</span>
              </button>
            )}
          </div>

          {/* Primary Filters Grid: Region/Location, Keyword, Property Type, Price Range, Bedrooms */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            {/* 1. Primary Location / Governorate */}
            <div className="lg:col-span-3">
              <label
                htmlFor="hero-gov"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                {isEn ? 'Region / Governorate' : 'المنطقة / المحافظة'}
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D4A373]" />
                <select
                  id="hero-gov"
                  value={draft.governorate}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      governorate: e.target.value,
                      city: 'الكل',
                      areaOrVillage: 'الكل',
                    }))
                  }
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] transition focus:border-[#0B3954] focus:bg-white focus:outline-none sm:text-sm"
                >
                  <option value="الكل">
                    {isEn ? 'All Locations' : 'كل المناطق'} (
                    {formatNum(facetCounts.allGovernorates, lang)})
                  </option>
                  {ALL_GOVERNORATE_NAMES.map((gov) => (
                    <option key={gov} value={gov}>
                      {localizeGovernorate(gov, lang)} (
                      {formatNum(facetCounts.governorates[gov] ?? 0, lang)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Keyword / Village quick search */}
            <div className="lg:col-span-3">
              <label
                htmlFor="hero-search"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                {isEn ? 'Keyword or Resort' : 'ابحث بالاسم أو القرية'}
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                <input
                  id="hero-search"
                  type="text"
                  value={draft.searchQuery}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, searchQuery: e.target.value }))
                  }
                  placeholder={
                    isEn ? 'e.g. Marassi, Sokhna, Gouna...' : 'مثال: مراسي، السخنة، الغردقة...'
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs text-[#1F2937] placeholder:text-[#6B7280]/70 transition focus:border-[#0B3954] focus:bg-white focus:outline-none sm:text-sm"
                />
              </div>
            </div>

            {/* 2. Property Type */}
            <div className="lg:col-span-2">
              <label
                htmlFor="filter-property-type"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                {isEn ? 'Property Type' : 'نوع الوحدة'}
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D4A373]" />
                <select
                  id="filter-property-type"
                  value={draft.propertyType}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      propertyType: e.target.value as PropertyType | 'الكل',
                    }))
                  }
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] transition focus:border-[#0B3954] focus:bg-white focus:outline-none sm:text-sm"
                >
                  {segmentPropertyTypes.map((type) => (
                    <option key={type} value={type}>
                      {type === 'الكل'
                        ? isEn
                          ? 'All Types'
                          : 'كل الأنواع'
                        : localizePropertyType(type, lang)}{' '}
                      ({formatNum(facetCounts.propertyTypes[type] ?? 0, lang)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Price Range (Min & Max EGP) */}
            <div className="lg:col-span-2">
              <span className="mb-1.5 block text-xs font-semibold text-[#6B7280]">
                {draft.rentalSegment === 'monthly'
                  ? isEn
                    ? 'Monthly Budget (EGP)'
                    : 'الميزانية الشهرية (ج.م)'
                  : isEn
                  ? 'Nightly Price (EGP)'
                  : 'نطاق السعر (ج.م)'}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  id="filter-min-price"
                  type="number"
                  min={0}
                  step={100}
                  inputMode="numeric"
                  aria-label={isEn ? 'Minimum Price' : 'الحد الأدنى للسعر'}
                  value={draft.minPrice ?? ''}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : null;
                    updateDraft((prev) => ({
                      ...prev,
                      minPrice: val !== null && val > 0 ? val : null,
                    }));
                  }}
                  placeholder={isEn ? 'Min' : 'من'}
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-2.5 text-xs font-semibold text-[#1F2937] placeholder:text-[#6B7280]/70 focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
                <input
                  id="filter-max-price"
                  type="number"
                  min={0}
                  step={100}
                  inputMode="numeric"
                  aria-label={isEn ? 'Maximum Price' : 'الحد الأقصى للسعر'}
                  value={draft.maxPrice ?? ''}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : null;
                    updateDraft((prev) => ({
                      ...prev,
                      maxPrice: val !== null && val > 0 ? val : null,
                    }));
                  }}
                  placeholder={isEn ? 'Max' : 'إلى'}
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-2.5 text-xs font-semibold text-[#1F2937] placeholder:text-[#6B7280]/70 focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* 4. Bedrooms */}
            <div className="lg:col-span-2">
              <label
                htmlFor="filter-min-bedrooms"
                className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
              >
                {isEn ? 'Bedrooms' : 'غرف النوم'}
              </label>
              <div className="relative">
                <BedDouble className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D4A373]" />
                <select
                  id="filter-min-bedrooms"
                  value={draft.minBedrooms ?? ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      minBedrooms: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 ps-9 text-xs font-semibold text-[#1F2937] transition focus:border-[#0B3954] focus:bg-white focus:outline-none sm:text-sm"
                >
                  <option value="">
                    {isEn ? 'Any Bedrooms' : 'أي عدد غرف'} (
                    {formatNum(facetCounts.minBedrooms.any, lang)})
                  </option>
                  <option value="1">
                    {isEn ? '1+ Bedroom' : '١+ غرفة'} (
                    {formatNum(facetCounts.minBedrooms['1'], lang)})
                  </option>
                  <option value="2">
                    {isEn ? '2+ Bedrooms' : '٢+ غرف'} (
                    {formatNum(facetCounts.minBedrooms['2'], lang)})
                  </option>
                  <option value="3">
                    {isEn ? '3+ Bedrooms' : '٣+ غرف'} (
                    {formatNum(facetCounts.minBedrooms['3'], lang)})
                  </option>
                  <option value="4">
                    {isEn ? '4+ Bedrooms' : '٤+ غرف'} (
                    {formatNum(facetCounts.minBedrooms['4'], lang)})
                  </option>
                </select>
              </div>
            </div>
          </div>

          {priceValidationMsg && (
            <p className="mt-2.5 text-xs font-semibold text-amber-700" role="status">
              {priceValidationMsg}
            </p>
          )}

          {/* Action Bar: ONE Apply Filters Button + ONE Advanced Filters Trigger + Reset */}
          <div className="mt-4 flex flex-col gap-2.5 border-t border-stone-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="toggle-advanced-filters-btn"
                onClick={() => {
                  if (typeof window !== 'undefined' && window.innerWidth < 768) {
                    setShowAdvancedMobile(true);
                  } else {
                    setShowAdvancedDesktop((prev) => !prev);
                  }
                }}
                aria-expanded={showAdvancedDesktop || showAdvancedMobile}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition sm:text-sm ${
                  showAdvancedDesktop || advancedFiltersCount > 0
                    ? 'border-[#0B3954] bg-[#0B3954]/5 text-[#0B3954]'
                    : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#D4A373]'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 text-[#D4A373]" />
                <span>{isEn ? 'Advanced Filters' : 'فلاتر متقدمة'}</span>
                {advancedFiltersCount > 0 && (
                  <span className="rounded-full bg-[#0B3954] px-2 py-0.5 text-[10px] font-bold text-white">
                    {formatNum(advancedFiltersCount, lang)}
                  </span>
                )}
              </button>

              {hasDraftFilters && (
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-3.5 py-2 text-xs font-semibold text-[#6B7280] transition hover:border-[#D4A373] hover:text-[#0B3954]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Reset All' : 'إعادة ضبط الكل'}</span>
                </button>
              )}
            </div>

            <button
              type="submit"
              data-testid="apply-filters-btn"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0B3954] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#082B40]"
            >
              <Search className="h-4 w-4 text-[#D4A373]" />
              <span>{isEn ? 'Find Your Unit' : 'ابحث عن وحدتك'}</span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-bold text-[#FAF9F6]">
                {formatNum(draftPreviewCount, lang)}
              </span>
            </button>
          </div>

          {/* Desktop Expandable 5-Group Collapsible Accordion Filters Panel */}
          {showAdvancedDesktop && (
            <div className="mt-5 hidden border-t border-stone-100 pt-5 md:block">
              {renderAdvancedFields()}
            </div>
          )}
        </form>
      </div>

      {/* Mobile Dedicated Advanced Filters Drawer / Modal */}
      {showAdvancedMobile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Advanced Filters' : 'فلاتر متقدمة'}
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50 backdrop-blur-xs md:hidden"
          onClick={() => setShowAdvancedMobile(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] flex-col rounded-t-3xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#D4A373]" />
                <h2 className="text-base font-bold text-[#0B3954]">
                  {isEn ? 'Advanced Filters' : 'فلاتر متقدمة'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAdvancedMobile(false)}
                aria-label={isEn ? 'Close filters' : 'إغلاق الفلاتر'}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#1F2937]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">{renderAdvancedFields()}</div>

            <div className="flex items-center gap-2.5 border-t border-stone-100 bg-[#FAF9F6] px-5 py-3.5">
              <button
                type="button"
                onClick={handleResetAll}
                className="min-h-[46px] flex-1 rounded-xl border border-stone-200 bg-white px-4 text-xs font-bold text-[#1F2937]"
              >
                {isEn ? 'Reset All' : 'إعادة ضبط'}
              </button>
              <button
                type="button"
                onClick={() => handleApply(true)}
                className="min-h-[46px] flex-[2] rounded-xl bg-[#0B3954] px-4 text-sm font-bold text-white shadow-xs"
              >
                {isEn
                  ? `Show ${formatNum(draftPreviewCount, lang)} Units`
                  : `عرض ${formatNum(draftPreviewCount, lang)} وحدة`}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
