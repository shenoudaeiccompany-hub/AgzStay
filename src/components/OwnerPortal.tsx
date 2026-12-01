import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  BellRing,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  Handshake,
  ImagePlus,
  Link2,
  ListChecks,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquareDot,
  Phone,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  User,
  Video,
  X,
} from 'lucide-react';
import {
  ArabicDateRangeField,
  InlineAvailabilityCalendar,
} from '@/components/ArabicCalendarPicker';
import {
  AMENITIES,
  EDITABLE_ADVERTISER_ROLES,
  EDITABLE_PROPERTY_TYPES,
} from '@/data/chalets';
import {
  ALL_GOVERNORATE_NAMES,
  getAreasForCity,
  getCitiesForGovernorate,
} from '@/data/egyptLocations';
import { normalizeEgyptianPhone } from '@/data/subscriptions';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  confirmChaletFreshnessRpc,
  deleteChaletRecord,
  dispatchWebhookAlert,
  ensureOwnerRole,
  fetchActiveRentalRequests,
  fetchBrokerCatalogProfile,
  fetchCoBrokeringMarketplace,
  fetchMyChaletIcalSettings,
  fetchMyCoBrokeringSettings,
  fetchMyOwnerVerification,
  fetchMyProfile,
  fetchMySubscriptionSummary,
  fetchMyWebhookConfig,
  fetchOwnerAiLeadInquiries,
  fetchOwnerChalets,
  fetchOwnerContactRevealStats,
  fetchOwnerViewAnalytics,
  getCurrentAuthUser,
  insertChaletWithContact,
  isValidEgyptianMobile,
  onAuthStateChange,
  saveMyWebhookConfig,
  sendPasswordResetEmail,
  signInWithEmailPassword,
  signInWithGoogleOAuth,
  signOutAuth,
  signUpOwnerAccount,
  submitOwnerVerificationRpc,
  submitRentalRequestOfferRpc,
  syncChaletIcalBlockedDatesRpc,
  updateAiLeadInquiryStatus,
  updateChaletWithContact,
  updateMyPassword,
  updateMyProfile,
  uploadPropertyImagesWithStats,
  uploadVerificationDocumentFile,
  upsertChaletCoBrokeringRpc,
  upsertChaletIcalSettingsRpc,
  upsertChaletPricingRule,
  upsertMyBrokerProfileRpc,
} from '@/services/agzstayRepository';
import type {
  AdvertiserRoleLabel,
  AdvertiserTypeCode,
  AiLeadInquiryRecord,
  AiLeadInquiryStatus,
  AmenityId,
  AuthUserSummary,
  Chalet,
  ChaletIcalSettings,
  CoBrokeringMarketplaceItem,
  CoBrokeringSetting,
  DepositType,
  MySubscriptionSummary,
  OwnerRevealStats,
  OwnerVerificationRecord,
  OwnerViewAnalytics,
  PropertyType,
  RentalRequestRecord,
  RouteSection,
  UserProfile,
  VerificationDocumentType,
} from '@/types/chalet';
import {
  addDaysIso,
  buildOwnerMarketingCopy,
  buildWhatsAppPhoneUrl,
  formatIsoDate,
} from '@/utils/bookingPricing';
import {
  buildBrokerSlug,
  buildSocialMediaListingCopy,
  getBrokerCatalogUrl,
} from '@/utils/brokerCatalog';
import {
  buildBrokerShortlistUrl,
  buildShortlistWhatsAppMessage,
  sanitizeShortlistIds,
} from '@/utils/brokerShortlist';
import {
  extractChaletFeesFromRules,
  formatExtraFeeRuleLines,
} from '@/utils/chaletFilters';
import {
  formatCurrency,
  formatDateLocale,
  formatNum,
  localizeAdvertiserRole,
  localizeAmenity,
  localizeCity,
  localizeGovernorate,
  localizePriceUnit,
  localizePropertyType,
} from '@/utils/i18nHelpers';
import { buildResponsiveImageAttributes } from '@/utils/imageOptimization';
import {
  fetchAndParseRemoteIcalUrl,
  generateChaletIcsString,
  getChaletIcalExportUrl,
  parseIcsBlockedDates,
} from '@/utils/icalSync';
import {
  buildLeadAlertSummary,
  buildTelegramShareUrl,
} from '@/utils/instantAlerts';
import {
  computeOwnerOnboardingChecklist,
  findPotentialDuplicateUnit,
  getListingFreshnessInfo,
  STALE_LISTING_THRESHOLD_DAYS,
} from '@/utils/listingFreshness';
import {
  computeMarketDemandInsights,
  computeSmartPricingInsight,
} from '@/utils/pricingInsights';
import { useLanguage } from '@/utils/useLanguage';

interface OwnerPortalProps {
  onNavigate: (section: RouteSection) => void;
  onDataChanged?: () => void;
  marketUnits?: Chalet[];
  isPasswordRecovery?: boolean;
  onPasswordRecoveryComplete?: () => void;
  onOpenShortlist?: (payload: { ids: string[]; title?: string; brokerName?: string }) => void;
}

interface UnitFormState {
  title: string;
  description: string;
  governorate: string;
  city: string;
  areaOrVillage: string;
  manualLocationMode: boolean;
  manualAreaMode: boolean;
  propertyType: PropertyType;
  advertiserRole: AdvertiserRoleLabel;
  ownerPhone: string;
  priceText: string;
  weekendPriceText: string;
  seasonalPriceText: string;
  seasonalLabel: string;
  seasonalStart: string;
  seasonalEnd: string;
  depositType: DepositType;
  depositValueText: string;
  cleaningFeeText: string;
  securityDepositText: string;
  bedrooms: string;
  bathrooms: string;
  maxGuests: string;
  areaSqmText: string;
  amenities: AmenityId[];
  rulesText: string;
  images: string[];
  manualImageUrl: string;
}

function createEmptyUnitForm(defaultPhone = '', defaultAdvType: AdvertiserTypeCode = 'owner'): UnitFormState {
  const defaultGov = 'مطروح';
  const defaultCity = getCitiesForGovernorate(defaultGov)[0]?.name ?? '';
  const defaultArea = getAreasForCity(defaultGov, defaultCity)[0] ?? '';
  return {
    title: '',
    description: '',
    governorate: defaultGov,
    city: defaultCity,
    areaOrVillage: defaultArea,
    manualLocationMode: false,
    manualAreaMode: false,
    propertyType: 'شاليه',
    advertiserRole: defaultAdvType === 'broker' ? 'مكتب / وسيط' : 'مالك مباشر',
    ownerPhone: defaultPhone,
    priceText: '',
    weekendPriceText: '',
    seasonalPriceText: '',
    seasonalLabel: '',
    seasonalStart: '',
    seasonalEnd: '',
    depositType: 'percent',
    depositValueText: '',
    cleaningFeeText: '',
    securityDepositText: '',
    bedrooms: '2',
    bathrooms: '1',
    maxGuests: '4',
    areaSqmText: '',
    amenities: ['wifi', 'ac'],
    rulesText: '',
    images: [],
    manualImageUrl: '',
  };
}

function unitToFormState(unit: Chalet, fallbackPhone = ''): UnitFormState {
  const govCities = getCitiesForGovernorate(unit.governorate);
  const matchedCity = govCities.some((c) => c.name === unit.city);
  const cityAreas = matchedCity ? getAreasForCity(unit.governorate, unit.city) : [];
  const matchedArea = matchedCity && cityAreas.includes(unit.areaOrVillage);
  const parsedFees = extractChaletFeesFromRules(unit.rules ?? []);
  const effectiveCleaning = unit.cleaningFee ?? parsedFees.cleaningFee;
  const effectiveSecurity = unit.securityDeposit ?? parsedFees.securityDeposit;

  return {
    title: unit.title,
    description: unit.description,
    governorate: unit.governorate || ALL_GOVERNORATE_NAMES[0],
    city: unit.city,
    areaOrVillage: unit.areaOrVillage,
    manualLocationMode: !matchedCity,
    manualAreaMode: matchedCity && Boolean(unit.areaOrVillage) && !matchedArea,
    propertyType: unit.propertyType,
    advertiserRole: unit.advertiserRole,
    ownerPhone: unit.ownerPhone || fallbackPhone,
    priceText: unit.pricePerNight > 0 ? String(unit.pricePerNight) : '',
    weekendPriceText: unit.weekendPrice && unit.weekendPrice > 0 ? String(unit.weekendPrice) : '',
    seasonalPriceText:
      unit.seasonalPrice && unit.seasonalPrice > 0 ? String(unit.seasonalPrice) : '',
    seasonalLabel: unit.seasonalLabel ?? '',
    seasonalStart: unit.seasonalStart ?? '',
    seasonalEnd: unit.seasonalEnd ?? '',
    depositType: unit.depositType,
    depositValueText: unit.depositValue > 0 ? String(unit.depositValue) : '',
    cleaningFeeText: effectiveCleaning > 0 ? String(effectiveCleaning) : '',
    securityDepositText: effectiveSecurity > 0 ? String(effectiveSecurity) : '',
    bedrooms: String(unit.bedrooms || 1),
    bathrooms: String(unit.bathrooms || 1),
    maxGuests: String(unit.maxGuests || 2),
    areaSqmText: unit.areaSqm ? String(unit.areaSqm) : '',
    amenities: unit.amenities ?? [],
    rulesText: parsedFees.displayRules.join('\n'),
    images: unit.images ?? [],
    manualImageUrl: '',
  };
}

export function OwnerPortal({
  onNavigate,
  onDataChanged,
  marketUnits = [],
  isPasswordRecovery = false,
  onPasswordRecoveryComplete,
  onOpenShortlist,
}: OwnerPortalProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  // Supabase Auth form states
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupAdvType, setSignupAdvType] = useState<AdvertiserTypeCode>('owner');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccessNotice, setAuthSuccessNotice] = useState('');

  // Password recovery update state
  const [localRecoveryActive, setLocalRecoveryActive] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingNewPassword, setSavingNewPassword] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');

  // Profile editor toggle
  const [isProfileEditOpen, setIsProfileEditOpen] = useState(false);
  const [editProfileName, setEditProfileName] = useState('');
  const [editProfilePhone, setEditProfilePhone] = useState('');
  const [editProfileAdvType, setEditProfileAdvType] = useState<AdvertiserTypeCode>('owner');
  const [savingProfile, setSavingProfile] = useState(false);

  const [units, setUnits] = useState<Chalet[]>([]);
  const [subSummary, setSubSummary] = useState<MySubscriptionSummary | null>(null);
  const [myVerification, setMyVerification] = useState<OwnerVerificationRecord | null>(null);
  const [revealStats, setRevealStats] = useState<OwnerRevealStats | null>(null);
  const [viewAnalytics, setViewAnalytics] = useState<OwnerViewAnalytics | null>(null);
  const [portfolioFilter, setPortfolioFilter] = useState<'all' | 'active' | 'featured' | 'pending'>('all');
  const [brokerBio, setBrokerBio] = useState('');
  const [savingBrokerBio, setSavingBrokerBio] = useState(false);
  const [copiedCatalogUrl, setCopiedCatalogUrl] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    showUpgradeCta?: boolean;
  } | null>(null);

  // Verification submission form state
  const [isVerificationFormOpen, setIsVerificationFormOpen] = useState(false);
  const [verDocType, setVerDocType] = useState<VerificationDocumentType>('national-id');
  const [verDocNumber, setVerDocNumber] = useState('');
  const [verPhone, setVerPhone] = useState('');
  const [verFile, setVerFile] = useState<File | null>(null);
  const [submittingVerification, setSubmittingVerification] = useState(false);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [form, setForm] = useState<UnitFormState>(() => createEmptyUnitForm());
  const [uploadingImages, setUploadingImages] = useState(false);
  const [savingUnit, setSavingUnit] = useState(false);
  const [duplicateWarningUnit, setDuplicateWarningUnit] = useState<Chalet | null>(null);
  const [confirmSimilarUnit, setConfirmSimilarUnit] = useState(false);

  const [calendarUnitId, setCalendarUnitId] = useState<string | null>(null);
  const [blockStartDate, setBlockStartDate] = useState(() => formatIsoDate(new Date()));
  const [blockEndDate, setBlockEndDate] = useState(() => formatIsoDate(new Date()));
  const [savingCalendar, setSavingCalendar] = useState(false);
  const [copiedMarketingUnitId, setCopiedMarketingUnitId] = useState<string | null>(null);

  // Migration 012: AI Lead Inquiries CRM, Webhook alerts, iCal Sync & Co-Brokering
  const [aiLeadInquiries, setAiLeadInquiries] = useState<AiLeadInquiryRecord[]>([]);
  const [updatingInquiryId, setUpdatingInquiryId] = useState<string | null>(null);
  const [icalSettingsByUnit, setIcalSettingsByUnit] = useState<
    Record<string, ChaletIcalSettings>
  >({});
  const [icalUrlInputs, setIcalUrlInputs] = useState<Record<string, string>>({});
  const [syncingIcalUnitId, setSyncingIcalUnitId] = useState<string | null>(null);
  const [copiedIcalExportUnitId, setCopiedIcalExportUnitId] = useState<string | null>(null);

  const [coBrokeringByUnit, setCoBrokeringByUnit] = useState<Record<string, CoBrokeringSetting>>(
    {}
  );
  const [coBrokeringMarketplace, setCoBrokeringMarketplace] = useState<
    CoBrokeringMarketplaceItem[]
  >([]);
  const [coBrokeringUnitOpenId, setCoBrokeringUnitOpenId] = useState<string | null>(null);
  const [coBrokeringCommissionInputs, setCoBrokeringCommissionInputs] = useState<
    Record<string, string>
  >({});
  const [coBrokeringNoteInputs, setCoBrokeringNoteInputs] = useState<Record<string, string>>({});
  const [savingCoBrokeringUnitId, setSavingCoBrokeringUnitId] = useState<string | null>(null);

  const [ownerWebhookUrl, setOwnerWebhookUrl] = useState('');
  const [ownerWebhookEnabled, setOwnerWebhookEnabled] = useState(false);
  const [savingOwnerWebhook, setSavingOwnerWebhook] = useState(false);
  const [testingOwnerWebhook, setTestingOwnerWebhook] = useState(false);
  const [showOwnerWebhookPanel, setShowOwnerWebhookPanel] = useState(false);

  // Migration 013: Broadcast Rental Requests, Stale Freshness & Lead Alert Copy
  const [rentalRequests, setRentalRequests] = useState<RentalRequestRecord[]>([]);
  const [requestLocationFilter, setRequestLocationFilter] = useState<string>('الكل');
  const [requestMinBudgetFilter, setRequestMinBudgetFilter] = useState<string>('');
  const [requestStatusFilter, setRequestStatusFilter] = useState<'all' | 'pending' | 'handled'>('all');
  const [handledRequestIds, setHandledRequestIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('agzstay_handled_broadcast_requests_v1');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  });
  const [offerChaletByReqId, setOfferChaletByReqId] = useState<Record<string, string>>({});
  const [offerPriceByReqId, setOfferPriceByReqId] = useState<Record<string, string>>({});
  const [offerNoteByReqId, setOfferNoteByReqId] = useState<Record<string, string>>({});
  const [submittingOfferReqId, setSubmittingOfferReqId] = useState<string | null>(null);
  const [sentOfferReqIds, setSentOfferReqIds] = useState<Record<string, boolean>>({});
  const [refreshingFreshnessUnitId, setRefreshingFreshnessUnitId] = useState<string | null>(null);
  const [copiedLeadAlertId, setCopiedLeadAlertId] = useState<string | null>(null);

  // Broker Smart Shortlist Builder
  const [shortlistSelectedIds, setShortlistSelectedIds] = useState<string[]>([]);
  const [shortlistTitle, setShortlistTitle] = useState('');
  const [copiedShortlistLink, setCopiedShortlistLink] = useState(false);

  const loadOwnerData = useCallback(
    async (user: AuthUserSummary | null) => {
      if (!user) return;
      setLoading(true);
      setLoadError('');
      try {
        let profRes = await fetchMyProfile();
        if (profRes.data && profRes.data.role === 'guest') {
          const upgraded = await ensureOwnerRole(profRes.data.advertiserType);
          if (upgraded.data) profRes = upgraded;
        }

        if (profRes.data) {
          setProfile(profRes.data);
          setEditProfileName(profRes.data.name);
          setEditProfilePhone(profRes.data.phone);
          setEditProfileAdvType(profRes.data.advertiserType);
          setVerPhone((prev) => prev || profRes.data?.phone || '');
        }

        const [
          unitsRes,
          subRes,
          verRes,
          statsRes,
          viewsRes,
          brokerProf,
          inquiriesRes,
          icalRes,
          coBrokerRes,
          webhookRes,
          rentalRequestsRes,
        ] = await Promise.all([
          fetchOwnerChalets(),
          fetchMySubscriptionSummary(),
          fetchMyOwnerVerification(),
          fetchOwnerContactRevealStats(),
          fetchOwnerViewAnalytics(),
          fetchBrokerCatalogProfile({ ownerId: user.id }),
          fetchOwnerAiLeadInquiries(),
          fetchMyChaletIcalSettings(),
          fetchMyCoBrokeringSettings(),
          fetchMyWebhookConfig(),
          fetchActiveRentalRequests(),
        ]);

        const loadedUnits = unitsRes.data ?? [];
        if (unitsRes.error) {
          setLoadError(unitsRes.error);
        } else {
          setUnits(loadedUnits);
        }

        if (!subRes.error && subRes.data) {
          setSubSummary(subRes.data);
        }

        if (!verRes.error) {
          setMyVerification(verRes.data);
          if (verRes.data) {
            setVerDocType(verRes.data.documentType);
            setVerDocNumber(verRes.data.documentNumber);
            if (verRes.data.phone) setVerPhone(verRes.data.phone);
          }
        }

        if (!statsRes.error && statsRes.data) {
          setRevealStats(statsRes.data);
        }

        if (!viewsRes.error && viewsRes.data) {
          setViewAnalytics(viewsRes.data);
        }

        if (brokerProf?.bio !== undefined) {
          setBrokerBio(brokerProf.bio);
        }

        if (inquiriesRes.data) {
          setAiLeadInquiries(inquiriesRes.data);
        }

        if (icalRes.data) {
          setIcalSettingsByUnit(icalRes.data);
          const nextUrls: Record<string, string> = {};
          for (const u of loadedUnits) {
            nextUrls[u.id] = icalRes.data[u.id]?.importUrl || u.icalImportUrl || '';
          }
          setIcalUrlInputs(nextUrls);
        }

        if (coBrokerRes.data) {
          setCoBrokeringByUnit(coBrokerRes.data);
          const nextComms: Record<string, string> = {};
          const nextNotes: Record<string, string> = {};
          for (const u of loadedUnits) {
            nextComms[u.id] = String(
              coBrokerRes.data[u.id]?.commissionPercent ?? u.cobrokerCommission ?? 5
            );
            nextNotes[u.id] = coBrokerRes.data[u.id]?.brokerNote ?? '';
          }
          setCoBrokeringCommissionInputs(nextComms);
          setCoBrokeringNoteInputs(nextNotes);
        }

        if (webhookRes.data) {
          setOwnerWebhookUrl(webhookRes.data.webhookUrl);
          setOwnerWebhookEnabled(webhookRes.data.isEnabled);
        }

        if (rentalRequestsRes.data) {
          setRentalRequests(rentalRequestsRes.data);
        }

        const pool = marketUnits.length > 0 ? marketUnits : loadedUnits;
        const marketRes = await fetchCoBrokeringMarketplace(pool);
        if (marketRes.data) {
          setCoBrokeringMarketplace(marketRes.data);
        }
      } finally {
        setLoading(false);
      }
    },
    [marketUnits]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const user = await getCurrentAuthUser();
        if (!active) return;
        setAuthUser(user);
        if (user) {
          await loadOwnerData(user);
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    };
    void init();

    const unsubscribe = onAuthStateChange((user, event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setLocalRecoveryActive(true);
      }
      setAuthUser(user);
      if (user) {
        void loadOwnerData(user);
      } else {
        setProfile(null);
        setUnits([]);
        setSubSummary(null);
        setMyVerification(null);
        setRevealStats(null);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadOwnerData]);

  const maxUnits = subSummary?.maxUnits ?? 1;
  const usedUnitsCount = subSummary ? Math.max(subSummary.usedUnits, units.length) : units.length;
  const remainingUnitsCount = Math.max(0, maxUnits - usedUnitsCount);
  const canAddAnotherUnit = usedUnitsCount < maxUnits;

  const citiesForSelectedGov = useMemo(
    () => getCitiesForGovernorate(form.governorate),
    [form.governorate]
  );
  const areasForSelectedCity = useMemo(
    () => getAreasForCity(form.governorate, form.city),
    [form.governorate, form.city]
  );

  const portfolioCounts = useMemo(() => {
    const active = units.filter((u) => u.availabilityStatus === 'active').length;
    const featured = units.filter((u) => u.isFeatured).length;
    const pending = units.filter((u) => u.availabilityStatus !== 'active').length;
    return { all: units.length, active, featured, pending };
  }, [units]);

  const filteredUnits = useMemo(() => {
    switch (portfolioFilter) {
      case 'active':
        return units.filter((u) => u.availabilityStatus === 'active');
      case 'featured':
        return units.filter((u) => u.isFeatured);
      case 'pending':
        return units.filter((u) => u.availabilityStatus !== 'active');
      case 'all':
      default:
        return units;
    }
  }, [portfolioFilter, units]);

  const myCatalogSlug = useMemo(
    () => buildBrokerSlug(profile?.name || authUser?.email || 'broker', authUser?.id),
    [authUser?.email, authUser?.id, profile?.name]
  );
  const myCatalogUrl = useMemo(() => getBrokerCatalogUrl(myCatalogSlug), [myCatalogSlug]);

  const marketDemandInsights = useMemo(
    () =>
      computeMarketDemandInsights(
        marketUnits.length > 0 ? marketUnits : units,
        units
      ),
    [marketUnits, units]
  );

  const generalLeadInquiries = useMemo(
    () => aiLeadInquiries.filter((inq) => inq.source !== 'video_tour'),
    [aiLeadInquiries]
  );

  const videoTourInquiries = useMemo(
    () => aiLeadInquiries.filter((inq) => inq.source === 'video_tour'),
    [aiLeadInquiries]
  );

  const shortlistPool = useMemo(() => {
    const map = new Map<string, { chalet: Chalet; source: 'own' | 'cobroker' }>();
    for (const u of units) {
      map.set(u.id, { chalet: u, source: 'own' });
    }
    for (const item of coBrokeringMarketplace) {
      if (!map.has(item.chalet.id)) {
        map.set(item.chalet.id, { chalet: item.chalet, source: 'cobroker' });
      }
    }
    return Array.from(map.values());
  }, [coBrokeringMarketplace, units]);

  const shortlistSelectedChalets = useMemo(
    () =>
      shortlistSelectedIds
        .map((id) => shortlistPool.find((item) => item.chalet.id === id)?.chalet)
        .filter((u): u is Chalet => Boolean(u)),
    [shortlistPool, shortlistSelectedIds]
  );

  const shortlistUrl = useMemo(
    () =>
      buildBrokerShortlistUrl({
        ids: shortlistSelectedIds,
        title: shortlistTitle.trim() || undefined,
        brokerName: profile?.name || authUser?.email || undefined,
      }),
    [authUser?.email, profile?.name, shortlistSelectedIds, shortlistTitle]
  );

  const shortlistWhatsAppUrl = useMemo(() => {
    if (shortlistSelectedChalets.length === 0) return '';
    const msg = buildShortlistWhatsAppMessage({
      chalets: shortlistSelectedChalets,
      shareUrl: shortlistUrl,
      title: shortlistTitle.trim() || undefined,
      brokerName: profile?.name || authUser?.email || undefined,
      lang,
    });
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [
    authUser?.email,
    lang,
    profile?.name,
    shortlistSelectedChalets,
    shortlistTitle,
    shortlistUrl,
  ]);

  const handleToggleShortlistUnit = (unitId: string) => {
    setShortlistSelectedIds((prev) =>
      prev.includes(unitId)
        ? prev.filter((id) => id !== unitId)
        : sanitizeShortlistIds([...prev, unitId])
    );
  };

  const handleCopyShortlistLink = async () => {
    if (shortlistSelectedIds.length === 0) return;
    try {
      await navigator.clipboard?.writeText(shortlistUrl);
    } catch {
      // ignore clipboard errors
    }
    setCopiedShortlistLink(true);
    window.setTimeout(() => setCopiedShortlistLink(false), 2400);
  };

  const requestGovernorateOptions = useMemo(
    () => Array.from(new Set(rentalRequests.map((r) => r.governorate).filter(Boolean))),
    [rentalRequests]
  );

  const filteredRentalRequests = useMemo(() => {
    const minBudgetNum = Number(requestMinBudgetFilter) || 0;
    return rentalRequests.filter((req) => {
      if (
        requestLocationFilter !== 'الكل' &&
        req.governorate !== requestLocationFilter
      ) {
        return false;
      }
      if (minBudgetNum > 0 && req.maxBudget > 0 && req.maxBudget < minBudgetNum) {
        return false;
      }
      const isHandled =
        handledRequestIds.includes(req.id) ||
        Boolean(sentOfferReqIds[req.id]) ||
        Boolean(req.offers?.some((o) => o.hostId === authUser?.id));
      if (requestStatusFilter === 'handled' && !isHandled) return false;
      if (requestStatusFilter === 'pending' && isHandled) return false;
      return true;
    });
  }, [
    authUser?.id,
    handledRequestIds,
    rentalRequests,
    requestLocationFilter,
    requestMinBudgetFilter,
    requestStatusFilter,
    sentOfferReqIds,
  ]);

  const toggleHandledRequest = (requestId: string) => {
    setHandledRequestIds((prev) => {
      const next = prev.includes(requestId)
        ? prev.filter((id) => id !== requestId)
        : [...prev, requestId];
      try {
        window.localStorage.setItem('agzstay_handled_broadcast_requests_v1', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccessNotice('');
    setAuthSubmitting(true);

    try {
      if (authMode === 'forgot') {
        const res = await sendPasswordResetEmail(authEmail, '/owner');
        if (res.error) {
          setAuthError(res.error);
          return;
        }
        setAuthSuccessNotice(
          isEn
            ? 'A password reset link has been sent to your email. Open it to set a new password.'
            : 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني. افتح الرابط لإعادة تعيين كلمة المرور.'
        );
        setAuthMode('login');
        return;
      }

      if (authMode === 'login') {
        const res = await signInWithEmailPassword(authEmail, authPassword);
        if (res.error || !res.data) {
          setAuthError(res.error ?? (isEn ? 'Unable to sign in.' : 'تعذر تسجيل الدخول.'));
          return;
        }
        setAuthUser(res.data);
        await loadOwnerData(res.data);
      } else {
        if (signupName.trim().length < 3) {
          setAuthError(
            isEn
              ? 'Please enter your full name (at least 3 characters).'
              : 'يرجى إدخال الاسم ثلاثياً على الأقل.'
          );
          return;
        }
        if (!isValidEgyptianMobile(signupPhone)) {
          setAuthError(
            isEn
              ? 'Please enter a valid Egyptian mobile number starting with 010, 011, 012, or 015.'
              : 'يرجى إدخال رقم هاتف مصري صحيح يبدأ بـ 010 أو 011 أو 012 أو 015.'
          );
          return;
        }
        const res = await signUpOwnerAccount({
          email: authEmail,
          password: authPassword,
          name: signupName,
          phone: signupPhone,
          advertiserType: signupAdvType,
        });
        if (res.error || !res.data) {
          setAuthError(
            res.error ?? (isEn ? 'Unable to create your new account.' : 'تعذر إنشاء الحساب الجديد.')
          );
          return;
        }
        if (res.data.needsEmailConfirmation) {
          setAuthSuccessNotice(
            isEn
              ? 'Account created! Please check your email for the confirmation link, then sign in.'
              : 'تم إنشاء حسابك بنجاح! يرجى فتح رسالة التأكيد المرسلة إلى بريدك الإلكتروني ثم تسجيل الدخول.'
          );
          setAuthMode('login');
          return;
        }
        setAuthUser(res.data.user);
        await loadOwnerData(res.data.user);
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGoogleOAuthLogin = async () => {
    setAuthError('');
    setAuthSuccessNotice('');
    setAuthSubmitting(true);
    try {
      const res = await signInWithGoogleOAuth('/owner');
      if (res.error) {
        setAuthError(res.error);
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const showRecoveryCard = isPasswordRecovery || localRecoveryActive;

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError('');
    if (newPassword.length < 6) {
      setRecoveryError(
        isEn
          ? 'New password must be at least 6 characters.'
          : 'كلمة المرور الجديدة يجب أن تتكون من ٦ أحرف على الأقل.'
      );
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setRecoveryError(isEn ? 'Passwords do not match.' : 'كلمتا المرور غير متطابقتين.');
      return;
    }
    setSavingNewPassword(true);
    try {
      const res = await updateMyPassword(newPassword);
      if (res.error) {
        setRecoveryError(res.error);
        return;
      }
      setNewPassword('');
      setConfirmNewPassword('');
      setLocalRecoveryActive(false);
      onPasswordRecoveryComplete?.();
      try {
        if (window.location.hash.includes('type=recovery')) {
          window.history.replaceState(null, '', window.location.pathname);
        }
      } catch {
        // ignore
      }
      setFeedback({
        type: 'success',
        text: isEn ? 'New password updated successfully.' : 'تم تعيين كلمة المرور الجديدة بنجاح.',
      });
    } finally {
      setSavingNewPassword(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;
    if (editProfileName.trim().length < 3) {
      setFeedback({
        type: 'error',
        text: isEn ? 'Please enter a valid name (at least 3 characters).' : 'يرجى إدخال الاسم ثلاثياً على الأقل.',
      });
      return;
    }
    setSavingProfile(true);
    setFeedback(null);
    try {
      const res = await updateMyProfile({
        name: editProfileName,
        phone: editProfilePhone,
        advertiserType: editProfileAdvType,
      });
      if (res.error || !res.data) {
        setFeedback({
          type: 'error',
          text: res.error ?? (isEn ? 'Unable to update profile.' : 'تعذر تحديث بيانات الملف الشخصي.'),
        });
        return;
      }
      setProfile(res.data);
      await ensureOwnerRole(res.data.advertiserType);
      setIsProfileEditOpen(false);
      setFeedback({
        type: 'success',
        text: isEn ? 'Account profile updated successfully.' : 'تم تحديث بيانات حسابك بنجاح.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    await signOutAuth();
    setAuthUser(null);
    setProfile(null);
    setUnits([]);
    setSubSummary(null);
    setMyVerification(null);
    setRevealStats(null);
    setIsVerificationFormOpen(false);
    setIsFormOpen(false);
    setEditingUnitId(null);
    setFeedback(null);
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;
    if (!isSupabaseConfigured) {
      setFeedback({
        type: 'error',
        text: isEn
          ? 'Database connection is not configured in this environment.'
          : 'الاتصال بقاعدة البيانات غير مهيأ في هذه البيئة.',
      });
      return;
    }
    const normalizedPhone = normalizeEgyptianPhone(verPhone || profile?.phone || '');
    if (!isValidEgyptianMobile(normalizedPhone)) {
      setFeedback({
        type: 'error',
        text: isEn
          ? 'Please enter a valid Egyptian mobile number for verification.'
          : 'يرجى إدخال رقم هاتف مصري صحيح لتوثيق الحساب.',
      });
      return;
    }
    if (!verFile) {
      setFeedback({
        type: 'error',
        text: isEn
          ? 'Please attach a clear image or PDF of your verification document.'
          : 'يرجى إرفاق صورة واضحة أو ملف PDF لمستند التوثيق.',
      });
      return;
    }

    setSubmittingVerification(true);
    setFeedback(null);
    try {
      const uploadRes = await uploadVerificationDocumentFile(verFile);
      if (uploadRes.error || !uploadRes.data) {
        setFeedback({
          type: 'error',
          text: uploadRes.error ?? (isEn ? 'Failed to upload verification document.' : 'تعذر رفع مستند التوثيق.'),
        });
        return;
      }

      const submitRes = await submitOwnerVerificationRpc({
        ownerName: profile?.name?.trim() || authUser.email.split('@')[0] || 'AgzStay Advertiser',
        phone: normalizedPhone,
        documentType: verDocType,
        documentNumber: verDocNumber,
        documentPath: uploadRes.data.path,
      });

      if (submitRes.error || !submitRes.data) {
        setFeedback({
          type: 'error',
          text:
            submitRes.error ??
            (isEn ? 'Unable to submit verification request.' : 'تعذر إرسال طلب التوثيق للمراجعة.'),
        });
        return;
      }

      setMyVerification(submitRes.data);
      setVerFile(null);
      setIsVerificationFormOpen(false);
      setFeedback({
        type: 'success',
        text: isEn
          ? 'Verification document received! The "Verified Advertiser" badge will appear on your listings once approved.'
          : 'تم استلام مستند التوثيق بنجاح. ستظهر شارة «معلن موثق» على وحداتك فور اعتماد الإدارة.',
      });
      await loadOwnerData(authUser);
      onDataChanged?.();
    } finally {
      setSubmittingVerification(false);
    }
  };

  const openAddForm = () => {
    if (!canAddAnotherUnit) {
      setFeedback({
        type: 'error',
        text: isEn
          ? 'You have reached the listing limit for your current plan. Upgrade to add more units.'
          : 'لقد وصلت إلى الحد الأقصى لعدد الإعلانات في باقتك الحالية. قم بالترقية لإضافة المزيد.',
        showUpgradeCta: true,
      });
      return;
    }
    setEditingUnitId(null);
    setDuplicateWarningUnit(null);
    setConfirmSimilarUnit(false);
    setForm(createEmptyUnitForm(profile?.phone ?? '', profile?.advertiserType ?? 'owner'));
    setIsFormOpen(true);
    setFeedback(null);
  };

  const openEditForm = (unit: Chalet) => {
    setEditingUnitId(unit.id);
    setDuplicateWarningUnit(null);
    setConfirmSimilarUnit(false);
    setForm(unitToFormState(unit, profile?.phone ?? ''));
    setIsFormOpen(true);
    setFeedback(null);
  };

  const handleGovernorateSelect = (gov: string) => {
    const nextCities = getCitiesForGovernorate(gov);
    const nextCity = nextCities[0]?.name ?? '';
    const nextArea = getAreasForCity(gov, nextCity)[0] ?? '';
    setForm((prev) => ({
      ...prev,
      governorate: gov,
      city: prev.manualLocationMode ? '' : nextCity,
      areaOrVillage: prev.manualLocationMode || prev.manualAreaMode ? '' : nextArea,
    }));
  };

  const handleCitySelect = (cityName: string) => {
    const nextArea = getAreasForCity(form.governorate, cityName)[0] ?? '';
    setForm((prev) => ({
      ...prev,
      city: cityName,
      manualAreaMode: false,
      areaOrVillage: nextArea,
    }));
  };

  const handleToggleAmenity = (id: AmenityId) => {
    setForm((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(id)
        ? prev.amenities.filter((a) => a !== id)
        : [...prev.amenities, id],
    }));
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0 || !authUser) return;

    setUploadingImages(true);
    setFeedback(null);
    try {
      const res = await uploadPropertyImagesWithStats(files);
      if (res.error || !res.data) {
        setFeedback({ type: 'error', text: res.error ?? (isEn ? 'Failed to upload photos.' : 'تعذر رفع الصور.') });
        return;
      }
      const { urls, savedPercent } = res.data;
      setForm((prev) => ({
        ...prev,
        images: [...prev.images, ...urls],
      }));
      setFeedback({
        type: 'success',
        text: isEn
          ? savedPercent > 0
            ? `Compressed & uploaded ${formatNum(urls.length, 'en')} WebP photos (${formatNum(savedPercent, 'en')}% smaller for faster loading).`
            : `Uploaded ${formatNum(urls.length, 'en')} WebP photos successfully.`
          : savedPercent > 0
          ? `تم ضغط ورفع ${urls.length.toLocaleString('ar-EG')} صور بصيغة WebP (توفير ${savedPercent.toLocaleString('ar-EG')}٪ من الحجم لتسريع التصفح).`
          : `تم رفع ${urls.length.toLocaleString('ar-EG')} صور بصيغة WebP بنجاح.`,
      });
    } finally {
      setUploadingImages(false);
    }
  };

  const handleAddManualImageUrl = () => {
    const url = form.manualImageUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      setFeedback({
        type: 'error',
        text: isEn ? 'Please enter a valid photo URL starting with https://' : 'يرجى إدخال رابط صورة يبدأ بـ https://',
      });
      return;
    }
    setForm((prev) => ({
      ...prev,
      images: [...prev.images, url],
      manualImageUrl: '',
    }));
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;

    if (!isSupabaseConfigured) {
      setFeedback({
        type: 'error',
        text: isEn
          ? 'Database connection is not configured in this environment.'
          : 'الاتصال بقاعدة البيانات غير مهيأ في هذه البيئة.',
      });
      return;
    }
    if (!editingUnitId && !canAddAnotherUnit) {
      setFeedback({
        type: 'error',
        text: isEn
          ? 'Current plan listing limit exceeded. Please upgrade your plan from Pricing.'
          : 'تجاوزت الحد الأقصى للباقة الحالية. يرجى ترقية الباقة من صفحة باقات الإعلان.',
        showUpgradeCta: true,
      });
      return;
    }

    const normalizedPhone = normalizeEgyptianPhone(form.ownerPhone || profile?.phone || '');
    if (!isValidEgyptianMobile(normalizedPhone)) {
      setFeedback({
        type: 'error',
        text: isEn
          ? 'Please enter a valid 11-digit Egyptian WhatsApp number (010, 011, 012, or 015).'
          : 'يرجى إدخال رقم واتساب مصري صحيح (١١ رقماً يبدأ بـ 010 أو 011 أو 012 أو 015).',
      });
      return;
    }

    const parsedPrice = Number(form.priceText);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFeedback({
        type: 'error',
        text: isEn ? 'Please enter a valid rental price greater than zero.' : 'يرجى إدخال سعر إيجار صحيح أكبر من صفر.',
      });
      return;
    }
    if (form.title.trim().length < 5) {
      setFeedback({
        type: 'error',
        text: isEn ? 'Please enter a clear listing title (at least 5 characters).' : 'يرجى كتابة عنوان واضح للوحدة (٥ أحرف على الأقل).',
      });
      return;
    }
    if (!form.city.trim()) {
      setFeedback({
        type: 'error',
        text: isEn ? 'Please select or enter a city.' : 'يرجى تحديد المدينة أو المركز.',
      });
      return;
    }

    const parsedDeposit = form.depositValueText.trim() ? Number(form.depositValueText) : 0;
    const parsedCleaningFee = form.cleaningFeeText.trim() ? Number(form.cleaningFeeText) : 0;
    const parsedSecurityDeposit = form.securityDepositText.trim()
      ? Number(form.securityDepositText)
      : 0;
    const customRules = form.rulesText
      .split('\n')
      .map((r) => r.trim())
      .filter(Boolean);
    const rules = [
      ...customRules,
      ...formatExtraFeeRuleLines(
        Number.isFinite(parsedCleaningFee) && parsedCleaningFee > 0 ? parsedCleaningFee : 0,
        Number.isFinite(parsedSecurityDeposit) && parsedSecurityDeposit > 0
          ? parsedSecurityDeposit
          : 0
      ),
    ];

    const existingUnit = editingUnitId ? units.find((u) => u.id === editingUnitId) : undefined;
    const ownerDisplayName = profile?.name?.trim() || authUser.email.split('@')[0] || 'معلن AgzStay';

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      governorate: form.governorate,
      city: form.city.trim(),
      areaOrVillage: form.areaOrVillage.trim(),
      propertyType: form.propertyType,
      advertiserRole: form.advertiserRole,
      ownerName: ownerDisplayName,
      ownerPhone: normalizedPhone,
      depositType: form.depositType,
      depositValue: Number.isFinite(parsedDeposit) && parsedDeposit > 0 ? parsedDeposit : 0,
      pricePerNight: parsedPrice,
      monthlyPrice: form.propertyType === 'شقة فاضية' ? parsedPrice : undefined,
      bedrooms: Math.max(0, Number(form.bedrooms) || 1),
      bathrooms: Math.max(1, Number(form.bathrooms) || 1),
      maxGuests: Math.max(1, Number(form.maxGuests) || 2),
      areaSqm: form.areaSqmText.trim() ? Number(form.areaSqmText) : undefined,
      images: form.images,
      amenities: form.amenities,
      blockedDates: existingUnit?.blockedDates ?? [],
      rules,
      availabilityStatus: existingUnit?.availabilityStatus ?? ('active' as const),
    };

    if (
      form.propertyType !== 'شقة فاضية' &&
      form.seasonalStart &&
      form.seasonalEnd &&
      form.seasonalEnd < form.seasonalStart
    ) {
      setFeedback({
        type: 'error',
        text: isEn
          ? 'Season end date must be on or after the start date.'
          : 'تاريخ نهاية الموسم يجب أن يكون بعد أو مساوياً لتاريخ البداية.',
      });
      return;
    }

    const parsedWeekendPrice =
      form.propertyType !== 'شقة فاضية' && form.weekendPriceText.trim()
        ? Number(form.weekendPriceText)
        : 0;
    const parsedSeasonalPrice =
      form.propertyType !== 'شقة فاضية' && form.seasonalPriceText.trim()
        ? Number(form.seasonalPriceText)
        : 0;

    if (!editingUnitId) {
      const dupCheck = findPotentialDuplicateUnit(
        {
          title: form.title,
          governorate: form.governorate,
          city: form.city,
          areaOrVillage: form.areaOrVillage,
          propertyType: form.propertyType,
          bedrooms: Math.max(0, Number(form.bedrooms) || 1),
        },
        units
      );
      if (dupCheck.kind === 'exact_title') {
        setDuplicateWarningUnit(dupCheck.matchedUnit ?? null);
        setFeedback({
          type: 'error',
          text: isEn
            ? `A listing with the exact same title already exists ("${dupCheck.matchedUnit?.title ?? form.title}"). Please use a distinct title.`
            : `يوجد إعلان منشور بنفس العنوان بالفعل («${dupCheck.matchedUnit?.title ?? form.title}»). يرجى استخدام عنوان مميز لتجنب تكرار الإعلان.`,
        });
        return;
      }
      if (dupCheck.kind === 'similar_specs' && !confirmSimilarUnit) {
        setDuplicateWarningUnit(dupCheck.matchedUnit ?? null);
        setFeedback({
          type: 'error',
          text: isEn
            ? `Similar unit detected ("${dupCheck.matchedUnit?.title ?? ''}"). Please confirm the checkbox above the Publish button if this is a distinct unit.`
            : `تم رصد وحدة بمواصفات متطابقة في نفس المنطقة («${dupCheck.matchedUnit?.title ?? ''}»). يرجى تأكيد خيار عدم التكرار أعلى زر النشر قبل المتابعة.`,
        });
        return;
      }
    }

    setSavingUnit(true);
    setFeedback(null);
    try {
      const res = editingUnitId
        ? await updateChaletWithContact(editingUnitId, payload)
        : await insertChaletWithContact(payload);

      if (res.error || !res.data) {
        setFeedback({
          type: 'error',
          text: res.error ?? (isEn ? 'Failed to save unit.' : 'تعذر حفظ الوحدة.'),
          showUpgradeCta: res.errorCode === 'quota_exceeded',
        });
        return;
      }

      let pricingRuleError: string | null = null;
      const pricingRes = await upsertChaletPricingRule(res.data.id, {
        weekendPrice: parsedWeekendPrice > 0 ? parsedWeekendPrice : null,
        seasonalPrice: parsedSeasonalPrice > 0 ? parsedSeasonalPrice : null,
        seasonalLabel: form.seasonalLabel.trim(),
        seasonalStart: form.seasonalStart || undefined,
        seasonalEnd: form.seasonalEnd || undefined,
      });
      if (pricingRuleError === null && pricingRes.error && (parsedWeekendPrice > 0 || parsedSeasonalPrice > 0)) {
        pricingRuleError = pricingRes.error;
      }

      setFeedback({
        type: 'success',
        text: pricingRuleError
          ? isEn
            ? `Unit saved, but flexible pricing rule could not be saved (${pricingRuleError}).`
            : `تم حفظ الوحدة بنجاح، لكن تعذر حفظ التسعير المرن (${pricingRuleError}).`
          : editingUnitId
          ? isEn
            ? 'Unit details and contact number updated successfully.'
            : 'تم تحديث بيانات الوحدة ورقم التواصل بنجاح.'
          : isEn
          ? 'Unit published and contact number secured successfully.'
          : 'تم نشر وحدتك بنجاح وحفظ رقم التواصل بأمان.',
      });
      setIsFormOpen(false);
      setEditingUnitId(null);
      setDuplicateWarningUnit(null);
      setConfirmSimilarUnit(false);
      await loadOwnerData(authUser);
      onDataChanged?.();
    } finally {
      setSavingUnit(false);
    }
  };

  const handleCopyMarketingCopy = async (unit: Chalet) => {
    const encodedId = encodeURIComponent(unit.id);
    let shareUrl = `https://agzstay.com/chalet/${encodedId}`;
    try {
      shareUrl = `${window.location.origin}/chalet/${encodedId}`;
    } catch {
      // fallback
    }
    const text = buildSocialMediaListingCopy(unit, shareUrl) || buildOwnerMarketingCopy(unit, shareUrl);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedMarketingUnitId(unit.id);
      window.setTimeout(() => {
        setCopiedMarketingUnitId((prev) => (prev === unit.id ? null : prev));
      }, 2400);
    } catch {
      setCopiedMarketingUnitId(unit.id);
    }
  };

  const handleCopyBrokerCatalogLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(myCatalogUrl);
      }
      setCopiedCatalogUrl(true);
      window.setTimeout(() => setCopiedCatalogUrl(false), 2400);
    } catch {
      setCopiedCatalogUrl(true);
    }
  };

  const handleSaveBrokerBio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;
    setSavingBrokerBio(true);
    try {
      const res = await upsertMyBrokerProfileRpc({
        slug: myCatalogSlug,
        displayName: profile?.name || authUser.email,
        bio: brokerBio,
      });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        text: isEn ? 'Catalog bio updated successfully.' : 'تم تحديث نبذة الكتالوج الخاص بك بنجاح.',
      });
    } finally {
      setSavingBrokerBio(false);
    }
  };

  const handleToggleVisibility = async (unit: Chalet) => {
    if (!authUser) return;
    const nextStatus = unit.availabilityStatus === 'active' ? 'hidden' : 'active';
    const res = await updateChaletWithContact(unit.id, { availabilityStatus: nextStatus });
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setFeedback({
      type: 'success',
      text:
        nextStatus === 'active'
          ? isEn
            ? 'Unit is now visible in search.'
            : 'تم إظهار الوحدة في البحث.'
          : isEn
          ? 'Unit hidden temporarily.'
          : 'تم إخفاء الوحدة مؤقتاً.',
    });
    await loadOwnerData(authUser);
    onDataChanged?.();
  };

  const handleDeleteUnit = async (unit: Chalet) => {
    if (!authUser) return;
    const confirmMsg = isEn
      ? `Are you sure you want to permanently delete "${unit.title}"?`
      : `هل أنت متأكد من حذف "${unit.title}" نهائياً؟`;
    if (!window.confirm(confirmMsg)) return;
    const res = await deleteChaletRecord(unit.id);
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setFeedback({
      type: 'success',
      text: isEn ? 'Unit deleted successfully.' : 'تم حذف الوحدة بنجاح.',
    });
    await loadOwnerData(authUser);
    onDataChanged?.();
  };

  const handleAddBlockedDatesRange = async (unit: Chalet) => {
    if (!authUser || !blockStartDate) return;
    const end = blockEndDate && blockEndDate >= blockStartDate ? blockEndDate : blockStartDate;
    const addedDates: string[] = [];
    let cursor = blockStartDate;
    for (let i = 0; i < 90; i += 1) {
      addedDates.push(cursor);
      if (cursor >= end) break;
      cursor = addDaysIso(cursor, 1);
    }
    const nextBlocked = Array.from(new Set([...unit.blockedDates, ...addedDates])).sort();
    setSavingCalendar(true);
    try {
      const res = await updateChaletWithContact(unit.id, { blockedDates: nextBlocked });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        text: isEn ? 'Blocked dates updated successfully.' : 'تم تحديث التواريخ المغلقة بنجاح.',
      });
      await loadOwnerData(authUser);
      onDataChanged?.();
    } finally {
      setSavingCalendar(false);
    }
  };

  const handleRemoveBlockedDate = async (unit: Chalet, dateIso: string) => {
    if (!authUser) return;
    const nextBlocked = unit.blockedDates.filter((d) => d !== dateIso);
    setSavingCalendar(true);
    try {
      const res = await updateChaletWithContact(unit.id, { blockedDates: nextBlocked });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      await loadOwnerData(authUser);
      onDataChanged?.();
    } finally {
      setSavingCalendar(false);
    }
  };

  const handleToggleSingleBlockedDate = async (unit: Chalet, dateIso: string) => {
    if (!authUser || savingCalendar) return;
    const alreadyBlocked = unit.blockedDates.includes(dateIso);
    const nextBlocked = alreadyBlocked
      ? unit.blockedDates.filter((d) => d !== dateIso)
      : Array.from(new Set([...unit.blockedDates, dateIso])).sort();
    setSavingCalendar(true);
    try {
      const res = await updateChaletWithContact(unit.id, { blockedDates: nextBlocked });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      const formatted = formatDateLocale(dateIso, lang);
      setFeedback({
        type: 'success',
        text: alreadyBlocked
          ? isEn
            ? `Date ${formatted} marked available.`
            : `تمت إتاحة يوم ${formatted} في التقويم.`
          : isEn
          ? `Date ${formatted} marked booked.`
          : `تم حجز/إغلاق يوم ${formatted} في التقويم.`,
      });
      await loadOwnerData(authUser);
      onDataChanged?.();
    } finally {
      setSavingCalendar(false);
    }
  };

  const handleUpdateInquiryStatus = async (inquiryId: string, status: AiLeadInquiryStatus) => {
    setUpdatingInquiryId(inquiryId);
    try {
      const res = await updateAiLeadInquiryStatus(inquiryId, status);
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setAiLeadInquiries((prev) =>
        prev.map((item) => (item.id === inquiryId ? { ...item, status } : item))
      );
    } finally {
      setUpdatingInquiryId(null);
    }
  };

  const handleSaveOwnerWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOwnerWebhook(true);
    try {
      const res = await saveMyWebhookConfig({
        webhookUrl: ownerWebhookUrl,
        isEnabled: ownerWebhookEnabled,
        events: ['inquiry', 'booking'],
      });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      if (res.data) {
        setOwnerWebhookUrl(res.data.webhookUrl);
        setOwnerWebhookEnabled(res.data.isEnabled);
      }
      setFeedback({
        type: 'success',
        text: isEn
          ? 'Instant webhook alert settings saved successfully.'
          : 'تم حفظ إعدادات Webhook للتنبيهات الفورية بنجاح.',
      });
    } finally {
      setSavingOwnerWebhook(false);
    }
  };

  const handleTestOwnerWebhook = async () => {
    setTestingOwnerWebhook(true);
    try {
      const res = await dispatchWebhookAlert({
        eventType: 'inquiry',
        title: isEn ? 'AgzStay Broker Instant Alert Test' : 'اختبار تنبيه البروكر الفوري — AgzStay',
        message: isEn
          ? 'Test notification: You will receive instant alerts whenever a serious tenant or hold request arrives.'
          : 'إشعار تجريبي: سيصلك تنبيه فوري فور تسجيل أي عميل جاد أو طلب حجز مبدئي.',
        webhookUrl: ownerWebhookUrl || undefined,
      });
      if (!res.sent) {
        setFeedback({
          type: 'error',
          text: res.error ?? (isEn ? 'Failed to send test alert.' : 'تعذر إرسال التنبيه التجريبي.'),
        });
        return;
      }
      setFeedback({
        type: 'success',
        text: isEn ? 'Test webhook notification sent successfully.' : 'تم إرسال التنبيه التجريبي عبر Webhook بنجاح.',
      });
    } finally {
      setTestingOwnerWebhook(false);
    }
  };

  const handleSaveAndSyncIcalUrl = async (unit: Chalet) => {
    if (!authUser) return;
    const rawUrl = (icalUrlInputs[unit.id] ?? '').trim();
    setSyncingIcalUnitId(unit.id);
    setFeedback(null);
    try {
      const saveRes = await upsertChaletIcalSettingsRpc({
        chaletId: unit.id,
        importUrl: rawUrl,
        autoSyncEnabled: Boolean(rawUrl),
      });
      if (saveRes.error) {
        setFeedback({ type: 'error', text: saveRes.error });
        return;
      }
      if (saveRes.data) {
        setIcalSettingsByUnit((prev) => ({ ...prev, [unit.id]: saveRes.data! }));
      }
      if (!rawUrl) {
        setFeedback({
          type: 'success',
          text: isEn ? 'iCal sync URL cleared for this unit.' : 'تم مسح رابط مزامنة iCal للوحدة.',
        });
        return;
      }

      const fetchRes = await fetchAndParseRemoteIcalUrl(rawUrl);
      if (fetchRes.error || !fetchRes.dates) {
        setFeedback({
          type: 'error',
          text:
            fetchRes.error ??
            (isEn
              ? 'Calendar link saved, but could not fetch remotely — you can upload a .ics file directly.'
              : 'تم حفظ رابط التقويم، لكن تعذر جلبه عن بُعد — يمكنك رفع ملف .ics مباشرة.'),
        });
        return;
      }

      const syncRes = await syncChaletIcalBlockedDatesRpc({
        chaletId: unit.id,
        dates: fetchRes.dates,
        importUrl: rawUrl,
      });
      if (syncRes.error) {
        setFeedback({ type: 'error', text: syncRes.error });
        return;
      }
      const syncedCount = syncRes.data?.importedCount ?? fetchRes.dates.length;
      setFeedback({
        type: 'success',
        text: isEn
          ? `Synced ${formatNum(syncedCount, 'en')} booked days from calendar URL.`
          : `تمت مزامنة ${formatNum(syncedCount, 'ar')} يوم محجوز من رابط التقويم بنجاح.`,
      });
      await loadOwnerData(authUser);
      onDataChanged?.();
    } finally {
      setSyncingIcalUnitId(null);
    }
  };

  const handleUploadIcsFile = async (unit: Chalet, file: File | null) => {
    if (!authUser || !file) return;
    setSyncingIcalUnitId(unit.id);
    setFeedback(null);
    try {
      const content = await file.text();
      const parsedDates = parseIcsBlockedDates(content);
      if (parsedDates.length === 0) {
        setFeedback({
          type: 'error',
          text: isEn
            ? 'No upcoming booked dates found in the uploaded .ics file.'
            : 'لم يتم العثور على تواريخ حجز قادمة صالحة داخل ملف .ics المرفق.',
        });
        return;
      }
      const res = await syncChaletIcalBlockedDatesRpc({
        chaletId: unit.id,
        dates: parsedDates,
        importUrl: icalUrlInputs[unit.id]?.trim() || undefined,
      });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        text: isEn
          ? `Imported ${formatNum(parsedDates.length, 'en')} dates from .ics file and updated calendar.`
          : `تم استيراد ${formatNum(parsedDates.length, 'ar')} يوم من ملف .ics وتحديث تقويم الوحدة.`,
      });
      await loadOwnerData(authUser);
      onDataChanged?.();
    } finally {
      setSyncingIcalUnitId(null);
    }
  };

  const handleDownloadUnitIcs = (unit: Chalet) => {
    const ics = generateChaletIcsString(unit);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agzstay-${unit.id}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyIcalExportUrl = async (unit: Chalet) => {
    const url = getChaletIcalExportUrl(unit.id);
    try {
      await navigator.clipboard?.writeText(url);
    } catch {
      // ignore
    }
    setCopiedIcalExportUnitId(unit.id);
    window.setTimeout(() => {
      setCopiedIcalExportUnitId((prev) => (prev === unit.id ? null : prev));
    }, 2400);
  };

  const handleSaveCoBrokering = async (unit: Chalet, nextEnabled: boolean) => {
    if (!authUser) return;
    setSavingCoBrokeringUnitId(unit.id);
    setFeedback(null);
    try {
      const rawComm = Number(coBrokeringCommissionInputs[unit.id] ?? 5);
      const commissionPercent = Number.isFinite(rawComm) ? Math.max(0, Math.min(50, rawComm)) : 5;
      const brokerNote = (coBrokeringNoteInputs[unit.id] ?? '').trim();
      const res = await upsertChaletCoBrokeringRpc({
        chaletId: unit.id,
        isEnabled: nextEnabled,
        commissionPercent,
        brokerNote,
      });
      if (res.error || !res.data) {
        setFeedback({
          type: 'error',
          text: res.error ?? (isEn ? 'Failed to save co-brokering settings.' : 'تعذر حفظ إعدادات الترشيح المتبادل.'),
        });
        return;
      }
      setCoBrokeringByUnit((prev) => ({ ...prev, [unit.id]: res.data! }));
      setFeedback({
        type: 'success',
        text: isEn
          ? nextEnabled
            ? `Co-brokering enabled for "${unit.title}" at ${commissionPercent}% commission.`
            : `Co-brokering disabled for "${unit.title}".`
          : nextEnabled
          ? `تم تفعيل الترشيح المتبادل لوحدة "${unit.title}" بعمولة ${commissionPercent}٪.`
          : `تم إيقاف عرض وحدة "${unit.title}" في شبكة الترشيح المتبادل.`,
      });
      onDataChanged?.();
    } finally {
      setSavingCoBrokeringUnitId(null);
    }
  };

  const handleCopyLeadAlertSummary = async (inquiry: AiLeadInquiryRecord) => {
    const summary = buildLeadAlertSummary(inquiry);
    try {
      await navigator.clipboard?.writeText(summary);
    } catch {
      // ignore
    }
    setCopiedLeadAlertId(inquiry.id);
    window.setTimeout(() => {
      setCopiedLeadAlertId((prev) => (prev === inquiry.id ? null : prev));
    }, 2400);
  };

  const handleConfirmUnitFreshness = async (unit: Chalet) => {
    if (!authUser) return;
    setRefreshingFreshnessUnitId(unit.id);
    setFeedback(null);
    try {
      const res = await confirmChaletFreshnessRpc(unit.id);
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      const nowIso = res.data ?? new Date().toISOString();
      setUnits((prev) =>
        prev.map((item) =>
          item.id === unit.id ? { ...item, updatedAt: nowIso, lastConfirmedAt: nowIso } : item
        )
      );
      setFeedback({
        type: 'success',
        text: isEn
          ? `Availability and pricing confirmed today for "${unit.title}".`
          : `تم تأكيد تحديث التوافر والأسعار لوحدة "${unit.title}" بتاريخ اليوم.`,
      });
      onDataChanged?.();
    } finally {
      setRefreshingFreshnessUnitId(null);
    }
  };

  const handleSubmitBroadcastOffer = async (req: RentalRequestRecord) => {
    if (!authUser) return;
    const selectedChaletId =
      offerChaletByReqId[req.id] ||
      units.find((u) => u.availabilityStatus === 'active')?.id ||
      units[0]?.id ||
      '';
    if (!selectedChaletId) {
      setFeedback({
        type: 'error',
        text: isEn
          ? 'Please add at least one unit in your portal to recommend it to tenant requests.'
          : 'يرجى إضافة وحدة واحدة على الأقل في لوحتك لترشيحها لطلبات المستأجرين.',
      });
      return;
    }
    const selectedUnit = units.find((u) => u.id === selectedChaletId);
    const parsedPrice = Number(
      offerPriceByReqId[req.id] ?? selectedUnit?.pricePerNight ?? req.maxBudget ?? 0
    );
    const offerMessage =
      (offerNoteByReqId[req.id] ?? '').trim() ||
      (selectedUnit
        ? isEn
          ? `We recommend "${selectedUnit.title}" in ${localizeCity(selectedUnit.city || selectedUnit.governorate, 'en')} at ${formatCurrency(parsedPrice, 'en')}/night.`
          : `نرشح لك "${selectedUnit.title}" في ${selectedUnit.city || selectedUnit.governorate} بسعر ${Math.round(parsedPrice).toLocaleString('ar-EG')} ج.م/ليلة.`
        : isEn
        ? 'We have a unit matching your request, contact us for details.'
        : 'لدينا وحدة مناسبة لمواصفات طلبك، تواصل معنا للتفاصيل.');

    setSubmittingOfferReqId(req.id);
    setFeedback(null);
    try {
      const res = await submitRentalRequestOfferRpc({
        requestId: req.id,
        chaletId: selectedChaletId,
        offeredPrice: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : 0,
        message: offerMessage,
      });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setSentOfferReqIds((prev) => ({ ...prev, [req.id]: true }));
      setFeedback({
        type: 'success',
        text: isEn
          ? `Your unit recommendation was sent to ${req.requesterName}.`
          : `تم إرسال ترشيحك لطلب ${req.requesterName} في ${req.governorate} بنجاح.`,
      });
    } finally {
      setSubmittingOfferReqId(null);
    }
  };

  if (authChecking) {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-1 items-center justify-center px-4 py-16">
        <div className="inline-flex items-center gap-2 rounded-2xl border border-stone-200/70 bg-white px-6 py-4 text-sm font-bold text-[#0B3954] shadow-xs">
          <RefreshCw className="h-4 w-4 animate-spin text-[#D4A373]" />
          <span>{isEn ? 'Checking your session...' : 'جاري التحقق من جلسة حسابك...'}</span>
        </div>
      </main>
    );
  }

  // Supabase Auth Gate (Login / Sign Up)
  if (!authUser) {
    return (
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-stone-200/70 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B3954] text-white">
              <Building2 className="h-6 w-6 text-[#D4A373]" />
            </div>

            <div className="flex rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                  setAuthSuccessNotice('');
                }}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  authMode === 'login' ? 'bg-[#0B3954] text-white shadow-xs' : 'text-[#6B7280]'
                }`}
              >
                {isEn ? 'Sign In' : 'تسجيل الدخول'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError('');
                  setAuthSuccessNotice('');
                }}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  authMode === 'signup' ? 'bg-[#0B3954] text-white shadow-xs' : 'text-[#6B7280]'
                }`}
              >
                {isEn ? 'Create Account' : 'إنشاء حساب جديد'}
              </button>
            </div>
          </div>

          <h1 className="mt-4 text-2xl font-bold text-[#0B3954]">
            {authMode === 'forgot'
              ? isEn
                ? 'Reset Password'
                : 'استعادة كلمة المرور'
              : authMode === 'login'
              ? isEn
                ? 'Advertiser Portal Sign In'
                : 'تسجيل دخول المعلن'
              : isEn
              ? 'Create Advertiser Account on AgzStay'
              : 'إنشاء حساب معلن في AgzStay'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#6B7280]">
            {authMode === 'forgot'
              ? isEn
                ? 'Enter your registered email and we will send you a password reset link.'
                : 'أدخل بريدك الإلكتروني المسجل وسنرسل لك رابطاً لإعادة تعيين كلمة المرور.'
              : authMode === 'login'
              ? isEn
                ? 'Sign in to manage your units, track your subscription quota, and update availability calendars securely.'
                : 'ادخل بحسابك الموثق لإدارة وحداتك، متابعة باقة الاشتراك، وضبط التواريخ المتاحة بأمان.'
              : isEn
              ? 'Create a host or broker account to publish your listings and receive protected WhatsApp inquiries.'
              : 'أنشئ حساباً جديداً كمُؤجّر أو مكتب عقاري لنشر وحداتك واستقبال التواصل المحمي عبر واتساب.'}
          </p>

          {!isSupabaseConfigured && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
              {isEn
                ? 'Note: Supabase environment variables must be configured in Secrets before signing in.'
                : 'ملاحظة: يجب تهيئة متغيرات Supabase البيئية في لوحة Secrets قبل تسجيل الدخول.'}
            </div>
          )}

          {authSuccessNotice && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-bold text-emerald-900">
              {authSuccessNotice}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            {authMode === 'signup' && (
              <>
                <div>
                  <label
                    htmlFor="owner-signup-name"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    {isEn ? 'Full Name or Agency Name' : 'الاسم بالكامل أو اسم المكتب العقاري'}
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="owner-signup-name"
                      type="text"
                      required
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      placeholder={isEn ? 'e.g. Karim Abdallah' : 'مثال: أ. كريم عبد الله'}
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pe-3 ps-10 text-sm text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="owner-signup-phone"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      {isEn ? 'Egyptian Phone / WhatsApp' : 'رقم الهاتف / واتساب المصري'}
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="owner-signup-phone"
                        type="tel"
                        required
                        dir="ltr"
                        value={signupPhone}
                        onChange={(e) => setSignupPhone(e.target.value)}
                        placeholder="01012345678"
                        className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pe-3 ps-10 text-start text-sm text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="owner-signup-type"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      {isEn ? 'Advertiser Role' : 'صفة المعلن'}
                    </label>
                    <select
                      id="owner-signup-type"
                      value={signupAdvType}
                      onChange={(e) => setSignupAdvType(e.target.value as AdvertiserTypeCode)}
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                    >
                      <option value="owner">{isEn ? 'Direct Owner' : 'مالك مباشر'}</option>
                      <option value="broker">{isEn ? 'Broker / Real Estate Agency' : 'مكتب / وسيط عقاري'}</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="owner-auth-email"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                {isEn ? 'Email Address' : 'البريد الإلكتروني'}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="owner-auth-email"
                  type="email"
                  required
                  dir="ltr"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="owner@example.com"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pe-3 ps-10 text-left text-sm text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {authMode !== 'forgot' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="owner-auth-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {isEn ? 'Password' : 'كلمة المرور'}
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('forgot');
                        setAuthError('');
                        setAuthSuccessNotice('');
                      }}
                      className="text-xs font-semibold text-[#0B3954] hover:underline"
                    >
                      {isEn ? 'Forgot password?' : 'نسيت كلمة المرور؟'}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="owner-auth-password"
                    type="password"
                    required
                    minLength={6}
                    dir="ltr"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="••••••"
                    className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pe-3 ps-10 text-left text-sm text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            {authError && (
              <div
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                role="alert"
              >
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={authSubmitting}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0B3954] px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#082A3E] disabled:opacity-60"
              >
                {authSubmitting && <RefreshCw className="h-4 w-4 animate-spin" />}
                <span>
                  {authSubmitting
                    ? isEn
                      ? 'Processing...'
                      : 'جاري المعالجة...'
                    : authMode === 'forgot'
                    ? isEn
                      ? 'Send Reset Link'
                      : 'إرسال رابط الاستعادة'
                    : authMode === 'login'
                    ? isEn
                      ? 'Enter Advertiser Portal'
                      : 'دخول إلى بوابة المعلن'
                    : isEn
                    ? 'Create Advertiser Account'
                    : 'إنشاء حساب المعلن'}
                </span>
              </button>

              {authMode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                  }}
                  className="min-h-[48px] rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3 text-xs font-bold text-[#0B3954] hover:bg-stone-100"
                >
                  {isEn ? 'Back to Sign In' : 'العودة للدخول'}
                </button>
              )}
            </div>

            {authMode !== 'forgot' && (
              <div className="pt-2">
                <div className="relative flex items-center py-2">
                  <div className="grow border-t border-stone-200/80" />
                  <span className="mx-3 shrink-0 text-[11px] font-semibold text-[#6B7280]">
                    {isEn ? 'Or Quick Sign-In' : 'أو الدخول السريع'}
                  </span>
                  <div className="grow border-t border-stone-200/80" />
                </div>
                <button
                  type="button"
                  data-testid="owner-google-oauth-btn"
                  disabled={authSubmitting}
                  onClick={() => void handleGoogleOAuthLogin()}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-[#1F2937] shadow-2xs transition hover:border-[#0B3954] hover:bg-[#FAF9F6] disabled:opacity-60"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  <span>{isEn ? 'Continue with Google' : 'المتابعة السريعة بحساب Google'}</span>
                </button>
              </div>
            )}

            <p className="pt-1 text-center text-[11px] leading-relaxed text-[#6B7280]">
              {isEn ? 'By continuing, you agree to the ' : 'بمتابعتك، فإنك توافق على '}
              <button
                type="button"
                onClick={() => onNavigate('terms')}
                className="font-bold text-[#0B3954] underline hover:text-[#D4A373]"
              >
                {isEn ? 'Terms & Disclaimer' : 'الشروط والأحكام وإخلاء المسؤولية'}
              </button>
              {isEn ? ' and ' : ' و'}
              <button
                type="button"
                onClick={() => onNavigate('privacy')}
                className="font-bold text-[#0B3954] underline hover:text-[#D4A373]"
              >
                {isEn ? 'Privacy Policy' : 'سياسة الخصوصية'}
              </button>
              .
            </p>
          </form>
        </div>
      </main>
    );
  }

  const isMonthlySelected = form.propertyType === 'شقة فاضية';
  const displayName = profile?.name || authUser.email;

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF9F6] px-3 py-1 text-xs font-semibold text-[#0B3954]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              {isEn ? `Welcome, ${displayName}` : `أهلاً بك، ${displayName}`}
              {profile?.phone && (
                <span className="text-[#6B7280]" dir="ltr">
                  ({profile.phone})
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => setIsProfileEditOpen((p) => !p)}
              className="inline-flex items-center gap-1 rounded-full border border-stone-200/70 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B7280] hover:text-[#0B3954]"
            >
              <Edit3 className="h-3 w-3" />
              <span>{isEn ? 'Edit Profile' : 'تعديل بياناتي'}</span>
            </button>
          </div>
          <h1 className="mt-2 text-2xl font-bold text-[#0B3954]">
            {isEn ? 'Manage Your Listings & Portal' : 'إدارة وحداتك وإعلاناتك'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadOwnerData(authUser)}
            disabled={loading}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3.5 py-2 text-xs font-semibold text-[#0B3954] hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{isEn ? 'Refresh' : 'تحديث'}</span>
          </button>

          <button
            type="button"
            onClick={openAddForm}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition ${
              canAddAnotherUnit
                ? 'bg-[#0B3954] text-white hover:bg-[#082A3E]'
                : 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
          >
            <Plus className="h-4 w-4" />
            <span>{isEn ? 'Add New Unit' : 'إضافة وحدة جديدة'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-white px-3.5 py-2 text-xs font-semibold text-[#6B7280] hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" />
            <span>{isEn ? 'Sign Out' : 'تسجيل الخروج'}</span>
          </button>
        </div>
      </div>

      {/* Password Recovery Completion Form */}
      {showRecoveryCard && (
        <form
          onSubmit={handleSaveNewPassword}
          className="mt-4 rounded-2xl border border-[#D4A373] bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#D4A373]" />
              <h2 className="text-sm font-bold text-[#0B3954]">
                {isEn ? 'Set a New Password' : 'تعيين كلمة مرور جديدة لحسابك'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setLocalRecoveryActive(false);
                onPasswordRecoveryComplete?.();
              }}
              className="rounded-lg p-1 text-[#6B7280] hover:bg-stone-100"
              aria-label={isEn ? 'Close' : 'إغلاق'}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                {isEn ? 'New Password' : 'كلمة المرور الجديدة'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                dir="ltr"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={isEn ? 'At least 6 characters' : '٦ أحرف على الأقل'}
                className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-left text-xs text-[#1F2937]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                {isEn ? 'Confirm New Password' : 'تأكيد كلمة المرور الجديدة'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                dir="ltr"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder={isEn ? 'Re-enter password' : 'أعد كتابة كلمة المرور'}
                className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-left text-xs text-[#1F2937]"
              />
            </div>
          </div>
          {recoveryError && (
            <p className="mt-3 text-xs font-semibold text-red-700" role="alert">
              {recoveryError}
            </p>
          )}
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={savingNewPassword}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#0B3954] px-5 py-2 text-xs font-bold text-white hover:bg-[#082A3E] disabled:opacity-60"
            >
              {savingNewPassword && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
              <span>
                {savingNewPassword
                  ? isEn
                    ? 'Updating...'
                    : 'جاري التحديث...'
                  : isEn
                  ? 'Save New Password'
                  : 'حفظ كلمة المرور الجديدة'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Inline Profile Editor (`name`, `phone`, `advertiser_type` only) */}
      {isProfileEditOpen && (
        <form
          onSubmit={handleSaveProfile}
          className="mt-4 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <h2 className="text-sm font-bold text-[#0B3954]">
              {isEn ? 'Update Advertiser Profile Details' : 'تحديث بيانات المعلن في الملف الشخصي'}
            </h2>
            <button
              type="button"
              onClick={() => setIsProfileEditOpen(false)}
              aria-label={isEn ? 'Close profile editor' : 'إغلاق تعديل الملف الشخصي'}
              className="rounded-lg p-1 text-[#6B7280] hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                {isEn ? 'Name' : 'الاسم'}
              </label>
              <input
                type="text"
                required
                value={editProfileName}
                onChange={(e) => setEditProfileName(e.target.value)}
                className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-xs text-[#1F2937]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                {isEn ? 'Phone Number' : 'رقم الهاتف'}
              </label>
              <input
                type="tel"
                required
                dir="ltr"
                value={editProfilePhone}
                onChange={(e) => setEditProfilePhone(e.target.value)}
                className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-start text-xs text-[#1F2937]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                {isEn ? 'Advertiser Role' : 'صفة المعلن'}
              </label>
              <select
                value={editProfileAdvType}
                onChange={(e) => setEditProfileAdvType(e.target.value as AdvertiserTypeCode)}
                className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-xs font-semibold text-[#1F2937]"
              >
                <option value="owner">{isEn ? 'Direct Owner' : 'مالك مباشر'}</option>
                <option value="broker">{isEn ? 'Broker / Agency' : 'مكتب / وسيط'}</option>
              </select>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl bg-[#0B3954] px-4 py-2 text-xs font-bold text-white hover:bg-[#082A3E] disabled:opacity-60"
            >
              {savingProfile
                ? isEn
                  ? 'Saving...'
                  : 'جاري الحفظ...'
                : isEn
                ? 'Save Profile'
                : 'حفظ البيانات'}
            </button>
          </div>
        </form>
      )}

      {/* Owner Account Suspension Alert */}
      {profile?.isSuspended && (
        <div
          data-testid="owner-suspended-banner"
          role="alert"
          className="mt-4 flex flex-wrap items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-xs text-red-950"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="flex-1">
            <h2 className="text-sm font-bold text-red-900">
              {isEn ? 'Advertiser Account Temporarily Suspended' : 'حساب المعلن مجمّد مؤقتاً'}
            </h2>
            <p className="mt-1 leading-relaxed text-red-800">
              {isEn
                ? 'Your listings are currently hidden from public search pending administration review.'
                : 'تم إخفاء وحداتك مؤقتاً من نتائج البحث العامة لحين مراجعة الإدارة.'}
              {profile.suspendedReason
                ? isEn
                  ? ` Reason: ${profile.suspendedReason}`
                  : ` السبب: ${profile.suspendedReason}`
                : ''}
            </p>
          </div>
        </div>
      )}

      {/* Owner 5-Step Onboarding Checklist */}
      {(() => {
        const onboarding = computeOwnerOnboardingChecklist({
          profile,
          units,
          verificationStatus: myVerification?.status,
          subSummary,
        });
        const stepLabels: Record<
          (typeof onboarding.steps)[number]['id'],
          { ar: string; en: string; action?: () => void; ctaAr?: string; ctaEn?: string }
        > = {
          profile: {
            ar: 'استكمال الاسم ورقم الواتساب بالملف الشخصي',
            en: 'Complete display name & WhatsApp number',
            action: () => setIsProfileEditOpen(true),
            ctaAr: 'تعديل الملف',
            ctaEn: 'Edit Profile',
          },
          first_unit: {
            ar: 'إضافة ونشر وحدتك الأولى',
            en: 'Publish your first rental unit',
            action: openAddForm,
            ctaAr: 'إضافة وحدة',
            ctaEn: 'Add Unit',
          },
          photos: {
            ar: 'إضافة ٥ صور واضحة على الأقل لوحدة واحدة',
            en: 'Upload at least 5 clear photos to a unit',
            action: () => {
              if (units[0]) openEditForm(units[0]);
              else openAddForm();
            },
            ctaAr: 'تحديث الصور',
            ctaEn: 'Add Photos',
          },
          pricing_calendar: {
            ar: 'ضبط السعر أو تحديث تقويم التوافر لوحدتك',
            en: 'Set pricing rules or confirm unit calendar',
            action: () => {
              document
                .getElementById('owner-units-section')
                ?.scrollIntoView({ behavior: 'smooth' });
            },
            ctaAr: 'مراجعة الوحدات',
            ctaEn: 'View Units',
          },
          verification: {
            ar: 'توثيق حساب المعلن للحصول على شارة الثقة',
            en: 'Verify advertiser account for Trust Badge',
            action: () => {
              setIsVerificationFormOpen(true);
              document
                .getElementById('owner-verification-card')
                ?.scrollIntoView({ behavior: 'smooth' });
            },
            ctaAr: 'توثيق الحساب',
            ctaEn: 'Verify Now',
          },
        };

        return (
          <section
            data-testid="owner-onboarding-checklist"
            aria-label={isEn ? 'Launch Checklist' : 'قائمة الجاهزية والانطلاق'}
            className="mt-5 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#0B3954]">
                  <ListChecks className="h-5 w-5 text-[#D4A373]" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0B3954]">
                    {isEn ? 'Host Launch Checklist' : 'قائمة جاهزية المعلن لزيادة الحجوزات'}
                  </h2>
                  <p className="text-[11px] text-[#6B7280]">
                    {onboarding.isAllDone
                      ? isEn
                        ? 'All 5 launch steps completed — your listings are optimized for renters.'
                        : 'ممتاز! أكملت جميع خطوات الجاهزية الخمس لرفع ثقة المستأجرين.'
                      : isEn
                      ? `${formatNum(onboarding.completedCount, lang)} of ${formatNum(onboarding.totalCount, lang)} steps completed`
                      : `تم إنجاز ${formatNum(onboarding.completedCount, lang)} من ${formatNum(onboarding.totalCount, lang)} خطوات`}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-[#FAF9F6] px-3 py-1 text-xs font-extrabold text-[#0B3954] ring-1 ring-stone-200">
                {formatNum(onboarding.completedCount, lang)} / {formatNum(onboarding.totalCount, lang)}
              </span>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-stone-100">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${onboarding.percent}%` }}
              />
            </div>

            {!onboarding.isAllDone && (
              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {onboarding.steps.map((step) => {
                  const meta = stepLabels[step.id];
                  return (
                    <div
                      key={step.id}
                      className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs ${
                        step.completed
                          ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                          : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937]'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <CheckCircle2
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            step.completed ? 'text-emerald-600' : 'text-stone-300'
                          }`}
                        />
                        <span className="font-semibold leading-snug">
                          {isEn ? meta.en : meta.ar}
                        </span>
                      </div>
                      {!step.completed && meta.action && (
                        <button
                          type="button"
                          onClick={meta.action}
                          className="self-start rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3954] ring-1 ring-stone-200 hover:bg-stone-100"
                        >
                          {isEn ? meta.ctaEn : meta.ctaAr}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* Quota & Subscription Dashboard Card (`my_subscription` RPC) */}
      {subSummary && (
        <section
          aria-label={isEn ? 'Subscription and Listing Quota Summary' : 'ملخص رصيد الإعلانات والاشتراك'}
          className="mt-5 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="flex flex-col justify-between gap-4 border-b border-stone-100 pb-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <Crown className="h-5 w-5 text-[#D4A373]" />
              <span className="text-base font-bold text-[#0B3954]">
                {isEn ? `Current Plan: ${subSummary.planName}` : `باقتك الحالية: ${subSummary.planName}`}
              </span>

              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  subSummary.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700'
                    : subSummary.pendingRequest || subSummary.status === 'pending'
                    ? 'bg-amber-50 text-amber-800'
                    : subSummary.status === 'rejected'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-stone-100 text-[#6B7280]'
                }`}
              >
                {subSummary.status === 'active'
                  ? isEn
                    ? 'Active Subscription'
                    : 'اشتراك مفعّل'
                  : subSummary.pendingRequest || subSummary.status === 'pending'
                  ? isEn
                    ? 'Upgrade Under Review'
                    : 'طلب ترقية قيد المراجعة'
                  : subSummary.status === 'rejected'
                  ? isEn
                    ? 'Previous Request Rejected'
                    : 'طلب سابق مرفوض'
                  : subSummary.status === 'expired'
                  ? isEn
                    ? 'Subscription Expired'
                    : 'انتهى الاشتراك'
                  : isEn
                  ? 'Free Plan'
                  : 'باقة مجانية'}
              </span>

              {subSummary.isFeaturedEligible && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#D4A373] px-2.5 py-0.5 text-[11px] font-bold text-[#1F2937]">
                  <Sparkles className="h-3 w-3" />
                  {isEn ? 'Featured Badge Active' : 'شارة مميز مفعّلة'}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className={`min-h-[42px] shrink-0 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition ${
                !canAddAnotherUnit
                  ? 'bg-[#0B3954] text-white hover:bg-[#082A3E]'
                  : 'bg-[#D4A373] text-[#1F2937] hover:bg-[#c49260]'
              }`}
            >
              {!canAddAnotherUnit
                ? isEn
                  ? 'Limit Reached — Upgrade Now'
                  : 'وصلت للحد الأقصى — ترقية الباقة الآن'
                : isEn
                ? 'Upgrade Plan for More Quota & Boost'
                : 'ترقية الباقة لزيادة الرصيد والتمييز'}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                {isEn ? 'Used Listings' : 'الإعلانات المستخدمة'}
              </span>
              <span className="mt-1 block text-xl font-bold text-[#0B3954]">
                {formatNum(usedUnitsCount, lang)}
                <span className="ms-1 text-xs font-medium text-[#6B7280]">
                  {isEn ? `of ${formatNum(maxUnits, 'en')}` : `من أصل ${formatNum(maxUnits, 'ar')}`}
                </span>
              </span>
            </div>

            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                {isEn ? 'Remaining Listings' : 'الإعلانات المتبقية'}
              </span>
              <span
                className={`mt-1 block text-xl font-bold ${
                  canAddAnotherUnit ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {formatNum(remainingUnitsCount, lang)}
                <span className="ms-1 text-xs font-medium text-[#6B7280]">
                  {isEn
                    ? remainingUnitsCount === 1
                      ? 'slot left'
                      : 'slots left'
                    : remainingUnitsCount === 1
                    ? 'إعلان متبقٍ'
                    : 'إعلانات متبقية'}
                </span>
              </span>
            </div>

            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                {isEn ? 'Plan Validity' : 'صلاحية الاشتراك'}
              </span>
              <span className="mt-1 block text-sm font-bold text-[#1F2937]">
                {subSummary.expiresAt
                  ? isEn
                    ? `Valid until ${formatDateLocale(subSummary.expiresAt.slice(0, 10), 'en')}`
                    : `سارٍ حتى ${formatDateLocale(subSummary.expiresAt.slice(0, 10), 'ar')}`
                  : subSummary.isFeaturedEligible
                  ? isEn
                    ? 'Active — Auto-Featured Units'
                    : 'مفعّل — تمييز تلقائي للوحدات'
                  : isEn
                  ? 'Unlimited (Free Plan)'
                  : 'مفتوحة (الباقة المجانية)'}
              </span>
            </div>
          </div>

          {(() => {
            if (subSummary.status !== 'active' || !subSummary.expiresAt) return null;
            const expiresMs = Date.parse(subSummary.expiresAt);
            if (!Number.isFinite(expiresMs)) return null;
            const daysRemaining = Math.ceil((expiresMs - Date.now()) / 86400000);
            if (daysRemaining > 7) return null;
            return (
              <div
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950"
                role="status"
              >
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  {daysRemaining <= 0
                    ? isEn
                      ? 'Your subscription has expired or expires today — renew now to keep featured badges active.'
                      : 'انتهت صلاحية باقة اشتراكك أو قاربت على الانتهاء اليوم — جدد الاشتراك لاستمرار تمييز وحداتك.'
                    : isEn
                    ? `Notice: Your current plan expires in ${formatNum(daysRemaining, 'en')} day${daysRemaining === 1 ? '' : 's'} (${formatDateLocale(subSummary.expiresAt.slice(0, 10), 'en')}).`
                    : `تنبيه: باقة اشتراكك الحالية تنتهي خلال ${formatNum(daysRemaining, 'ar')} ${daysRemaining === 1 ? 'يوم' : 'أيام'} (${formatDateLocale(subSummary.expiresAt.slice(0, 10), 'ar')}).`}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('pricing')}
                  className="rounded-lg bg-[#0B3954] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#082A3E]"
                >
                  {isEn ? 'Renew Subscription' : 'تجديد الاشتراك الآن'}
                </button>
              </div>
            );
          })()}

          {!canAddAnotherUnit && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
              <span>
                {isEn
                  ? `You reached the maximum limit of your current plan (${formatNum(maxUnits, 'en')} listing${maxUnits === 1 ? '' : 's'}). Upgrade to publish more units and unlock the Featured badge.`
                  : `وصلت للحد الأقصى المسموح به في باقتك الحالية (${formatNum(maxUnits, 'ar')} ${maxUnits === 1 ? 'إعلان' : 'إعلانات'}). قم بالترقية لإضافة وحدات جديدة وتفعيل شارة الإعلان المميز.`}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="rounded-lg bg-[#0B3954] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#082A3E]"
              >
                {isEn ? 'View Plans & Upgrade' : 'عرض الباقات والترقية'}
              </button>
            </div>
          )}

          {subSummary.pendingRequest && (
            <p className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-2.5 text-xs font-semibold text-amber-900">
              {isEn
                ? `Pending Request: ${subSummary.pendingRequest.planName} — your plan and featured badges will activate automatically once your receipt is approved.`
                : `طلبك قيد المراجعة: ${subSummary.pendingRequest.planName} — سيتم تفعيل الباقة وتمييز وحداتك تلقائياً فور اعتماد الإيصال من الإدارة.`}
            </p>
          )}

          {subSummary.status === 'rejected' && subSummary.adminNote && (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800">
              {isEn ? `Admin note on last request: ${subSummary.adminNote}` : `ملاحظة الإدارة على آخر طلب: ${subSummary.adminNote}`}
            </p>
          )}
        </section>
      )}

      {/* Owner Contact Reveal Analytics + Verification Status */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Privacy-Safe Contact Reveal Stats */}
        <section
          aria-label={isEn ? 'Contact Reveal Analytics' : 'إحصائيات كشف رقم التواصل'}
          className="rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3.5">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#0B3954]">
                <BarChart3 className="h-4.5 w-4.5 text-[#D4A373]" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#0B3954]">
                  {isEn ? 'Contact Reveal Analytics' : 'إحصائيات كشف رقم التواصل (التفاعل)'}
                </h2>
                <p className="text-[11px] text-[#6B7280]">
                  {isEn
                    ? 'Aggregated contact reveal counts while keeping visitor privacy protected.'
                    : 'أرقام مجمّعة لعدد مرات طلب رقمك دون كشف هوية الزوار.'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-3 text-center">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                {isEn ? 'Total Views' : 'إجمالي المشاهدات'}
              </span>
              <span className="mt-1 block text-xl font-bold text-[#0B3954]">
                {formatNum(viewAnalytics?.totalViews ?? 0, lang)}
              </span>
            </div>
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-3 text-center">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                {isEn ? 'Phone Reveals' : 'كشف رقم الهاتف'}
              </span>
              <span className="mt-1 block text-xl font-bold text-[#0B3954]">
                {formatNum(
                  Math.max(revealStats?.totalReveals ?? 0, viewAnalytics?.totalReveals ?? 0),
                  lang
                )}
              </span>
            </div>
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-3 py-3 text-center">
              <span className="block text-[11px] font-semibold text-emerald-900">
                {isEn ? 'WhatsApp Clicks' : 'نقرات واتساب'}
              </span>
              <span className="mt-1 block text-xl font-bold text-emerald-700">
                {formatNum(viewAnalytics?.totalWhatsappClicks ?? 0, lang)}
              </span>
            </div>
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-3 text-center">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                {isEn ? 'Reveals (7 Days)' : 'كشف الرقم (٧ أيام)'}
              </span>
              <span className="mt-1 block text-xl font-bold text-[#1F2937]">
                {formatNum(revealStats?.revealsLast7Days ?? 0, lang)}
              </span>
            </div>
          </div>

          {/* Dedicated Broker Catalog Share & Bio Bar */}
          <div className="mt-4 rounded-xl border border-[#D4A373]/60 bg-[#FAF6F0] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="block text-xs font-bold text-[#0B3954]">
                  {isEn
                    ? 'Your Dedicated Catalog Link (Zero Competitor Ads)'
                    : 'رابط الكتالوج الخاص بك (بدون إعلانات منافسين)'}
                </span>
                <span className="text-[11px] text-[#6B7280]" dir="ltr">
                  /b/{myCatalogSlug}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyBrokerCatalogLink()}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  copiedCatalogUrl
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-[#D4A373] bg-white text-[#0B3954] hover:bg-stone-50'
                }`}
              >
                {copiedCatalogUrl ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#D4A373]" />
                )}
                <span>
                  {copiedCatalogUrl
                    ? isEn
                      ? 'Catalog Link Copied'
                      : 'تم نسخ رابط الكتالوج'
                    : isEn
                    ? 'Copy Catalog Link'
                    : 'نسخ رابط الكتالوج'}
                </span>
              </button>
            </div>

            <form onSubmit={handleSaveBrokerBio} className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                maxLength={250}
                value={brokerBio}
                onChange={(e) => setBrokerBio(e.target.value)}
                placeholder={
                  isEn
                    ? 'Write a short bio about your agency or experience for your catalog page...'
                    : 'اكتب نبذة مختصرة عن مكتبك أو خبرتك لتظهر في صفحة الكتالوج...'
                }
                className="h-9 flex-1 rounded-lg border border-stone-200 bg-white px-3 text-xs text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingBrokerBio}
                className="h-9 shrink-0 rounded-lg bg-[#0B3954] px-3.5 text-xs font-bold text-white hover:bg-[#082A3E] disabled:opacity-60"
              >
                {savingBrokerBio
                  ? isEn
                    ? 'Saving...'
                    : 'جاري الحفظ...'
                  : isEn
                  ? 'Save Bio'
                  : 'حفظ النبذة'}
              </button>
            </form>
          </div>
        </section>

        {/* Owner Verification Card */}
        <section
          id="owner-verification-card"
          aria-label={isEn ? 'Advertiser Verification Status' : 'حالة توثيق المعلن'}
          className="rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
        >
          {(() => {
            const effStatus =
              myVerification?.status ??
              (profile?.verificationStatus === 'verified'
                ? 'verified'
                : profile?.verificationStatus === 'pending'
                ? 'pending'
                : 'unverified');
            const isVerified = effStatus === 'verified';
            const isPending = effStatus === 'pending';

            return (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3.5">
                  <div className="flex items-center gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#0B3954]">
                      <BadgeCheck
                        className={`h-5 w-5 ${isVerified ? 'text-emerald-600' : 'text-[#D4A373]'}`}
                      />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-bold text-[#0B3954]">
                          {isEn ? 'Advertiser Account Verification' : 'توثيق حساب المعلن'}
                        </h2>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            isVerified
                              ? 'bg-emerald-50 text-emerald-700'
                              : isPending
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-stone-100 text-[#6B7280]'
                          }`}
                        >
                          {isVerified
                            ? isEn
                              ? 'Verified Account'
                              : 'حساب موثق'
                            : isPending
                            ? isEn
                              ? 'Under Review'
                              : 'قيد المراجعة'
                            : myVerification?.rejectionReason
                            ? isEn
                              ? 'Rejected — Re-upload Needed'
                              : 'مرفوض — يحتاج إعادة رفع'
                            : isEn
                            ? 'Unverified'
                            : 'غير موثق'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6B7280]">
                        {isVerified
                          ? isEn
                            ? 'The "Verified Advertiser" badge is live on all your units to boost renter trust.'
                            : 'شارة «معلن موثق» ظاهرة الآن على جميع وحداتك لرفع ثقة المستأجرين.'
                          : isEn
                          ? 'Upload your ID or ownership document to earn the "Verified Advertiser" badge.'
                          : 'ارفع إثبات الهوية أو ملكية الوحدة للحصول على شارة «معلن موثق».'}
                      </p>
                    </div>
                  </div>

                  {!isPending && (
                    <button
                      type="button"
                      onClick={() => setIsVerificationFormOpen((prev) => !prev)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B3954] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#082A3E]"
                    >
                      <FileCheck2 className="h-3.5 w-3.5 text-[#D4A373]" />
                      <span>
                        {isVerificationFormOpen
                          ? isEn
                            ? 'Hide Form'
                            : 'إخفاء النموذج'
                          : isVerified
                          ? isEn
                            ? 'Update Document'
                            : 'تحديث المستند'
                          : isEn
                          ? 'Verify Account Now'
                          : 'توثيق الحساب الآن'}
                      </span>
                    </button>
                  )}
                </div>

                {myVerification?.status === 'unverified' && myVerification.rejectionReason && (
                  <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                    {isEn
                      ? `Rejection reason: ${myVerification.rejectionReason}`
                      : `سبب رفض الطلب السابق: ${myVerification.rejectionReason}`}
                  </div>
                )}

                {isPending && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                    {isEn
                      ? 'Your verification document has been received and is currently under admin review.'
                      : 'تم استلام مستندك وهو قيد المراجعة من إدارة AgzStay حالياً.'}
                  </div>
                )}

                {isVerificationFormOpen && (
                  <form onSubmit={handleSubmitVerification} className="mt-4 space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                          {isEn ? 'Document Type' : 'نوع المستند'}
                        </label>
                        <select
                          value={verDocType}
                          onChange={(e) =>
                            setVerDocType(e.target.value as VerificationDocumentType)
                          }
                          className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-2.5 text-xs font-semibold text-[#1F2937]"
                        >
                          <option value="national-id">{isEn ? 'National ID Card' : 'بطاقة رقم قومي'}</option>
                          <option value="ownership-contract">
                            {isEn ? 'Ownership / Lease Contract' : 'عقد ملكية أو إيجار موثق'}
                          </option>
                          <option value="resort-card">
                            {isEn ? 'Resort / Owners Card' : 'كارنيه قرية / اتحاد ملاك'}
                          </option>
                          <option value="authorization">
                            {isEn ? 'Owner Authorization Letter' : 'تفويض رسمي من المالك'}
                          </option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                          {isEn ? 'Document Number (Optional)' : 'رقم المستند (اختياري)'}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={verDocNumber}
                          onChange={(e) => setVerDocNumber(e.target.value)}
                          placeholder={isEn ? 'e.g. Last 4 digits or contract #' : 'مثال: آخر ٤ أرقام أو رقم العقد'}
                          className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-left text-xs text-[#1F2937]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                          {isEn ? 'Confirmation Phone' : 'رقم الهاتف للتأكيد'}
                        </label>
                        <input
                          type="tel"
                          required
                          dir="ltr"
                          value={verPhone}
                          onChange={(e) => setVerPhone(e.target.value)}
                          placeholder="01012345678"
                          className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-start text-xs text-[#1F2937]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                          {isEn
                            ? 'Document File (JPG / PNG / WebP / PDF up to 5 MB)'
                            : 'ملف المستند (JPG / PNG / WebP / PDF حتى ٥ ميجا)'}
                        </label>
                        <label className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#0B3954]/40 bg-[#FAF9F6] px-3 text-xs font-semibold text-[#0B3954] hover:bg-stone-100">
                          <Upload className="h-3.5 w-3.5" />
                          <span className="truncate">
                            {verFile
                              ? verFile.name
                              : isEn
                              ? 'Select image or PDF'
                              : 'اختر صورة أو ملف PDF'}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(e) => setVerFile(e.target.files?.[0] ?? null)}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsVerificationFormOpen(false)}
                        className="rounded-xl border border-stone-200/70 px-3.5 py-2 text-xs font-bold text-[#6B7280]"
                      >
                        {isEn ? 'Cancel' : 'إلغاء'}
                      </button>
                      <button
                        type="submit"
                        disabled={submittingVerification}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3954] px-4 py-2 text-xs font-bold text-white hover:bg-[#082A3E] disabled:opacity-60"
                      >
                        {submittingVerification && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                        <span>
                          {submittingVerification
                            ? isEn
                              ? 'Uploading & Submitting...'
                              : 'جاري الرفع والإرسال...'
                            : isEn
                            ? 'Submit for Review'
                            : 'إرسال للمراجعة'}
                        </span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            );
          })()}
        </section>
      </div>

      {feedback && (
        <div
          className={`mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-bold ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
          role="alert"
        >
          <span className="inline-flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            )}
            {feedback.text}
          </span>
          <div className="flex items-center gap-2">
            {feedback.showUpgradeCta && (
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="rounded-lg bg-[#0B3954] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#082A3E]"
              >
                {isEn ? 'Upgrade Plan' : 'ترقية الباقة'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="rounded-lg p-1 hover:bg-black/5"
              aria-label={isEn ? 'Dismiss alert' : 'إغلاق التنبيه'}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {loadError && (
        <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800">
          {loadError}
        </div>
      )}

      {/* Add / Edit Form */}
      {isFormOpen && (
        <section className="mt-6 rounded-2xl border border-[#0B3954]/20 bg-white p-5 shadow-xs sm:p-7">
          <div className="flex items-center justify-between border-b border-stone-100 pb-4">
            <h2 className="text-lg font-bold text-[#0B3954]">
              {editingUnitId
                ? isEn
                  ? 'Edit Unit Details'
                  : 'تعديل بيانات الوحدة'
                : isEn
                ? 'Add New Property Listing'
                : 'إضافة وحدة عقارية جديدة'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setIsFormOpen(false);
                setEditingUnitId(null);
              }}
              className="rounded-xl p-2 text-[#6B7280] hover:bg-slate-100"
              aria-label={isEn ? 'Close form' : 'إغلاق النموذج'}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSaveUnit} className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn ? 'Listing Title' : 'عنوان الإعلان'}
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder={
                    isEn
                      ? 'e.g. 2BR Lagoon-View Chalet in Marassi'
                      : 'مثال: شاليه غرفتين يطل على البحيرة في مراسي'
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn ? 'Property Type' : 'نوع العقار'}
                </label>
                <select
                  value={form.propertyType}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, propertyType: e.target.value as PropertyType }))
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                >
                  {EDITABLE_PROPERTY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {localizePropertyType(t, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn ? 'Advertiser Role' : 'صفة المعلن'}
                </label>
                <select
                  value={form.advertiserRole}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      advertiserRole: e.target.value as AdvertiserRoleLabel,
                    }))
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                >
                  {EDITABLE_ADVERTISER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {localizeAdvertiserRole(r, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn
                    ? 'WhatsApp Contact Number (Protected)'
                    : 'رقم الواتساب للتواصل (محمي في chalet_contacts)'}
                </label>
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={form.ownerPhone}
                  onChange={(e) => setForm((p) => ({ ...p, ownerPhone: e.target.value }))}
                  placeholder="01012345678"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-start text-sm font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* 3-Level Location + Manual Override */}
            <div className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B3954]">
                  <MapPin className="h-4 w-4 text-[#D4A373]" />
                  {isEn
                    ? 'Location (Governorate → City → Resort / Area)'
                    : 'الموقع (المحافظة ← المدينة ← القرية / المنطقة)'}
                </span>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#6B7280]">
                  <input
                    type="checkbox"
                    checked={form.manualLocationMode}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, manualLocationMode: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#0B3954]"
                  />
                  <span>{isEn ? 'Enter city & area manually' : 'إدخال المدينة والمنطقة يدوياً'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                    {isEn ? 'Governorate' : 'المحافظة'}
                  </label>
                  <select
                    value={form.governorate}
                    onChange={(e) => handleGovernorateSelect(e.target.value)}
                    className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none sm:text-sm"
                  >
                    {ALL_GOVERNORATE_NAMES.map((g) => (
                      <option key={g} value={g}>
                        {localizeGovernorate(g, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                    {isEn ? 'City / District' : 'المدينة / المركز'}
                  </label>
                  {form.manualLocationMode ? (
                    <input
                      type="text"
                      required
                      value={form.city}
                      onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                      placeholder={isEn ? 'Enter city name...' : 'اكتب اسم المدينة...'}
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none sm:text-sm"
                    />
                  ) : (
                    <select
                      value={form.city}
                      onChange={(e) => handleCitySelect(e.target.value)}
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none sm:text-sm"
                    >
                      {citiesForSelectedGov.map((c) => (
                        <option key={c.name} value={c.name}>
                          {localizeCity(c.name, lang)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                    {isEn ? 'Resort / Compound / Area' : 'القرية / المنطقة / الحي'}
                  </label>
                  {form.manualLocationMode || form.manualAreaMode ? (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={form.areaOrVillage}
                        onChange={(e) => setForm((p) => ({ ...p, areaOrVillage: e.target.value }))}
                        placeholder={
                          isEn
                            ? 'Enter resort or compound name...'
                            : 'اكتب اسم القرية أو الكمبوند يدوياً...'
                        }
                        className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none sm:text-sm"
                      />
                      {!form.manualLocationMode && areasForSelectedCity.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              manualAreaMode: false,
                              areaOrVillage: areasForSelectedCity[0] ?? '',
                            }))
                          }
                          className="h-11 shrink-0 rounded-xl border border-stone-200/70 bg-white px-2.5 text-[11px] font-semibold text-[#0B3954] hover:bg-stone-50"
                        >
                          {isEn ? 'List' : 'القائمة'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <select
                      value={form.areaOrVillage}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') {
                          setForm((p) => ({ ...p, manualAreaMode: true, areaOrVillage: '' }));
                        } else {
                          setForm((p) => ({ ...p, areaOrVillage: val }));
                        }
                      }}
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none sm:text-sm"
                    >
                      <option value="">
                        {isEn ? 'Select area (optional)' : 'اختر المنطقة (اختياري)'}
                      </option>
                      {areasForSelectedCity.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                      <option value="__custom__">
                        {isEn
                          ? '+ Other (type resort or compound manually)'
                          : '+ أخرى (كتابة اسم قرية أو كمبوند يدوياً)'}
                      </option>
                    </select>
                  )}
                </div>
              </div>
            </div>

            {/* Price & Flexible Deposit */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isMonthlySelected
                    ? isEn
                      ? 'Monthly Rent (EGP)'
                      : 'الإيجار الشهري (ج.م)'
                    : isEn
                    ? 'Price Per Night (EGP)'
                    : 'سعر الليلة (ج.م)'}
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.priceText}
                  onChange={(e) => setForm((p) => ({ ...p, priceText: e.target.value }))}
                  placeholder={
                    isMonthlySelected
                      ? isEn
                        ? 'e.g. 15000'
                        : 'مثال: 15000'
                      : isEn
                      ? 'e.g. 2500'
                      : 'مثال: 2500'
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn ? 'Reference Deposit Type' : 'نوع العربون الاسترشادي'}
                </label>
                <select
                  value={form.depositType}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, depositType: e.target.value as DepositType }))
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                >
                  <option value="percent">{isEn ? 'Percentage (%)' : 'نسبة مئوية (%)'}</option>
                  <option value="fixed">{isEn ? 'Fixed Amount (EGP)' : 'مبلغ ثابت (ج.م)'}</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn
                    ? `Deposit Value (${form.depositType === 'percent' ? '%' : 'EGP'}) — Optional`
                    : `قيمة العربون (${form.depositType === 'percent' ? '%' : 'ج.م'}) — اختياري`}
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.depositValueText}
                  onChange={(e) => setForm((p) => ({ ...p, depositValueText: e.target.value }))}
                  placeholder={
                    form.depositType === 'percent'
                      ? isEn
                        ? 'e.g. 20'
                        : 'مثال: 20'
                      : isEn
                      ? 'e.g. 1000'
                      : 'مثال: 1000'
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Optional Cleaning Fee & Refundable Security Deposit */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {!isMonthlySelected && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {isEn
                      ? 'Cleaning & Prep Fee (EGP) — Optional'
                      : 'رسوم النظافة والتجهيز (ج.م) — اختياري'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.cleaningFeeText}
                    onChange={(e) => setForm((p) => ({ ...p, cleaningFeeText: e.target.value }))}
                    placeholder={isEn ? 'e.g. 500' : 'مثال: 500'}
                    className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn
                    ? 'Refundable Security Deposit at Check-in (EGP) — Optional'
                    : 'التأمين المسترد عند الاستلام (ج.م) — اختياري'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.securityDepositText}
                  onChange={(e) => setForm((p) => ({ ...p, securityDepositText: e.target.value }))}
                  placeholder={isEn ? 'e.g. 2000' : 'مثال: 2000'}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Optional Flexible Weekend & Seasonal Pricing */}
            {!isMonthlySelected && (
              <div className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4">
                <div className="mb-3">
                  <span className="block text-xs font-bold text-[#0B3954]">
                    {isEn
                      ? 'Flexible Weekend & Seasonal Pricing (Optional)'
                      : 'التسعير المرن للويك إند والمواسم (اختياري)'}
                  </span>
                  <span className="text-[11px] text-[#6B7280]">
                    {isEn
                      ? 'Automatically applies on Thursday & Friday nights or within your chosen seasonal date range.'
                      : 'تُطبّق تلقائياً على ليالي الخميس والجمعة أو خلال فترة الموسم المحددة.'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      {isEn ? 'Weekend Night (EGP)' : 'سعر ليلة الويك إند (ج.م)'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={form.weekendPriceText}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, weekendPriceText: e.target.value }))
                      }
                      placeholder={isEn ? 'e.g. 3200' : 'مثال: 3200'}
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      {isEn ? 'Seasonal Night (EGP)' : 'سعر ليلة الموسم (ج.م)'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={form.seasonalPriceText}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, seasonalPriceText: e.target.value }))
                      }
                      placeholder={isEn ? 'e.g. 4000' : 'مثال: 4000'}
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      {isEn ? 'Season / Holiday Name' : 'اسم الموسم / العيد'}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={form.seasonalLabel}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, seasonalLabel: e.target.value }))
                      }
                      placeholder={isEn ? 'e.g. Eid Al-Adha' : 'مثال: عيد الأضحى'}
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      {isEn ? 'Season Start' : 'بداية الموسم'}
                    </label>
                    <input
                      type="date"
                      value={form.seasonalStart}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, seasonalStart: e.target.value }))
                      }
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      {isEn ? 'Season End' : 'نهاية الموسم'}
                    </label>
                    <input
                      type="date"
                      value={form.seasonalEnd}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, seasonalEnd: e.target.value }))
                      }
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Specs */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn ? 'Bedrooms' : 'غرف النوم'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.bedrooms}
                  onChange={(e) => setForm((p) => ({ ...p, bedrooms: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn ? 'Bathrooms' : 'الحمامات'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.bathrooms}
                  onChange={(e) => setForm((p) => ({ ...p, bathrooms: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn ? 'Max Guests' : 'أقصى عدد أفراد'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.maxGuests}
                  onChange={(e) => setForm((p) => ({ ...p, maxGuests: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn ? 'Area (sqm)' : 'المساحة (م²)'}
                </label>
                <input
                  type="number"
                  min={10}
                  value={form.areaSqmText}
                  onChange={(e) => setForm((p) => ({ ...p, areaSqmText: e.target.value }))}
                  placeholder={isEn ? 'Optional' : 'اختياري'}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937]"
                />
              </div>
            </div>

            {/* Description & Rules */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn ? 'Detailed Description' : 'وصف تفصيلي للوحدة'}
                </label>
                <textarea
                  rows={4}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder={
                    isEn
                      ? 'Mention view, floor level, proximity to beach or services, furnishing condition...'
                      : 'اذكر الإطلالة، الطابق، القرب من البحر أو الخدمات، وحالة الفرش...'
                  }
                  className="w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 text-sm text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isEn
                    ? 'House Rules & Notes (one per line)'
                    : 'شروط وملاحظات الإيجار (سطر لكل شرط)'}
                </label>
                <textarea
                  rows={4}
                  value={form.rulesText}
                  onChange={(e) => setForm((p) => ({ ...p, rulesText: e.target.value }))}
                  placeholder={
                    isEn
                      ? 'Families only\nCheck-in at 2:00 PM'
                      : 'العائلات فقط\nالدخول الساعة ٢ ظهراً'
                  }
                  className="w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 text-sm text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Amenities */}
            <div>
              <span className="mb-2 block text-xs font-semibold text-slate-700">
                {isEn ? 'Available Amenities' : 'المميزات المتوفرة'}
              </span>
              <div className="flex flex-wrap gap-2">
                {AMENITIES.map((a) => {
                  const selected = form.amenities.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => handleToggleAmenity(a.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        selected
                          ? 'border-[#0B3954] bg-[#0B3954] text-white'
                          : 'border-stone-200/70 bg-[#FAF9F6] text-[#1F2937] hover:border-[#D4A373]'
                      }`}
                    >
                      {localizeAmenity(a.id, lang)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Property Images (`property-images`) */}
            <div className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="block text-xs font-bold text-[#0B3954]">
                    {isEn
                      ? 'Property Photos (Uploaded securely to property-images)'
                      : 'صور الوحدة (تُرفع في مسار حسابك داخل حاوية property-images)'}
                  </span>
                  <span className="text-[11px] text-[#6B7280]">
                    {isEn
                      ? 'Photos are automatically compressed to WebP for faster loading.'
                      : 'يتم ضغط الصور تلقائياً بصيغة WebP لتسريع التحميل.'}
                  </span>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0B3954] px-4 py-2 text-xs font-bold text-white hover:bg-[#082A3E]">
                  <ImagePlus className="h-4 w-4" />
                  <span>
                    {uploadingImages
                      ? isEn
                        ? 'Uploading...'
                        : 'جاري الرفع...'
                      : isEn
                      ? 'Upload Photos'
                      : 'رفع صور من الجهاز'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    disabled={uploadingImages}
                    onChange={(e) => void handleUploadFiles(e)}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  type="url"
                  dir="ltr"
                  value={form.manualImageUrl}
                  onChange={(e) => setForm((p) => ({ ...p, manualImageUrl: e.target.value }))}
                  placeholder={
                    isEn
                      ? 'Or add a direct image URL https://...'
                      : 'أو أضف رابط صورة مباشر https://...'
                  }
                  className="h-10 min-w-[220px] flex-1 rounded-xl border border-stone-200/70 bg-white px-3 text-xs text-[#1F2937]"
                />
                <button
                  type="button"
                  onClick={handleAddManualImageUrl}
                  className="h-10 rounded-xl border border-stone-200/70 bg-white px-3.5 text-xs font-bold text-[#0B3954] hover:bg-slate-100"
                >
                  {isEn ? 'Add URL' : 'إضافة الرابط'}
                </button>
              </div>

              {form.images.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {form.images.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="group relative aspect-square overflow-hidden rounded-xl border border-stone-200/70 bg-white"
                    >
                      <img
                        {...buildResponsiveImageAttributes(url, '160px')}
                        alt={isEn ? `Property photo ${idx + 1}` : `صورة الوحدة ${idx + 1}`}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            images: p.images.filter((_, i) => i !== idx),
                          }))
                        }
                        aria-label={isEn ? 'Remove photo' : 'حذف الصورة'}
                        className="absolute end-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-red-600 text-white shadow-xs"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {!editingUnitId && duplicateWarningUnit && (
              <div
                data-testid="duplicate-warning-box"
                className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
              >
                <p className="font-bold">
                  {isEn
                    ? `Potential duplicate detected: "${duplicateWarningUnit.title}" (${duplicateWarningUnit.city})`
                    : `تنبيه: توجد وحدة مشابهة منشورة لديك («${duplicateWarningUnit.title}» — ${duplicateWarningUnit.city})`}
                </p>
                <label className="mt-2.5 flex cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    data-testid="duplicate-confirm-checkbox"
                    checked={confirmSimilarUnit}
                    onChange={(e) => setConfirmSimilarUnit(e.target.checked)}
                    className="h-4 w-4 rounded border-amber-400 text-[#0B3954]"
                  />
                  <span>
                    {isEn
                      ? 'I confirm this is a separate physical unit and not a duplicate listing.'
                      : 'أؤكد أن هذه وحدة مستقلة ومختلفة وليست إعلاناً مكرراً.'}
                  </span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-3 border-t border-stone-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  setEditingUnitId(null);
                  setDuplicateWarningUnit(null);
                  setConfirmSimilarUnit(false);
                }}
                className="min-h-[44px] rounded-xl border border-stone-200/70 bg-white px-5 py-2 text-xs font-bold text-[#6B7280] hover:bg-slate-50"
              >
                {isEn ? 'Cancel' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={savingUnit || uploadingImages}
                className="min-h-[44px] rounded-xl bg-[#0B3954] px-6 py-2 text-sm font-bold text-white shadow-xs hover:bg-[#082A3E] disabled:opacity-60"
              >
                {savingUnit
                  ? isEn
                    ? 'Saving...'
                    : 'جاري الحفظ...'
                  : editingUnitId
                  ? isEn
                    ? 'Save Changes'
                    : 'حفظ التعديلات'
                  : isEn
                  ? 'Publish Unit Now'
                  : 'نشر الوحدة الآن'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Instant AI Lead Alerts & Broker CRM + Webhook Settings */}
      <section
        aria-label={
          isEn
            ? 'Serious lead alerts and instant notification settings'
            : 'تنبيهات العملاء الجادين وإعدادات الإشعارات الفورية'
        }
        className="mt-6 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#0B3954]">
              <MessageSquareDot className="h-4.5 w-4.5 text-[#D4A373]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-[#0B3954]">
                  {isEn ? 'Serious Lead Alerts & Inquiries' : 'تنبيهات واستفسارات العملاء الجادين'}
                </h2>
                {aiLeadInquiries.filter((i) => i.status === 'new').length > 0 && (
                  <span className="rounded-full bg-[#D4A373] px-2.5 py-0.5 text-[11px] font-bold text-[#1F2937]">
                    {formatNum(aiLeadInquiries.filter((i) => i.status === 'new').length, lang)}{' '}
                    {isEn ? 'new' : 'جديد'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#6B7280]">
                {isEn
                  ? 'Every client who submits a 24h protected hold or direct inquiry appears here.'
                  : 'يُحفظ هنا كل عميل أرسل طلب حجز مبدئي محمي ٢٤ ساعة أو استفساراً مباشراً.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowOwnerWebhookPanel((prev) => !prev)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-[#0B3954] hover:bg-stone-100"
          >
            <BellRing className="h-3.5 w-3.5 text-[#D4A373]" />
            <span>
              {showOwnerWebhookPanel
                ? isEn
                  ? 'Hide Webhook URL'
                  : 'إخفاء رابط Webhook'
                : isEn
                ? 'Instant Webhook Alerts'
                : 'تنبيهات Webhook الفورية'}
            </span>
          </button>
        </div>

        {showOwnerWebhookPanel && (
          <div className="mt-4 rounded-xl border border-[#D4A373]/60 bg-[#FAF6F0] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0B3954]">
                {isEn
                  ? 'Instant Webhook Alert URL (Slack / Discord / Zapier)'
                  : 'رابط Webhook للتنبيهات الفورية (Slack / Discord / Zapier)'}
              </span>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#1F2937]">
                <input
                  type="checkbox"
                  checked={ownerWebhookEnabled}
                  onChange={(e) => setOwnerWebhookEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#0B3954]"
                />
                <span>{isEn ? 'Enable Instant Dispatch' : 'تفعيل الإرسال الفوري'}</span>
              </label>
            </div>
            <form onSubmit={handleSaveOwnerWebhook} className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                dir="ltr"
                value={ownerWebhookUrl}
                onChange={(e) => setOwnerWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/..."
                className="h-10 flex-1 rounded-xl border border-stone-200 bg-white px-3 text-left text-xs text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingOwnerWebhook}
                className="h-10 shrink-0 rounded-xl bg-[#0B3954] px-4 text-xs font-bold text-white hover:bg-[#082A3E] disabled:opacity-60"
              >
                {savingOwnerWebhook
                  ? isEn
                    ? 'Saving...'
                    : 'جاري الحفظ...'
                  : isEn
                  ? 'Save'
                  : 'حفظ'}
              </button>
              <button
                type="button"
                disabled={testingOwnerWebhook}
                onClick={() => void handleTestOwnerWebhook()}
                className="h-10 shrink-0 rounded-xl border border-[#D4A373] bg-white px-4 text-xs font-bold text-[#0B3954] hover:bg-stone-50 disabled:opacity-60"
              >
                {testingOwnerWebhook
                  ? isEn
                    ? 'Testing...'
                    : 'جاري الاختبار...'
                  : isEn
                  ? 'Test Alert'
                  : 'اختبار التنبيه'}
              </button>
            </form>
          </div>
        )}

        {generalLeadInquiries.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            {isEn
              ? 'No client inquiries yet — leads will appear here as soon as a guest sends details or a 24h hold.'
              : 'لا توجد استفسارات عملاء عامة مسجلة بعد — ستظهر هنا فور إرسال أي عميل لبياناته أو حجزه المبدئي.'}
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {generalLeadInquiries.slice(0, 8).map((inq) => (
              <div
                key={inq.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 text-xs sm:flex-row sm:items-center ${
                  inq.status === 'new'
                    ? 'border-[#D4A373] bg-[#FAF6F0]/70'
                    : 'border-stone-200/70 bg-[#FAF9F6]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-[#0B3954]">{inq.visitorName}</strong>
                    {inq.visitorPhone && (
                      <span dir="ltr" className="font-semibold text-[#1F2937]">
                        {inq.visitorPhone}
                      </span>
                    )}
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#0B3954]">
                      {inq.source === 'hold_24h'
                        ? isEn
                          ? '24h Protected Hold'
                          : 'حجز مبدئي ٢٤ ساعة'
                        : isEn
                        ? 'Direct Inquiry'
                        : 'استفسار مباشر'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        inq.status === 'new'
                          ? 'bg-emerald-100 text-emerald-800'
                          : inq.status === 'contacted'
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-stone-200 text-[#6B7280]'
                      }`}
                    >
                      {inq.status === 'new'
                        ? isEn
                          ? 'New'
                          : 'جديد'
                        : inq.status === 'contacted'
                        ? isEn
                          ? 'Contacted'
                          : 'تم التواصل'
                        : isEn
                        ? 'Archived'
                        : 'مؤرشف'}
                    </span>
                    <span className="text-[10px] text-[#6B7280]">
                      • {formatDateLocale(inq.createdAt.slice(0, 10), lang)}
                    </span>
                  </div>
                  <p className="text-[#4B5563]">
                    {inq.chaletTitle} •{' '}
                    {inq.checkIn ? `${formatDateLocale(inq.checkIn, lang)} ` : ''}
                    ({formatNum(inq.nights, lang)} {isEn ? 'nights' : 'ليالٍ'} •{' '}
                    {formatNum(inq.guests, lang)} {isEn ? 'guests' : 'أفراد'})
                    {inq.estimatedTotal > 0 && ` • ${formatCurrency(inq.estimatedTotal, lang)}`}
                  </p>
                </div>

                <div
                  data-testid="lead-instant-alert-actions"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {inq.visitorPhone && (
                    <a
                      href={buildWhatsAppPhoneUrl(
                        inq.visitorPhone,
                        isEn
                          ? `Hi ${inq.visitorName}, following up regarding your inquiry on "${inq.chaletTitle}" via AgzStay.`
                          : `أهلاً بك يا ${inq.visitorName} بخصوص استفسارك على "${inq.chaletTitle}" على AgzStay.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>{isEn ? 'WhatsApp' : 'واتساب'}</span>
                    </a>
                  )}
                  <a
                    href={buildTelegramShareUrl(buildLeadAlertSummary(inq))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                  >
                    <Send className="h-3 w-3" />
                    <span>{isEn ? 'Telegram' : 'تليجرام'}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyLeadAlertSummary(inq)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3954] hover:bg-stone-50"
                  >
                    {copiedLeadAlertId === inq.id ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-[#D4A373]" />
                    )}
                    <span>
                      {copiedLeadAlertId === inq.id
                        ? isEn
                          ? 'Copied'
                          : 'تم النسخ'
                        : isEn
                        ? 'Copy Summary'
                        : 'نسخ الملخص'}
                    </span>
                  </button>
                  {inq.status !== 'contacted' && (
                    <button
                      type="button"
                      disabled={updatingInquiryId === inq.id}
                      onClick={() => void handleUpdateInquiryStatus(inq.id, 'contacted')}
                      className="min-h-[34px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3954] hover:bg-stone-50"
                    >
                      {isEn ? 'Mark Contacted' : 'تم التواصل'}
                    </button>
                  )}
                  {inq.status !== 'archived' && (
                    <button
                      type="button"
                      disabled={updatingInquiryId === inq.id}
                      onClick={() => void handleUpdateInquiryStatus(inq.id, 'archived')}
                      className="min-h-[34px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B7280] hover:bg-stone-50"
                    >
                      {isEn ? 'Archive' : 'أرشفة'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Dedicated Video Tour Requests (5 Minutes) Section */}
      <section
        data-testid="video-tour-requests-section"
        aria-label={isEn ? 'Live 5-minute video tour requests' : 'طلبات معاينة الفيديو المباشرة'}
        className="mt-6 rounded-2xl border border-[#D4A373]/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF6F0] text-[#0B3954]">
              <Video className="h-4.5 w-4.5 text-[#D4A373]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-[#0B3954]">
                  {isEn
                    ? 'Live Video Tour Requests (5 Minutes)'
                    : 'طلبات معاينة الفيديو المباشرة (٥ دقائق)'}
                </h2>
                {videoTourInquiries.filter((i) => i.status === 'new').length > 0 && (
                  <span className="rounded-full bg-[#D4A373] px-2.5 py-0.5 text-[11px] font-bold text-[#1F2937]">
                    {formatNum(videoTourInquiries.filter((i) => i.status === 'new').length, lang)}{' '}
                    {isEn ? 'awaiting call' : 'بانتظار المكالمة'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#6B7280]">
                {isEn
                  ? 'Dedicated queue showing requested dates & slots for live walkthroughs via WhatsApp.'
                  : 'قسم مستقل يعرض الموعد والوقت المطلوب لمكالمات المعاينة المباشرة وتواصل واتساب وتحديث الحالة.'}
              </p>
            </div>
          </div>
        </div>

        {videoTourInquiries.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            {isEn
              ? 'No live video tour requests yet — tenant requests for a 5-minute video walkthrough will appear here.'
              : 'لا توجد طلبات معاينة فيديو مباشرة حالياً — عند طلب مستأجر لمكالمة فيديو ٥ دقائق ستظهر هنا بالموعد والتفاصيل.'}
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {videoTourInquiries.map((inq) => (
              <div
                key={inq.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 text-xs sm:flex-row sm:items-center ${
                  inq.status === 'new'
                    ? 'border-[#D4A373] bg-[#FAF6F0]/70'
                    : 'border-stone-200/70 bg-[#FAF9F6]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-[#0B3954]">{inq.visitorName}</strong>
                    {inq.visitorPhone && (
                      <span dir="ltr" className="font-semibold text-[#1F2937]">
                        {inq.visitorPhone}
                      </span>
                    )}
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#0B3954]">
                      {isEn ? '5-Min Video Tour' : 'معاينة فيديو ٥ دقائق'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        inq.status === 'new'
                          ? 'bg-emerald-100 text-emerald-800'
                          : inq.status === 'contacted'
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-stone-200 text-[#6B7280]'
                      }`}
                    >
                      {inq.status === 'new'
                        ? isEn
                          ? 'New'
                          : 'جديد'
                        : inq.status === 'contacted'
                        ? isEn
                          ? 'Toured / Contacted'
                          : 'تمت المعاينة / التواصل'
                        : isEn
                        ? 'Archived'
                        : 'مؤرشف'}
                    </span>
                    <span className="text-[10px] text-[#6B7280]">
                      • {formatDateLocale(inq.createdAt.slice(0, 10), lang)}
                    </span>
                  </div>
                  <p className="font-semibold text-[#0B3954]">
                    {inq.chaletTitle}
                    {inq.checkIn
                      ? isEn
                        ? ` • Slot: ${formatDateLocale(inq.checkIn, lang)}`
                        : ` • الموعد: ${formatDateLocale(inq.checkIn, lang)}`
                      : ''}
                  </p>
                  {inq.summaryText && (
                    <p className="text-[11px] font-semibold text-[#4B5563]">{inq.summaryText}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {inq.visitorPhone && (
                    <a
                      href={buildWhatsAppPhoneUrl(
                        inq.visitorPhone,
                        isEn
                          ? `Hi ${inq.visitorName}, regarding your 5-minute live video tour request for "${inq.chaletTitle}" on AgzStay.`
                          : `أهلاً بك يا ${inq.visitorName} بخصوص طلب معاينة الفيديو (٥ دقائق) لوحدة "${inq.chaletTitle}" على AgzStay.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>{isEn ? 'WhatsApp Tour' : 'واتساب المعاينة'}</span>
                    </a>
                  )}
                  <a
                    href={buildTelegramShareUrl(buildLeadAlertSummary(inq))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                  >
                    <Send className="h-3 w-3" />
                    <span>{isEn ? 'Telegram' : 'تليجرام'}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyLeadAlertSummary(inq)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3954] hover:bg-stone-50"
                  >
                    {copiedLeadAlertId === inq.id ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-[#D4A373]" />
                    )}
                    <span>
                      {copiedLeadAlertId === inq.id
                        ? isEn
                          ? 'Copied'
                          : 'تم النسخ'
                        : isEn
                        ? 'Copy Summary'
                        : 'نسخ الملخص'}
                    </span>
                  </button>
                  {inq.status !== 'contacted' && (
                    <button
                      type="button"
                      disabled={updatingInquiryId === inq.id}
                      onClick={() => void handleUpdateInquiryStatus(inq.id, 'contacted')}
                      className="min-h-[34px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3954] hover:bg-stone-50"
                    >
                      {isEn ? 'Mark Toured' : 'تمت المعاينة'}
                    </button>
                  )}
                  {inq.status !== 'archived' && (
                    <button
                      type="button"
                      disabled={updatingInquiryId === inq.id}
                      onClick={() => void handleUpdateInquiryStatus(inq.id, 'archived')}
                      className="min-h-[34px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B7280] hover:bg-stone-50"
                    >
                      {isEn ? 'Archive' : 'أرشفة'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Market Demand & Pricing Insights Card */}
      <section
        data-testid="market-demand-insights-card"
        aria-label={
          isEn
            ? 'Market supply & demand benchmarks and area average prices'
            : 'مؤشرات العرض والطلب ومتوسط أسعار المناطق'
        }
        className="mt-6 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#0B3954]">
              <BarChart3 className="h-4.5 w-4.5 text-[#D4A373]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0B3954]">
                {isEn
                  ? 'Market Demand & Area Asking Price Benchmarks'
                  : 'مؤشرات العرض والطلب وأسعار المناطق في السوق'}
              </h2>
              <p className="text-[11px] text-[#6B7280]">
                {isEn
                  ? 'Average currently listed asking prices across active units in the database (not closed transaction prices).'
                  : 'متوسط الأسعار المعلنة حالياً (Asking Prices) للوحدات النشطة في قاعدة البيانات وليست أسعار إتمام التعاقدات.'}
              </p>
            </div>
          </div>

          {units.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-xl bg-[#FAF9F6] px-3 py-1.5 font-bold text-[#0B3954]">
                {isEn ? 'Portfolio avg:' : 'متوسط محفظتك:'}{' '}
                {formatCurrency(marketDemandInsights.portfolioAveragePrice, lang)}
              </span>
              {marketDemandInsights.aboveMarketCount > 0 && (
                <span className="rounded-xl bg-amber-50 px-3 py-1.5 font-bold text-amber-800">
                  {formatNum(marketDemandInsights.aboveMarketCount, lang)}{' '}
                  {isEn ? 'above market' : 'أعلى من السوق'}
                </span>
              )}
              {marketDemandInsights.belowMarketCount > 0 && (
                <span className="rounded-xl bg-sky-50 px-3 py-1.5 font-bold text-sky-800">
                  {formatNum(marketDemandInsights.belowMarketCount, lang)}{' '}
                  {isEn ? 'below market' : 'أقل من السوق'}
                </span>
              )}
            </div>
          )}
        </div>

        {loadError && marketDemandInsights.topAreas.length === 0 ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-xs font-semibold text-red-800">
            {isEn
              ? `Could not load market insights from database: ${loadError}`
              : `تعذر تحميل مؤشرات السوق من قاعدة البيانات: ${loadError}`}
          </div>
        ) : loading && marketDemandInsights.topAreas.length === 0 ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-busy="true">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 animate-pulse rounded-xl border border-stone-200/70 bg-[#FAF9F6]"
              />
            ))}
          </div>
        ) : marketDemandInsights.topAreas.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            {isEn
              ? 'Not enough active listing data yet to compute area price benchmarks.'
              : 'لا توجد بيانات كافية بعد لحساب متوسط الأسعار المعلنة حسب المنطقة.'}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {marketDemandInsights.topAreas.map((area) => {
              const areaDemandText = isEn
                ? area.demandScore >= 60
                  ? 'Very High Demand'
                  : area.demandScore >= 30
                  ? 'Active Demand'
                  : 'Growing'
                : area.demandLabel;
              const areaDisplayName =
                localizeCity(area.cityLabel, lang) !== area.cityLabel
                  ? localizeCity(area.cityLabel, lang)
                  : localizeGovernorate(area.cityLabel, lang);
              return (
                <div
                  key={`${area.governorate}-${area.cityLabel}`}
                  className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="line-clamp-1 font-bold text-[#0B3954]">{areaDisplayName}</span>
                    <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {areaDemandText}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-extrabold text-[#0B3954]">
                    {formatCurrency(area.averageNightlyPrice, lang)}
                    <span className="text-[10px] font-normal text-[#6B7280]">
                      {isEn ? ' / avg asking' : ' / متوسط معلن'}
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-[#6B7280]">
                    {formatNum(area.unitCount, lang)} {isEn ? 'units' : 'وحدة'} •{' '}
                    {isEn ? 'Range' : 'النطاق'} {formatCurrency(area.minNightlyPrice, lang)} –{' '}
                    {formatCurrency(area.maxNightlyPrice, lang)}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {marketDemandInsights.alerts.length > 0 && (
          <div className="mt-4 space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5 text-xs">
            <p className="font-bold text-[#0B3954]">
              {isEn
                ? 'Smart pricing alerts for your units (vs. active asking prices):'
                : 'تنبيهات تسعير ذكية لوحداتك (مقارنة بالأسعار المعلنة):'}
            </p>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {marketDemandInsights.alerts.slice(0, 4).map((alert) => {
                const adviceText = isEn
                  ? alert.direction === 'above_market'
                    ? `${Math.abs(alert.deltaPercent)}% above similar units (${formatCurrency(
                        alert.marketAverage,
                        lang
                      )} avg).`
                    : `${Math.abs(alert.deltaPercent)}% below similar units (${formatCurrency(
                        alert.marketAverage,
                        lang
                      )} avg).`
                  : alert.adviceAr;
                return (
                  <div
                    key={alert.chaletId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/70 bg-white px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#1F2937]">{alert.title}</p>
                      <p className="text-[11px] text-[#6B7280]">{adviceText}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        alert.direction === 'above_market'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-sky-100 text-sky-900'
                      }`}
                    >
                      {isEn ? 'Area avg' : 'متوسط المنطقة'}{' '}
                      {formatCurrency(alert.marketAverage, lang)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Reverse Request / Broadcast Requests Board */}
      <section
        data-testid="broadcast-requests-board"
        aria-label={isEn ? 'Open tenant rental requests' : 'الطلبات المفتوحة من المستأجرين'}
        className="mt-6 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#0B3954]">
              <Megaphone className="h-4.5 w-4.5 text-[#D4A373]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#0B3954]">
                  {isEn
                    ? 'Open Tenant Requests Board (Pitch Your Unit)'
                    : 'لوحة الطلبات المفتوحة من المستأجرين (رشّح وحدتك)'}
                </h2>
                {rentalRequests.length > 0 && (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    {formatNum(filteredRentalRequests.length, lang)} /{' '}
                    {formatNum(rentalRequests.length, lang)} {isEn ? 'requests' : 'طلب'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#6B7280]">
                {isEn
                  ? 'Filter by governorate or budget, recommend a matching unit, or mark requests as handled.'
                  : 'صفِّ الطلبات حسب المنطقة أو الميزانية، رشّح وحدتك المناسبة، أو حدد الطلب كـ «تم التعامل».'}
              </p>
            </div>
          </div>

          {rentalRequests.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label={
                  isEn ? 'Filter requests by governorate' : 'تصفية الطلبات حسب المحافظة'
                }
                value={requestLocationFilter}
                onChange={(e) => setRequestLocationFilter(e.target.value)}
                className="h-9 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-2.5 text-xs font-semibold text-[#0B3954] focus:border-[#0B3954] focus:outline-none"
              >
                <option value="الكل">{isEn ? 'All Governorates' : 'كل المحافظات'}</option>
                {requestGovernorateOptions.map((gov) => (
                  <option key={gov} value={gov}>
                    {localizeGovernorate(gov, lang)}
                  </option>
                ))}
              </select>

              <input
                type="number"
                min={0}
                step={500}
                aria-label={isEn ? 'Minimum request budget' : 'الحد الأدنى لميزانية الطلب'}
                value={requestMinBudgetFilter}
                onChange={(e) => setRequestMinBudgetFilter(e.target.value)}
                placeholder={isEn ? 'Min budget (EGP)' : 'أدنى ميزانية (ج.م)'}
                className="h-9 w-36 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-2.5 text-xs text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
              />

              <select
                aria-label={isEn ? 'Request status filter' : 'حالة متابعة الطلبات'}
                value={requestStatusFilter}
                onChange={(e) =>
                  setRequestStatusFilter(e.target.value as 'all' | 'pending' | 'handled')
                }
                className="h-9 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-2.5 text-xs font-semibold text-[#0B3954] focus:border-[#0B3954] focus:outline-none"
              >
                <option value="all">{isEn ? 'All Statuses' : 'كل الحالات'}</option>
                <option value="pending">{isEn ? 'Awaiting Offer' : 'بانتظار الترشيح'}</option>
                <option value="handled">{isEn ? 'Handled' : 'تم التعامل معه'}</option>
              </select>
            </div>
          )}
        </div>

        {filteredRentalRequests.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            {rentalRequests.length === 0
              ? isEn
                ? 'No active tenant requests right now — new broadcast requests will appear here automatically.'
                : 'لا توجد طلبات مفتوحة نشطة من المستأجرين حالياً — ستظهر هنا فور بث أي طلب جديد.'
              : isEn
              ? 'No open requests match your current filter selection.'
              : 'لا توجد طلبات مفتوحة مطابقة لفلاتر البحث المحددة حالياً.'}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {filteredRentalRequests.slice(0, 12).map((req) => {
              const selectedUnitId =
                offerChaletByReqId[req.id] ||
                units.find((u) => u.availabilityStatus === 'active')?.id ||
                units[0]?.id ||
                '';
              const selectedUnit = units.find((u) => u.id === selectedUnitId);
              const priceVal =
                offerPriceByReqId[req.id] ??
                (selectedUnit
                  ? String(selectedUnit.pricePerNight)
                  : req.maxBudget > 0
                  ? String(req.maxBudget)
                  : '');
              const myExistingOffers = (req.offers ?? []).filter((o) => o.hostId === authUser?.id);
              const isSent = Boolean(sentOfferReqIds[req.id]) || myExistingOffers.length > 0;
              const isMarkedHandled = handledRequestIds.includes(req.id) || isSent;
              return (
                <div
                  key={req.id}
                  className={`rounded-xl border p-4 text-xs ${
                    isMarkedHandled
                      ? 'border-emerald-200/80 bg-emerald-50/30'
                      : 'border-stone-200/80 bg-[#FAF9F6]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-[#0B3954]">{req.requesterName}</strong>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0B3954]">
                          {localizeGovernorate(req.governorate, lang)}
                          {req.areaOrVillage ? ` • ${req.areaOrVillage}` : ''}
                        </span>
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          {req.maxBudget > 0
                            ? isEn
                              ? `Budget: ${formatCurrency(req.maxBudget, lang)}/night`
                              : `الميزانية: ${formatCurrency(req.maxBudget, lang)}/ليلة`
                            : isEn
                            ? 'Flexible Budget'
                            : 'ميزانية مرنة'}
                        </span>
                        {isMarkedHandled && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            {isSent
                              ? isEn
                                ? 'Offer Sent'
                                : 'تم إرسال ترشيح'
                              : isEn
                              ? 'Handled'
                              : 'تم التعامل'}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[#4B5563]">
                        {formatNum(req.bedrooms, lang)} {isEn ? 'bedrooms' : 'غرف'} •{' '}
                        {formatNum(req.guests, lang)} {isEn ? 'guests' : 'أفراد'}
                        {req.checkIn && req.checkOut
                          ? isEn
                            ? ` • ${formatDateLocale(req.checkIn, lang)} → ${formatDateLocale(
                                req.checkOut,
                                lang
                              )}`
                            : ` • من ${formatDateLocale(req.checkIn, lang)} إلى ${formatDateLocale(
                                req.checkOut,
                                lang
                              )}`
                          : ''}
                      </p>
                      {req.notes && <p className="mt-1 text-[#6B7280]">«{req.notes}»</p>}
                      {myExistingOffers.length > 0 && (
                        <p className="mt-1 text-[11px] font-semibold text-emerald-800">
                          {isEn ? 'Your offer:' : 'ترشيحك المرسل:'}{' '}
                          {myExistingOffers[0].chaletTitle} (
                          {formatCurrency(myExistingOffers[0].offeredPrice, lang)})
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {req.requesterPhone && (
                        <a
                          href={buildWhatsAppPhoneUrl(
                            req.requesterPhone,
                            isEn
                              ? `Hi ${req.requesterName}, I saw your AgzStay request (${req.governorate}) and have a matching unit for your budget.`
                              : `أهلاً بك يا ${req.requesterName}، شاهدت طلبك على AgzStay (${req.governorate}) ولدي وحدة مناسبة لميزانيتك.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>{isEn ? 'WhatsApp Client' : 'واتساب العميل'}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleHandledRequest(req.id)}
                        className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                          handledRequestIds.includes(req.id)
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-stone-200 bg-white text-[#0B3954] hover:bg-stone-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>
                          {handledRequestIds.includes(req.id)
                            ? isEn
                              ? 'Handled ✓'
                              : 'تم التعامل ✓'
                            : isEn
                            ? 'Mark Handled'
                            : 'تحديد كـ تم التعامل'}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2 border-t border-stone-200/70 pt-3 sm:grid-cols-12">
                    {units.length > 0 && (
                      <select
                        value={selectedUnitId}
                        onChange={(e) =>
                          setOfferChaletByReqId((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        aria-label={isEn ? 'Select unit to recommend' : 'اختر الوحدة للترشيح'}
                        className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-[#1F2937] sm:col-span-4"
                      >
                        {units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.title} ({formatCurrency(u.pricePerNight, lang)})
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="number"
                      min={0}
                      value={priceVal}
                      onChange={(e) =>
                        setOfferPriceByReqId((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder={isEn ? 'Offered price/night' : 'السعر المقترح/ليلة'}
                      className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-[#1F2937] sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={offerNoteByReqId[req.id] ?? ''}
                      onChange={(e) =>
                        setOfferNoteByReqId((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder={isEn ? 'Quick message for client...' : 'رسالة سريعة للعميل...'}
                      className={`h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-[#1F2937] ${
                        units.length > 0 ? 'sm:col-span-4' : 'sm:col-span-8'
                      }`}
                    />
                    <button
                      type="button"
                      disabled={submittingOfferReqId === req.id || isSent}
                      onClick={() => void handleSubmitBroadcastOffer(req)}
                      className={`inline-flex h-9 items-center justify-center gap-1 rounded-lg px-3 text-xs font-bold transition sm:col-span-2 ${
                        isSent
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#0B3954] text-white hover:bg-[#082A3E] disabled:opacity-60'
                      }`}
                    >
                      {isSent ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>{isEn ? 'Sent' : 'تم الترشيح'}</span>
                        </>
                      ) : submittingOfferReqId === req.id ? (
                        <span>{isEn ? 'Sending...' : 'جاري الإرسال...'}</span>
                      ) : (
                        <span>{isEn ? 'Pitch Unit' : 'ترشيح وحدة'}</span>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Broker Smart Shortlist Builder («رابط الترشيح الذكي للبروكر») */}
      <section
        data-testid="broker-smart-shortlist-builder"
        aria-label={isEn ? 'Broker Smart Shortlist Builder' : 'منشئ رابط الترشيح الذكي للبروكر'}
        className="mt-6 rounded-2xl border border-[#D4A373]/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B3954] text-white">
              <ListChecks className="h-4.5 w-4.5 text-[#D4A373]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-[#0B3954]">
                  {isEn ? 'Broker Smart Shortlist Link' : 'رابط الترشيح الذكي للبروكر (Shortlist)'}
                </h2>
                <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B3954]">
                  {formatNum(shortlistSelectedIds.length, lang)} / {formatNum(12, lang)}{' '}
                  {isEn ? 'selected' : 'وحدة مختارة'}
                </span>
              </div>
              <p className="text-[11px] text-[#6B7280]">
                {isEn
                  ? 'Select up to 12 units from your portfolio or co-brokering network and send them to your client in one curated link.'
                  : 'اختر حتى ١٢ وحدة من وحداتك أو شبكة الترشيح المتبادل وأرسلها لعميلك في رابط واحد منسّق.'}
              </p>
            </div>
          </div>

          {shortlistPool.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setShortlistSelectedIds(
                    sanitizeShortlistIds(shortlistPool.slice(0, 4).map((item) => item.chalet.id))
                  )
                }
                className="min-h-[36px] rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-[#0B3954] hover:bg-stone-100"
              >
                {isEn ? 'Quick Select Top 4' : 'اختيار أول ٤ وحدات'}
              </button>
              {shortlistSelectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShortlistSelectedIds([])}
                  className="min-h-[36px] rounded-xl border border-stone-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-[#6B7280] hover:bg-stone-50"
                >
                  {isEn ? 'Clear Selection' : 'مسح الاختيار'}
                </button>
              )}
            </div>
          )}
        </div>

        {shortlistPool.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            {isEn
              ? 'Add at least one property (or enable Co-Brokering listings below) to create a client shortlist link.'
              : 'أضف وحدة واحدة على الأقل (أو تصفح وحدات الترشيح المتبادل أدناه) لإنشاء رابط ترشيح للعميل.'}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="shortlist-custom-title"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                {isEn ? 'Shortlist Title for Client (Optional)' : 'عنوان باقة الترشيح للعميل (اختياري)'}
              </label>
              <input
                id="shortlist-custom-title"
                type="text"
                maxLength={80}
                value={shortlistTitle}
                onChange={(e) => setShortlistTitle(e.target.value)}
                placeholder={
                  isEn
                    ? 'e.g., Top North Coast Chalets for August Family Trip'
                    : 'مثال: أفضل ترشيحات الساحل الشمالي لعائلتك'
                }
                className="h-10 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid max-h-64 grid-cols-1 gap-2.5 overflow-y-auto pe-1 sm:grid-cols-2 lg:grid-cols-3">
              {shortlistPool.map(({ chalet: item, source }) => {
                const isSelected = shortlistSelectedIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleToggleShortlistUnit(item.id)}
                    className={`flex items-start justify-between gap-2.5 rounded-xl border p-3 text-start text-xs transition ${
                      isSelected
                        ? 'border-[#0B3954] bg-[#FAF6F0] shadow-2xs'
                        : 'border-stone-200/80 bg-[#FAF9F6] hover:border-[#D4A373]'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#0B3954]">
                          {localizePropertyType(item.propertyType, lang)}
                        </span>
                        {source === 'cobroker' && (
                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                            {isEn ? 'Co-Broker' : 'ترشيح متبادل'}
                          </span>
                        )}
                      </div>
                      <p className="truncate font-bold text-[#1F2937]">{item.title}</p>
                      <p className="truncate text-[11px] text-[#6B7280]">
                        {localizeCity(item.city, lang) || localizeGovernorate(item.governorate, lang)} •{' '}
                        <strong className="text-[#0B3954]">
                          {formatCurrency(item.pricePerNight, lang)}
                        </strong>
                      </p>
                    </div>
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        isSelected
                          ? 'border-[#0B3954] bg-[#0B3954] text-white'
                          : 'border-stone-300 bg-white text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>

            {shortlistSelectedIds.length > 0 && (
              <div className="space-y-3 rounded-xl border border-[#D4A373]/70 bg-[#FAF6F0] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0B3954]">
                    {isEn
                      ? `Ready to share (${formatNum(shortlistSelectedChalets.length, lang)} units):`
                      : `رابط الترشيح جاهز للإرسال (${formatNum(shortlistSelectedChalets.length, lang)} وحدات):`}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyShortlistLink()}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                        copiedShortlistLink
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#0B3954] text-white hover:bg-[#082A3E]'
                      }`}
                    >
                      {copiedShortlistLink ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedShortlistLink
                          ? isEn
                            ? 'Link Copied'
                            : 'تم نسخ الرابط'
                          : isEn
                          ? 'Copy Shortlist Link'
                          : 'نسخ رابط الترشيح'}
                      </span>
                    </button>

                    {shortlistWhatsAppUrl && (
                      <a
                        href={shortlistWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Send via WhatsApp' : 'إرسال عبر واتساب'}</span>
                      </a>
                    )}

                    {onOpenShortlist && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenShortlist({
                            ids: shortlistSelectedIds,
                            title: shortlistTitle.trim() || undefined,
                            brokerName: profile?.name || authUser?.email || undefined,
                          })
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B3954] hover:bg-stone-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-[#D4A373]" />
                        <span>{isEn ? 'Preview Shortlist' : 'معاينة الصفحة'}</span>
                      </button>
                    )}
                  </div>
                </div>
                <p
                  dir="ltr"
                  className="truncate rounded-lg border border-stone-200/80 bg-white px-3 py-2 font-mono text-[11px] text-[#4B5563]"
                >
                  {shortlistUrl}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Owner Units List + Quick Portfolio Filters */}
      <section id="owner-units-section" className="mt-7">
        {(() => {
          const staleUnitsCount = units.filter(
            (u) =>
              getListingFreshnessInfo(
                u.lastConfirmedAt || u.updatedAt,
                u.createdAt,
                undefined,
                lang
              ).isStale
          ).length;
          if (staleUnitsCount === 0) return null;
          return (
            <div
              data-testid="stale-units-summary-banner"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950"
            >
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                {isEn
                  ? `${formatNum(staleUnitsCount, lang)} unit${staleUnitsCount === 1 ? '' : 's'} not confirmed in over ${formatNum(STALE_LISTING_THRESHOLD_DAYS, lang)} days — confirm pricing & availability below.`
                  : `لديك ${formatNum(staleUnitsCount, lang)} ${staleUnitsCount === 1 ? 'وحدة' : 'وحدات'} لم يتم تأكيد توافرها منذ أكثر من ${formatNum(STALE_LISTING_THRESHOLD_DAYS, lang)} يوماً — يُنصح بتأكيد السعر والتقويم للحفاظ على ترتيب الظهور.`}
              </span>
            </div>
          );
        })()}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[#0B3954]">
            {isEn ? 'My Published Units' : 'وحداتي المنشورة'} ({formatNum(filteredUnits.length, lang)})
          </h2>

          {units.length > 0 && (
            <div
              role="tablist"
              aria-label={isEn ? 'Portfolio unit filters' : 'فلاتر محفظة الوحدات'}
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'all', label: isEn ? 'All' : 'الكل', count: portfolioCounts.all },
                  { id: 'active', label: isEn ? 'Active' : 'متاح حالياً', count: portfolioCounts.active },
                  { id: 'featured', label: isEn ? 'Featured' : 'مميز', count: portfolioCounts.featured },
                  {
                    id: 'pending',
                    label: isEn ? 'Pending' : 'بانتظار التفعيل',
                    count: portfolioCounts.pending,
                  },
                ] as const
              ).map((tab) => {
                const active = portfolioFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPortfolioFilter(tab.id)}
                    className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'bg-[#0B3954] text-white shadow-xs'
                        : 'border border-stone-200/80 bg-white text-[#6B7280] hover:border-[#D4A373] hover:text-[#0B3954]'
                    }`}
                  >
                    {tab.label} ({formatNum(tab.count, lang)})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {loading && units.length === 0 ? (
          <div
            className="space-y-3"
            aria-busy="true"
            aria-label={isEn ? 'Loading your units' : 'جاري تحميل وحداتك'}
          >
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="flex animate-pulse items-center gap-4 rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs"
              >
                <div className="h-20 w-24 shrink-0 rounded-xl bg-stone-200" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-1/3 rounded bg-stone-200" />
                  <div className="h-3 w-1/2 rounded bg-stone-100" />
                  <div className="h-3 w-1/4 rounded bg-stone-100" />
                </div>
              </div>
            ))}
          </div>
        ) : units.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Building2 className="mx-auto h-10 w-10 text-[#D4A373]" />
            <h3 className="mt-3 text-base font-bold text-[#1F2937]">
              {isEn ? 'No units published yet' : 'لم تضف أي وحدة بعد'}
            </h3>
            <p className="mt-1 text-xs text-[#6B7280]">
              {isEn
                ? 'Publish your first property for free and receive direct tenant inquiries on WhatsApp.'
                : 'ابدأ بنشر وحدتك الأولى مجاناً واستقبل طلبات المستأجرين مباشرة على واتساب.'}
            </p>
            <button
              type="button"
              onClick={openAddForm}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0B3954] px-5 py-2 text-xs font-bold text-white hover:bg-[#082A3E]"
            >
              <Plus className="h-4 w-4" />
              <span>{isEn ? 'Add Your First Unit Now' : 'أضف وحدتك الأولى الآن'}</span>
            </button>
          </div>
        ) : filteredUnits.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs font-semibold text-[#6B7280]">
            {isEn
              ? 'No units match this filter category.'
              : 'لا توجد وحدات مطابقة لهذا التصنيف حالياً.'}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredUnits.map((unit) => {
              const isHidden = unit.availabilityStatus !== 'active';
              const isCalendarOpen = calendarUnitId === unit.id;
              const isCoBrokerOpen = coBrokeringUnitOpenId === unit.id;
              const pricingInsight = computeSmartPricingInsight(
                unit,
                marketUnits.length > 0 ? marketUnits : units
              );
              const insightHeadline = isEn
                ? pricingInsight.status === 'above_market'
                  ? `${Math.abs(pricingInsight.deltaPercent)}% above market avg`
                  : pricingInsight.status === 'below_market'
                  ? `${Math.abs(pricingInsight.deltaPercent)}% below market avg`
                  : pricingInsight.status === 'competitive'
                  ? 'Competitive vs. market'
                  : 'Insufficient area samples'
                : pricingInsight.headlineAr;
              const insightAdvice = isEn
                ? pricingInsight.status === 'insufficient_data'
                  ? 'Not enough similar listings in your city to benchmark yet.'
                  : `Similar listings average ${formatCurrency(pricingInsight.marketAverage, lang)}.`
                : pricingInsight.adviceAr;
              const freshness = getListingFreshnessInfo(
                unit.lastConfirmedAt || unit.updatedAt,
                unit.createdAt,
                undefined,
                lang
              );
              const coBrokerSetting = coBrokeringByUnit[unit.id];
              const icalSetting = icalSettingsByUnit[unit.id];
              const isCoBrokerEnabled = Boolean(
                coBrokerSetting?.isEnabled ?? unit.allowCoBrokering
              );
              const isShortlisted = shortlistSelectedIds.includes(unit.id);
              return (
                <div
                  key={unit.id}
                  className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs sm:p-5"
                >
                  <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                    <div className="flex items-start gap-4">
                      <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                        {unit.images[0] ? (
                          <img
                            {...buildResponsiveImageAttributes(unit.images[0], '96px')}
                            alt={unit.title}
                            width={96}
                            height={80}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-[#0B3954] text-[#D4A373]">
                            <Building2 className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              isHidden
                                ? 'bg-slate-100 text-[#6B7280]'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {isHidden ? (isEn ? 'Hidden' : 'مخفية') : isEn ? 'Active' : 'نشطة'}
                          </span>
                          <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#0B3954]">
                            {localizePropertyType(unit.propertyType, lang)}
                          </span>
                          {unit.isFeatured && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#D4A373] px-2.5 py-0.5 text-[11px] font-bold text-[#1F2937]">
                              <Sparkles className="h-3 w-3" />
                              {isEn ? 'Featured' : 'مميز'}
                            </span>
                          )}
                          {unit.ownerVerified && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                              <BadgeCheck className="h-3 w-3" />
                              {isEn ? 'Verified Host' : 'معلن موثق'}
                            </span>
                          )}
                          {isCoBrokerEnabled && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                              <Handshake className="h-3 w-3" />
                              {isEn ? 'Co-Brokering' : 'ترشيح متبادل'} (
                              {formatNum(
                                coBrokerSetting?.commissionPercent ?? unit.cobrokerCommission ?? 5,
                                lang
                              )}
                              {isEn ? '%' : '٪'})
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#0B3954]">
                            <Eye className="h-3 w-3 text-[#D4A373]" />
                            {isEn ? 'Views:' : 'المشاهدات:'}{' '}
                            {formatNum(viewAnalytics?.perChaletViews[unit.id]?.totalViews ?? 0, lang)}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#0B3954]">
                            <Phone className="h-3 w-3 text-[#D4A373]" />
                            {isEn ? 'Phone reveals:' : 'كشف الرقم:'}{' '}
                            {formatNum(revealStats?.perChalet[unit.id]?.totalReveals ?? 0, lang)}
                              {(revealStats?.perChalet[unit.id]?.revealsLast7Days ?? 0) > 0 && (
                                <span className="text-emerald-700">
                                  ({formatNum(revealStats!.perChalet[unit.id].revealsLast7Days, lang)}{' '}
                                  {isEn ? 'last 7d' : 'آخر ٧ أيام'})
                                </span>
                              )}
                          </span>
                          <span
                            data-testid="unit-whatsapp-clicks-pill"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800"
                          >
                            <MessageCircle className="h-3 w-3 text-emerald-600" />
                            {isEn ? 'WhatsApp:' : 'واتساب:'}{' '}
                            {formatNum(
                              viewAnalytics?.perChaletViews[unit.id]?.whatsappClicks ??
                                unit.whatsappClicks ??
                                0,
                              lang
                            )}
                          </span>
                        </div>

                        <h3 className="mt-1.5 text-base font-bold text-[#1F2937]">{unit.title}</h3>
                        <p className="mt-0.5 text-xs text-[#6B7280]">
                          {[
                            localizeGovernorate(unit.governorate, lang),
                            localizeCity(unit.city, lang),
                            unit.areaOrVillage,
                          ]
                            .filter(Boolean)
                            .join(' • ')}{' '}
                          —{' '}
                          <strong className="text-[#0B3954]">
                            {formatCurrency(unit.pricePerNight, lang)} (
                            {localizePriceUnit(unit, lang)})
                          </strong>
                          {unit.ownerPhone && (
                            <span className="ms-2 text-[#6B7280]" dir="ltr">
                              • {unit.ownerPhone}
                            </span>
                          )}
                        </p>

                        {/* Smart Pricing Insight Badge */}
                        <div
                          data-testid="smart-pricing-insight"
                          className={`mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] ${
                            pricingInsight.status === 'above_market'
                              ? 'border-amber-200 bg-amber-50 text-amber-900'
                              : pricingInsight.status === 'below_market'
                              ? 'border-sky-200 bg-sky-50 text-sky-900'
                              : pricingInsight.status === 'competitive'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border-stone-200 bg-[#FAF9F6] text-[#6B7280]'
                          }`}
                          title={insightAdvice}
                        >
                          <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-bold">{insightHeadline}</span>
                          {pricingInsight.sampleSize > 0 && (
                            <span className="text-[10px]">
                              ({isEn ? 'Market avg:' : 'متوسط السوق:'}{' '}
                              {formatCurrency(pricingInsight.marketAverage, lang)})
                            </span>
                          )}
                        </div>

                        {/* Stale Listing / Freshness Indicator (> 30 days alert + 1-click refresh) */}
                        <div
                          data-testid="stale-listing-indicator"
                          className={`mt-2 flex flex-wrap items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] ${
                            freshness.isStale
                              ? 'border-amber-300 bg-amber-50 text-amber-950'
                              : 'border-stone-200/80 bg-[#FAF9F6] text-[#4B5563]'
                          }`}
                        >
                          {freshness.isStale ? (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 shrink-0 text-[#D4A373]" />
                          )}
                          <span>
                            {isEn ? 'Last updated:' : 'آخر تحديث:'}{' '}
                            <strong>{freshness.formattedDate}</strong> (
                            {isEn
                              ? `${formatNum(freshness.daysSinceUpdate, lang)}d ago`
                              : `منذ ${formatNum(freshness.daysSinceUpdate, lang)} يوم`}
                            ) • {freshness.statusLabel}
                          </span>
                          <button
                            type="button"
                            disabled={refreshingFreshnessUnitId === unit.id}
                            onClick={() => void handleConfirmUnitFreshness(unit)}
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-bold transition ${
                              freshness.isStale
                                ? 'bg-[#0B3954] text-white hover:bg-[#082A3E]'
                                : 'border border-stone-200 bg-white text-[#0B3954] hover:bg-stone-100'
                            } disabled:opacity-60`}
                          >
                            {refreshingFreshnessUnitId === unit.id
                              ? isEn
                                ? 'Confirming...'
                                : 'جاري التأكيد...'
                              : isEn
                              ? 'Confirm Availability & Price'
                              : 'تأكيد التوافر والأسعار'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleShortlistUnit(unit.id)}
                        className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          isShortlisted
                            ? 'border-[#0B3954] bg-[#0B3954] text-white'
                            : 'border-stone-200/70 bg-white text-[#0B3954] hover:border-[#D4A373]'
                        }`}
                      >
                        <ListChecks className="h-3.5 w-3.5" />
                        <span>
                          {isShortlisted
                            ? isEn
                              ? 'In Shortlist'
                              : 'ضمن الترشيح'
                            : isEn
                            ? '+ Shortlist'
                            : '+ للترشيح'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyMarketingCopy(unit)}
                        className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          copiedMarketingUnitId === unit.id
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-[#D4A373]/70 bg-[#FAF6F0] text-[#0B3954] hover:bg-[#D4A373]/15'
                        }`}
                      >
                        {copiedMarketingUnitId === unit.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-[#D4A373]" />
                        )}
                        <span>
                          {copiedMarketingUnitId === unit.id
                            ? isEn
                              ? 'Ad Copied'
                              : 'تم نسخ الإعلان'
                            : isEn
                            ? 'Copy Social Post'
                            : 'نسخ إعلان سوشيال ميديا'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setCalendarUnitId((prev) => (prev === unit.id ? null : unit.id))
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#0B3954] hover:bg-slate-100"
                      >
                        <Calendar className="h-3.5 w-3.5 text-[#D4A373]" />
                        <span>
                          {isEn ? 'Calendar & iCal' : 'التقويم و iCal'} (
                          {formatNum(unit.blockedDates.length, lang)})
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setCoBrokeringUnitOpenId((prev) => (prev === unit.id ? null : unit.id))
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B3954] hover:bg-slate-50"
                      >
                        <Handshake className="h-3.5 w-3.5 text-[#D4A373]" />
                        <span>{isEn ? 'Co-Brokering' : 'الترشيح المتبادل'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditForm(unit)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-white px-3 py-1.5 text-xs font-semibold text-[#1F2937] hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Edit' : 'تعديل'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleVisibility(unit)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {isHidden ? (
                          <>
                            <Eye className="h-3.5 w-3.5 text-emerald-600" />
                            <span>{isEn ? 'Show' : 'إظهار'}</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3.5 w-3.5 text-amber-600" />
                            <span>{isEn ? 'Hide' : 'إخفاء'}</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteUnit(unit)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Delete' : 'حذف'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Co-Brokering Per-Unit Panel */}
                  {isCoBrokerOpen && (
                    <div className="mt-4 rounded-xl border border-sky-200/80 bg-sky-50/40 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-[#0B3954]">
                            {isEn
                              ? 'Enable Unit for Broker Co-Brokering Network'
                              : 'إتاحة الوحدة للترشيح المتبادل بين البروكرز (Co-Brokering)'}
                          </h4>
                          <p className="text-[11px] text-[#6B7280]">
                            {isEn
                              ? 'Allow verified AgzStay brokers to pitch this unit to their clients for the specified commission rate.'
                              : 'اسمح لوسطاء AgzStay الموثقين بترشيح وحدتك لعملائهم مقابل نسبة العمولة المحددة.'}
                          </p>
                        </div>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0B3954]">
                          {isCoBrokerEnabled
                            ? isEn
                              ? 'Enabled'
                              : 'مفعّل'
                            : isEn
                            ? 'Disabled'
                            : 'غير مفعّل'}
                        </span>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                            {isEn ? 'Broker Commission (%)' : 'نسبة عمولة الوسيط (٪)'}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={coBrokeringCommissionInputs[unit.id] ?? '5'}
                            onChange={(e) =>
                              setCoBrokeringCommissionInputs((prev) => ({
                                ...prev,
                                [unit.id]: e.target.value,
                              }))
                            }
                            className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-bold text-[#1F2937]"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                            {isEn ? 'Co-Brokering Terms (Optional)' : 'شروط التعاون للوسطاء (اختياري)'}
                          </label>
                          <input
                            type="text"
                            maxLength={180}
                            value={coBrokeringNoteInputs[unit.id] ?? ''}
                            onChange={(e) =>
                              setCoBrokeringNoteInputs((prev) => ({
                                ...prev,
                                [unit.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              isEn
                                ? 'e.g., Families only, confirm 24h prior'
                                : 'مثال: للعائلات فقط والتأكيد قبل الحجز بـ ٢٤ ساعة'
                            }
                            className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-[#1F2937]"
                          />
                        </div>
                        <div className="flex items-end gap-1.5">
                          <button
                            type="button"
                            disabled={savingCoBrokeringUnitId === unit.id}
                            onClick={() => void handleSaveCoBrokering(unit, true)}
                            className="h-9 flex-1 rounded-lg bg-[#0B3954] px-3 text-[11px] font-bold text-white hover:bg-[#082A3E] disabled:opacity-60"
                          >
                            {isCoBrokerEnabled
                              ? isEn
                                ? 'Update'
                                : 'تحديث'
                              : isEn
                              ? 'Enable'
                              : 'تفعيل'}
                          </button>
                          {isCoBrokerEnabled && (
                            <button
                              type="button"
                              disabled={savingCoBrokeringUnitId === unit.id}
                              onClick={() => void handleSaveCoBrokering(unit, false)}
                              className="h-9 rounded-lg border border-red-200 bg-white px-2.5 text-[11px] font-bold text-red-700 hover:bg-red-50"
                            >
                              {isEn ? 'Disable' : 'إيقاف'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Interactive One-Click Calendar Blocker + iCal Sync Panel */}
                  {isCalendarOpen && (
                    <div className="mt-4 space-y-4 border-t border-stone-100 pt-4">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-bold text-[#0B3954]">
                            {isEn
                              ? 'Direct Availability Calendar (click any day to toggle booked/available)'
                              : 'تقويم التوافر المباشر (اضغط على أي يوم لتحديده كمحجوز أو إتاحته فوراً)'}
                          </h4>
                          {savingCalendar && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B3954]">
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              {isEn ? 'Saving...' : 'جاري الحفظ...'}
                            </span>
                          )}
                        </div>
                        <div className="mt-2.5">
                          <InlineAvailabilityCalendar
                            mode="owner-toggle"
                            blockedDates={new Set(unit.blockedDates)}
                            disabled={savingCalendar}
                            onToggleDate={(dateIso) =>
                              void handleToggleSingleBlockedDate(unit, dateIso)
                            }
                          />
                        </div>
                      </div>

                      {/* iCal (.ics) Bi-Directional Sync Box */}
                      <div
                        data-testid="ical-sync-box"
                        className="rounded-xl border border-[#D4A373]/70 bg-[#FAF6F0] p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Link2 className="h-4 w-4 text-[#0B3954]" />
                            <h4 className="font-bold text-[#0B3954]">
                              {isEn
                                ? 'iCal (.ics) Sync with Airbnb & Booking'
                                : 'مزامنة تقويم iCal (.ics) مع Airbnb و Booking'}
                            </h4>
                          </div>
                          {icalSetting?.lastSyncedAt && (
                            <span className="text-[11px] font-semibold text-emerald-800">
                              {isEn ? 'Last synced:' : 'آخر مزامنة:'}{' '}
                              {formatDateLocale(icalSetting.lastSyncedAt.slice(0, 10), lang)} (
                              {formatNum(icalSetting.lastSyncCount, lang)}{' '}
                              {isEn ? 'days' : 'يوم'})
                            </span>
                          )}
                        </div>

                        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                          <input
                            type="url"
                            dir="ltr"
                            value={icalUrlInputs[unit.id] ?? ''}
                            onChange={(e) =>
                              setIcalUrlInputs((prev) => ({ ...prev, [unit.id]: e.target.value }))
                            }
                            placeholder="https://www.airbnb.com/calendar/ical/..."
                            className="h-10 flex-1 rounded-xl border border-stone-200 bg-white px-3 text-left text-xs text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={syncingIcalUnitId === unit.id}
                            onClick={() => void handleSaveAndSyncIcalUrl(unit)}
                            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0B3954] px-4 text-xs font-bold text-white hover:bg-[#082A3E] disabled:opacity-60"
                          >
                            {syncingIcalUnitId === unit.id && (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            )}
                            <span>{isEn ? 'Save & Sync URL' : 'حفظ ومزامنة الرابط'}</span>
                          </button>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#0B3954] hover:bg-stone-50">
                            <Upload className="h-3.5 w-3.5 text-[#D4A373]" />
                            <span>{isEn ? 'Upload .ics File' : 'رفع ملف .ics من الجهاز'}</span>
                            <input
                              type="file"
                              accept=".ics,text/calendar"
                              onChange={(e) => {
                                const file = e.target.files?.[0] ?? null;
                                e.target.value = '';
                                void handleUploadIcsFile(unit, file);
                              }}
                              className="sr-only"
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() => void handleCopyIcalExportUrl(unit)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#0B3954] hover:bg-stone-50"
                          >
                            {copiedIcalExportUnitId === unit.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-[#D4A373]" />
                            )}
                            <span>
                              {copiedIcalExportUnitId === unit.id
                                ? isEn
                                  ? 'Export URL Copied'
                                  : 'تم نسخ رابط التصدير'
                                : isEn
                                ? 'Copy iCal Export URL'
                                : 'نسخ رابط تصدير iCal'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadUnitIcs(unit)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#0B3954] hover:bg-stone-50"
                          >
                            <Download className="h-3.5 w-3.5 text-[#D4A373]" />
                            <span>{isEn ? 'Download .ics' : 'تنزيل ملف .ics'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3.5">
                        <h4 className="text-xs font-bold text-[#0B3954]">
                          {isEn
                            ? 'Or block a full date range at once'
                            : 'أو حجب فترة تواريخ كاملة دفعة واحدة'}
                        </h4>
                        <div className="mt-2.5 flex flex-col gap-3 sm:flex-row sm:items-end">
                          <div className="flex-1">
                            <ArabicDateRangeField
                              checkInDate={blockStartDate}
                              checkOutDate={blockEndDate}
                              checkInLabel={isEn ? 'From Date' : 'من تاريخ'}
                              checkOutLabel={isEn ? 'To Date' : 'إلى تاريخ'}
                              allowClear={false}
                              allowSameDay
                              defaultSpanDays={0}
                              onChange={(start, end) => {
                                setBlockStartDate(start);
                                setBlockEndDate(end || start);
                              }}
                            />
                          </div>
                          <button
                            type="button"
                            disabled={savingCalendar}
                            onClick={() => void handleAddBlockedDatesRange(unit)}
                            className="h-11 shrink-0 rounded-xl bg-[#0B3954] px-5 text-xs font-bold text-white hover:bg-[#082A3E] disabled:opacity-60"
                          >
                            {savingCalendar
                              ? isEn
                                ? 'Saving...'
                                : 'جاري الحفظ...'
                              : isEn
                              ? 'Block Dates'
                              : 'إغلاق الفترة'}
                          </button>
                        </div>
                      </div>

                      {unit.blockedDates.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {unit.blockedDates.map((iso) => (
                            <button
                              key={iso}
                              type="button"
                              onClick={() => void handleRemoveBlockedDate(unit, iso)}
                              title={isEn ? 'Click to unblock this date' : 'اضغط لإتاحة هذا التاريخ'}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              <span>{formatDateLocale(iso, lang)}</span>
                              <X className="h-3 w-3" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Co-Brokering Network Marketplace */}
      <section
        aria-label={
          isEn ? 'Broker Co-Brokering Network' : 'شبكة الترشيح المتبادل بين البروكرز'
        }
        className="mt-8 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#0B3954]">
              <Handshake className="h-4.5 w-4.5 text-[#D4A373]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0B3954]">
                {isEn
                  ? 'Broker Co-Brokering Network'
                  : 'شبكة الترشيح المتبادل بين البروكرز (Co-Brokering)'}
              </h2>
              <p className="text-[11px] text-[#6B7280]">
                {isEn
                  ? 'Verified partner listings open for you to pitch to your clients when your own units are booked.'
                  : 'وحدات متاحة من ملاك ووسطاء موثقين لترشيحها لعملائك عندما تكون وحداتك محجوزة.'}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#FAF9F6] px-3 py-1 text-xs font-bold text-[#0B3954]">
            {formatNum(coBrokeringMarketplace.length, lang)}{' '}
            {isEn ? 'units open for co-brokering' : 'وحدة متاحة للتعاون'}
          </span>
        </div>

        {coBrokeringMarketplace.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            {isEn
              ? 'No external co-brokering units available right now — you can enable one of your units above to collaborate.'
              : 'لا توجد وحدات خارجية مفعّلة في شبكة الترشيح المتبادل حالياً — يمكنك تفعيل إحدى وحداتك أعلاه لتظهر لباقي الوسطاء.'}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {coBrokeringMarketplace.map(({ chalet: item, setting }) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-stone-200/80 bg-[#FAF9F6] p-4 text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#0B3954]">{item.title}</span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      {isEn ? 'Commission' : 'عمولة'}{' '}
                      {formatNum(setting.commissionPercent, lang)}
                      {isEn ? '%' : '٪'}
                    </span>
                  </div>
                  <p className="mt-1 text-[#6B7280]">
                    {[
                      localizeGovernorate(item.governorate, lang),
                      localizeCity(item.city, lang),
                      item.areaOrVillage,
                    ]
                      .filter(Boolean)
                      .join(' • ')}{' '}
                    — <strong className="text-[#1F2937]">{formatCurrency(item.pricePerNight, lang)}</strong>
                  </p>
                  {setting.brokerNote && (
                    <p className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-[#4B5563]">
                      {setting.brokerNote}
                    </p>
                  )}
                </div>

                {setting.contactPhone && (
                  <a
                    href={buildWhatsAppPhoneUrl(
                      setting.contactPhone,
                      isEn
                        ? `Hello, I'd like to collaborate on pitching your unit "${item.title}" via the AgzStay Co-Brokering Network.`
                        : `مرحباً، أود التعاون في ترشيح وحدتكم "${item.title}" عبر شبكة AgzStay للترشيح المتبادل.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl bg-[#0B3954] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#082A3E]"
                  >
                    <Send className="h-3.5 w-3.5 text-[#D4A373]" />
                    <span>{isEn ? 'Contact Advertiser to Coordinate' : 'تواصل مع المعلن للتنسيق'}</span>
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
