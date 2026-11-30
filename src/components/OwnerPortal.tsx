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
  Eye,
  EyeOff,
  FileCheck2,
  Handshake,
  ImagePlus,
  Link2,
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
  formatEGP,
  getPriceUnitLabel,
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
  formatArabicDate,
  formatIsoDate,
} from '@/utils/bookingPricing';
import {
  buildBrokerSlug,
  buildSocialMediaListingCopy,
  getBrokerCatalogUrl,
} from '@/utils/brokerCatalog';
import {
  extractChaletFeesFromRules,
  formatExtraFeeRuleLines,
} from '@/utils/chaletFilters';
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
import { getListingFreshnessInfo } from '@/utils/listingFreshness';
import {
  computeMarketDemandInsights,
  computeSmartPricingInsight,
} from '@/utils/pricingInsights';

interface OwnerPortalProps {
  onNavigate: (section: RouteSection) => void;
  onDataChanged?: () => void;
  marketUnits?: Chalet[];
  isPasswordRecovery?: boolean;
  onPasswordRecoveryComplete?: () => void;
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
}: OwnerPortalProps) {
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
          'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني. افتح الرابط لإعادة تعيين كلمة المرور.'
        );
        setAuthMode('login');
        return;
      }

      if (authMode === 'login') {
        const res = await signInWithEmailPassword(authEmail, authPassword);
        if (res.error || !res.data) {
          setAuthError(res.error ?? 'تعذر تسجيل الدخول.');
          return;
        }
        setAuthUser(res.data);
        await loadOwnerData(res.data);
      } else {
        if (signupName.trim().length < 3) {
          setAuthError('يرجى إدخال الاسم ثلاثياً على الأقل.');
          return;
        }
        if (!isValidEgyptianMobile(signupPhone)) {
          setAuthError('يرجى إدخال رقم هاتف مصري صحيح يبدأ بـ 010 أو 011 أو 012 أو 015.');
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
          setAuthError(res.error ?? 'تعذر إنشاء الحساب الجديد.');
          return;
        }
        if (res.data.needsEmailConfirmation) {
          setAuthSuccessNotice(
            'تم إنشاء حسابك بنجاح! يرجى فتح رسالة التأكيد المرسلة إلى بريدك الإلكتروني ثم تسجيل الدخول.'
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
      setRecoveryError('كلمة المرور الجديدة يجب أن تتكون من ٦ أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setRecoveryError('كلمتا المرور غير متطابقتين.');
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
      setFeedback({ type: 'success', text: 'تم تعيين كلمة المرور الجديدة بنجاح.' });
    } finally {
      setSavingNewPassword(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;
    if (editProfileName.trim().length < 3) {
      setFeedback({ type: 'error', text: 'يرجى إدخال الاسم ثلاثياً على الأقل.' });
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
        setFeedback({ type: 'error', text: res.error ?? 'تعذر تحديث بيانات الملف الشخصي.' });
        return;
      }
      setProfile(res.data);
      await ensureOwnerRole(res.data.advertiserType);
      setIsProfileEditOpen(false);
      setFeedback({ type: 'success', text: 'تم تحديث بيانات حسابك بنجاح.' });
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
      setFeedback({ type: 'error', text: 'الاتصال بقاعدة البيانات غير مهيأ في هذه البيئة.' });
      return;
    }
    const normalizedPhone = normalizeEgyptianPhone(verPhone || profile?.phone || '');
    if (!isValidEgyptianMobile(normalizedPhone)) {
      setFeedback({
        type: 'error',
        text: 'يرجى إدخال رقم هاتف مصري صحيح لتوثيق الحساب.',
      });
      return;
    }
    if (!verFile) {
      setFeedback({
        type: 'error',
        text: 'يرجى إرفاق صورة واضحة أو ملف PDF لمستند التوثيق.',
      });
      return;
    }

    setSubmittingVerification(true);
    setFeedback(null);
    try {
      const uploadRes = await uploadVerificationDocumentFile(verFile);
      if (uploadRes.error || !uploadRes.data) {
        setFeedback({ type: 'error', text: uploadRes.error ?? 'تعذر رفع مستند التوثيق.' });
        return;
      }

      const submitRes = await submitOwnerVerificationRpc({
        ownerName: profile?.name?.trim() || authUser.email.split('@')[0] || 'معلن AgzStay',
        phone: normalizedPhone,
        documentType: verDocType,
        documentNumber: verDocNumber,
        documentPath: uploadRes.data.path,
      });

      if (submitRes.error || !submitRes.data) {
        setFeedback({
          type: 'error',
          text: submitRes.error ?? 'تعذر إرسال طلب التوثيق للمراجعة.',
        });
        return;
      }

      setMyVerification(submitRes.data);
      setVerFile(null);
      setIsVerificationFormOpen(false);
      setFeedback({
        type: 'success',
        text: 'تم استلام مستند التوثيق بنجاح. ستظهر شارة «معلن موثق» على وحداتك فور اعتماد الإدارة.',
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
        text: 'لقد وصلت إلى الحد الأقصى لعدد الإعلانات في باقتك الحالية. قم بالترقية لإضافة المزيد.',
        showUpgradeCta: true,
      });
      return;
    }
    setEditingUnitId(null);
    setForm(createEmptyUnitForm(profile?.phone ?? '', profile?.advertiserType ?? 'owner'));
    setIsFormOpen(true);
    setFeedback(null);
  };

  const openEditForm = (unit: Chalet) => {
    setEditingUnitId(unit.id);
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
        setFeedback({ type: 'error', text: res.error ?? 'تعذر رفع الصور.' });
        return;
      }
      const { urls, savedPercent } = res.data;
      setForm((prev) => ({
        ...prev,
        images: [...prev.images, ...urls],
      }));
      setFeedback({
        type: 'success',
        text:
          savedPercent > 0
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
      setFeedback({ type: 'error', text: 'يرجى إدخال رابط صورة يبدأ بـ https://' });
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
      setFeedback({ type: 'error', text: 'الاتصال بقاعدة البيانات غير مهيأ في هذه البيئة.' });
      return;
    }
    if (!editingUnitId && !canAddAnotherUnit) {
      setFeedback({
        type: 'error',
        text: 'تجاوزت الحد الأقصى للباقة الحالية. يرجى ترقية الباقة من صفحة باقات الإعلان.',
        showUpgradeCta: true,
      });
      return;
    }

    const normalizedPhone = normalizeEgyptianPhone(form.ownerPhone || profile?.phone || '');
    if (!isValidEgyptianMobile(normalizedPhone)) {
      setFeedback({
        type: 'error',
        text: 'يرجى إدخال رقم واتساب مصري صحيح (١١ رقماً يبدأ بـ 010 أو 011 أو 012 أو 015).',
      });
      return;
    }

    const parsedPrice = Number(form.priceText);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFeedback({ type: 'error', text: 'يرجى إدخال سعر إيجار صحيح أكبر من صفر.' });
      return;
    }
    if (form.title.trim().length < 5) {
      setFeedback({ type: 'error', text: 'يرجى كتابة عنوان واضح للوحدة (٥ أحرف على الأقل).' });
      return;
    }
    if (!form.city.trim()) {
      setFeedback({ type: 'error', text: 'يرجى تحديد المدينة أو المركز.' });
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
        text: 'تاريخ نهاية الموسم يجب أن يكون بعد أو مساوياً لتاريخ البداية.',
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

    setSavingUnit(true);
    setFeedback(null);
    try {
      const res = editingUnitId
        ? await updateChaletWithContact(editingUnitId, payload)
        : await insertChaletWithContact(payload);

      if (res.error || !res.data) {
        setFeedback({
          type: 'error',
          text: res.error ?? 'تعذر حفظ الوحدة.',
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
      if (pricingRes.error && (parsedWeekendPrice > 0 || parsedSeasonalPrice > 0)) {
        pricingRuleError = pricingRes.error;
      }

      setFeedback({
        type: 'success',
        text: pricingRuleError
          ? `تم حفظ الوحدة بنجاح، لكن تعذر حفظ التسعير المرن (${pricingRuleError}).`
          : editingUnitId
          ? 'تم تحديث بيانات الوحدة ورقم التواصل بنجاح.'
          : 'تم نشر وحدتك بنجاح وحفظ رقم التواصل بأمان.',
      });
      setIsFormOpen(false);
      setEditingUnitId(null);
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
      setFeedback({ type: 'success', text: 'تم تحديث نبذة الكتالوج الخاص بك بنجاح.' });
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
      text: nextStatus === 'active' ? 'تم إظهار الوحدة في البحث.' : 'تم إخفاء الوحدة مؤقتاً.',
    });
    await loadOwnerData(authUser);
    onDataChanged?.();
  };

  const handleDeleteUnit = async (unit: Chalet) => {
    if (!authUser) return;
    if (!window.confirm(`هل أنت متأكد من حذف "${unit.title}" نهائياً؟`)) return;
    const res = await deleteChaletRecord(unit.id);
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setFeedback({ type: 'success', text: 'تم حذف الوحدة بنجاح.' });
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
      setFeedback({ type: 'success', text: 'تم تحديث التواريخ المغلقة بنجاح.' });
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
      setFeedback({
        type: 'success',
        text: alreadyBlocked
          ? `تمت إتاحة يوم ${formatArabicDate(dateIso)} في التقويم.`
          : `تم حجز/إغلاق يوم ${formatArabicDate(dateIso)} في التقويم.`,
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
      setFeedback({ type: 'success', text: 'تم حفظ إعدادات Webhook للتنبيهات الفورية بنجاح.' });
    } finally {
      setSavingOwnerWebhook(false);
    }
  };

  const handleTestOwnerWebhook = async () => {
    setTestingOwnerWebhook(true);
    try {
      const res = await dispatchWebhookAlert({
        eventType: 'inquiry',
        title: 'اختبار تنبيه البروكر الفوري — AgzStay',
        message: 'إشعار تجريبي: سيصلك تنبيه فوري فور تسجيل أي عميل جاد أو طلب حجز مبدئي.',
        webhookUrl: ownerWebhookUrl || undefined,
      });
      if (!res.sent) {
        setFeedback({ type: 'error', text: res.error ?? 'تعذر إرسال التنبيه التجريبي.' });
        return;
      }
      setFeedback({ type: 'success', text: 'تم إرسال التنبيه التجريبي عبر Webhook بنجاح.' });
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
        setFeedback({ type: 'success', text: 'تم مسح رابط مزامنة iCal للوحدة.' });
        return;
      }

      const fetchRes = await fetchAndParseRemoteIcalUrl(rawUrl);
      if (fetchRes.error || !fetchRes.dates) {
        setFeedback({
          type: 'error',
          text:
            fetchRes.error ??
            'تم حفظ رابط التقويم، لكن تعذر جلبه عن بُعد — يمكنك رفع ملف .ics مباشرة.',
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
      setFeedback({
        type: 'success',
        text: `تمت مزامنة ${(syncRes.data?.importedCount ?? fetchRes.dates.length).toLocaleString('ar-EG')} يوم محجوز من رابط التقويم بنجاح.`,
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
          text: 'لم يتم العثور على تواريخ حجز قادمة صالحة داخل ملف .ics المرفق.',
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
        text: `تم استيراد ${parsedDates.length.toLocaleString('ar-EG')} يوم من ملف .ics وتحديث تقويم الوحدة.`,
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
        setFeedback({ type: 'error', text: res.error ?? 'تعذر حفظ إعدادات الترشيح المتبادل.' });
        return;
      }
      setCoBrokeringByUnit((prev) => ({ ...prev, [unit.id]: res.data! }));
      setFeedback({
        type: 'success',
        text: nextEnabled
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
        prev.map((item) => (item.id === unit.id ? { ...item, updatedAt: nowIso } : item))
      );
      setFeedback({
        type: 'success',
        text: `تم تأكيد تحديث التوافر والأسعار لوحدة "${unit.title}" بتاريخ اليوم.`,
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
        text: 'يرجى إضافة وحدة واحدة على الأقل في لوحتك لترشيحها لطلبات المستأجرين.',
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
        ? `نرشح لك "${selectedUnit.title}" في ${selectedUnit.city || selectedUnit.governorate} بسعر ${Math.round(parsedPrice).toLocaleString('ar-EG')} ج.م/ليلة.`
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
        text: `تم إرسال ترشيحك لطلب ${req.requesterName} في ${req.governorate} بنجاح.`,
      });
    } finally {
      setSubmittingOfferReqId(null);
    }
  };

  if (authChecking) {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-1 items-center justify-center px-4 py-16">
        <div className="inline-flex items-center gap-2 rounded-2xl border border-stone-200/70 bg-white px-6 py-4 text-sm font-bold text-[#1E3A5F] shadow-xs">
          <RefreshCw className="h-4 w-4 animate-spin text-[#C5A880]" />
          <span>جاري التحقق من جلسة حسابك...</span>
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
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E3A5F] text-white">
              <Building2 className="h-6 w-6 text-[#C5A880]" />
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
                  authMode === 'login' ? 'bg-[#1E3A5F] text-white shadow-xs' : 'text-[#6B7280]'
                }`}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError('');
                  setAuthSuccessNotice('');
                }}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  authMode === 'signup' ? 'bg-[#1E3A5F] text-white shadow-xs' : 'text-[#6B7280]'
                }`}
              >
                إنشاء حساب جديد
              </button>
            </div>
          </div>

          <h1 className="mt-4 text-2xl font-bold text-[#1E3A5F]">
            {authMode === 'forgot'
              ? 'استعادة كلمة المرور'
              : authMode === 'login'
              ? 'تسجيل دخول المعلن'
              : 'إنشاء حساب معلن في AgzStay'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#6B7280]">
            {authMode === 'forgot'
              ? 'أدخل بريدك الإلكتروني المسجل وسنرسل لك رابطاً لإعادة تعيين كلمة المرور.'
              : authMode === 'login'
              ? 'ادخل بحسابك الموثق لإدارة وحداتك، متابعة باقة الاشتراك، وضبط التواريخ المتاحة بأمان.'
              : 'أنشئ حساباً جديداً كمُؤجّر أو مكتب عقاري لنشر وحداتك واستقبال التواصل المحمي عبر واتساب.'}
          </p>

          {!isSupabaseConfigured && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
              ملاحظة: يجب تهيئة متغيرات Supabase البيئية في لوحة Secrets قبل تسجيل الدخول.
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
                    الاسم بالكامل أو اسم المكتب العقاري
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="owner-signup-name"
                      type="text"
                      required
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      placeholder="مثال: أ. كريم عبد الله"
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pl-3 pr-10 text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="owner-signup-phone"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      رقم الهاتف / واتساب المصري
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="owner-signup-phone"
                        type="tel"
                        required
                        dir="ltr"
                        value={signupPhone}
                        onChange={(e) => setSignupPhone(e.target.value)}
                        placeholder="01012345678"
                        className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pl-3 pr-10 text-right text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="owner-signup-type"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      صفة المعلن
                    </label>
                    <select
                      id="owner-signup-type"
                      value={signupAdvType}
                      onChange={(e) => setSignupAdvType(e.target.value as AdvertiserTypeCode)}
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                    >
                      <option value="owner">مالك مباشر</option>
                      <option value="broker">مكتب / وسيط عقاري</option>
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
                البريد الإلكتروني
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="owner-auth-email"
                  type="email"
                  required
                  dir="ltr"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="owner@example.com"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pl-3 pr-10 text-left text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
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
                    كلمة المرور
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('forgot');
                        setAuthError('');
                        setAuthSuccessNotice('');
                      }}
                      className="text-xs font-semibold text-[#1E3A5F] hover:underline"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="owner-auth-password"
                    type="password"
                    required
                    minLength={6}
                    dir="ltr"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="••••••"
                    className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pl-3 pr-10 text-left text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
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
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#172E4D] disabled:opacity-60"
              >
                {authSubmitting && <RefreshCw className="h-4 w-4 animate-spin" />}
                <span>
                  {authSubmitting
                    ? 'جاري المعالجة...'
                    : authMode === 'forgot'
                    ? 'إرسال رابط الاستعادة'
                    : authMode === 'login'
                    ? 'دخول إلى بوابة المعلن'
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
                  className="min-h-[48px] rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3 text-xs font-bold text-[#1E3A5F] hover:bg-stone-100"
                >
                  العودة للدخول
                </button>
              )}
            </div>

            {authMode !== 'forgot' && (
              <div className="pt-2">
                <div className="relative flex items-center py-2">
                  <div className="grow border-t border-stone-200/80" />
                  <span className="mx-3 shrink-0 text-[11px] font-semibold text-[#6B7280]">
                    أو الدخول السريع
                  </span>
                  <div className="grow border-t border-stone-200/80" />
                </div>
                <button
                  type="button"
                  data-testid="owner-google-oauth-btn"
                  disabled={authSubmitting}
                  onClick={() => void handleGoogleOAuthLogin()}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-[#1F2937] shadow-2xs transition hover:border-[#1E3A5F] hover:bg-[#FAF9F6] disabled:opacity-60"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  <span>المتابعة السريعة بحساب Google</span>
                </button>
              </div>
            )}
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
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF9F6] px-3 py-1 text-xs font-semibold text-[#1E3A5F]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              أهلاً بك، {displayName}
              {profile?.phone && (
                <span className="text-[#6B7280]" dir="ltr">
                  ({profile.phone})
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => setIsProfileEditOpen((p) => !p)}
              className="inline-flex items-center gap-1 rounded-full border border-stone-200/70 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B7280] hover:text-[#1E3A5F]"
            >
              <Edit3 className="h-3 w-3" />
              <span>تعديل بياناتي</span>
            </button>
          </div>
          <h1 className="mt-2 text-2xl font-bold text-[#1E3A5F]">إدارة وحداتك وإعلاناتك</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadOwnerData(authUser)}
            disabled={loading}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3.5 py-2 text-xs font-semibold text-[#1E3A5F] hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            onClick={openAddForm}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition ${
              canAddAnotherUnit
                ? 'bg-[#1E3A5F] text-white hover:bg-[#172E4D]'
                : 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
          >
            <Plus className="h-4 w-4" />
            <span>إضافة وحدة جديدة</span>
          </button>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-white px-3.5 py-2 text-xs font-semibold text-[#6B7280] hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>

      {/* Password Recovery Completion Form */}
      {showRecoveryCard && (
        <form
          onSubmit={handleSaveNewPassword}
          className="mt-4 rounded-2xl border border-[#C5A880] bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#C5A880]" />
              <h2 className="text-sm font-bold text-[#1E3A5F]">تعيين كلمة مرور جديدة لحسابك</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setLocalRecoveryActive(false);
                onPasswordRecoveryComplete?.();
              }}
              className="rounded-lg p-1 text-[#6B7280] hover:bg-stone-100"
              aria-label="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                كلمة المرور الجديدة
              </label>
              <input
                type="password"
                required
                minLength={6}
                dir="ltr"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="٦ أحرف على الأقل"
                className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-left text-xs text-[#1F2937]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                تأكيد كلمة المرور الجديدة
              </label>
              <input
                type="password"
                required
                minLength={6}
                dir="ltr"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="أعد كتابة كلمة المرور"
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
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
            >
              {savingNewPassword && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
              <span>{savingNewPassword ? 'جاري التحديث...' : 'حفظ كلمة المرور الجديدة'}</span>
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
            <h2 className="text-sm font-bold text-[#1E3A5F]">تحديث بيانات المعلن في الملف الشخصي</h2>
            <button
              type="button"
              onClick={() => setIsProfileEditOpen(false)}
              className="rounded-lg p-1 text-[#6B7280] hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">الاسم</label>
              <input
                type="text"
                required
                value={editProfileName}
                onChange={(e) => setEditProfileName(e.target.value)}
                className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-xs text-[#1F2937]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">رقم الهاتف</label>
              <input
                type="tel"
                required
                dir="ltr"
                value={editProfilePhone}
                onChange={(e) => setEditProfilePhone(e.target.value)}
                className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-right text-xs text-[#1F2937]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">صفة المعلن</label>
              <select
                value={editProfileAdvType}
                onChange={(e) => setEditProfileAdvType(e.target.value as AdvertiserTypeCode)}
                className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-xs font-semibold text-[#1F2937]"
              >
                <option value="owner">مالك مباشر</option>
                <option value="broker">مكتب / وسيط</option>
              </select>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl bg-[#1E3A5F] px-4 py-2 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
            >
              {savingProfile ? 'جاري الحفظ...' : 'حفظ البيانات'}
            </button>
          </div>
        </form>
      )}

      {/* Quota & Subscription Dashboard Card (`my_subscription` RPC) */}
      {subSummary && (
        <section
          aria-label="ملخص رصيد الإعلانات والاشتراك"
          className="mt-5 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="flex flex-col justify-between gap-4 border-b border-stone-100 pb-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <Crown className="h-5 w-5 text-[#C5A880]" />
              <span className="text-base font-bold text-[#1E3A5F]">
                باقتك الحالية: {subSummary.planName}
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
                  ? 'اشتراك مفعّل'
                  : subSummary.pendingRequest || subSummary.status === 'pending'
                  ? 'طلب ترقية قيد المراجعة'
                  : subSummary.status === 'rejected'
                  ? 'طلب سابق مرفوض'
                  : subSummary.status === 'expired'
                  ? 'انتهى الاشتراك'
                  : 'باقة مجانية'}
              </span>

              {subSummary.isFeaturedEligible && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#C5A880] px-2.5 py-0.5 text-[11px] font-bold text-[#1F2937]">
                  <Sparkles className="h-3 w-3" />
                  شارة مميز مفعّلة
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className={`min-h-[42px] shrink-0 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition ${
                !canAddAnotherUnit
                  ? 'bg-[#1E3A5F] text-white hover:bg-[#172E4D]'
                  : 'bg-[#C5A880] text-[#1F2937] hover:bg-[#b5976d]'
              }`}
            >
              {!canAddAnotherUnit
                ? 'وصلت للحد الأقصى — ترقية الباقة الآن'
                : 'ترقية الباقة لزيادة الرصيد والتمييز'}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                الإعلانات المستخدمة
              </span>
              <span className="mt-1 block text-xl font-bold text-[#1E3A5F]">
                {usedUnitsCount.toLocaleString('ar-EG')}
                <span className="mr-1 text-xs font-medium text-[#6B7280]">
                  من أصل {maxUnits.toLocaleString('ar-EG')}
                </span>
              </span>
            </div>

            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                الإعلانات المتبقية
              </span>
              <span
                className={`mt-1 block text-xl font-bold ${
                  canAddAnotherUnit ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {remainingUnitsCount.toLocaleString('ar-EG')}
                <span className="mr-1 text-xs font-medium text-[#6B7280]">
                  {remainingUnitsCount === 1 ? 'إعلان متبقٍ' : 'إعلانات متبقية'}
                </span>
              </span>
            </div>

            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                صلاحية الاشتراك
              </span>
              <span className="mt-1 block text-sm font-bold text-[#1F2937]">
                {subSummary.expiresAt
                  ? `سارٍ حتى ${formatArabicDate(subSummary.expiresAt.slice(0, 10))}`
                  : subSummary.isFeaturedEligible
                  ? 'مفعّل — تمييز تلقائي للوحدات'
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
                    ? 'انتهت صلاحية باقة اشتراكك أو قاربت على الانتهاء اليوم — جدد الاشتراك لاستمرار تمييز وحداتك.'
                    : `تنبيه: باقة اشتراكك الحالية تنتهي خلال ${daysRemaining.toLocaleString('ar-EG')} ${daysRemaining === 1 ? 'يوم' : 'أيام'} (${formatArabicDate(subSummary.expiresAt.slice(0, 10))}).`}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('pricing')}
                  className="rounded-lg bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#172E4D]"
                >
                  تجديد الاشتراك الآن
                </button>
              </div>
            );
          })()}

          {!canAddAnotherUnit && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
              <span>
                وصلت للحد الأقصى المسموح به في باقتك الحالية ({maxUnits.toLocaleString('ar-EG')}{' '}
                {maxUnits === 1 ? 'إعلان' : 'إعلانات'}). قم بالترقية لإضافة وحدات جديدة وتفعيل شارة الإعلان المميز.
              </span>
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="rounded-lg bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#172E4D]"
              >
                عرض الباقات والترقية
              </button>
            </div>
          )}

          {subSummary.pendingRequest && (
            <p className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-2.5 text-xs font-semibold text-amber-900">
              طلبك قيد المراجعة: {subSummary.pendingRequest.planName} — سيتم تفعيل الباقة وتمييز وحداتك تلقائياً فور اعتماد الإيصال من الإدارة.
            </p>
          )}

          {subSummary.status === 'rejected' && subSummary.adminNote && (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800">
              ملاحظة الإدارة على آخر طلب: {subSummary.adminNote}
            </p>
          )}
        </section>
      )}

      {/* Owner Contact Reveal Analytics + Verification Status */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Privacy-Safe Contact Reveal Stats */}
        <section
          aria-label="إحصائيات كشف رقم التواصل"
          className="rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3.5">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#1E3A5F]">
                <BarChart3 className="h-4.5 w-4.5 text-[#C5A880]" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#1E3A5F]">
                  إحصائيات كشف رقم التواصل (التفاعل)
                </h2>
                <p className="text-[11px] text-[#6B7280]">
                  أرقام مجمّعة لعدد مرات طلب رقمك دون كشف هوية الزوار.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-3 text-center">
              <span className="block text-[11px] font-semibold text-[#6B7280]">إجمالي المشاهدات</span>
              <span className="mt-1 block text-xl font-bold text-[#1E3A5F]">
                {(viewAnalytics?.totalViews ?? 0).toLocaleString('ar-EG')}
              </span>
            </div>
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-3 text-center">
              <span className="block text-[11px] font-semibold text-[#6B7280]">كشف الرقم (الكلي)</span>
              <span className="mt-1 block text-xl font-bold text-[#1E3A5F]">
                {(revealStats?.totalReveals ?? 0).toLocaleString('ar-EG')}
              </span>
            </div>
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-3 text-center">
              <span className="block text-[11px] font-semibold text-[#6B7280]">تفاعل آخر ٧ أيام</span>
              <span className="mt-1 block text-xl font-bold text-emerald-700">
                {(revealStats?.revealsLast7Days ?? 0).toLocaleString('ar-EG')}
              </span>
            </div>
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-3 text-center">
              <span className="block text-[11px] font-semibold text-[#6B7280]">آخر ٣٠ يوماً</span>
              <span className="mt-1 block text-xl font-bold text-[#1F2937]">
                {(revealStats?.revealsLast30Days ?? 0).toLocaleString('ar-EG')}
              </span>
            </div>
          </div>

          {/* Dedicated Broker Catalog Share & Bio Bar */}
          <div className="mt-4 rounded-xl border border-[#C5A880]/60 bg-[#FAF6F0] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="block text-xs font-bold text-[#1E3A5F]">
                  رابط الكتالوج الخاص بك (بدون إعلانات منافسين)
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
                    : 'border-[#C5A880] bg-white text-[#1E3A5F] hover:bg-stone-50'
                }`}
              >
                {copiedCatalogUrl ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#C5A880]" />
                )}
                <span>{copiedCatalogUrl ? 'تم نسخ رابط الكتالوج' : 'نسخ رابط الكتالوج'}</span>
              </button>
            </div>

            <form onSubmit={handleSaveBrokerBio} className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                maxLength={250}
                value={brokerBio}
                onChange={(e) => setBrokerBio(e.target.value)}
                placeholder="اكتب نبذة مختصرة عن مكتبك أو خبرتك لتظهر في صفحة الكتالوج..."
                className="h-9 flex-1 rounded-lg border border-stone-200 bg-white px-3 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingBrokerBio}
                className="h-9 shrink-0 rounded-lg bg-[#1E3A5F] px-3.5 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
              >
                {savingBrokerBio ? 'جاري الحفظ...' : 'حفظ النبذة'}
              </button>
            </form>
          </div>
        </section>

        {/* Owner Verification Card */}
        <section
          aria-label="حالة توثيق المعلن"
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
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#1E3A5F]">
                      <BadgeCheck
                        className={`h-5 w-5 ${isVerified ? 'text-emerald-600' : 'text-[#C5A880]'}`}
                      />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-bold text-[#1E3A5F]">توثيق حساب المعلن</h2>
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
                            ? 'حساب موثق'
                            : isPending
                            ? 'قيد المراجعة'
                            : myVerification?.rejectionReason
                            ? 'مرفوض — يحتاج إعادة رفع'
                            : 'غير موثق'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6B7280]">
                        {isVerified
                          ? 'شارة «معلن موثق» ظاهرة الآن على جميع وحداتك لرفع ثقة المستأجرين.'
                          : 'ارفع إثبات الهوية أو ملكية الوحدة للحصول على شارة «معلن موثق».'}
                      </p>
                    </div>
                  </div>

                  {!isPending && (
                    <button
                      type="button"
                      onClick={() => setIsVerificationFormOpen((prev) => !prev)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#172E4D]"
                    >
                      <FileCheck2 className="h-3.5 w-3.5 text-[#C5A880]" />
                      <span>
                        {isVerificationFormOpen
                          ? 'إخفاء النموذج'
                          : isVerified
                          ? 'تحديث المستند'
                          : 'توثيق الحساب الآن'}
                      </span>
                    </button>
                  )}
                </div>

                {myVerification?.status === 'unverified' && myVerification.rejectionReason && (
                  <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                    سبب رفض الطلب السابق: {myVerification.rejectionReason}
                  </div>
                )}

                {isPending && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                    تم استلام مستندك وهو قيد المراجعة من إدارة AgzStay حالياً.
                  </div>
                )}

                {isVerificationFormOpen && (
                  <form onSubmit={handleSubmitVerification} className="mt-4 space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                          نوع المستند
                        </label>
                        <select
                          value={verDocType}
                          onChange={(e) =>
                            setVerDocType(e.target.value as VerificationDocumentType)
                          }
                          className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-2.5 text-xs font-semibold text-[#1F2937]"
                        >
                          <option value="national-id">بطاقة رقم قومي</option>
                          <option value="ownership-contract">عقد ملكية أو إيجار موثق</option>
                          <option value="resort-card">كارنيه قرية / اتحاد ملاك</option>
                          <option value="authorization">تفويض رسمي من المالك</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                          رقم المستند (اختياري)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={verDocNumber}
                          onChange={(e) => setVerDocNumber(e.target.value)}
                          placeholder="مثال: آخر ٤ أرقام أو رقم العقد"
                          className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-left text-xs text-[#1F2937]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                          رقم الهاتف للتأكيد
                        </label>
                        <input
                          type="tel"
                          required
                          dir="ltr"
                          value={verPhone}
                          onChange={(e) => setVerPhone(e.target.value)}
                          placeholder="01012345678"
                          className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-right text-xs text-[#1F2937]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                          ملف المستند (JPG / PNG / WebP / PDF حتى ٥ ميجا)
                        </label>
                        <label className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#1E3A5F]/40 bg-[#FAF9F6] px-3 text-xs font-semibold text-[#1E3A5F] hover:bg-stone-100">
                          <Upload className="h-3.5 w-3.5" />
                          <span className="truncate">
                            {verFile ? verFile.name : 'اختر صورة أو ملف PDF'}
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
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        disabled={submittingVerification}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A5F] px-4 py-2 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
                      >
                        {submittingVerification && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                        <span>
                          {submittingVerification ? 'جاري الرفع والإرسال...' : 'إرسال للمراجعة'}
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
                className="rounded-lg bg-[#1E3A5F] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#172E4D]"
              >
                ترقية الباقة
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="rounded-lg p-1 hover:bg-black/5"
              aria-label="إغلاق التنبيه"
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
        <section className="mt-6 rounded-2xl border border-[#1E3A5F]/20 bg-white p-5 shadow-xs sm:p-7">
          <div className="flex items-center justify-between border-b border-stone-100 pb-4">
            <h2 className="text-lg font-bold text-[#1E3A5F]">
              {editingUnitId ? 'تعديل بيانات الوحدة' : 'إضافة وحدة عقارية جديدة'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setIsFormOpen(false);
                setEditingUnitId(null);
              }}
              className="rounded-xl p-2 text-[#6B7280] hover:bg-slate-100"
              aria-label="إغلاق النموذج"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSaveUnit} className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  عنوان الإعلان
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="مثال: شاليه غرفتين يطل على البحيرة في مراسي"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  نوع العقار
                </label>
                <select
                  value={form.propertyType}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, propertyType: e.target.value as PropertyType }))
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                >
                  {EDITABLE_PROPERTY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  صفة المعلن
                </label>
                <select
                  value={form.advertiserRole}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      advertiserRole: e.target.value as AdvertiserRoleLabel,
                    }))
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                >
                  {EDITABLE_ADVERTISER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  رقم الواتساب للتواصل (محمي في chalet_contacts)
                </label>
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={form.ownerPhone}
                  onChange={(e) => setForm((p) => ({ ...p, ownerPhone: e.target.value }))}
                  placeholder="01012345678"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-right text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* 3-Level Location + Manual Override */}
            <div className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E3A5F]">
                  <MapPin className="h-4 w-4 text-[#C5A880]" />
                  الموقع (المحافظة ← المدينة ← القرية / المنطقة)
                </span>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#6B7280]">
                  <input
                    type="checkbox"
                    checked={form.manualLocationMode}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, manualLocationMode: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#1E3A5F]"
                  />
                  <span>إدخال المدينة والمنطقة يدوياً</span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#6B7280]">المحافظة</label>
                  <select
                    value={form.governorate}
                    onChange={(e) => handleGovernorateSelect(e.target.value)}
                    className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none sm:text-sm"
                  >
                    {ALL_GOVERNORATE_NAMES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                    المدينة / المركز
                  </label>
                  {form.manualLocationMode ? (
                    <input
                      type="text"
                      required
                      value={form.city}
                      onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                      placeholder="اكتب اسم المدينة..."
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none sm:text-sm"
                    />
                  ) : (
                    <select
                      value={form.city}
                      onChange={(e) => handleCitySelect(e.target.value)}
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none sm:text-sm"
                    >
                      {citiesForSelectedGov.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                    القرية / المنطقة / الحي
                  </label>
                  {form.manualLocationMode || form.manualAreaMode ? (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={form.areaOrVillage}
                        onChange={(e) => setForm((p) => ({ ...p, areaOrVillage: e.target.value }))}
                        placeholder="اكتب اسم القرية أو الكمبوند يدوياً..."
                        className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none sm:text-sm"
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
                          className="h-11 shrink-0 rounded-xl border border-stone-200/70 bg-white px-2.5 text-[11px] font-semibold text-[#1E3A5F] hover:bg-stone-50"
                        >
                          القائمة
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
                      className="h-11 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none sm:text-sm"
                    >
                      <option value="">اختر المنطقة (اختياري)</option>
                      {areasForSelectedCity.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                      <option value="__custom__">+ أخرى (كتابة اسم قرية أو كمبوند يدوياً)</option>
                    </select>
                  )}
                </div>
              </div>
            </div>

            {/* Price & Flexible Deposit */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isMonthlySelected ? 'الإيجار الشهري (ج.م)' : 'سعر الليلة (ج.م)'}
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.priceText}
                  onChange={(e) => setForm((p) => ({ ...p, priceText: e.target.value }))}
                  placeholder={isMonthlySelected ? 'مثال: 15000' : 'مثال: 2500'}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  نوع العربون الاسترشادي
                </label>
                <select
                  value={form.depositType}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, depositType: e.target.value as DepositType }))
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                >
                  <option value="percent">نسبة مئوية (%)</option>
                  <option value="fixed">مبلغ ثابت (ج.م)</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  قيمة العربون ({form.depositType === 'percent' ? '%' : 'ج.م'}) — اختياري
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.depositValueText}
                  onChange={(e) => setForm((p) => ({ ...p, depositValueText: e.target.value }))}
                  placeholder={form.depositType === 'percent' ? 'مثال: 20' : 'مثال: 1000'}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Optional Cleaning Fee & Refundable Security Deposit */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {!isMonthlySelected && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    رسوم النظافة والتجهيز (ج.م) — اختياري
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.cleaningFeeText}
                    onChange={(e) => setForm((p) => ({ ...p, cleaningFeeText: e.target.value }))}
                    placeholder="مثال: 500"
                    className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  التأمين المسترد عند الاستلام (ج.م) — اختياري
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.securityDepositText}
                  onChange={(e) => setForm((p) => ({ ...p, securityDepositText: e.target.value }))}
                  placeholder="مثال: 2000"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Optional Flexible Weekend & Seasonal Pricing */}
            {!isMonthlySelected && (
              <div className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4">
                <div className="mb-3">
                  <span className="block text-xs font-bold text-[#1E3A5F]">
                    التسعير المرن للويك إند والمواسم (اختياري)
                  </span>
                  <span className="text-[11px] text-[#6B7280]">
                    تُطبّق تلقائياً على ليالي الخميس والجمعة أو خلال فترة الموسم المحددة.
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      سعر ليلة الويك إند (ج.م)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={form.weekendPriceText}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, weekendPriceText: e.target.value }))
                      }
                      placeholder="مثال: 3200"
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      سعر ليلة الموسم (ج.م)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={form.seasonalPriceText}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, seasonalPriceText: e.target.value }))
                      }
                      placeholder="مثال: 4000"
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      اسم الموسم / العيد
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={form.seasonalLabel}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, seasonalLabel: e.target.value }))
                      }
                      placeholder="مثال: عيد الأضحى"
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      بداية الموسم
                    </label>
                    <input
                      type="date"
                      value={form.seasonalStart}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, seasonalStart: e.target.value }))
                      }
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      نهاية الموسم
                    </label>
                    <input
                      type="date"
                      value={form.seasonalEnd}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, seasonalEnd: e.target.value }))
                      }
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Specs */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">غرف النوم</label>
                <input
                  type="number"
                  min={0}
                  value={form.bedrooms}
                  onChange={(e) => setForm((p) => ({ ...p, bedrooms: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">الحمامات</label>
                <input
                  type="number"
                  min={1}
                  value={form.bathrooms}
                  onChange={(e) => setForm((p) => ({ ...p, bathrooms: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">أقصى عدد أفراد</label>
                <input
                  type="number"
                  min={1}
                  value={form.maxGuests}
                  onChange={(e) => setForm((p) => ({ ...p, maxGuests: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">المساحة (م²)</label>
                <input
                  type="number"
                  min={10}
                  value={form.areaSqmText}
                  onChange={(e) => setForm((p) => ({ ...p, areaSqmText: e.target.value }))}
                  placeholder="اختياري"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm text-[#1F2937]"
                />
              </div>
            </div>

            {/* Description & Rules */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  وصف تفصيلي للوحدة
                </label>
                <textarea
                  rows={4}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="اذكر الإطلالة، الطابق، القرب من البحر أو الخدمات، وحالة الفرش..."
                  className="w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  شروط وملاحظات الإيجار (سطر لكل شرط)
                </label>
                <textarea
                  rows={4}
                  value={form.rulesText}
                  onChange={(e) => setForm((p) => ({ ...p, rulesText: e.target.value }))}
                  placeholder="العائلات فقط&#10;الدخول الساعة ٢ ظهراً"
                  className="w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Amenities */}
            <div>
              <span className="mb-2 block text-xs font-semibold text-slate-700">المميزات المتوفرة</span>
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
                          ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                          : 'border-stone-200/70 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880]'
                      }`}
                    >
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Property Images (`property-images`) */}
            <div className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="block text-xs font-bold text-[#1E3A5F]">
                    صور الوحدة (تُرفع في مسار حسابك داخل حاوية property-images)
                  </span>
                  <span className="text-[11px] text-[#6B7280]">
                    يتم ضغط الصور تلقائياً بصيغة WebP لتسريع التحميل.
                  </span>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#1E3A5F] px-4 py-2 text-xs font-bold text-white hover:bg-[#172E4D]">
                  <ImagePlus className="h-4 w-4" />
                  <span>{uploadingImages ? 'جاري الرفع...' : 'رفع صور من الجهاز'}</span>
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
                  placeholder="أو أضف رابط صورة مباشر https://..."
                  className="h-10 min-w-[220px] flex-1 rounded-xl border border-stone-200/70 bg-white px-3 text-xs text-[#1F2937]"
                />
                <button
                  type="button"
                  onClick={handleAddManualImageUrl}
                  className="h-10 rounded-xl border border-stone-200/70 bg-white px-3.5 text-xs font-bold text-[#1E3A5F] hover:bg-slate-100"
                >
                  إضافة الرابط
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
                        alt={`صورة الوحدة ${idx + 1}`}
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
                        aria-label="حذف الصورة"
                        className="absolute left-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-red-600 text-white shadow-xs"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-3 border-t border-stone-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  setEditingUnitId(null);
                }}
                className="min-h-[44px] rounded-xl border border-stone-200/70 bg-white px-5 py-2 text-xs font-bold text-[#6B7280] hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingUnit || uploadingImages}
                className="min-h-[44px] rounded-xl bg-[#1E3A5F] px-6 py-2 text-sm font-bold text-white shadow-xs hover:bg-[#172E4D] disabled:opacity-60"
              >
                {savingUnit
                  ? 'جاري الحفظ...'
                  : editingUnitId
                  ? 'حفظ التعديلات'
                  : 'نشر الوحدة الآن'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Instant AI Lead Alerts & Broker CRM + Webhook Settings */}
      <section
        aria-label="تنبيهات العملاء الجادين وإعدادات الإشعارات الفورية"
        className="mt-6 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#1E3A5F]">
              <MessageSquareDot className="h-4.5 w-4.5 text-[#C5A880]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-[#1E3A5F]">
                  تنبيهات واستفسارات العملاء الجادين
                </h2>
                {aiLeadInquiries.filter((i) => i.status === 'new').length > 0 && (
                  <span className="rounded-full bg-[#C5A880] px-2.5 py-0.5 text-[11px] font-bold text-[#1F2937]">
                    {aiLeadInquiries
                      .filter((i) => i.status === 'new')
                      .length.toLocaleString('ar-EG')}{' '}
                    جديد
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#6B7280]">
                يُحفظ هنا كل عميل أرسل طلب حجز مبدئي محمي ٢٤ ساعة أو استفساراً مباشراً.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowOwnerWebhookPanel((prev) => !prev)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-[#1E3A5F] hover:bg-stone-100"
          >
            <BellRing className="h-3.5 w-3.5 text-[#C5A880]" />
            <span>{showOwnerWebhookPanel ? 'إخفاء رابط Webhook' : 'تنبيهات Webhook الفورية'}</span>
          </button>
        </div>

        {showOwnerWebhookPanel && (
          <div className="mt-4 rounded-xl border border-[#C5A880]/60 bg-[#FAF6F0] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1E3A5F]">
                رابط Webhook للتنبيهات الفورية (Slack / Discord / Zapier)
              </span>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#1F2937]">
                <input
                  type="checkbox"
                  checked={ownerWebhookEnabled}
                  onChange={(e) => setOwnerWebhookEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                <span>تفعيل الإرسال الفوري</span>
              </label>
            </div>
            <form onSubmit={handleSaveOwnerWebhook} className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                dir="ltr"
                value={ownerWebhookUrl}
                onChange={(e) => setOwnerWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/..."
                className="h-10 flex-1 rounded-xl border border-stone-200 bg-white px-3 text-left text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingOwnerWebhook}
                className="h-10 shrink-0 rounded-xl bg-[#1E3A5F] px-4 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
              >
                {savingOwnerWebhook ? 'جاري الحفظ...' : 'حفظ'}
              </button>
              <button
                type="button"
                disabled={testingOwnerWebhook}
                onClick={() => void handleTestOwnerWebhook()}
                className="h-10 shrink-0 rounded-xl border border-[#C5A880] bg-white px-4 text-xs font-bold text-[#1E3A5F] hover:bg-stone-50 disabled:opacity-60"
              >
                {testingOwnerWebhook ? 'جاري الاختبار...' : 'اختبار التنبيه'}
              </button>
            </form>
          </div>
        )}

        {generalLeadInquiries.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            لا توجد استفسارات عملاء عامة مسجلة بعد — ستظهر هنا فور إرسال أي عميل لبياناته أو حجزه المبدئي.
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {generalLeadInquiries.slice(0, 8).map((inq) => (
              <div
                key={inq.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 text-xs sm:flex-row sm:items-center ${
                  inq.status === 'new'
                    ? 'border-[#C5A880] bg-[#FAF6F0]/70'
                    : 'border-stone-200/70 bg-[#FAF9F6]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-[#1E3A5F]">{inq.visitorName}</strong>
                    {inq.visitorPhone && (
                      <span dir="ltr" className="font-semibold text-[#1F2937]">
                        {inq.visitorPhone}
                      </span>
                    )}
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#1E3A5F]">
                      {inq.source === 'hold_24h' ? 'حجز مبدئي ٢٤ ساعة' : 'استفسار مباشر'}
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
                        ? 'جديد'
                        : inq.status === 'contacted'
                        ? 'تم التواصل'
                        : 'مؤرشف'}
                    </span>
                    <span className="text-[10px] text-[#6B7280]">
                      • {formatArabicDate(inq.createdAt.slice(0, 10))}
                    </span>
                  </div>
                  <p className="text-[#4B5563]">
                    {inq.chaletTitle} •{' '}
                    {inq.checkIn ? `${formatArabicDate(inq.checkIn)} ` : ''}
                    ({inq.nights.toLocaleString('ar-EG')} ليالٍ • {inq.guests.toLocaleString('ar-EG')} أفراد)
                    {inq.estimatedTotal > 0 && ` • ${formatEGP(inq.estimatedTotal)}`}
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
                        `أهلاً بك يا ${inq.visitorName} بخصوص استفسارك على "${inq.chaletTitle}" على AgzStay.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>واتساب</span>
                    </a>
                  )}
                  <a
                    href={buildTelegramShareUrl(buildLeadAlertSummary(inq))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                  >
                    <Send className="h-3 w-3" />
                    <span>تليجرام</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyLeadAlertSummary(inq)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F] hover:bg-stone-50"
                  >
                    {copiedLeadAlertId === inq.id ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-[#C5A880]" />
                    )}
                    <span>{copiedLeadAlertId === inq.id ? 'تم النسخ' : 'نسخ الملخص'}</span>
                  </button>
                  {inq.status !== 'contacted' && (
                    <button
                      type="button"
                      disabled={updatingInquiryId === inq.id}
                      onClick={() => void handleUpdateInquiryStatus(inq.id, 'contacted')}
                      className="min-h-[34px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F] hover:bg-stone-50"
                    >
                      تم التواصل
                    </button>
                  )}
                  {inq.status !== 'archived' && (
                    <button
                      type="button"
                      disabled={updatingInquiryId === inq.id}
                      onClick={() => void handleUpdateInquiryStatus(inq.id, 'archived')}
                      className="min-h-[34px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B7280] hover:bg-stone-50"
                    >
                      أرشفة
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
        aria-label="طلبات معاينة الفيديو المباشرة"
        className="mt-6 rounded-2xl border border-[#C5A880]/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF6F0] text-[#1E3A5F]">
              <Video className="h-4.5 w-4.5 text-[#C5A880]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-[#1E3A5F]">
                  طلبات معاينة الفيديو المباشرة (٥ دقائق)
                </h2>
                {videoTourInquiries.filter((i) => i.status === 'new').length > 0 && (
                  <span className="rounded-full bg-[#C5A880] px-2.5 py-0.5 text-[11px] font-bold text-[#1F2937]">
                    {videoTourInquiries
                      .filter((i) => i.status === 'new')
                      .length.toLocaleString('ar-EG')}{' '}
                    بانتظار المكالمة
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#6B7280]">
                قسم مستقل يعرض الموعد والوقت المطلوب لمكالمات المعاينة المباشرة وتواصل واتساب وتحديث الحالة.
              </p>
            </div>
          </div>
        </div>

        {videoTourInquiries.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            لا توجد طلبات معاينة فيديو مباشرة حالياً — عند طلب مستأجر لمكالمة فيديو ٥ دقائق ستظهر هنا بالموعد والتفاصيل.
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {videoTourInquiries.map((inq) => (
              <div
                key={inq.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 text-xs sm:flex-row sm:items-center ${
                  inq.status === 'new'
                    ? 'border-[#C5A880] bg-[#FAF6F0]/70'
                    : 'border-stone-200/70 bg-[#FAF9F6]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-[#1E3A5F]">{inq.visitorName}</strong>
                    {inq.visitorPhone && (
                      <span dir="ltr" className="font-semibold text-[#1F2937]">
                        {inq.visitorPhone}
                      </span>
                    )}
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#1E3A5F]">
                      معاينة فيديو ٥ دقائق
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
                        ? 'جديد'
                        : inq.status === 'contacted'
                        ? 'تمت المعاينة / التواصل'
                        : 'مؤرشف'}
                    </span>
                    <span className="text-[10px] text-[#6B7280]">
                      • {formatArabicDate(inq.createdAt.slice(0, 10))}
                    </span>
                  </div>
                  <p className="font-semibold text-[#1E3A5F]">
                    {inq.chaletTitle}
                    {inq.checkIn ? ` • الموعد: ${formatArabicDate(inq.checkIn)}` : ''}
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
                        `أهلاً بك يا ${inq.visitorName} بخصوص طلب معاينة الفيديو (٥ دقائق) لوحدة "${inq.chaletTitle}" على AgzStay.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>واتساب المعاينة</span>
                    </a>
                  )}
                  <a
                    href={buildTelegramShareUrl(buildLeadAlertSummary(inq))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                  >
                    <Send className="h-3 w-3" />
                    <span>تليجرام</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyLeadAlertSummary(inq)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F] hover:bg-stone-50"
                  >
                    {copiedLeadAlertId === inq.id ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-[#C5A880]" />
                    )}
                    <span>{copiedLeadAlertId === inq.id ? 'تم النسخ' : 'نسخ الملخص'}</span>
                  </button>
                  {inq.status !== 'contacted' && (
                    <button
                      type="button"
                      disabled={updatingInquiryId === inq.id}
                      onClick={() => void handleUpdateInquiryStatus(inq.id, 'contacted')}
                      className="min-h-[34px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F] hover:bg-stone-50"
                    >
                      تمت المعاينة
                    </button>
                  )}
                  {inq.status !== 'archived' && (
                    <button
                      type="button"
                      disabled={updatingInquiryId === inq.id}
                      onClick={() => void handleUpdateInquiryStatus(inq.id, 'archived')}
                      className="min-h-[34px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B7280] hover:bg-stone-50"
                    >
                      أرشفة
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
        aria-label="مؤشرات العرض والطلب ومتوسط أسعار المناطق"
        className="mt-6 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#1E3A5F]">
              <BarChart3 className="h-4.5 w-4.5 text-[#C5A880]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1E3A5F]">
                مؤشرات العرض والطلب وأسعار المناطق في السوق
              </h2>
              <p className="text-[11px] text-[#6B7280]">
                متوسط الأسعار المعلنة حالياً (Asking Prices) للوحدات النشطة في قاعدة البيانات وليست أسعار إتمام التعاقدات.
              </p>
            </div>
          </div>

          {units.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-xl bg-[#FAF9F6] px-3 py-1.5 font-bold text-[#1E3A5F]">
                متوسط محفظتك: {formatEGP(marketDemandInsights.portfolioAveragePrice)}
              </span>
              {marketDemandInsights.aboveMarketCount > 0 && (
                <span className="rounded-xl bg-amber-50 px-3 py-1.5 font-bold text-amber-800">
                  {marketDemandInsights.aboveMarketCount.toLocaleString('ar-EG')} أعلى من السوق
                </span>
              )}
              {marketDemandInsights.belowMarketCount > 0 && (
                <span className="rounded-xl bg-sky-50 px-3 py-1.5 font-bold text-sky-800">
                  {marketDemandInsights.belowMarketCount.toLocaleString('ar-EG')} أقل من السوق
                </span>
              )}
            </div>
          )}
        </div>

        {loadError && marketDemandInsights.topAreas.length === 0 ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-xs font-semibold text-red-800">
            تعذر تحميل مؤشرات السوق من قاعدة البيانات: {loadError}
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
            لا توجد بيانات كافية بعد لحساب متوسط الأسعار المعلنة حسب المنطقة.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {marketDemandInsights.topAreas.map((area) => (
              <div
                key={`${area.governorate}-${area.cityLabel}`}
                className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-[#1E3A5F] line-clamp-1">{area.cityLabel}</span>
                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    {area.demandLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-extrabold text-[#1E3A5F]">
                  {formatEGP(area.averageNightlyPrice)}
                  <span className="text-[10px] font-normal text-[#6B7280]"> / متوسط معلن</span>
                </p>
                <p className="mt-1 text-[11px] text-[#6B7280]">
                  {area.unitCount.toLocaleString('ar-EG')} وحدة • النطاق {formatEGP(area.minNightlyPrice)} – {formatEGP(area.maxNightlyPrice)}
                </p>
              </div>
            ))}
          </div>
        )}

        {marketDemandInsights.alerts.length > 0 && (
          <div className="mt-4 space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5 text-xs">
            <p className="font-bold text-[#1E3A5F]">تنبيهات تسعير ذكية لوحداتك (مقارنة بالأسعار المعلنة):</p>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {marketDemandInsights.alerts.slice(0, 4).map((alert) => (
                <div
                  key={alert.chaletId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/70 bg-white px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#1F2937]">{alert.title}</p>
                    <p className="text-[11px] text-[#6B7280]">{alert.adviceAr}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      alert.direction === 'above_market'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-sky-100 text-sky-900'
                    }`}
                  >
                    متوسط المنطقة {formatEGP(alert.marketAverage)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Reverse Request / Broadcast Requests Board */}
      <section
        data-testid="broadcast-requests-board"
        aria-label="الطلبات المفتوحة من المستأجرين"
        className="mt-6 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#1E3A5F]">
              <Megaphone className="h-4.5 w-4.5 text-[#C5A880]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#1E3A5F]">
                  لوحة الطلبات المفتوحة من المستأجرين (رشّح وحدتك)
                </h2>
                {rentalRequests.length > 0 && (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    {filteredRentalRequests.length.toLocaleString('ar-EG')} / {rentalRequests.length.toLocaleString('ar-EG')} طلب
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#6B7280]">
                صفِّ الطلبات حسب المنطقة أو الميزانية، رشّح وحدتك المناسبة، أو حدد الطلب كـ «تم التعامل».
              </p>
            </div>
          </div>

          {rentalRequests.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="تصفية الطلبات حسب المحافظة"
                value={requestLocationFilter}
                onChange={(e) => setRequestLocationFilter(e.target.value)}
                className="h-9 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-2.5 text-xs font-semibold text-[#1E3A5F] focus:border-[#1E3A5F] focus:outline-none"
              >
                <option value="الكل">كل المحافظات</option>
                {requestGovernorateOptions.map((gov) => (
                  <option key={gov} value={gov}>
                    {gov}
                  </option>
                ))}
              </select>

              <input
                type="number"
                min={0}
                step={500}
                aria-label="الحد الأدنى لميزانية الطلب"
                value={requestMinBudgetFilter}
                onChange={(e) => setRequestMinBudgetFilter(e.target.value)}
                placeholder="أدنى ميزانية (ج.م)"
                className="h-9 w-36 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-2.5 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
              />

              <select
                aria-label="حالة متابعة الطلبات"
                value={requestStatusFilter}
                onChange={(e) =>
                  setRequestStatusFilter(e.target.value as 'all' | 'pending' | 'handled')
                }
                className="h-9 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-2.5 text-xs font-semibold text-[#1E3A5F] focus:border-[#1E3A5F] focus:outline-none"
              >
                <option value="all">كل الحالات</option>
                <option value="pending">بانتظار الترشيح</option>
                <option value="handled">تم التعامل معه</option>
              </select>
            </div>
          )}
        </div>

        {filteredRentalRequests.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            {rentalRequests.length === 0
              ? 'لا توجد طلبات مفتوحة نشطة من المستأجرين حالياً — ستظهر هنا فور بث أي طلب جديد.'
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
                (selectedUnit ? String(selectedUnit.pricePerNight) : req.maxBudget > 0 ? String(req.maxBudget) : '');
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
                        <strong className="text-sm text-[#1E3A5F]">{req.requesterName}</strong>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A5F]">
                          {req.governorate}
                          {req.areaOrVillage ? ` • ${req.areaOrVillage}` : ''}
                        </span>
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          {req.maxBudget > 0
                            ? `الميزانية: ${formatEGP(req.maxBudget)}/ليلة`
                            : 'ميزانية مرنة'}
                        </span>
                        {isMarkedHandled && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            {isSent ? 'تم إرسال ترشيح' : 'تم التعامل'}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[#4B5563]">
                        {req.bedrooms.toLocaleString('ar-EG')} غرف • {req.guests.toLocaleString('ar-EG')} أفراد
                        {req.checkIn && req.checkOut
                          ? ` • من ${formatArabicDate(req.checkIn)} إلى ${formatArabicDate(req.checkOut)}`
                          : ''}
                      </p>
                      {req.notes && <p className="mt-1 text-[#6B7280]">«{req.notes}»</p>}
                      {myExistingOffers.length > 0 && (
                        <p className="mt-1 text-[11px] font-semibold text-emerald-800">
                          ترشيحك المرسل: {myExistingOffers[0].chaletTitle} ({formatEGP(myExistingOffers[0].offeredPrice)})
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {req.requesterPhone && (
                        <a
                          href={buildWhatsAppPhoneUrl(
                            req.requesterPhone,
                            `أهلاً بك يا ${req.requesterName}، شاهدت طلبك على AgzStay (${req.governorate}) ولدي وحدة مناسبة لميزانيتك.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>واتساب العميل</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleHandledRequest(req.id)}
                        className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                          handledRequestIds.includes(req.id)
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-stone-200 bg-white text-[#1E3A5F] hover:bg-stone-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{handledRequestIds.includes(req.id) ? 'تم التعامل ✓' : 'تحديد كـ تم التعامل'}</span>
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
                        aria-label="اختر الوحدة للترشيح"
                        className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-[#1F2937] sm:col-span-4"
                      >
                        {units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.title} ({formatEGP(u.pricePerNight)})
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
                      placeholder="السعر المقترح/ليلة"
                      className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-[#1F2937] sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={offerNoteByReqId[req.id] ?? ''}
                      onChange={(e) =>
                        setOfferNoteByReqId((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="رسالة سريعة للعميل..."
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
                          : 'bg-[#1E3A5F] text-white hover:bg-[#172E4D] disabled:opacity-60'
                      }`}
                    >
                      {isSent ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>تم الترشيح</span>
                        </>
                      ) : submittingOfferReqId === req.id ? (
                        <span>جاري الإرسال...</span>
                      ) : (
                        <span>ترشيح وحدة</span>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Owner Units List + Quick Portfolio Filters */}
      <section className="mt-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[#1E3A5F]">
            وحداتي المنشورة ({filteredUnits.length.toLocaleString('ar-EG')})
          </h2>

          {units.length > 0 && (
            <div
              role="tablist"
              aria-label="فلاتر محفظة الوحدات"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'all', label: 'الكل', count: portfolioCounts.all },
                  { id: 'active', label: 'متاح حالياً', count: portfolioCounts.active },
                  { id: 'featured', label: 'مميز', count: portfolioCounts.featured },
                  { id: 'pending', label: 'بانتظار التفعيل', count: portfolioCounts.pending },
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
                        ? 'bg-[#1E3A5F] text-white shadow-xs'
                        : 'border border-stone-200/80 bg-white text-[#6B7280] hover:border-[#C5A880] hover:text-[#1E3A5F]'
                    }`}
                  >
                    {tab.label} ({tab.count.toLocaleString('ar-EG')})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {loading && units.length === 0 ? (
          <div className="space-y-3" aria-busy="true" aria-label="جاري تحميل وحداتك">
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
            <Building2 className="mx-auto h-10 w-10 text-[#C5A880]" />
            <h3 className="mt-3 text-base font-bold text-[#1F2937]">لم تضف أي وحدة بعد</h3>
            <p className="mt-1 text-xs text-[#6B7280]">
              ابدأ بنشر وحدتك الأولى مجاناً واستقبل طلبات المستأجرين مباشرة على واتساب.
            </p>
            <button
              type="button"
              onClick={openAddForm}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1E3A5F] px-5 py-2 text-xs font-bold text-white hover:bg-[#172E4D]"
            >
              <Plus className="h-4 w-4" />
              <span>أضف وحدتك الأولى الآن</span>
            </button>
          </div>
        ) : filteredUnits.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs font-semibold text-[#6B7280]">
            لا توجد وحدات مطابقة لهذا التصنيف حالياً.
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
              const freshness = getListingFreshnessInfo(unit.updatedAt, unit.createdAt);
              const coBrokerSetting = coBrokeringByUnit[unit.id];
              const icalSetting = icalSettingsByUnit[unit.id];
              const isCoBrokerEnabled = Boolean(
                coBrokerSetting?.isEnabled ?? unit.allowCoBrokering
              );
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
                          <div className="flex h-full w-full items-center justify-center bg-[#1E3A5F] text-[#C5A880]">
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
                            {isHidden ? 'مخفية' : 'نشطة'}
                          </span>
                          <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E3A5F]">
                            {unit.propertyType}
                          </span>
                          {unit.isFeatured && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#C5A880] px-2.5 py-0.5 text-[11px] font-bold text-[#1F2937]">
                              <Sparkles className="h-3 w-3" />
                              مميز
                            </span>
                          )}
                          {unit.ownerVerified && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                              <BadgeCheck className="h-3 w-3" />
                              معلن موثق
                            </span>
                          )}
                          {isCoBrokerEnabled && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                              <Handshake className="h-3 w-3" />
                              ترشيح متبادل (
                              {(
                                coBrokerSetting?.commissionPercent ??
                                unit.cobrokerCommission ??
                                5
                              ).toLocaleString('ar-EG')}
                              ٪)
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E3A5F]">
                            <Eye className="h-3 w-3 text-[#C5A880]" />
                            المشاهدات:{' '}
                            {(viewAnalytics?.perChaletViews[unit.id]?.totalViews ?? 0).toLocaleString(
                              'ar-EG'
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E3A5F]">
                            <Phone className="h-3 w-3 text-[#C5A880]" />
                            كشف الرقم:{' '}
                            {(revealStats?.perChalet[unit.id]?.totalReveals ?? 0).toLocaleString(
                              'ar-EG'
                            )}
                            {(revealStats?.perChalet[unit.id]?.revealsLast7Days ?? 0) > 0 && (
                              <span className="text-emerald-700">
                                (
                                {revealStats!.perChalet[unit.id].revealsLast7Days.toLocaleString(
                                  'ar-EG'
                                )}{' '}
                                آخر ٧ أيام)
                              </span>
                            )}
                          </span>
                        </div>

                        <h3 className="mt-1.5 text-base font-bold text-[#1F2937]">{unit.title}</h3>
                        <p className="mt-0.5 text-xs text-[#6B7280]">
                          {[unit.governorate, unit.city, unit.areaOrVillage]
                            .filter(Boolean)
                            .join(' • ')}{' '}
                          —{' '}
                          <strong className="text-[#1E3A5F]">
                            {formatEGP(unit.pricePerNight)} ({getPriceUnitLabel(unit)})
                          </strong>
                          {unit.ownerPhone && (
                            <span className="mr-2 text-[#6B7280]" dir="ltr">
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
                          title={pricingInsight.adviceAr}
                        >
                          <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-bold">{pricingInsight.headlineAr}</span>
                          {pricingInsight.sampleSize > 0 && (
                            <span className="text-[10px]">
                              (متوسط السوق: {formatEGP(pricingInsight.marketAverage)})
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
                            <Clock className="h-3.5 w-3.5 shrink-0 text-[#C5A880]" />
                          )}
                          <span>
                            آخر تحديث: <strong>{freshness.formattedDate}</strong> (منذ{' '}
                            {freshness.daysSinceUpdate.toLocaleString('ar-EG')} يوم) •{' '}
                            {freshness.statusLabel}
                          </span>
                          <button
                            type="button"
                            disabled={refreshingFreshnessUnitId === unit.id}
                            onClick={() => void handleConfirmUnitFreshness(unit)}
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-bold transition ${
                              freshness.isStale
                                ? 'bg-[#1E3A5F] text-white hover:bg-[#172E4D]'
                                : 'border border-stone-200 bg-white text-[#1E3A5F] hover:bg-stone-100'
                            } disabled:opacity-60`}
                          >
                            {refreshingFreshnessUnitId === unit.id
                              ? 'جاري التأكيد...'
                              : 'تأكيد التوافر والأسعار'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyMarketingCopy(unit)}
                        className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          copiedMarketingUnitId === unit.id
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-[#C5A880]/70 bg-[#FAF6F0] text-[#1E3A5F] hover:bg-[#C5A880]/15'
                        }`}
                      >
                        {copiedMarketingUnitId === unit.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-[#C5A880]" />
                        )}
                        <span>
                          {copiedMarketingUnitId === unit.id
                            ? 'تم نسخ الإعلان'
                            : 'نسخ إعلان سوشيال ميديا'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setCalendarUnitId((prev) => (prev === unit.id ? null : unit.id))
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-slate-100"
                      >
                        <Calendar className="h-3.5 w-3.5 text-[#C5A880]" />
                        <span>التقويم و iCal ({unit.blockedDates.length})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setCoBrokeringUnitOpenId((prev) => (prev === unit.id ? null : unit.id))
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-white px-3 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-slate-50"
                      >
                        <Handshake className="h-3.5 w-3.5 text-[#C5A880]" />
                        <span>الترشيح المتبادل</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditForm(unit)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-white px-3 py-1.5 text-xs font-semibold text-[#1F2937] hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>تعديل</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleVisibility(unit)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {isHidden ? (
                          <>
                            <Eye className="h-3.5 w-3.5 text-emerald-600" />
                            <span>إظهار</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3.5 w-3.5 text-amber-600" />
                            <span>إخفاء</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteUnit(unit)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>

                  {/* Co-Brokering Per-Unit Panel */}
                  {isCoBrokerOpen && (
                    <div className="mt-4 rounded-xl border border-sky-200/80 bg-sky-50/40 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-[#1E3A5F]">
                            إتاحة الوحدة للترشيح المتبادل بين البروكرز (Co-Brokering)
                          </h4>
                          <p className="text-[11px] text-[#6B7280]">
                            اسمح لوسطاء AgzStay الموثقين بترشيح وحدتك لعملائهم مقابل نسبة العمولة المحددة.
                          </p>
                        </div>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A5F]">
                          {isCoBrokerEnabled ? 'مفعّل' : 'غير مفعّل'}
                        </span>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                            نسبة عمولة الوسيط (٪)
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
                            شروط التعاون للوسطاء (اختياري)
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
                            placeholder="مثال: للعائلات فقط والتأكيد قبل الحجز بـ ٢٤ ساعة"
                            className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-[#1F2937]"
                          />
                        </div>
                        <div className="flex items-end gap-1.5">
                          <button
                            type="button"
                            disabled={savingCoBrokeringUnitId === unit.id}
                            onClick={() => void handleSaveCoBrokering(unit, true)}
                            className="h-9 flex-1 rounded-lg bg-[#1E3A5F] px-3 text-[11px] font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
                          >
                            {isCoBrokerEnabled ? 'تحديث' : 'تفعيل'}
                          </button>
                          {isCoBrokerEnabled && (
                            <button
                              type="button"
                              disabled={savingCoBrokeringUnitId === unit.id}
                              onClick={() => void handleSaveCoBrokering(unit, false)}
                              className="h-9 rounded-lg border border-red-200 bg-white px-2.5 text-[11px] font-bold text-red-700 hover:bg-red-50"
                            >
                              إيقاف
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
                          <h4 className="text-xs font-bold text-[#1E3A5F]">
                            تقويم التوافر المباشر (اضغط على أي يوم لتحديده كمحجوز أو إتاحته فوراً)
                          </h4>
                          {savingCalendar && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E3A5F]">
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              جاري الحفظ...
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
                        className="rounded-xl border border-[#C5A880]/70 bg-[#FAF6F0] p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Link2 className="h-4 w-4 text-[#1E3A5F]" />
                            <h4 className="font-bold text-[#1E3A5F]">
                              مزامنة تقويم iCal (.ics) مع Airbnb و Booking
                            </h4>
                          </div>
                          {icalSetting?.lastSyncedAt && (
                            <span className="text-[11px] font-semibold text-emerald-800">
                              آخر مزامنة: {formatArabicDate(icalSetting.lastSyncedAt.slice(0, 10))} (
                              {icalSetting.lastSyncCount.toLocaleString('ar-EG')} يوم)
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
                            className="h-10 flex-1 rounded-xl border border-stone-200 bg-white px-3 text-left text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={syncingIcalUnitId === unit.id}
                            onClick={() => void handleSaveAndSyncIcalUrl(unit)}
                            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1E3A5F] px-4 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
                          >
                            {syncingIcalUnitId === unit.id && (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            )}
                            <span>حفظ ومزامنة الرابط</span>
                          </button>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#1E3A5F] hover:bg-stone-50">
                            <Upload className="h-3.5 w-3.5 text-[#C5A880]" />
                            <span>رفع ملف .ics من الجهاز</span>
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
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#1E3A5F] hover:bg-stone-50"
                          >
                            {copiedIcalExportUnitId === unit.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-[#C5A880]" />
                            )}
                            <span>
                              {copiedIcalExportUnitId === unit.id
                                ? 'تم نسخ رابط التصدير'
                                : 'نسخ رابط تصدير iCal'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadUnitIcs(unit)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#1E3A5F] hover:bg-stone-50"
                          >
                            <Download className="h-3.5 w-3.5 text-[#C5A880]" />
                            <span>تنزيل ملف .ics</span>
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3.5">
                        <h4 className="text-xs font-bold text-[#1E3A5F]">
                          أو حجب فترة تواريخ كاملة دفعة واحدة
                        </h4>
                        <div className="mt-2.5 flex flex-col gap-3 sm:flex-row sm:items-end">
                          <div className="flex-1">
                            <ArabicDateRangeField
                              checkInDate={blockStartDate}
                              checkOutDate={blockEndDate}
                              checkInLabel="من تاريخ"
                              checkOutLabel="إلى تاريخ"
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
                            className="h-11 shrink-0 rounded-xl bg-[#1E3A5F] px-5 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
                          >
                            {savingCalendar ? 'جاري الحفظ...' : 'إغلاق الفترة'}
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
                              title="اضغط لإتاحة هذا التاريخ"
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              <span>{formatArabicDate(iso)}</span>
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
        aria-label="شبكة الترشيح المتبادل بين البروكرز"
        className="mt-8 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#1E3A5F]">
              <Handshake className="h-4.5 w-4.5 text-[#C5A880]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1E3A5F]">
                شبكة الترشيح المتبادل بين البروكرز (Co-Brokering)
              </h2>
              <p className="text-[11px] text-[#6B7280]">
                وحدات متاحة من ملاك ووسطاء موثقين لترشيحها لعملائك عندما تكون وحداتك محجوزة.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#FAF9F6] px-3 py-1 text-xs font-bold text-[#1E3A5F]">
            {coBrokeringMarketplace.length.toLocaleString('ar-EG')} وحدة متاحة للتعاون
          </span>
        </div>

        {coBrokeringMarketplace.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
            لا توجد وحدات خارجية مفعّلة في شبكة الترشيح المتبادل حالياً — يمكنك تفعيل إحدى وحداتك أعلاه لتظهر لباقي الوسطاء.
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
                    <span className="font-bold text-[#1E3A5F]">{item.title}</span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      عمولة {setting.commissionPercent.toLocaleString('ar-EG')}٪
                    </span>
                  </div>
                  <p className="mt-1 text-[#6B7280]">
                    {[item.governorate, item.city, item.areaOrVillage].filter(Boolean).join(' • ')}{' '}
                    — <strong className="text-[#1F2937]">{formatEGP(item.pricePerNight)}</strong>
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
                      `مرحباً، أود التعاون في ترشيح وحدتكم "${item.title}" عبر شبكة AgzStay للترشيح المتبادل.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl bg-[#1E3A5F] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#172E4D]"
                  >
                    <Send className="h-3.5 w-3.5 text-[#C5A880]" />
                    <span>تواصل مع المعلن للتنسيق</span>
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
