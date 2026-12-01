import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BadgeCheck,
  Calculator,
  CalendarCheck2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Home,
  LayoutGrid,
  ListChecks,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Umbrella,
  X,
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
  fetchChaletsBatch,
  fetchChaletsByIds,
  fetchResortAmbassadorOwnerIds,
  loadLocalJson,
  onAuthStateChange,
  saveLocalJson,
} from '@/services/agzstayRepository';
import type {
  AdvertiserProfileTarget,
  Chalet,
  FilterState,
  SortOption,
  ViewMode,
} from '@/types/chalet';
import { calculateNightsBetween } from '@/utils/bookingPricing';
import {
  buildBrokerShortlistUrl,
  buildShortlistWhatsAppMessage,
  sanitizeShortlistIds,
} from '@/utils/brokerShortlist';
import { buildBrokerSlug, resolveBrokerTargetFromSlug } from '@/utils/brokerCatalog';
import {
  DEFAULT_FILTERS,
  buildFilterSearchQuery,
  filterAndSortChalets,
  findNearbySimilarAlternatives,
  hasActiveSearchFilters,
  parseFiltersFromSearch,
} from '@/utils/chaletFilters';
import { applyLocalDemoRatingsToChalets } from '@/utils/chaletRatings';
import {
  applyDynamicBrokerMeta,
  applyDynamicChaletMeta,
  applySeoLandingMeta,
  applyStaticPageMeta,
  resetDefaultMeta,
} from '@/utils/dynamicMeta';
import {
  getSeoLandingByPath,
  isSeoLandingSection,
  SEO_LANDING_BY_SLUG,
  SEO_LANDING_ROUTES,
} from '@/utils/seoLandingRoutes';
import {
  formatCurrency,
  formatDateLocale,
  formatNum,
  localizeAdvertiserRole,
  localizeAmenity,
  localizeCity,
  localizeGovernorate,
  localizeGuestPolicy,
  localizePropertyType,
  localizeProximity,
} from '@/utils/i18nHelpers';
import { useLanguage } from '@/utils/useLanguage';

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
const ShortlistPage = lazy(() =>
  import('@/components/ShortlistPage').then((m) => ({ default: m.ShortlistPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('@/components/LegalPages').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const TermsOfUsePage = lazy(() =>
  import('@/components/LegalPages').then((m) => ({ default: m.TermsOfUsePage }))
);
const NotFoundPage = lazy(() =>
  import('@/components/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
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
const CHALETS_DB_BATCH_SIZE = 12;
const CHALETS_CACHE_TTL_MS = 45_000;
const PUBLIC_SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() || '';
const PUBLIC_SUPPORT_WHATSAPP =
  (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined)?.replace(/\D/g, '') || '';

function LazySectionLoader() {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  return (
    <div
      className="mx-auto flex min-h-[280px] max-w-7xl items-center justify-center px-4 py-12"
      role="status"
      aria-live="polite"
    >
      <div className="inline-flex items-center gap-2 rounded-2xl border border-stone-200/70 bg-white px-5 py-3 text-sm font-bold text-[#0B3954] shadow-xs">
        <RefreshCw className="h-4 w-4 animate-spin text-[#D4A373]" />
        <span>{isEn ? 'Loading page...' : 'جاري تحميل الصفحة...'}</span>
      </div>
    </div>
  );
}

export function App() {
  const {
    activeSection,
    selectedChaletId,
    selectedHostKey,
    shortlistPayload,
    navigateToSection,
    openShortlist,
    openChaletDetail,
    closeChaletDetail,
    openHostProfile,
    closeHostProfile,
  } = useUrlRouting();

  const [dbChalets, setDbChalets] = useState<Chalet[]>([]);
  const [homeOverviewChalets, setHomeOverviewChalets] = useState<Chalet[]>([]);
  const [dbTotalCount, setDbTotalCount] = useState<number>(0);
  const [hasMoreFromDb, setHasMoreFromDb] = useState<boolean>(false);
  const [isLoadingMoreBatch, setIsLoadingMoreBatch] = useState<boolean>(false);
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
  const lastFilterKeyRef = useRef<string>('');
  const fetchSeqRef = useRef<number>(0);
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

  const { lang } = useLanguage();
  const isEn = lang === 'en';

  const [favorites, setFavorites] = useState<string[]>(() =>
    loadLocalJson<string[]>(agzstayStorageKeys.favorites, [])
  );
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [shortlistIds, setShortlistIds] = useState<string[]>([]);
  const [copiedShortlist, setCopiedShortlist] = useState(false);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [compareNotice, setCompareNotice] = useState('');
  const [filters, setFilters] = useState<FilterState>(() => {
    const parsed = parseFiltersFromSearch(
      typeof window !== 'undefined' ? window.location.search : ''
    );
    if (typeof window !== 'undefined') {
      const seoMatch = getSeoLandingByPath(window.location.pathname);
      if (seoMatch) {
        return { ...parsed, ...seoMatch.filterPreset };
      }
    }
    return parsed;
  });
  const [showAllListings, setShowAllListings] = useState(() =>
    typeof window !== 'undefined' ? Boolean(getSeoLandingByPath(window.location.pathname)) : false
  );
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const activeSeoRoute = isSeoLandingSection(activeSection)
    ? SEO_LANDING_BY_SLUG[activeSection]
    : null;
  const prevSeoSlugRef = useRef<string | null>(activeSeoRoute?.slug ?? null);

  useEffect(() => {
    const nextSlug = activeSeoRoute?.slug ?? null;
    if (nextSlug && prevSeoSlugRef.current !== nextSlug) {
      setFilters({
        ...DEFAULT_FILTERS,
        ...activeSeoRoute!.filterPreset,
      });
      setShowAllListings(true);
    }
    prevSeoSlugRef.current = nextSlug;
  }, [activeSeoRoute]);

  const filtersRef = useRef<FilterState>(filters);
  filtersRef.current = filters;
  const favoritesRef = useRef<string[]>(favorites);
  favoritesRef.current = favorites;

  useEffect(() => saveLocalJson(agzstayStorageKeys.favorites, favorites), [favorites]);

  useEffect(() => {
    dbChaletsRef.current = dbChalets;
  }, [dbChalets]);

  useEffect(() => {
    setVisibleCount(CHALETS_PAGE_SIZE);
  }, [filters]);

  // Synchronize filter state with URL query parameters on homepage without clobbering detail routes
  useEffect(() => {
    if (activeSection !== 'home' || selectedChaletId || selectedHostKey) return;
    try {
      if (window.location.pathname !== '/') return;
      const nextSearch = buildFilterSearchQuery(filters);
      if (window.location.search !== nextSearch) {
        window.history.replaceState(null, '', `/${nextSearch}${window.location.hash || ''}`);
      }
    } catch {
      // ignore embedded history errors
    }
  }, [activeSection, filters, selectedChaletId, selectedHostKey]);

  useEffect(() => {
    const onPop = () => {
      setFilters(parseFiltersFromSearch(window.location.search));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const serverFilterKey = useMemo(
    () =>
      JSON.stringify({
        rentalSegment: filters.rentalSegment,
        governorate: filters.governorate,
        city: filters.city,
        areaOrVillage: filters.areaOrVillage,
        propertyType: filters.propertyType,
        advertiserRole: filters.advertiserRole,
        minPrice: filters.minPrice,
        maxPrice: filters.maxPrice,
        minBedrooms: filters.minBedrooms,
        minBathrooms: filters.minBathrooms,
        minGuests: filters.minGuests,
        verifiedOnly: filters.verifiedOnly,
        amenities: filters.amenities,
        favoritesOnly: filters.favoritesOnly,
        favoriteIds: filters.favoritesOnly ? favorites : [],
        sortBy: filters.sortBy,
        searchQuery: filters.searchQuery.trim(),
      }),
    [filters, favorites]
  );

  const loadChalets = useCallback(
    async (initial = false, options?: { force?: boolean }) => {
      const force = options?.force ?? false;
      const now = Date.now();
      const activeFilters = filtersRef.current;
      const activeFavorites = favoritesRef.current;

      if (
        !force &&
        lastFilterKeyRef.current === serverFilterKey &&
        dbChaletsRef.current.length > 0 &&
        now - lastFetchAtRef.current < CHALETS_CACHE_TTL_MS
      ) {
        return;
      }

      if (inFlightFetchRef.current && !force) {
        return inFlightFetchRef.current;
      }

      const reqSeq = ++fetchSeqRef.current;
      if (initial) setIsInitialLoading(true);
      else setIsRefreshing(true);
      setLoadError(null);

      const isUnfilteredFeatured =
        !hasActiveSearchFilters(activeFilters) &&
        !activeFilters.favoritesOnly &&
        activeFilters.sortBy === 'featured';

      const task = (async () => {
        try {
          const res = await fetchChaletsBatch({
            offset: 0,
            limit: CHALETS_DB_BATCH_SIZE,
            includeHidden: false,
            filters: activeFilters,
            favoriteIds: activeFilters.favoritesOnly ? activeFavorites : undefined,
          });
          if (reqSeq !== fetchSeqRef.current) return;

          if (res.error) {
            setLoadError(res.error);
          } else if (res.data) {
            setDbChalets(res.data.items);
            setDbTotalCount(res.data.totalCount);
            setHasMoreFromDb(res.data.hasMore);
            if (isUnfilteredFeatured) {
              setHomeOverviewChalets(res.data.items);
            }
            lastFetchAtRef.current = Date.now();
            lastFilterKeyRef.current = serverFilterKey;
          }
        } finally {
          if (reqSeq === fetchSeqRef.current) {
            setIsInitialLoading(false);
            setIsRefreshing(false);
            inFlightFetchRef.current = null;
          }
        }
      })();

      inFlightFetchRef.current = task;
      return task;
    },
    [serverFilterKey]
  );

  const loadMoreDbChalets = useCallback(async () => {
    if (isLoadingMoreBatch || !hasMoreFromDb) return;
    setIsLoadingMoreBatch(true);
    try {
      const activeFilters = filtersRef.current;
      const res = await fetchChaletsBatch({
        offset: dbChaletsRef.current.length,
        limit: CHALETS_DB_BATCH_SIZE,
        includeHidden: false,
        filters: activeFilters,
        favoriteIds: activeFilters.favoritesOnly ? favoritesRef.current : undefined,
      });
      if (!res.error && res.data) {
        setDbChalets((prev) => {
          const seen = new Set(prev.map((c) => c.id));
          const additions = res.data!.items.filter((c) => !seen.has(c.id));
          return [...prev, ...additions];
        });
        setDbTotalCount(res.data.totalCount);
        setHasMoreFromDb(res.data.hasMore);
      }
    } finally {
      setIsLoadingMoreBatch(false);
    }
  }, [hasMoreFromDb, isLoadingMoreBatch]);

  const didMountFetchRef = useRef(false);
  useEffect(() => {
    if (!didMountFetchRef.current) {
      didMountFetchRef.current = true;
      void loadChalets(true, { force: true });
      void fetchResortAmbassadorOwnerIds().then((ids) => {
        setAmbassadorOwnerIds(ids);
      });
      return;
    }

    const debounceMs =
      filters.searchQuery.trim() || filters.minPrice !== null || filters.maxPrice !== null
        ? 250
        : 0;
    const timer = window.setTimeout(() => {
      void loadChalets(false, { force: true });
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [loadChalets, serverFilterKey, filters.searchQuery, filters.minPrice, filters.maxPrice]);

  // Targeted fetch when a deep-linked chalet ID isn't inside the initial paginated batch
  useEffect(() => {
    if (!selectedChaletId || isInitialLoading) return;
    const exists =
      dbChaletsRef.current.some((c) => c.id === selectedChaletId) ||
      INITIAL_CHALETS.some((c) => c.id === selectedChaletId);
    if (exists) return;

    let active = true;
    void fetchChaletsByIds([selectedChaletId]).then((res) => {
      if (!active || !res.data || res.data.length === 0) return;
      setDbChalets((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const additions = res.data!.filter((c) => !seen.has(c.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
    });
    return () => {
      active = false;
    };
  }, [isInitialLoading, selectedChaletId]);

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

  const allowDemoFallback = import.meta.env.VITE_SHOW_DEMO === 'true';
  const hasAnyActiveFilter = hasActiveSearchFilters(filters) || filters.favoritesOnly;
  const isUsingFallbackDemos =
    !isInitialLoading &&
    dbChalets.length === 0 &&
    homeOverviewChalets.length === 0 &&
    !hasAnyActiveFilter &&
    !hideFallbackDemos &&
    allowDemoFallback;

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

  const overviewDisplayChalets = useMemo(() => {
    const source =
      homeOverviewChalets.length > 0
        ? homeOverviewChalets
        : dbChalets.length > 0
        ? dbChalets
        : isUsingFallbackDemos
        ? applyLocalDemoRatingsToChalets(INITIAL_CHALETS)
        : [];
    if (Object.keys(chaletRatingOverrides).length === 0) return source;
    return source.map((chalet) => {
      const override = chaletRatingOverrides[chalet.id];
      return override
        ? { ...chalet, ratingAvg: override.ratingAvg, ratingCount: override.ratingCount }
        : chalet;
    });
  }, [chaletRatingOverrides, dbChalets, homeOverviewChalets, isUsingFallbackDemos]);

  const handleRatingUpdated = useCallback(
    (chaletId: string, ratingAvg: number, ratingCount: number) => {
      setChaletRatingOverrides((prev) => ({
        ...prev,
        [chaletId]: { ratingAvg, ratingCount },
      }));
      setDbChalets((prev) =>
        prev.map((c) => (c.id === chaletId ? { ...c, ratingAvg, ratingCount } : c))
      );
      setHomeOverviewChalets((prev) =>
        prev.map((c) => (c.id === chaletId ? { ...c, ratingAvg, ratingCount } : c))
      );
    },
    []
  );

  const selectedChalet = useMemo(
    () =>
      allDisplayChalets.find((c) => c.id === selectedChaletId) ??
      overviewDisplayChalets.find((c) => c.id === selectedChaletId) ??
      null,
    [allDisplayChalets, overviewDisplayChalets, selectedChaletId]
  );

  const selectedHostTarget = useMemo<AdvertiserProfileTarget | null>(() => {
    if (!selectedHostKey) return null;
    const pool = allDisplayChalets.length > 0 ? allDisplayChalets : overviewDisplayChalets;
    return resolveBrokerTargetFromSlug(pool, selectedHostKey);
  }, [allDisplayChalets, overviewDisplayChalets, selectedHostKey]);

  useEffect(() => {
    if (selectedChalet) {
      applyDynamicChaletMeta(selectedChalet);
      return;
    }
    if (selectedHostTarget) {
      const hostPool = allDisplayChalets.length > 0 ? allDisplayChalets : overviewDisplayChalets;
      const hostUnits = hostPool.filter((c) => {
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
    if (activeSeoRoute) {
      applySeoLandingMeta(activeSeoRoute, lang);
      return;
    }
    if (activeSection === 'privacy') {
      applyStaticPageMeta(
        isEn ? 'Privacy Policy — AgzStay' : 'سياسة الخصوصية وحماية البيانات — AgzStay',
        isEn
          ? 'How AgzStay protects your personal and advertiser contact details.'
          : 'سياسة الخصوصية وحماية البيانات الشخصية وأرقام التواصل في منصة AgzStay.',
        '/privacy'
      );
      return;
    }
    if (activeSection === 'terms') {
      applyStaticPageMeta(
        isEn
          ? 'Terms of Use & Disclaimer — AgzStay'
          : 'الشروط والأحكام وإخلاء المسؤولية — AgzStay',
        isEn
          ? 'AgzStay classifieds marketplace terms, pre-deposit safety rules, and disclaimer.'
          : 'شروط استخدام منصة AgzStay وإخلاء المسؤولية بكونها منصة إعلانات مبوبة وتواصل مباشر.',
        '/terms'
      );
      return;
    }
    if (activeSection === 'not-found') {
      applyStaticPageMeta(
        isEn ? 'Page Not Found (404) — AgzStay' : 'الصفحة غير موجودة (404) — AgzStay',
        isEn ? 'The requested page could not be found on AgzStay.' : 'الصفحة المطلوبة غير متاحة على AgzStay.',
        '/404'
      );
      return;
    }
    resetDefaultMeta();
  }, [
    activeSection,
    activeSeoRoute,
    allDisplayChalets,
    isEn,
    lang,
    overviewDisplayChalets,
    selectedChalet,
    selectedHostTarget,
  ]);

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

  const handleToggleCompare = useCallback(
    (id: string) => {
      setCompareIds((prev) => {
        if (prev.includes(id)) {
          setCompareNotice('');
          return prev.filter((item) => item !== id);
        }
        if (prev.length >= 3) {
          setCompareNotice(
            isEn
              ? 'You can compare up to 3 units at once.'
              : 'يمكنك إضافة ٣ وحدات كحد أقصى في جدول المقارنة.'
          );
          window.setTimeout(() => setCompareNotice(''), 3000);
          return prev;
        }
        setCompareNotice('');
        return [...prev, id];
      });
    },
    [isEn]
  );

  const shortlistedChalets = useMemo(
    () =>
      shortlistIds
        .map((id) => allDisplayChalets.find((c) => c.id === id))
        .filter((item): item is Chalet => Boolean(item)),
    [allDisplayChalets, shortlistIds]
  );

  const handleToggleShortlist = useCallback(
    (id: string) => {
      setShortlistIds((prev) => {
        if (prev.includes(id)) {
          return prev.filter((item) => item !== id);
        }
        if (prev.length >= 12) {
          setCompareNotice(
            isEn
              ? 'You can add up to 12 units per Smart Shortlist link.'
              : 'يمكنك إضافة حتى ١٢ وحدة في رابط الترشيح الواحد.'
          );
          window.setTimeout(() => setCompareNotice(''), 3000);
          return prev;
        }
        return sanitizeShortlistIds([...prev, id]);
      });
    },
    [isEn]
  );

  const filteredChalets = useMemo(
    () => filterAndSortChalets(allDisplayChalets, filters, favorites),
    [allDisplayChalets, favorites, filters]
  );

  const nearbyAlternatives = useMemo(() => {
    const candidatePool =
      overviewDisplayChalets.length > 0 ? overviewDisplayChalets : allDisplayChalets;
    return filteredChalets.length === 0 && candidatePool.length > 0
      ? findNearbySimilarAlternatives(candidatePool, filters, 6)
      : [];
  }, [allDisplayChalets, filteredChalets.length, filters, overviewDisplayChalets]);

  const visibleChalets = useMemo(
    () => filteredChalets.slice(0, visibleCount),
    [filteredChalets, visibleCount]
  );

  const popularDestinations = useMemo(() => {
    const activeUnits = overviewDisplayChalets.filter((c) => c.availabilityStatus === 'active');
    const findImage = (matcher: (c: Chalet) => boolean, fallback: string) =>
      activeUnits.find((c) => matcher(c) && c.images[0])?.images[0] || fallback;

    const northCoastUnits = activeUnits.filter((c) => c.city.includes('الساحل الشمالي'));
    const alameinUnits = activeUnits.filter(
      (c) => c.areaOrVillage.includes('العلمين') || c.title.includes('العلمين')
    );
    const sokhnaUnits = activeUnits.filter((c) => c.city === 'العين السخنة');
    const hurghadaUnits = activeUnits.filter((c) => c.governorate === 'البحر الأحمر');
    const rasSudrUnits = activeUnits.filter(
      (c) => c.city === 'رأس سدر' || c.areaOrVillage.includes('رأس سدر')
    );

    return [
      {
        id: 'north-coast',
        label: isEn ? 'North Coast' : 'الساحل الشمالي',
        subtitle: isEn ? 'Marassi, Hacienda, Sidi Abdelrahman' : 'مراسي، هاسيندا، سيدي عبد الرحمن',
        count: northCoastUnits.length,
        upcoming: false,
        image: findImage(
          (c) => c.city.includes('الساحل الشمالي'),
          'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=75'
        ),
        apply: () => {
          setShowAllListings(true);
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'vacation',
            governorate: 'مطروح',
            city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
          });
        },
        isActive: filters.governorate === 'مطروح' && filters.city.includes('الساحل الشمالي'),
      },
      {
        id: 'ain-sokhna',
        label: isEn ? 'Ain Sokhna' : 'العين السخنة',
        subtitle: isEn ? 'Il Monte Galala, Porto, Stella' : 'المونت جلالة، بورتو، ستيلا',
        count: sokhnaUnits.length,
        upcoming: false,
        image: findImage(
          (c) => c.city === 'العين السخنة',
          'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=75'
        ),
        apply: () => {
          setShowAllListings(true);
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'vacation',
            governorate: 'السويس',
            city: 'العين السخنة',
          });
        },
        isActive: filters.governorate === 'السويس' && filters.city === 'العين السخنة',
      },
      {
        id: 'hurghada',
        label: isEn ? 'Hurghada & El Gouna' : 'الغردقة والجونة',
        subtitle: isEn ? 'Red Sea beaches & lagoons' : 'الممشى السياحي، سهل حشيش، الجونة',
        count: hurghadaUnits.length,
        upcoming: hurghadaUnits.length === 0,
        image: findImage(
          (c) => c.governorate === 'البحر الأحمر',
          'https://images.unsplash.com/photo-1584132967334-10e028bd69f7?auto=format&fit=crop&w=800&q=75'
        ),
        apply: () => {
          setShowAllListings(true);
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'vacation',
            governorate: 'البحر الأحمر',
            city: 'الكل',
          });
        },
        isActive: filters.governorate === 'البحر الأحمر',
      },
      {
        id: 'new-alamein',
        label: isEn ? 'New Alamein' : 'العلمين الجديدة',
        subtitle: isEn ? 'Alamein Towers & Corniche' : 'أبراج العلمين والممشى السياحي',
        count: alameinUnits.length,
        upcoming: alameinUnits.length === 0,
        image: findImage(
          (c) => c.areaOrVillage.includes('العلمين') || c.title.includes('العلمين'),
          'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=800&q=75'
        ),
        apply: () => {
          setShowAllListings(true);
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'vacation',
            governorate: 'مطروح',
            city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
            areaOrVillage: 'العلمين الجديدة',
          });
        },
        isActive: filters.areaOrVillage === 'العلمين الجديدة',
      },
      {
        id: 'ras-sudr',
        label: isEn ? 'Ras Sudr' : 'رأس سدر',
        subtitle: isEn ? 'Kitesurfing & Red Sea chalets' : 'لا هاسيندا، موسى كوست، بلو لاجون',
        count: rasSudrUnits.length,
        upcoming: rasSudrUnits.length === 0,
        image: findImage(
          (c) => c.governorate === 'جنوب سيناء',
          'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&w=800&q=75'
        ),
        apply: () => {
          if (rasSudrUnits.length === 0) return;
          setShowAllListings(true);
          setFilters({
            ...DEFAULT_FILTERS,
            rentalSegment: 'vacation',
            governorate: 'جنوب سيناء',
            city: 'رأس سدر',
          });
        },
        isActive: filters.governorate === 'جنوب سيناء' && filters.city === 'رأس سدر',
      },
    ];
  }, [
    filters.areaOrVillage,
    filters.city,
    filters.governorate,
    isEn,
    overviewDisplayChalets,
  ]);

  const featuredHomeUnits = useMemo(() => {
    const active = overviewDisplayChalets.filter((c) => c.availabilityStatus === 'active');
    const featured = active.filter((c) => c.isFeatured);
    return featured.slice(0, 3);
  }, [overviewDisplayChalets]);

  const latestHomeUnits = useMemo(() => {
    const active = overviewDisplayChalets.filter((c) => c.availabilityStatus === 'active');
    const featuredIds = new Set(featuredHomeUnits.map((c) => c.id));
    const sortedByDate = [...active].sort((a, b) => {
      const tsA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tsB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tsB - tsA;
    });
    const nonFeaturedFirst = sortedByDate.filter((c) => !featuredIds.has(c.id));
    return (nonFeaturedFirst.length >= 3 ? nonFeaturedFirst : sortedByDate).slice(0, 3);
  }, [featuredHomeUnits, overviewDisplayChalets]);

  const hasActiveFilters = useMemo(() => hasActiveSearchFilters(filters), [filters]);
  const isBrowseMode =
    hasActiveFilters ||
    showAllListings ||
    viewMode === 'map' ||
    filters.favoritesOnly ||
    Boolean(activeSeoRoute);

  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (filters.favoritesOnly) {
      chips.push({
        key: 'fav',
        label: isEn ? 'Saved Only' : 'المفضلة فقط',
        onRemove: () => setFilters((prev) => ({ ...prev, favoritesOnly: false })),
      });
    }
    if (filters.rentalSegment !== 'all') {
      chips.push({
        key: 'seg',
        label:
          filters.rentalSegment === 'vacation'
            ? isEn
              ? 'Daily / Holiday'
              : 'يومي / مصيفي'
            : isEn
            ? 'Monthly'
            : 'إيجار شهري',
        onRemove: () => setFilters((prev) => ({ ...prev, rentalSegment: 'all' })),
      });
    }
    if (filters.governorate !== 'الكل') {
      chips.push({
        key: 'gov',
        label: localizeGovernorate(filters.governorate, lang),
        onRemove: () =>
          setFilters((prev) => ({
            ...prev,
            governorate: 'الكل',
            city: 'الكل',
            areaOrVillage: 'الكل',
          })),
      });
    }
    if (filters.city !== 'الكل') {
      chips.push({
        key: 'city',
        label: localizeCity(filters.city, lang),
        onRemove: () =>
          setFilters((prev) => ({ ...prev, city: 'الكل', areaOrVillage: 'الكل' })),
      });
    }
    if (filters.areaOrVillage !== 'الكل') {
      chips.push({
        key: 'area',
        label: filters.areaOrVillage,
        onRemove: () => setFilters((prev) => ({ ...prev, areaOrVillage: 'الكل' })),
      });
    }
    if (filters.searchQuery.trim()) {
      chips.push({
        key: 'q',
        label: `"${filters.searchQuery.trim()}"`,
        onRemove: () => setFilters((prev) => ({ ...prev, searchQuery: '' })),
      });
    }
    if (filters.propertyType !== 'الكل') {
      chips.push({
        key: 'type',
        label: localizePropertyType(filters.propertyType, lang),
        onRemove: () => setFilters((prev) => ({ ...prev, propertyType: 'الكل' })),
      });
    }
    if (filters.minPrice !== null || filters.maxPrice !== null) {
      const rangeText =
        filters.minPrice !== null && filters.maxPrice !== null
          ? `${formatCurrency(filters.minPrice, lang)} - ${formatCurrency(filters.maxPrice, lang)}`
          : filters.minPrice !== null
          ? isEn
            ? `From ${formatCurrency(filters.minPrice, lang)}`
            : `من ${formatCurrency(filters.minPrice, lang)}`
          : isEn
          ? `Up to ${formatCurrency(filters.maxPrice!, lang)}`
          : `حتى ${formatCurrency(filters.maxPrice!, lang)}`;
      chips.push({
        key: 'price',
        label: rangeText,
        onRemove: () => setFilters((prev) => ({ ...prev, minPrice: null, maxPrice: null })),
      });
    }
    if (filters.minBedrooms !== null) {
      chips.push({
        key: 'beds',
        label: isEn
          ? `${formatNum(filters.minBedrooms, lang)}+ Beds`
          : `${formatNum(filters.minBedrooms, lang)}+ غرف`,
        onRemove: () => setFilters((prev) => ({ ...prev, minBedrooms: null })),
      });
    }
    if (filters.minBathrooms !== null) {
      chips.push({
        key: 'baths',
        label: isEn
          ? `${formatNum(filters.minBathrooms, lang)}+ Baths`
          : `${formatNum(filters.minBathrooms, lang)}+ حمام`,
        onRemove: () => setFilters((prev) => ({ ...prev, minBathrooms: null })),
      });
    }
    if (filters.minGuests !== null) {
      chips.push({
        key: 'guests',
        label: isEn
          ? `${formatNum(filters.minGuests, lang)}+ Guests`
          : `${formatNum(filters.minGuests, lang)}+ أفراد`,
        onRemove: () => setFilters((prev) => ({ ...prev, minGuests: null })),
      });
    }
    if (filters.minRating !== null) {
      chips.push({
        key: 'rating',
        label: `${formatNum(filters.minRating, lang)}+ ★`,
        onRemove: () => setFilters((prev) => ({ ...prev, minRating: null })),
      });
    }
    if (filters.verifiedOnly) {
      chips.push({
        key: 'verified',
        label: isEn ? 'Verified Only' : 'موثقون فقط',
        onRemove: () => setFilters((prev) => ({ ...prev, verifiedOnly: false })),
      });
    }
    if (filters.instantAvailability) {
      chips.push({
        key: 'instant',
        label: isEn ? 'Instant Booking' : 'حجز فوري',
        onRemove: () => setFilters((prev) => ({ ...prev, instantAvailability: false })),
      });
    }
    if (filters.proximity !== 'all') {
      chips.push({
        key: 'view',
        label: localizeProximity(filters.proximity, lang),
        onRemove: () => setFilters((prev) => ({ ...prev, proximity: 'all' })),
      });
    }
    if (filters.guestPolicy !== 'all') {
      chips.push({
        key: 'policy',
        label: localizeGuestPolicy(filters.guestPolicy, lang),
        onRemove: () => setFilters((prev) => ({ ...prev, guestPolicy: 'all' })),
      });
    }
    if (filters.advertiserRole !== 'الكل') {
      chips.push({
        key: 'role',
        label: localizeAdvertiserRole(filters.advertiserRole, lang),
        onRemove: () => setFilters((prev) => ({ ...prev, advertiserRole: 'الكل' })),
      });
    }
    if (filters.checkInDate && filters.checkOutDate) {
      chips.push({
        key: 'dates',
        label: `${formatDateLocale(filters.checkInDate, lang)} ${isEn ? '→' : '←'} ${formatDateLocale(
          filters.checkOutDate,
          lang
        )}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, checkInDate: '', checkOutDate: '' })),
      });
    }
    for (const am of filters.amenities) {
      chips.push({
        key: `am-${am}`,
        label: localizeAmenity(am, lang),
        onRemove: () =>
          setFilters((prev) => ({
            ...prev,
            amenities: prev.amenities.filter((item) => item !== am),
          })),
      });
    }
    return chips;
  }, [filters, isEn, lang]);

  const handleToggleFavorite = (id: string) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setShowAllListings(false);
    setViewMode('grid');
  };

  const resetHomeAndFilters = () => {
    resetFilters();
    navigateToSection('home');
  };

  const scrollToListings = () => {
    try {
      window.setTimeout(() => {
        document.getElementById('listings-section')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } catch {
      // ignore
    }
  };

  const handleBrowseProperties = () => {
    navigateToSection('home');
    setShowAllListings(true);
    scrollToListings();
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
                return isEn
                  ? 'Invalid Supabase URL format — showing temporary preview units.'
                  : 'صيغة رابط Supabase غير صالحة في الإعدادات — يتم عرض وحدات معاينة مؤقتة.';
              }
              return isEn
                ? `Preview mode: missing ${cfg.missingVars.join(', ')}.`
                : `وضع معاينة مؤقت: لم يتم ضبط ${cfg.missingVars.join(' ، ')} بعد.`;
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
        onBrowseProperties={handleBrowseProperties}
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
            onOpenShortlist={openShortlist}
            onDataChanged={() => void loadChalets(false, { force: true })}
            marketUnits={allDisplayChalets}
            isPasswordRecovery={isPasswordRecovery}
            onPasswordRecoveryComplete={() => setIsPasswordRecovery(false)}
          />
        </Suspense>
      ) : activeSection === 'shortlist' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <ShortlistPage
            ids={shortlistPayload?.ids ?? shortlistIds}
            title={shortlistPayload?.title}
            brokerName={shortlistPayload?.brokerName}
            knownChalets={allDisplayChalets}
            favorites={favorites}
            ambassadorOwnerIds={new Set(ambassadorOwnerIds)}
            onToggleFavorite={handleToggleFavorite}
            onSelectChalet={(item) => openChaletDetail(item.id)}
            onBackHome={() => navigateToSection('home')}
          />
        </Suspense>
      ) : activeSection === 'admin' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <AdminDashboard
            onNavigate={navigateToSection}
            onDataChanged={() => void loadChalets(false, { force: true })}
          />
        </Suspense>
      ) : activeSection === 'privacy' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <PrivacyPolicyPage onNavigate={navigateToSection} />
        </Suspense>
      ) : activeSection === 'terms' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <TermsOfUsePage onNavigate={navigateToSection} />
        </Suspense>
      ) : activeSection === 'not-found' ? (
        <Suspense fallback={<LazySectionLoader />}>
          <NotFoundPage
            onGoHome={resetHomeAndFilters}
            onExploreUnits={handleBrowseProperties}
            onNavigate={navigateToSection}
          />
        </Suspense>
      ) : (
        <>
          {activeSeoRoute ? (
            <section
              data-testid={`seo-landing-banner-${activeSeoRoute.slug}`}
              className="border-b border-stone-200/80 bg-white py-8 sm:py-10"
            >
              <div className="mx-auto max-w-7xl px-4 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4A373]/70 bg-[#FAF6F0] px-3 py-1 text-xs font-bold text-[#0B3954]">
                    <MapPin className="h-3.5 w-3.5 text-[#D4A373]" />
                    <span>{isEn ? activeSeoRoute.labelEn : activeSeoRoute.labelAr}</span>
                  </span>

                  <button
                    type="button"
                    onClick={resetHomeAndFilters}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-bold text-[#0B3954] transition hover:border-[#D4A373]"
                  >
                    <Home className="h-3.5 w-3.5 text-[#D4A373]" />
                    <span>{isEn ? 'All Egypt Destinations' : 'كل مناطق مصر'}</span>
                  </button>
                </div>

                <h1 className="mt-4 text-2xl font-bold text-[#0B3954] sm:text-3xl">
                  {isEn ? activeSeoRoute.headlineEn : activeSeoRoute.headlineAr}
                </h1>
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#6B7280]">
                  {isEn ? activeSeoRoute.subtitleEn : activeSeoRoute.subtitleAr}
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  {(isEn ? activeSeoRoute.highlightsEn : activeSeoRoute.highlightsAr).map((item) => (
                    <span
                      key={item}
                      className="rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 py-1 text-xs font-semibold text-[#1F2937]"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            </section>
          ) : null}

          {/* 2 & 3. Hero Section + ONE Unified Main Search Engine */}
          <HeroSearch
            filters={filters}
            allChalets={overviewDisplayChalets}
            favorites={favorites}
            onApplyFilters={(nextFilters, opts) => {
              setFilters(nextFilters);
              setShowAllListings(true);
              if (opts?.scrollToResults) {
                scrollToListings();
              }
            }}
            onOpenRentalRequest={() => setIsRentalRequestOpen(true)}
            onReset={resetFilters}
          />

          <main className="mx-auto w-full max-w-7xl flex-1 space-y-14 px-4 py-10 sm:px-6 sm:py-12">
            {loadError && (
              <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-xs font-bold text-red-800 shadow-xs"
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
                    <span>
                      {isRefreshing
                        ? isEn
                          ? 'Refreshing...'
                          : 'جاري التحديث...'
                        : isEn
                        ? 'Retry'
                        : 'إعادة المحاولة'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSupportModal()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B3954] shadow-xs hover:bg-stone-50"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Contact Support' : 'تواصل معنا'}</span>
                  </button>
                </div>
              </div>
            )}

            {isUsingFallbackDemos && (
              <div
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#D4A373]/60 bg-white px-5 py-4 text-xs shadow-xs sm:flex-row sm:items-center"
                role="status"
              >
                <div className="flex items-start gap-3">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#D4A373]" />
                  <div>
                    <p className="font-bold text-[#0B3954]">
                      {isEn ? 'Showing Sample Preview Units' : 'عرض وحدات معاينة مؤقتة'}
                    </p>
                    <p className="mt-1 leading-relaxed text-[#6B7280]">
                      {isEn
                        ? 'No published listings yet, so sample units are displayed for testing search and filters.'
                        : 'لا توجد وحدات منشورة بعد، لذا نعرض نماذج معاينة في أبرز المناطق لتجربة البحث والتصفية.'}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => void loadChalets(false, { force: true })}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5 font-semibold text-[#0B3954] hover:bg-stone-100"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>{isEn ? 'Refresh' : 'تحديث'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHideFallbackDemos(true)}
                    className="inline-flex min-h-[36px] items-center rounded-xl px-2.5 py-1.5 font-semibold text-[#6B7280] hover:bg-stone-100"
                  >
                    {isEn ? 'Hide' : 'إخفاء'}
                  </button>
                </div>
              </div>
            )}

            {/* Selected Filter Chips Bar (One Source of Truth) */}
            {activeFilterChips.length > 0 && (
              <div
                data-testid="active-filter-chips"
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200/80 bg-white px-4 py-3 shadow-2xs"
              >
                <span className="text-xs font-bold text-[#0B3954]">
                  {isEn ? 'Active Filters:' : 'الفلاتر المطبقة:'}
                </span>
                {activeFilterChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onRemove}
                    aria-label={isEn ? `Remove filter: ${chip.label}` : `إزالة الفلتر: ${chip.label}`}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#D4A373]/70 bg-[#FAF6F0] px-3 py-1 text-xs font-bold text-[#0B3954] transition hover:bg-[#F3E9D8]"
                  >
                    <span>{chip.label}</span>
                    <X className="h-3.5 w-3.5 text-[#6B7280]" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-stone-200 px-3 py-1 text-xs font-semibold text-[#6B7280] transition hover:border-[#0B3954] hover:text-[#0B3954]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{isEn ? 'Reset All' : 'مسح الكل'}</span>
                </button>
              </div>
            )}

            {/* Curated Homepage Hierarchy OR Filtered Search Results */}
            {!isBrowseMode && !isInitialLoading ? (
              <>
                {/* 4. Popular Locations (Single Consolidated Section) */}
                <section aria-label={isEn ? 'Popular Destinations' : 'الوجهات الأكثر طلباً'}>
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-[#0B3954] sm:text-2xl">
                        {isEn ? 'Popular Destinations in Egypt' : 'الوجهات الأكثر طلباً في مصر'}
                      </h2>
                      <p className="mt-1 text-xs text-[#6B7280] sm:text-sm">
                        {isEn
                          ? 'Choose a coastal destination to view verified units directly'
                          : 'اختر وجهتك المفضلة للوصول الفوري إلى الوحدات المتاحة'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    {popularDestinations.map((dest) => (
                      <button
                        key={dest.id}
                        type="button"
                        disabled={dest.upcoming}
                        onClick={() => {
                          dest.apply();
                          scrollToListings();
                        }}
                        className={`group relative flex h-48 flex-col justify-end overflow-hidden rounded-2xl border p-4 text-start shadow-xs transition ${
                          dest.upcoming
                            ? 'cursor-default border-stone-200/80 opacity-85'
                            : 'border-stone-200/70 hover:-translate-y-0.5 hover:border-[#D4A373] hover:shadow-md'
                        }`}
                      >
                        <img
                          src={dest.image}
                          alt={dest.label}
                          loading="lazy"
                          className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0B3954]/90 via-[#0B3954]/35 to-transparent" />
                        <div className="relative z-10 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-[#0B3954]">
                            <MapPin className="h-3 w-3 text-[#D4A373]" />
                            {dest.upcoming
                              ? isEn
                                ? 'Coming Soon'
                                : 'قريباً'
                              : isEn
                              ? `${dest.count} units`
                              : `${dest.count.toLocaleString('ar-EG')} وحدة`}
                          </span>
                        </div>
                        <div className="relative z-10 mt-2 text-white">
                          <span className="block text-base font-bold">{dest.label}</span>
                          <span className="mt-0.5 block line-clamp-1 text-[11px] text-slate-200">
                            {dest.subtitle}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                {/* 5. Featured Properties */}
                {featuredHomeUnits.length > 0 && (
                  <section aria-label={isEn ? 'Featured Properties' : 'وحدات مميزة'}>
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-bold text-[#0B3954] sm:text-2xl">
                          {isEn ? 'Featured Stays' : 'وحدات مميزة مختارة'}
                        </h2>
                        <p className="mt-1 text-xs text-[#6B7280] sm:text-sm">
                          {isEn
                            ? 'Top rated holiday homes with direct advertiser contact'
                            : 'مختارات عالية التقييم بتفاصيل كاملة وتواصل مباشر مع المعلن'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAllListings(true);
                          scrollToListings();
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-stone-200/80 bg-white px-4 py-2 text-xs font-bold text-[#0B3954] shadow-2xs transition hover:border-[#D4A373]"
                      >
                        <span>{isEn ? 'View All' : 'عرض الكل'}</span>
                        {isEn ? (
                          <ChevronRight className="h-4 w-4" />
                        ) : (
                          <ChevronLeft className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {featuredHomeUnits.map((property) => (
                        <PropertyCard
                          key={`feat-${property.id}`}
                          property={property}
                          isFavorite={favorites.includes(property.id)}
                          isCompared={compareIds.includes(property.id)}
                          isShortlisted={shortlistIds.includes(property.id)}
                          ambassadorOwnerIds={ambassadorOwnerIds}
                          onToggleFavorite={handleToggleFavorite}
                          onToggleCompare={handleToggleCompare}
                          onToggleShortlist={handleToggleShortlist}
                          onOpenHostProfile={handleOpenHostProfileFromChalet}
                          onRatingUpdated={handleRatingUpdated}
                          onSelect={(item) => openChaletDetail(item.id)}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* 6. Latest Listings (Deduplicated from Featured) */}
                {latestHomeUnits.length > 0 && (
                  <section id="listings-section" aria-label={isEn ? 'Latest Listings' : 'أحدث الوحدات'}>
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-bold text-[#0B3954] sm:text-2xl">
                          {isEn ? 'Latest Listings' : 'أحدث الوحدات المضافة'}
                        </h2>
                        <p className="mt-1 text-xs text-[#6B7280] sm:text-sm">
                          {isEn
                            ? 'Recently published chalets and apartments sorted by creation date'
                            : 'وحدات مضافة حديثاً ومرتبة حسب تاريخ الإدراج'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFilters((prev) => ({ ...prev, sortBy: 'newest' }));
                          setShowAllListings(true);
                          scrollToListings();
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#0B3954] px-4 py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-[#082B40]"
                      >
                        <span>{isEn ? 'View All Units' : 'عرض كل الوحدات'}</span>
                        {isEn ? (
                          <ChevronRight className="h-4 w-4" />
                        ) : (
                          <ChevronLeft className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {latestHomeUnits.map((property) => (
                        <PropertyCard
                          key={`latest-${property.id}`}
                          property={property}
                          isFavorite={favorites.includes(property.id)}
                          isCompared={compareIds.includes(property.id)}
                          isShortlisted={shortlistIds.includes(property.id)}
                          ambassadorOwnerIds={ambassadorOwnerIds}
                          onToggleFavorite={handleToggleFavorite}
                          onToggleCompare={handleToggleCompare}
                          onToggleShortlist={handleToggleShortlist}
                          onOpenHostProfile={handleOpenHostProfileFromChalet}
                          onRatingUpdated={handleRatingUpdated}
                          onSelect={(item) => openChaletDetail(item.id)}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </>
            ) : (
              /* Consolidated Filtered / Browse All Listings View */
              <section id="listings-section" aria-label={isEn ? 'Search Results' : 'نتائج البحث'}>
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-[#0B3954] sm:text-2xl">
                      {filters.favoritesOnly
                        ? isEn
                          ? 'Your Saved Properties'
                          : 'وحداتك المفضلة'
                        : isEn
                        ? 'Available Units'
                        : 'نتائج البحث والوحدات المتاحة'}
                    </h2>
                    <p className="mt-1 text-xs text-[#6B7280] sm:text-sm">
                      {isInitialLoading
                        ? isEn
                          ? 'Loading units from database...'
                          : 'جاري تحميل الوحدات من قاعدة البيانات...'
                        : isEn
                        ? `Showing ${formatNum(filteredChalets.length, lang)} of ${formatNum(
                            Math.max(allDisplayChalets.length, dbTotalCount),
                            lang
                          )} units`
                        : `عرض ${formatNum(filteredChalets.length, lang)} وحدة مطابقة من إجمالي ${formatNum(
                            Math.max(allDisplayChalets.length, dbTotalCount),
                            lang
                          )}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {!hasActiveFilters && showAllListings && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAllListings(false);
                          setViewMode('grid');
                        }}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-3.5 text-xs font-semibold text-[#0B3954] hover:border-[#D4A373]"
                      >
                        <Home className="h-3.5 w-3.5 text-[#D4A373]" />
                        <span>{isEn ? 'Overview' : 'الواجهة الرئيسية'}</span>
                      </button>
                    )}

                    <div className="flex h-10 items-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-3">
                      <ArrowUpDown className="h-3.5 w-3.5 text-[#6B7280]" />
                      <select
                        aria-label={isEn ? 'Sort Units' : 'ترتيب الوحدات'}
                        value={filters.sortBy}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            sortBy: e.target.value as SortOption,
                          }))
                        }
                        className="bg-transparent text-xs font-semibold text-[#1F2937] focus:outline-none"
                      >
                        <option value="featured">{isEn ? 'Featured First' : 'المميزة أولاً'}</option>
                        <option value="newest">{isEn ? 'Newest First' : 'الأحدث إضافة'}</option>
                        <option value="rating-desc">{isEn ? 'Highest Rated' : 'الأعلى تقييماً'}</option>
                        <option value="price-asc">{isEn ? 'Price: Low to High' : 'الأقل سعراً'}</option>
                        <option value="price-desc">{isEn ? 'Price: High to Low' : 'الأعلى سعراً'}</option>
                      </select>
                    </div>

                    <div
                      className="inline-flex h-10 items-center rounded-xl border border-stone-200/80 bg-white p-1"
                      role="group"
                      aria-label={isEn ? 'View Mode' : 'طريقة العرض'}
                    >
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-semibold transition ${
                          viewMode === 'grid'
                            ? 'bg-[#0B3954] text-white shadow-xs'
                            : 'text-[#6B7280] hover:text-[#1F2937]'
                        }`}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Grid' : 'شبكة'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('map')}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-semibold transition ${
                          viewMode === 'map'
                            ? 'bg-[#0B3954] text-white shadow-xs'
                            : 'text-[#6B7280] hover:text-[#1F2937]'
                        }`}
                      >
                        <MapIcon className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Map' : 'خريطة'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {filters.checkInDate &&
                  filters.checkOutDate &&
                  calculateNightsBetween(filters.checkInDate, filters.checkOutDate) > 0 && (
                    <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D4A373]/60 bg-white px-5 py-3 text-xs shadow-xs">
                      <span className="inline-flex items-center gap-2 font-semibold text-[#0B3954]">
                        <CalendarCheck2 className="h-4 w-4 text-[#D4A373]" />
                        <span>
                          {isEn
                            ? `Selected Dates: ${formatDateLocale(filters.checkInDate, lang)} → ${formatDateLocale(
                                filters.checkOutDate,
                                lang
                              )} (${calculateNightsBetween(filters.checkInDate, filters.checkOutDate)} nights)`
                            : `التواريخ المحددة: ${formatDateLocale(filters.checkInDate, lang)} ← ${formatDateLocale(
                                filters.checkOutDate,
                                lang
                              )} (${calculateNightsBetween(filters.checkInDate, filters.checkOutDate).toLocaleString(
                                'ar-EG'
                              )} ليالٍ)`}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setFilters((prev) => ({ ...prev, checkInDate: '', checkOutDate: '' }))
                        }
                        className="rounded-lg bg-[#FAF9F6] px-3 py-1 font-bold text-[#0B3954] hover:bg-stone-100"
                      >
                        {isEn ? 'Show All Dates' : 'عرض كل التواريخ'}
                      </button>
                    </div>
                  )}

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
                  <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center shadow-xs">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF9F6] text-[#0B3954]">
                      {overviewDisplayChalets.length === 0 && !hasAnyActiveFilter ? (
                        <Home className="h-7 w-7 text-[#D4A373]" />
                      ) : (
                        <Umbrella className="h-7 w-7 text-[#D4A373]" />
                      )}
                    </div>
                    <h3 className="mt-4 text-lg font-bold text-[#1F2937]">
                      {overviewDisplayChalets.length === 0 && !hasAnyActiveFilter
                        ? isEn
                          ? 'No units published yet'
                          : 'لا توجد وحدات منشورة حالياً'
                        : isEn
                        ? 'No units match your current filters'
                        : 'لا توجد وحدات مطابقة لشروط البحث الحالية'}
                    </h3>
                    <p className="mx-auto mt-2 max-w-lg text-sm text-[#6B7280]">
                      {overviewDisplayChalets.length === 0 && !hasAnyActiveFilter
                        ? isEn
                          ? 'Be the first owner or broker to publish a listing on AgzStay and start receiving direct WhatsApp inquiries.'
                          : 'كن أول مالك أو مكتب عقاري ينشر وحدته على AgzStay وابدأ في استقبال استفسارات العملاء مباشرة عبر واتساب.'
                        : isEn
                        ? 'Try adjusting the destination, budget, or dates — or broadcast a unit request.'
                        : 'جرّب تعديل المحافظة أو نطاق السعر أو التواريخ المحددة، أو اطلب ترشيح وحدة مناسبة.'}
                    </p>

                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      {hasAnyActiveFilter && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="min-h-[44px] rounded-xl bg-[#0B3954] px-5 py-2 text-sm font-bold text-white hover:bg-[#082B40]"
                        >
                          {isEn ? 'Clear Filters & Show All' : 'مسح الفلاتر وعرض الكل'}
                        </button>
                      )}
                      {overviewDisplayChalets.length === 0 && !hasAnyActiveFilter && (
                        <button
                          type="button"
                          onClick={() => navigateToSection('owner')}
                          className="min-h-[44px] rounded-xl bg-[#0B3954] px-5 py-2 text-sm font-bold text-white hover:bg-[#082B40]"
                        >
                          {isEn ? 'Publish First Listing' : 'أضف وحدتك الأولى الآن'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsRentalRequestOpen(true)}
                        className="min-h-[44px] rounded-xl border border-[#D4A373] bg-[#FAF6F0] px-4 py-2 text-sm font-bold text-[#0B3954] hover:bg-[#F3E9D8]"
                      >
                        {isEn ? 'Request a Custom Unit Match' : 'اطلب وحدتك ونحن نرشحها لك'}
                      </button>
                      {hideFallbackDemos && dbChalets.length === 0 && allowDemoFallback && (
                        <button
                          type="button"
                          onClick={() => setHideFallbackDemos(false)}
                          className="min-h-[44px] rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-bold text-[#0B3954]"
                        >
                          {isEn ? 'Show Preview Units' : 'عرض وحدات المعاينة'}
                        </button>
                      )}
                    </div>

                    {nearbyAlternatives.length > 0 && (
                      <div
                        data-testid="nearby-similar-alternatives"
                        className="mt-10 border-t border-stone-200/80 pt-8 text-start"
                      >
                        <div className="mb-4">
                          <h4 className="text-base font-bold text-[#0B3954]">
                            {isEn
                              ? 'Nearby similar alternatives within comparable budget'
                              : 'بدائل قريبة متاحة بنفس المواصفات أو بميزانية مقاربة'}
                          </h4>
                          <p className="mt-0.5 text-xs text-[#6B7280]">
                            {isEn
                              ? 'We handpicked the closest available stays matching your trip needs.'
                              : 'اخترنا لك أقرب الوحدات المتاحة حالياً حتى لا تتوقف عن إيجاد وحدتك المناسبة.'}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                          {nearbyAlternatives.map(({ chalet: alt, reasonTag }) => (
                            <div key={alt.id} className="space-y-2">
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#D4A373]/70 bg-[#FAF6F0] px-3 py-1 text-[11px] font-bold text-[#0B3954]">
                                <Sparkles className="h-3 w-3 text-[#D4A373]" />
                                {reasonTag}
                              </span>
                              <PropertyCard
                                property={alt}
                                isFavorite={favorites.includes(alt.id)}
                                isCompared={compareIds.includes(alt.id)}
                                isShortlisted={shortlistIds.includes(alt.id)}
                                ambassadorOwnerIds={ambassadorOwnerIds}
                                onToggleFavorite={handleToggleFavorite}
                                onToggleCompare={handleToggleCompare}
                                onToggleShortlist={handleToggleShortlist}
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
                          isShortlisted={shortlistIds.includes(property.id)}
                          ambassadorOwnerIds={ambassadorOwnerIds}
                          onToggleFavorite={handleToggleFavorite}
                          onToggleCompare={handleToggleCompare}
                          onToggleShortlist={handleToggleShortlist}
                          onOpenHostProfile={handleOpenHostProfileFromChalet}
                          onRatingUpdated={handleRatingUpdated}
                          onSelect={(item) => openChaletDetail(item.id)}
                        />
                      ))}
                    </div>

                    {(visibleChalets.length < filteredChalets.length || hasMoreFromDb) && (
                      <div className="mt-8 text-center">
                        <button
                          type="button"
                          disabled={isLoadingMoreBatch}
                          onClick={() => {
                            const nextVisible = visibleCount + CHALETS_PAGE_SIZE;
                            setVisibleCount(nextVisible);
                            if (hasMoreFromDb && nextVisible >= filteredChalets.length) {
                              void loadMoreDbChalets();
                            }
                          }}
                          className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-200/80 bg-white px-6 py-3 text-sm font-bold text-[#0B3954] shadow-xs transition hover:border-[#D4A373] hover:bg-[#FAF9F6] disabled:opacity-60"
                        >
                          {isLoadingMoreBatch && (
                            <RefreshCw className="h-4 w-4 animate-spin text-[#D4A373]" />
                          )}
                          <span>
                            {isLoadingMoreBatch
                              ? isEn
                                ? 'Loading next batch...'
                                : 'جاري تحميل الدفعة التالية...'
                              : visibleChalets.length < filteredChalets.length
                              ? isEn
                                ? `Show More Units (${formatNum(
                                    filteredChalets.length - visibleChalets.length,
                                    lang
                                  )} loaded)`
                                : `عرض المزيد من الوحدات (متبقي ${formatNum(
                                    filteredChalets.length - visibleChalets.length,
                                    lang
                                  )} وحدة)`
                              : isEn
                              ? 'Load More Units'
                              : 'تحميل المزيد من الوحدات'}
                          </span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>
            )}

            {/* 7. Why AgzStay (Concise Trust Section grounded in real platform features) */}
            <section aria-label={isEn ? 'Why AgzStay' : 'لماذا AgzStay'} className="rounded-3xl border border-stone-200/80 bg-white p-6 shadow-xs sm:p-8">
              <div className="mb-6 max-w-2xl">
                <h2 className="text-xl font-bold text-[#0B3954] sm:text-2xl">
                  {isEn ? 'Why Choose AgzStay?' : 'لماذا تختار AgzStay؟'}
                </h2>
                <p className="mt-1 text-xs text-[#6B7280] sm:text-sm">
                  {isEn
                    ? 'A direct, transparent Egyptian rental experience built around real unit verification'
                    : 'تجربة واضحة ومباشرة لاكتشاف وحجز الوحدات في مصر بثقة وشفافية'}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-stone-100 bg-[#FAF9F6] p-4">
                  <BadgeCheck className="h-6 w-6 text-emerald-600" />
                  <h3 className="mt-3 text-sm font-bold text-[#0B3954]">
                    {isEn ? 'Verified Advertisers' : 'معلنون موثقون'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                    {isEn
                      ? 'Owner & broker documents reviewed before verification badges appear.'
                      : 'مراجعة مستندات الملاك والوسطاء وتمييز الحسابات الموثقة داخل النتائج.'}
                  </p>
                </div>

                <div className="rounded-2xl border border-stone-100 bg-[#FAF9F6] p-4">
                  <MessageCircle className="h-6 w-6 text-emerald-600" />
                  <h3 className="mt-3 text-sm font-bold text-[#0B3954]">
                    {isEn ? 'Direct WhatsApp Contact' : 'تواصل مباشر عبر واتساب'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                    {isEn
                      ? 'Coordinate stays, video tours, and availability directly with the advertiser.'
                      : 'التنسيق المباشر مع المعلن وطلب معاينة فيديو قبل التعاقد.'}
                  </p>
                </div>

                <div className="rounded-2xl border border-stone-100 bg-[#FAF9F6] p-4">
                  <Calculator className="h-6 w-6 text-[#D4A373]" />
                  <h3 className="mt-3 text-sm font-bold text-[#0B3954]">
                    {isEn ? 'Clear Pricing & Costs' : 'بيانات وأسعار منظمة'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                    {isEn
                      ? 'Transparent cleaning fees, deposits, and an inclusive trip cost estimator.'
                      : 'عرض واضح لرسوم النظافة والتأمين وحاسبة تقديرية شاملة لتكلفة الرحلة.'}
                  </p>
                </div>

                <div className="rounded-2xl border border-stone-100 bg-[#FAF9F6] p-4">
                  <Star className="h-6 w-6 text-[#D4A373]" />
                  <h3 className="mt-3 text-sm font-bold text-[#0B3954]">
                    {isEn ? 'Verified Reviews' : 'تقييمات موثقة'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                    {isEn
                      ? 'Verified review badges linked to prior bookings or contact inquiries.'
                      : 'تمييز التقييمات الصادرة عن عملاء لديهم حجز أو تواصل فعلي مسجل.'}
                  </p>
                </div>
              </div>
            </section>

            {/* 8. Single Clean Advertiser Call To Action */}
            <section className="rounded-3xl border border-stone-200/70 bg-[#0B3954] p-7 text-white shadow-sm sm:p-9">
              <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
                <div className="max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#D4A373]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>{isEn ? 'For Owners & Real Estate Agencies' : 'للملاك والمكاتب العقارية'}</span>
                  </span>
                  <h3 className="mt-3 text-xl font-bold sm:text-2xl">
                    {isEn
                      ? 'Publish your chalet or apartment and receive direct inquiries'
                      : 'انشر وحدتك الآن واستقبل طلبات المستأجرين مباشرة عبر واتساب'}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">
                    {isEn
                      ? 'Manage calendars, live pricing, and featured packages from one advertiser dashboard.'
                      : 'أدر تقويم التوافر والأسعار وطلبات العملاء بسهولة من بوابة المعلن مع باقات مرنة.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => navigateToSection('owner')}
                    className="min-h-[44px] rounded-xl bg-[#D4A373] px-5 py-2.5 text-sm font-bold text-[#1F2937] transition hover:bg-[#c69362]"
                  >
                    {isEn ? 'Add Listing / Dashboard' : 'أضف وحدتك الآن'}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection('pricing')}
                    className="min-h-[44px] rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
                  >
                    {isEn ? 'View Packages' : 'باقات الإعلان'}
                  </button>
                </div>
              </div>
            </section>
          </main>
        </>
      )}

      {/* 9. Unified Organized Footer */}
      <footer className="mt-auto border-t border-stone-200/80 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B3954] text-white">
                  <Home className="h-4 w-4 text-[#D4A373]" />
                </div>
                <span className="text-lg font-bold text-[#0B3954]">AgzStay — إجازة ستاي</span>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#6B7280]">
                {isEn
                  ? 'Egyptian holiday and residential rental marketplace connecting renters directly with verified owners and brokers.'
                  : 'منصة مصرية للإيجار المباشر للشاليهات والشقق والفيلات في المدن الساحلية والقاهرة الكبرى.'}
              </p>
            </div>

            <div>
              <h4 className="text-xs font-bold text-[#0B3954]">
                {isEn ? 'Navigation' : 'التنقل الرئيسي'}
              </h4>
              <ul className="mt-3 space-y-2 text-xs text-[#6B7280]">
                <li>
                  <button
                    type="button"
                    onClick={resetHomeAndFilters}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'Home' : 'الرئيسية'}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={handleBrowseProperties}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'Browse Units' : 'تصفح الوحدات'}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigateToSection('bookings')}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'My Bookings' : 'حجوزاتي'}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigateToSection('pricing')}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'Packages' : 'الباقات والأسعار'}
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-bold text-[#0B3954]">
                {isEn ? 'Popular Destinations' : 'صفحات المناطق والوجهات'}
              </h4>
              <ul className="mt-3 space-y-2 text-xs text-[#6B7280]">
                {SEO_LANDING_ROUTES.map((route) => (
                  <li key={`footer-seo-${route.slug}`}>
                    <a
                      href={route.path}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateToSection(route.slug);
                      }}
                      className="transition hover:text-[#0B3954]"
                    >
                      {isEn ? route.labelEn : route.labelAr}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-bold text-[#0B3954]">
                {isEn ? 'Advertisers, Support & Legal' : 'المعلنون والدعم والقانونية'}
              </h4>
              <ul className="mt-3 space-y-2 text-xs text-[#6B7280]">
                <li>
                  <button
                    type="button"
                    onClick={() => navigateToSection('owner')}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'Advertiser Dashboard' : 'بوابة المعلن'}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigateToSection('support')}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'Help Center' : 'مركز المساعدة والدعم'}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openSupportModal()}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'Contact Support' : 'تواصل معنا'}
                  </button>
                </li>
                {PUBLIC_SUPPORT_WHATSAPP && (
                  <li>
                    <a
                      href={`https://wa.me/${PUBLIC_SUPPORT_WHATSAPP}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="transition hover:text-[#0B3954]"
                    >
                      {isEn ? 'WhatsApp Support' : 'واتساب الدعم المباشر'}
                    </a>
                  </li>
                )}
                {PUBLIC_SUPPORT_EMAIL && (
                  <li>
                    <a
                      href={`mailto:${PUBLIC_SUPPORT_EMAIL}`}
                      dir="ltr"
                      className="transition hover:text-[#0B3954]"
                    >
                      {PUBLIC_SUPPORT_EMAIL}
                    </a>
                  </li>
                )}
                <li>
                  <a
                    href="/privacy"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateToSection('privacy');
                    }}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'Privacy Policy' : 'سياسة الخصوصية'}
                  </a>
                </li>
                <li>
                  <a
                    href="/terms"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateToSection('terms');
                    }}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'Terms & Disclaimer' : 'شروط الاستخدام وإخلاء المسؤولية'}
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigateToSection('admin')}
                    className="transition hover:text-[#0B3954]"
                  >
                    {isEn ? 'Admin Portal' : 'إدارة المنصة'}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-5 text-[11px] text-[#6B7280]">
            <span>AgzStay — إجازة ستاي © {new Date().getFullYear()}</span>
            <span>
              {isEn
                ? 'Direct coastal & residential rentals classifieds across Egypt'
                : 'منصة إعلانات الإيجار المباشر للشاليهات والشقق في مصر'}
            </span>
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
          className="fixed bottom-20 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs font-bold text-amber-950 shadow-lg"
        >
          {compareNotice}
        </div>
      )}

      {!selectedChalet &&
        shortlistedChalets.length > 0 &&
        (activeSection === 'home' || Boolean(selectedHostTarget)) && (
          <div
            className={`fixed inset-x-0 z-40 mx-auto max-w-4xl px-3 sm:px-6 ${
              comparedChalets.length > 0 ? 'bottom-20' : 'bottom-3'
            }`}
            role="region"
            aria-label={isEn ? 'Smart Shortlist Bar' : 'شريط رابط الترشيح الذكي'}
          >
            <div className="flex flex-col gap-2.5 rounded-2xl border border-[#D4A373] bg-white p-3 text-[#0B3954] shadow-xl sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3954] px-3 py-1 text-xs font-bold text-white">
                  <ListChecks className="h-4 w-4 text-[#D4A373]" />
                  <span>
                    {isEn
                      ? `Smart Shortlist (${formatNum(shortlistedChalets.length, lang)})`
                      : `رابط الترشيح الذكي (${formatNum(shortlistedChalets.length, lang)})`}
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-[#6B7280]">
                  {isEn
                    ? 'Ready to send as one curated client link'
                    : 'جاهز للإرسال للعميل في رابط واحد منسّق'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const url = buildBrokerShortlistUrl({ ids: shortlistIds });
                    void navigator.clipboard?.writeText(url);
                    setCopiedShortlist(true);
                    window.setTimeout(() => setCopiedShortlist(false), 2200);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-[#0B3954] hover:border-[#D4A373]"
                >
                  {copiedShortlist ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[#D4A373]" />
                  )}
                  <span>
                    {copiedShortlist
                      ? isEn
                        ? 'Copied'
                        : 'تم النسخ'
                      : isEn
                      ? 'Copy Link'
                      : 'نسخ الرابط'}
                  </span>
                </button>

                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    buildShortlistWhatsAppMessage({
                      chalets: shortlistedChalets,
                      shareUrl: buildBrokerShortlistUrl({ ids: shortlistIds }),
                      lang,
                    })
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>{isEn ? 'WhatsApp' : 'واتساب'}</span>
                </a>

                <button
                  type="button"
                  onClick={() => openShortlist({ ids: shortlistIds })}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#0B3954] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#082B40]"
                >
                  <span>{isEn ? 'Open' : 'معاينة'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShortlistIds([])}
                  aria-label={isEn ? 'Clear shortlist' : 'مسح الترشيح'}
                  className="inline-flex min-h-[36px] items-center justify-center rounded-xl border border-stone-200 px-2.5 text-xs font-semibold text-[#6B7280] hover:bg-stone-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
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
