import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarCheck2,
  Home,
  MapPin,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Umbrella,
} from 'lucide-react';
import { HeroSearch } from '@/components/HeroSearch';
import { Navbar } from '@/components/Navbar';
import { PropertyCard } from '@/components/PropertyCard';
import { PwaInstallBanner } from '@/components/PwaInstallBanner';
import { SwUpdateBanner } from '@/components/SwUpdateBanner';
import {
  CompareChaletsModal,
  CompareFloatingBar,
} from '@/components/CompareChaletsModal';
import { INITIAL_CHALETS } from '@/data/chalets';
import { useUrlRouting } from '@/hooks/useUrlRouting';
import { getSupabaseConfigStatus, isSupabaseConfigured } from '@/lib/supabase';
import {
  agzstayStorageKeys,
  fetchAllChaletsFromDb,
  fetchResortAmbassadorOwnerIds,
  loadLocalJson,
  onAuthStateChange,
  saveLocalJson,
} from '@/services/agzstayRepository';
import type {
  AdvertiserProfileTarget,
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
import {
  calculateNightsBetween,
  formatArabicDate,
} from '@/utils/bookingPricing';
import { buildBrokerSlug, resolveBrokerTargetFromSlug } from '@/utils/brokerCatalog';
import {
  DEFAULT_FILTERS,
  filterAndSortChalets,
  findNearbySimilarAlternatives,
} from '@/utils/chaletFilters';
import { applyLocalDemoRatingsToChalets } from '@/utils/chaletRatings';
import {
  applyDynamicBrokerMeta,
  applyDynamicChaletMeta,
  resetDefaultMeta,
} from '@/utils/dynamicMeta';

const PropertyDetailPage = lazy(() =>
  import('@/components/PropertyDetailPage').then((m) => ({ default: m.PropertyDetailPage }))
);
const AdvertiserProfilePage = lazy(() =>
  import('@/components/AdvertiserProfilePage').then((m) => ({
    default: m.AdvertiserProfilePage,
  }))
);
const PricingPage = lazy(() =>
  import('@/components/PricingPage').then((m) => ({ default: m.PricingPage }))
);
const OwnerPortal = lazy(() =>
  import('@/components/OwnerPortal').then((m) => ({ default: m.OwnerPortal }))
);
const AdminDashboard = lazy(() =>
  import('@/components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const MyBookingsPage = lazy(() =>
  import('@/components/MyBookingsPage').then((m) => ({ default: m.MyBookingsPage }))
);
const SupportCenterPage = lazy(() =>
  import('@/components/SupportCenterPage').then((m) => ({ default: m.SupportCenterPage }))
);
const ChaletsMapView = lazy(() =>
  import('@/components/ChaletsMapView').then((m) => ({ default: m.ChaletsMapView }))
);
const SupportContactModal = lazy(() =>
  import('@/components/SupportContactModal').then((m) => ({ default: m.SupportContactModal }))
);
const RentalRequestModal = lazy(() =>
  import('@/components/RentalRequestModal').then((m) => ({ default: m.RentalRequestModal }))
);

const CHALETS_PAGE_SIZE = 9;
const CHALETS_CACHE_TTL_MS = 45_000;

function LazySectionLoader() {
  return (
    <div
      className="mx-auto flex min-h-[280px] max-w-7xl items-center justify-center px-4 py-12"
      role="status"
      aria-live="polite"
    >
      <div className="inline-flex items-center gap-2 rounded-2xl border border-stone-200/70 bg-white px-5 py-3 text-sm font-bold text-[#1E3A5F] shadow-xs">
        <RefreshCw className="h-4 w-4 animate-spin text-[#C5A880]" />
        <span>جاري تحميل الصفحة...</span>
      </div>
    </div>
  );
}

export function App() {
  const {
    activeSection,
    selectedChaletId,
    selectedHostKey,
    navigateToSection,
    openChaletDetail,
    closeChaletDetail,
    openHostProfile,
    closeHostProfile,
  } = useUrlRouting();

  const [dbChalets, setDbChalets] = useState<Chalet[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hideFallbackDemos, setHideFallbackDemos] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [supportInitialBookingId, setSupportInitialBookingId] = useState<string>('');
  const [isRentalRequestOpen, setIsRentalRequestOpen] = useState(false);
  const [ambassadorOwnerIds, setAmbassadorOwnerIds] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(CHALETS_PAGE_SIZE);
  const [chaletRatingOverrides, setChaletRatingOverrides] = useState<
    Record<string, { ratingAvg: number; ratingCount: number }>
  >({});
  const lastFetchAtRef = useRef<number>(0);
  const inFlightFetchRef = useRef<Promise<void> | null>(null);
  const dbChaletsRef = useRef<Chalet[]>([]);

  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => {
    try {
      return (
        window.location.hash.includes('type=recovery') ||
        window.location.search.includes('type=recovery')
      );
    } catch {
      return false;
    }
  });

  const [favorites, setFavorites] = useState<string[]>(() =>
    loadLocalJson<string[]>(agzstayStorageKeys.favorites, [])
  );
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [compareNotice, setCompareNotice] = useState('');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  useEffect(() => saveLocalJson(agzstayStorageKeys.favorites, favorites), [favorites]);

  useEffect(() => {
    dbChaletsRef.current = dbChalets;
  }, [dbChalets]);

  useEffect(() => {
    setVisibleCount(CHALETS_PAGE_SIZE);
  }, [filters]);

  const loadChalets = useCallback(
    async (initial = false, options?: { force?: boolean }) => {
      const force = options?.force ?? false;
      const now = Date.now();
      if (
        !force &&
        dbChaletsRef.current.length > 0 &&
        now - lastFetchAtRef.current < CHALETS_CACHE_TTL_MS
      ) {
        return;
      }

      if (inFlightFetchRef.current) {
        return inFlightFetchRef.current;
      }

      if (initial) setIsInitialLoading(true);
      else setIsRefreshing(true);
      setLoadError(null);

      const task = (async () => {
        try {
          const res = await fetchAllChaletsFromDb(false);
          if (res.error) {
            setLoadError(res.error);
          } else {
            setDbChalets(res.data ?? []);
            lastFetchAtRef.current = Date.now();
          }
        } finally {
          setIsInitialLoading(false);
          setIsRefreshing(false);
          inFlightFetchRef.current = null;
        }
      })();

      inFlightFetchRef.current = task;
      return task;
    },
    []
  );

  useEffect(() => {
    void loadChalets(true, { force: true });
    void fetchResortAmbassadorOwnerIds().then((ids) => {
      setAmbassadorOwnerIds(ids);
    });
  }, [loadChalets]);

  const openSupportModal = useCallback((bookingId?: string) => {
    setSupportInitialBookingId(bookingId ?? '');
    setIsSupportOpen(true);
  }, []);

  useEffect(() => {
    if (isPasswordRecovery && activeSection !== 'owner') {
      navigateToSection('owner');
    }
  }, [isPasswordRecovery, activeSection, navigateToSection]);

  useEffect(() => {
    return onAuthStateChange((_user, event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
        navigateToSection('owner');
      }
    });
  }, [navigateToSection]);

  const allowDemoFallback = import.meta.env.VITE_SHOW_DEMO !== 'false';
  const isUsingFallbackDemos =
    !isInitialLoading && dbChalets.length === 0 && !hideFallbackDemos && allowDemoFallback;

  const allDisplayChalets = useMemo(() => {
    const base =
      dbChalets.length > 0
        ? dbChalets
        : isUsingFallbackDemos
        ? applyLocalDemoRatingsToChalets(INITIAL_CHALETS)
        : [];
    if (Object.keys(chaletRatingOverrides).length === 0) return base;
    return base.map((chalet) => {
      const override = chaletRatingOverrides[chalet.id];
      return override
        ? { ...chalet, ratingAvg: override.ratingAvg, ratingCount: override.ratingCount }
        : chalet;
    });
  }, [chaletRatingOverrides, dbChalets, isUsingFallbackDemos]);

  const handleRatingUpdated = useCallback(
    (chaletId: string, ratingAvg: number, ratingCount: number) => {
      setChaletRatingOverrides((prev) => ({
        ...prev,
        [chaletId]: { ratingAvg, ratingCount },
      }));
      setDbChalets((prev) =>
        prev.map((c) => (c.id === chaletId ? { ...c, ratingAvg, ratingCount } : c))
      );
    },
    []
  );

  const selectedChalet = useMemo(
    () => allDisplayChalets.find((c) => c.id === selectedChaletId) ?? null,
    [allDisplayChalets, selectedChaletId]
  );

  const selectedHostTarget = useMemo<AdvertiserProfileTarget | null>(() => {
    if (!selectedHostKey) return null;
    return resolveBrokerTargetFromSlug(allDisplayChalets, selectedHostKey);
  }, [allDisplayChalets, selectedHostKey]);

  useEffect(() => {
    if (selectedChalet) {
      applyDynamicChaletMeta(selectedChalet);
      return;
    }
    if (selectedHostTarget) {
      const hostUnits = allDisplayChalets.filter((c) => {
        if (c.availabilityStatus !== 'active') return false;
        if (selectedHostTarget.ownerId && c.ownerId) {
          return c.ownerId === selectedHostTarget.ownerId;
        }
        return c.ownerName.trim() === selectedHostTarget.ownerName.trim();
      });
      const pricedUnits = hostUnits.filter((u) => u.pricePerNight > 0);
      const minPrice =
        pricedUnits.length > 0
          ? Math.min(...pricedUnits.map((u) => u.pricePerNight))
          : undefined;
      const locations = Array.from(
        new Set(
          hostUnits
            .map((u) => u.city || u.governorate)
            .filter(Boolean)
        )
      );
      applyDynamicBrokerMeta({
        displayName: selectedHostTarget.ownerName,
        slug:
          selectedHostTarget.slug ||
          buildBrokerSlug(selectedHostTarget.ownerName, selectedHostTarget.ownerId),
        unitsCount: hostUnits.length,
        minPrice,
        locations,
        previewImage: hostUnits[0]?.images[0],
      });
      return;
    }
    resetDefaultMeta();
  }, [allDisplayChalets, selectedChalet, selectedHostTarget]);

  const handleOpenHostProfileFromChalet = useCallback(
    (chalet: Chalet) => {
      openHostProfile(buildBrokerSlug(chalet.ownerName, chalet.ownerId));
    },
    [openHostProfile]
  );

  const comparedChalets = useMemo(
    () =>
      compareIds
        .map((id) => allDisplayChalets.find((c) => c.id === id))
        .filter((item): item is Chalet => Boolean(item)),
    [allDisplayChalets, compareIds]
  );

  const handleToggleCompare = useCallback((id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        setCompareNotice('');
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 3) {
        setCompareNotice('يمكنك إضافة ٣ وحدات كحد أقصى في جدول المقارنة.');
        window.setTimeout(() => setCompareNotice(''), 3000);
        return prev;
      }
      setCompareNotice('');
      return [...prev, id];
    });
  }, []);

  const filteredChalets = useMemo(
    () => filterAndSortChalets(allDisplayChalets, filters, favorites),
    [allDisplayChalets, favorites, filters]
  );

  const nearbyAlternatives = useMemo(
    () =>
      filteredChalets.length === 0 && allDisplayChalets.length > 0
        ? findNearbySimilarAlternatives(allDisplayChalets, filters, 6)
        : [],
    [allDisplayChalets, filteredChalets.length, filters]
  );

  const visibleChalets = useMemo(
    () => filteredChalets.slice(0, visibleCount),
    [filteredChalets, visibleCount]
  );

  const popularDestinations = useMemo(() => {
    const activeUnits = allDisplayChalets.filter((c) => c.availabilityStatus === 'active');
    return [
      {
        id: 'north-coast',
        label: 'الساحل الشمالي',
        subtitle: 'مراسي، هاسيندا، العلمين',
        count: activeUnits.filter((c) => c.city.includes('الساحل الشمالي')).length,
        isMonthly: false,
        apply: () =>
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'vacation',
            governorate: 'مطروح',
            city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
          }),
        isActive: filters.governorate === 'مطروح' && filters.city.includes('الساحل الشمالي'),
      },
      {
        id: 'ain-sokhna',
        label: 'العين السخنة',
        subtitle: 'المونت جلالة، بورتو، ستيلا',
        count: activeUnits.filter((c) => c.city === 'العين السخنة').length,
        isMonthly: false,
        apply: () =>
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'vacation',
            governorate: 'السويس',
            city: 'العين السخنة',
          }),
        isActive: filters.governorate === 'السويس' && filters.city === 'العين السخنة',
      },
      {
        id: 'marsa-matrouh',
        label: 'مرسى مطروح',
        subtitle: 'عجيبة، الأبيض، وسط المدينة',
        count: activeUnits.filter((c) => c.city === 'مرسى مطروح').length,
        isMonthly: false,
        apply: () =>
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'vacation',
            governorate: 'مطروح',
            city: 'مرسى مطروح',
          }),
        isActive: filters.governorate === 'مطروح' && filters.city === 'مرسى مطروح',
      },
      {
        id: 'sharm',
        label: 'شرم الشيخ',
        subtitle: 'خليج نعمة، سوهو، نبق',
        count: activeUnits.filter((c) => c.city === 'شرم الشيخ').length,
        isMonthly: false,
        apply: () =>
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'vacation',
            governorate: 'جنوب سيناء',
            city: 'شرم الشيخ',
          }),
        isActive: filters.governorate === 'جنوب سيناء' && filters.city === 'شرم الشيخ',
      },
      {
        id: 'monthly-apartments',
        label: 'شقق إيجار شهري',
        subtitle: 'سكن عائلي ومغتربين بدون عمولات',
        count: activeUnits.filter((c) => c.propertyType === 'شقة فاضية').length,
        isMonthly: true,
        apply: () =>
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'monthly',
          }),
        isActive: filters.rentalSegment === 'monthly' && filters.governorate === 'الكل',
      },
    ];
  }, [allDisplayChalets, filters.city, filters.governorate, filters.rentalSegment]);

  const handleToggleFavorite = (id: string) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  const resetHomeAndFilters = () => {
    resetFilters();
    navigateToSection('home');
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F6] text-[#1F2937]">
      <SwUpdateBanner />

      {!isSupabaseConfigured && (
        <div
          className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-semibold text-amber-950"
          role="status"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            {(() => {
              const cfg = getSupabaseConfigStatus();
              if (cfg.urlPresent && !cfg.urlValid) {
                return 'صيغة رابط Supabase غير صالحة في الإعدادات — يتم عرض وحدات معاينة مؤقتة.';
              }
              return `وضع معاينة مؤقت: لم يتم ضبط ${cfg.missingVars.join(' ، ')} بعد.`;
            })()}
          </span>
        </div>
      )}

      <PwaInstallBanner />

      <Navbar
        activeSection={activeSection}
        favoritesCount={favorites.length}
        favoritesOnly={filters.favoritesOnly}
        onNavigate={navigateToSection}
        onToggleFavoritesOnly={() =>
          setFilters((prev) => ({ ...prev, favoritesOnly: !prev.favoritesOnly }))
        }
        onResetHome={resetHomeAndFilters}
      />

      {selectedChalet ? (
        <Suspense fallback={<LazySectionLoader />}>
          <PropertyDetailPage
            chalet={selectedChalet}
            allChalets={allDisplayChalets}
            comparedChalets={comparedChalets}
            favorites={favorites}
            ambassadorOwnerIds={ambassadorOwnerIds}
            initialCheckIn={filters.checkInDate}
            initialCheckOut={filters.checkOutDate}
            onBack={closeChaletDetail}
            onToggleFavorite={handleToggleFavorite}
            onNavigate={navigateToSection}
            onOpenSupport={openSupportModal}
            onOpenHostProfile={handleOpenHostProfileFromChalet}
            onRatingUpdated={handleRatingUpdated}
            onSelectChalet={(item) => {
              openChaletDetail(item.id);
              try {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } catch {
                // ignore
              }
            }}
          />
        </Suspense>
      ) : selectedHostTarget ? (
        <Suspense fallback={<LazySectionLoader />}>
          <AdvertiserProfilePage
            target={selectedHostTarget}
            allChalets={allDisplayChalets}
            favorites={favorites}
            compareIds={compareIds}
            ambassadorOwnerIds={ambassadorOwnerIds}
            onBack={closeHostProfile}
            onToggleFavorite={handleToggleFavorite}
            onToggleCompare={handleToggleCompare}
            onRatingUpdated={handleRatingUpdated}
            onSelectChalet={(item) => openChaletDetail(item.id)}
          />
        </Suspense>
      ) : activeSection === 'bookings' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <MyBookingsPage
            onNavigate={navigateToSection}
            onOpenSupport={openSupportModal}
            onSelectChaletId={(id) => openChaletDetail(id)}
          />
        </Suspense>
      ) : activeSection === 'support' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <SupportCenterPage
            initialBookingId={supportInitialBookingId}
            onNavigate={navigateToSection}
          />
        </Suspense>
      ) : activeSection === 'pricing' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <PricingPage
            onNavigate={navigateToSection}
            onSubscriptionSubmitted={() => void loadChalets(false, { force: true })}
          />
        </Suspense>
      ) : activeSection === 'owner' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <OwnerPortal
            onNavigate={navigateToSection}
            onDataChanged={() => void loadChalets(false, { force: true })}
            marketUnits={allDisplayChalets}
            isPasswordRecovery={isPasswordRecovery}
            onPasswordRecoveryComplete={() => setIsPasswordRecovery(false)}
          />
        </Suspense>
      ) : activeSection === 'admin' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <AdminDashboard
            onNavigate={navigateToSection}
            onDataChanged={() => void loadChalets(false, { force: true })}
          />
        </Suspense>
      ) : (
        <>
          <HeroSearch
            filters={filters}
            viewMode={viewMode}
            totalResults={filteredChalets.length}
            totalAvailable={allDisplayChalets.length}
            allChalets={allDisplayChalets}
            favorites={favorites}
            onSearchChange={(searchQuery) => setFilters((prev) => ({ ...prev, searchQuery }))}
            onRentalSegmentChange={(rentalSegment: RentalSegment) =>
              setFilters((prev) => {
                const nextPropertyType =
                  rentalSegment === 'monthly'
                    ? 'الكل'
                    : rentalSegment === 'vacation' && prev.propertyType === 'شقة فاضية'
                    ? 'الكل'
                    : prev.propertyType;
                return {
                  ...prev,
                  rentalSegment,
                  propertyType: nextPropertyType,
                  checkInDate: rentalSegment === 'monthly' ? '' : prev.checkInDate,
                  checkOutDate: rentalSegment === 'monthly' ? '' : prev.checkOutDate,
                };
              })
            }
            onGovernorateChange={(governorate) =>
              setFilters((prev) => ({
                ...prev,
                governorate,
                city: 'الكل',
                areaOrVillage: 'الكل',
              }))
            }
            onCityChange={(city) =>
              setFilters((prev) => ({ ...prev, city, areaOrVillage: 'الكل' }))
            }
            onAreaChange={(areaOrVillage) => setFilters((prev) => ({ ...prev, areaOrVillage }))}
            onQuickDestinationSelect={(governorate, city) => {
              setFilters((prev) => ({
                ...prev,
                rentalSegment: 'vacation',
                governorate,
                city,
                areaOrVillage: 'الكل',
              }));
              try {
                document.getElementById('listings-section')?.scrollIntoView({ behavior: 'smooth' });
              } catch {
                // ignore
              }
            }}
            onPropertyTypeChange={(propertyType: PropertyType | 'الكل') =>
              setFilters((prev) => ({ ...prev, propertyType }))
            }
            onAdvertiserRoleChange={(advertiserRole: AdvertiserRoleLabel | 'الكل') =>
              setFilters((prev) => ({ ...prev, advertiserRole }))
            }
            onGuestPolicyChange={(guestPolicy: GuestPolicyFilter) =>
              setFilters((prev) => ({ ...prev, guestPolicy }))
            }
            onProximityChange={(proximity: ProximityFilter) =>
              setFilters((prev) => ({ ...prev, proximity }))
            }
            onMaxPriceChange={(maxPrice) => setFilters((prev) => ({ ...prev, maxPrice }))}
            onMinBedroomsChange={(minBedrooms) => setFilters((prev) => ({ ...prev, minBedrooms }))}
            onMinGuestsChange={(minGuests) => setFilters((prev) => ({ ...prev, minGuests }))}
            onToggleAmenity={(amenity: AmenityId) =>
              setFilters((prev) => ({
                ...prev,
                amenities: prev.amenities.includes(amenity)
                  ? prev.amenities.filter((a) => a !== amenity)
                  : [...prev.amenities, amenity],
              }))
            }
            onVerifiedOnlyChange={(verifiedOnly) => setFilters((prev) => ({ ...prev, verifiedOnly }))}
            onInstantAvailabilityChange={(instantAvailability) =>
              setFilters((prev) => ({ ...prev, instantAvailability }))
            }
            onDateRangeChange={(checkInDate, checkOutDate) =>
              setFilters((prev) => ({ ...prev, checkInDate, checkOutDate }))
            }
            onSortChange={(sortBy: SortOption) => setFilters((prev) => ({ ...prev, sortBy }))}
            onViewModeChange={setViewMode}
            onOpenRentalRequest={() => setIsRentalRequestOpen(true)}
            onReset={resetFilters}
          />

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 sm:py-12">
            {loadError && (
              <div
                className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-xs font-bold text-red-800 shadow-xs"
                role="alert"
              >
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {loadError}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => void loadChalets(false, { force: true })}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold text-red-700 shadow-xs hover:bg-red-100 disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>{isRefreshing ? 'جاري التحديث...' : 'إعادة المحاولة'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSupportModal()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-1.5 text-xs font-bold text-[#1E3A5F] shadow-xs hover:bg-stone-50"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>تواصل معنا</span>
                  </button>
                </div>
              </div>
            )}

            {isUsingFallbackDemos && (
              <div
                className="mb-8 flex flex-col justify-between gap-4 rounded-2xl border border-[#C5A880]/60 bg-white px-5 py-4 text-xs shadow-xs sm:flex-row sm:items-center"
                role="status"
              >
                <div className="flex items-start gap-3">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#C5A880]" />
                  <div>
                    <p className="font-bold text-[#1E3A5F]">عرض وحدات تجريبية مؤقتة للمعاينة</p>
                    <p className="mt-1 leading-relaxed text-[#6B7280]">
                      لا توجد وحدات منشورة في قاعدة البيانات بعد، لذا نعرض نماذج تجريبية مؤقتة في مصر لتجربة البحث والتصفية. ستظهر وحداتك الحقيقية تلقائياً فور إضافتها من بوابة المعلن.
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => void loadChalets(false, { force: true })}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5 font-semibold text-[#1E3A5F] hover:bg-stone-100"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>إعادة المحاولة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSupportModal()}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5 font-semibold text-[#1E3A5F] hover:bg-stone-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>تواصل معنا</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection('owner')}
                    className="inline-flex min-h-[38px] items-center rounded-xl bg-[#1E3A5F] px-3.5 py-1.5 font-bold text-white hover:bg-[#172E4D]"
                  >
                    أضف أول وحدة
                  </button>
                  <button
                    type="button"
                    onClick={() => setHideFallbackDemos(true)}
                    className="inline-flex min-h-[38px] items-center rounded-xl px-2.5 py-1.5 font-semibold text-[#6B7280] hover:bg-stone-100"
                  >
                    إخفاء
                  </button>
                </div>
              </div>
            )}

            {/* Popular Egyptian Destinations Quick Cards */}
            {!filters.favoritesOnly && (
              <section aria-label="وجهات مصرية شائعة" className="mb-10">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#1E3A5F] sm:text-lg">
                      استكشف الوجهات الأكثر طلباً في مصر
                    </h2>
                    <p className="text-xs text-[#6B7280]">
                      اختر وجهتك المفضلة للوصول السريع إلى الوحدات المتاحة
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {popularDestinations.map((dest) => (
                    <button
                      key={dest.id}
                      type="button"
                      onClick={() => {
                        dest.apply();
                        try {
                          document
                            .getElementById('listings-section')
                            ?.scrollIntoView({ behavior: 'smooth' });
                        } catch {
                          // ignore
                        }
                      }}
                      className={`group flex flex-col justify-between rounded-2xl border p-4 text-right shadow-xs transition hover:-translate-y-0.5 ${
                        dest.isActive
                          ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                          : 'border-stone-200/70 bg-white text-[#1F2937] hover:border-[#C5A880]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                            dest.isActive ? 'bg-white/15 text-[#C5A880]' : 'bg-[#FAF9F6] text-[#1E3A5F]'
                          }`}
                        >
                          {dest.isMonthly ? (
                            <Building2 className="h-4 w-4" />
                          ) : (
                            <MapPin className="h-4 w-4 text-[#C5A880]" />
                          )}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            dest.isActive
                              ? 'bg-white/15 text-white'
                              : 'bg-[#FAF9F6] text-[#6B7280]'
                          }`}
                        >
                          {dest.count.toLocaleString('ar-EG')} وحدة
                        </span>
                      </div>
                      <div className="mt-3">
                        <span className="block text-sm font-bold">{dest.label}</span>
                        <span
                          className={`mt-0.5 block line-clamp-1 text-[11px] ${
                            dest.isActive ? 'text-slate-200' : 'text-[#6B7280]'
                          }`}
                        >
                          {dest.subtitle}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Section Header */}
            <div id="listings-section" className="mb-7 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-[#1E3A5F] sm:text-2xl">
                  {filters.favoritesOnly
                    ? 'وحداتك المفضلة'
                    : filters.rentalSegment === 'vacation'
                    ? 'مصايف وإيجار يومي وأسبوعي'
                    : filters.rentalSegment === 'monthly'
                    ? 'شقق الإيجار الشهري والسكني'
                    : 'الوحدات المتاحة للإيجار في مصر'}
                </h2>
                <p className="mt-1 text-xs text-[#6B7280] sm:text-sm">
                  {isInitialLoading
                    ? 'جاري تحميل الوحدات من قاعدة البيانات...'
                    : `عرض ${filteredChalets.length.toLocaleString('ar-EG')} وحدة من إجمالي ${allDisplayChalets.length.toLocaleString('ar-EG')}`}
                </p>
              </div>

              <div className="inline-flex items-center gap-2 rounded-xl border border-stone-200/70 bg-white px-4 py-2 text-xs font-semibold text-[#1E3A5F] shadow-xs">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>المعاينة والاتفاق مباشرة مع المعلن</span>
              </div>
            </div>

            {filters.checkInDate &&
              filters.checkOutDate &&
              calculateNightsBetween(filters.checkInDate, filters.checkOutDate) > 0 && (
                <div className="mb-7 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#C5A880]/60 bg-white px-5 py-3.5 text-xs shadow-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-[#1E3A5F]">
                    <CalendarCheck2 className="h-4 w-4 text-[#C5A880]" />
                    <span>
                      التواريخ المحددة: {formatArabicDate(filters.checkInDate)} ←{' '}
                      {formatArabicDate(filters.checkOutDate)} (
                      {calculateNightsBetween(
                        filters.checkInDate,
                        filters.checkOutDate
                      ).toLocaleString('ar-EG')}{' '}
                      ليالٍ)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFilters((prev) => ({ ...prev, checkInDate: '', checkOutDate: '' }))
                    }
                    className="rounded-lg bg-[#FAF9F6] px-3 py-1 font-bold text-[#1E3A5F] hover:bg-stone-100"
                  >
                    عرض كل التواريخ
                  </button>
                </div>
              )}

            {/* Loading Skeletons / Empty State / Grid / Map */}
            {isInitialLoading && filteredChalets.length === 0 ? (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-96 animate-pulse rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs"
                  >
                    <div className="aspect-[4/3] w-full rounded-xl bg-stone-200" />
                    <div className="mt-4 h-4 w-3/4 rounded bg-stone-200" />
                    <div className="mt-2 h-3 w-1/2 rounded bg-stone-100" />
                    <div className="mt-6 h-10 w-full rounded-xl bg-stone-100" />
                  </div>
                ))}
              </div>
            ) : filteredChalets.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center shadow-xs">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF9F6] text-[#1E3A5F]">
                  {allDisplayChalets.length === 0 ? (
                    <Home className="h-7 w-7 text-[#C5A880]" />
                  ) : (
                    <Umbrella className="h-7 w-7 text-[#C5A880]" />
                  )}
                </div>
                <h3 className="mt-4 text-lg font-bold text-[#1F2937]">
                  {allDisplayChalets.length === 0
                    ? 'لا توجد وحدات متاحة للعرض حالياً'
                    : 'لا توجد وحدات مطابقة لشروط البحث الحالية'}
                </h3>
                <p className="mx-auto mt-2 max-w-lg text-sm text-[#6B7280]">
                  {allDisplayChalets.length === 0
                    ? 'يمكنك إعادة المحاولة لتحديث القائمة، أو التواصل معنا لطلب مساعدة، أو إضافة أول وحدة عبر بوابة المعلن.'
                    : 'جرّب تعديل المحافظة أو نوع العقار أو التواريخ المحددة، أو تواصل معنا لمساعدتك.'}
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  {allDisplayChalets.length > 0 && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="min-h-[44px] rounded-xl bg-[#1E3A5F] px-5 py-2 text-sm font-bold text-white hover:bg-[#172E4D]"
                    >
                      عرض جميع الوحدات
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => void loadChalets(false, { force: true })}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-2 text-sm font-bold text-[#1E3A5F] hover:bg-stone-100 disabled:opacity-60"
                  >
                    <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>{isRefreshing ? 'جاري التحديث...' : 'إعادة المحاولة'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openSupportModal()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-white px-4 py-2 text-sm font-bold text-[#1E3A5F] hover:bg-[#FAF9F6]"
                  >
                    <MessageCircle className="h-4 w-4 text-[#C5A880]" />
                    <span>تواصل معنا</span>
                  </button>

                  {hideFallbackDemos && dbChalets.length === 0 && allowDemoFallback && (
                    <button
                      type="button"
                      onClick={() => setHideFallbackDemos(false)}
                      className="min-h-[44px] rounded-xl border border-[#C5A880] bg-white px-4 py-2 text-sm font-bold text-[#1E3A5F] hover:bg-[#FAF9F6]"
                    >
                      عرض وحدات تجريبية
                    </button>
                  )}
                </div>

                {nearbyAlternatives.length > 0 && (
                  <div
                    data-testid="nearby-similar-alternatives"
                    className="mt-10 border-t border-stone-200/80 pt-8 text-right"
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-base font-bold text-[#1E3A5F]">
                          بدائل قريبة متاحة بنفس المواصفات أو بميزانية مقاربة
                        </h4>
                        <p className="mt-0.5 text-xs text-[#6B7280]">
                          اخترنا لك أقرب الوحدات المتاحة حالياً حتى لا تتوقف عن إيجاد وحدتك المناسبة.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                      {nearbyAlternatives.map(({ chalet: alt, reasonTag }) => (
                        <div key={alt.id} className="space-y-2">
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#C5A880]/70 bg-[#FAF6F0] px-3 py-1 text-[11px] font-bold text-[#1E3A5F]">
                            <Sparkles className="h-3 w-3 text-[#C5A880]" />
                            {reasonTag}
                          </span>
                          <PropertyCard
                            property={alt}
                            isFavorite={favorites.includes(alt.id)}
                            isCompared={compareIds.includes(alt.id)}
                            ambassadorOwnerIds={ambassadorOwnerIds}
                            onToggleFavorite={handleToggleFavorite}
                            onToggleCompare={handleToggleCompare}
                            onOpenHostProfile={handleOpenHostProfileFromChalet}
                            onRatingUpdated={handleRatingUpdated}
                            onSelect={(item) => openChaletDetail(item.id)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : viewMode === 'map' ? (
              <Suspense fallback={<LazySectionLoader />}>
                <ChaletsMapView
                  chalets={filteredChalets}
                  favorites={favorites}
                  onToggleFavorite={handleToggleFavorite}
                  onSelectChalet={(item) => openChaletDetail(item.id)}
                />
              </Suspense>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleChalets.map((property) => (
                    <PropertyCard
                      key={property.id}
                      property={property}
                      isFavorite={favorites.includes(property.id)}
                      isCompared={compareIds.includes(property.id)}
                      ambassadorOwnerIds={ambassadorOwnerIds}
                      onToggleFavorite={handleToggleFavorite}
                      onToggleCompare={handleToggleCompare}
                      onOpenHostProfile={handleOpenHostProfileFromChalet}
                      onRatingUpdated={handleRatingUpdated}
                      onSelect={(item) => openChaletDetail(item.id)}
                    />
                  ))}
                </div>

                {visibleChalets.length < filteredChalets.length && (
                  <div className="mt-8 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + CHALETS_PAGE_SIZE)}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-200/80 bg-white px-6 py-3 text-sm font-bold text-[#1E3A5F] shadow-xs transition hover:border-[#C5A880] hover:bg-[#FAF9F6]"
                    >
                      <span>
                        عرض المزيد من الوحدات (متبقي{' '}
                        {(filteredChalets.length - visibleChalets.length).toLocaleString('ar-EG')} وحدة)
                      </span>
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Minimalist Owner CTA Banner */}
            <section className="mt-16 rounded-2xl border border-stone-200/70 bg-[#1E3A5F] p-7 text-white shadow-xs sm:p-9">
              <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
                <div className="max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#C5A880]">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>للملاك وأصحاب المكاتب العقارية</span>
                  </span>
                  <h3 className="mt-3 text-xl font-bold sm:text-2xl">
                    اعرض وحدتك الآن مجاناً واستقبل طلبات المستأجرين مباشرة عبر واتساب
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">
                    سجّل دخولك بحسابك الموثق في بوابة المعلن، أو اختر إحدى باقات الإعلان المميزة لعرض حتى ٢٠ وحدة.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => navigateToSection('owner')}
                    className="min-h-[44px] rounded-xl bg-[#C5A880] px-5 py-2.5 text-sm font-bold text-[#1F2937] transition hover:bg-[#b5976d]"
                  >
                    بوابة المعلن
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection('pricing')}
                    className="min-h-[44px] rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
                  >
                    باقات الإعلان
                  </button>
                </div>
              </div>
            </section>
          </main>
        </>
      )}

      {/* Clean Minimalist Footer */}
      <footer className="mt-auto border-t border-stone-200/70 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 text-xs text-[#6B7280] sm:flex-row sm:px-6">
          <div className="font-semibold text-[#1E3A5F]">
            AgzStay — إجازة ستاي © {new Date().getFullYear()} • دليل الإيجار المباشر في مصر
          </div>
          <div className="flex flex-wrap items-center justify-center gap-5 font-semibold">
            <button
              type="button"
              onClick={() => navigateToSection('bookings')}
              className="min-h-[36px] transition hover:text-[#1E3A5F]"
            >
              حجوزاتي
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('support')}
              className="min-h-[36px] transition hover:text-[#1E3A5F]"
            >
              المساعدة والدعم
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('pricing')}
              className="min-h-[36px] transition hover:text-[#1E3A5F]"
            >
              الباقات
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('owner')}
              className="min-h-[36px] transition hover:text-[#1E3A5F]"
            >
              بوابة المعلن
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('admin')}
              className="min-h-[36px] transition hover:text-[#1E3A5F]"
            >
              الإدارة
            </button>
            <button
              type="button"
              onClick={() => openSupportModal()}
              className="min-h-[36px] transition hover:text-[#1E3A5F]"
            >
              تواصل معنا
            </button>
          </div>
        </div>
      </footer>

      {isSupportOpen && (
        <Suspense fallback={null}>
          <SupportContactModal
            initialBookingId={supportInitialBookingId}
            onClose={() => {
              setIsSupportOpen(false);
              setSupportInitialBookingId('');
            }}
            onOpenAddProperty={() => navigateToSection('owner')}
            onNavigate={navigateToSection}
          />
        </Suspense>
      )}

      {isRentalRequestOpen && (
        <Suspense fallback={null}>
          <RentalRequestModal
            initialGovernorate={filters.governorate}
            onClose={() => setIsRentalRequestOpen(false)}
          />
        </Suspense>
      )}

      {compareNotice && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-950 shadow-lg"
        >
          {compareNotice}
        </div>
      )}

      {!selectedChalet && (activeSection === 'home' || Boolean(selectedHostTarget)) && (
        <CompareFloatingBar
          chalets={comparedChalets}
          onRemove={(id) => setCompareIds((prev) => prev.filter((item) => item !== id))}
          onClear={() => setCompareIds([])}
          onOpenModal={() => setIsCompareModalOpen(true)}
        />
      )}

      {isCompareModalOpen && (
        <CompareChaletsModal
          chalets={comparedChalets}
          onClose={() => setIsCompareModalOpen(false)}
          onRemove={(id) => {
            setCompareIds((prev) => {
              const next = prev.filter((item) => item !== id);
              if (next.length === 0) setIsCompareModalOpen(false);
              return next;
            });
          }}
          onSelectChalet={(item) => openChaletDetail(item.id)}
        />
      )}
    </div>
  );
}
export default App;
