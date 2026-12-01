import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BadgeCheck,
  Bath,
  BedDouble,
  Briefcase,
  Bus,
  Calculator,
  Calendar,
  Camera,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Flag,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import {
  ArabicDateRangeField,
  ArabicSingleDateField,
  InlineAvailabilityCalendar,
} from '@/components/ArabicCalendarPicker';
import { ChaletGallery } from '@/components/ChaletGallery';
import { ChaletShareActions } from '@/components/ChaletShareActions';
import { ImageLightboxModal } from '@/components/ImageLightboxModal';
import { PropertyCard } from '@/components/PropertyCard';
import { ShareChaletButton } from '@/components/ShareChaletButton';
import { StarRatingDisplay, StarRatingPicker } from '@/components/StarRating';
import { copyChaletLink, getChaletShareUrl } from '@/utils/shareChalet';
import { isMonthlyOnlyProperty } from '@/data/chalets';
import {
  createBookingViaRpc,
  dispatchWebhookAlert,
  fetchChaletReviews,
  fetchMyProfile,
  fetchServerBookingQuote,
  getCurrentAuthUser,
  getMyChaletInteractionStatusRpc,
  isValidEgyptianMobile,
  markLocalChaletInteraction,
  recordChaletViewRpc,
  revealListingContact,
  submitAiLeadInquiryRpc,
  submitChaletReviewRpc,
  submitListingReportRpc,
  trackChaletConversionRpc,
} from '@/services/agzstayRepository';
import { getListingFreshnessInfo } from '@/utils/listingFreshness';
import type {
  BookingRecord,
  Chalet,
  ChaletReviewRecord,
  DepartureHubCity,
  RouteSection,
  ServerBookingQuote,
  TripTransportMode,
} from '@/types/chalet';
import {
  buildBookingWhatsAppConfirmationMessage,
  markBookingWhatsAppConfirmed,
  registerPendingBookingExpiration,
} from '@/utils/bookingExpiration';
import {
  addDaysIso,
  buildSmartWhatsAppInquiryMessage,
  buildWhatsAppPhoneUrl,
  calculateInformationalQuote,
  calculateNightsBetween,
  findConflictingDates,
  formatIsoDate,
  getBlockedDatesSet,
} from '@/utils/bookingPricing';
import {
  INFRASTRUCTURE_AMENITIES,
  extractChaletFeesFromRules,
  resolveChaletGuestPolicy,
} from '@/utils/chaletFilters';
import {
  PROTECTED_HOLD_WINDOW_MS,
  buildWhatsAppGroupPollMessage,
  calculateSplitCostPerPerson,
  get24hHoldProtectionSteps,
} from '@/utils/groupPollAndHold';
import {
  computeCombinedRatingSummary,
  computeStarDistribution,
  getArabicRatingLabel,
  getDemoBaselineRating,
  getLocalReviewsForChalet,
  hasRecentLocalReviewForChalet,
  saveLocalChaletReview,
} from '@/utils/chaletRatings';
import {
  formatCurrency,
  formatDateLocale,
  formatNum,
  localizeAmenity,
  localizeCity,
  localizeGovernorate,
  localizeGuestPolicy,
  localizePriceUnit,
  localizePropertyType,
} from '@/utils/i18nHelpers';
import { isResortAmbassadorUnit } from '@/utils/pricingInsights';
import { estimateTripTotalCost } from '@/utils/tripCostEstimator';
import { useLanguage } from '@/utils/useLanguage';

interface PropertyDetailPageProps {
  chalet: Chalet;
  allChalets?: Chalet[];
  comparedChalets?: Chalet[];
  favorites?: string[];
  ambassadorOwnerIds?: string[];
  initialCheckIn?: string;
  initialCheckOut?: string;
  onBack: () => void;
  onSelectChalet?: (chalet: Chalet) => void;
  onToggleFavorite?: (id: string) => void;
  onNavigate?: (section: RouteSection) => void;
  onOpenSupport?: (bookingId?: string) => void;
  onOpenHostProfile?: (chalet: Chalet) => void;
  onRatingUpdated?: (chaletId: string, ratingAvg: number, ratingCount: number) => void;
}

const EXACT_RENTER_SECURITY_WARNING =
  'تنبيه أمني هام للمستأجر: لا تقم بدفع أي مبالغ مالية أو جدية حجز للمكاتب أو المُلاك إلا بعد التواصل على واتساب ومعرفة كافة التفاصيل، وإجراء المعاينة الفعلية للوحدة أو عند استلام المفتاح والتأكد الكامل من هوية الشخص الذي تتعامل معه.';

const EXACT_RENTER_SECURITY_WARNING_EN =
  'Important Renter Safety Notice: Never transfer any money or booking deposit to agencies or owners before contacting them on WhatsApp to confirm all details, inspecting the unit in person (or at key handover), and verifying the identity of the person you are dealing with.';

export function PropertyDetailPage({
  chalet,
  allChalets = [],
  comparedChalets = [],
  favorites = [],
  ambassadorOwnerIds,
  initialCheckIn = '',
  initialCheckOut = '',
  onBack,
  onSelectChalet,
  onToggleFavorite,
  onNavigate,
  onOpenSupport,
  onOpenHostProfile,
  onRatingUpdated,
}: PropertyDetailPageProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const isResortAmbassador = isResortAmbassadorUnit(chalet, ambassadorOwnerIds);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [imageError, setImageError] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [quickCopied, setQuickCopied] = useState(false);

  const [revealedPhones, setRevealedPhones] = useState<Record<string, string>>({});
  const [revealingContact, setRevealingContact] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('سعر مختلف عن الحقيقة');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportSuccess, setReportSuccess] = useState('');

  const [reviews, setReviews] = useState<ChaletReviewRecord[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewerName, setReviewerName] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');

  // Guided 3-step booking state
  const [bookingStep, setBookingStep] = useState<1 | 2 | 3>(1);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [bookingNotes, setBookingNotes] = useState('');
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [stepValidationError, setStepValidationError] = useState('');
  const [loadingServerQuote, setLoadingServerQuote] = useState(false);
  const [serverQuote, setServerQuote] = useState<ServerBookingQuote | null>(null);
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingSubmitError, setBookingSubmitError] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [isAuthenticatedUser, setIsAuthenticatedUser] = useState(false);
  const [isHold24hMode, setIsHold24hMode] = useState(false);
  const [groupPollCopied, setGroupPollCopied] = useState(false);

  // Verified interaction status + Trip Cost Estimator + Live Video Tour states
  const [interactionStatus, setInteractionStatus] = useState<{
    isVerifiedInteraction: boolean;
    interactionSource: string;
  }>({ isVerifiedInteraction: false, interactionSource: '' });
  const [departureCity, setDepartureCity] = useState<DepartureHubCity>('القاهرة');
  const [transportMode, setTransportMode] = useState<TripTransportMode>('car');
  const [includeBeachPasses, setIncludeBeachPasses] = useState(!chalet.includesPasses);
  const [estimatorNightsOverride, setEstimatorNightsOverride] = useState<number | null>(null);
  const [estimatorGuestsOverride, setEstimatorGuestsOverride] = useState<number | null>(null);

  const [isVideoTourOpen, setIsVideoTourOpen] = useState(false);
  const [videoTourName, setVideoTourName] = useState('');
  const [videoTourPhone, setVideoTourPhone] = useState('');
  const [videoTourDate, setVideoTourDate] = useState(() => formatIsoDate(new Date()));
  const [videoTourSlot, setVideoTourSlot] = useState('٥:٠٠ م - ٨:٠٠ م');
  const [submittingVideoTour, setSubmittingVideoTour] = useState(false);
  const [videoTourError, setVideoTourError] = useState('');
  const [videoTourSuccess, setVideoTourSuccess] = useState('');

  useEffect(() => {
    setActiveImageIndex(0);
    setImageError(false);
    setReviewError('');
    setReviewSuccess('');
    setReportError('');
    setReportSuccess('');
    setContactError(null);
    setBookingStep(1);
    setPolicyAccepted(false);
    setStepValidationError('');
    setBookingSubmitError('');
    setServerQuote(null);
    setConfirmedBooking(null);
    setIsHold24hMode(false);
    setGroupPollCopied(false);
    setIsVideoTourOpen(false);
    setVideoTourError('');
    setVideoTourSuccess('');
    setIncludeBeachPasses(!chalet.includesPasses);
    setEstimatorNightsOverride(null);
    setEstimatorGuestsOverride(null);

    let active = true;
    void getMyChaletInteractionStatusRpc(chalet.id).then((status) => {
      if (active) setInteractionStatus(status);
    });

    if (chalet.isDemo) {
      setReviews(getLocalReviewsForChalet(chalet.id));
      setLoadingReviews(false);
      return () => {
        active = false;
      };
    }

    void recordChaletViewRpc(chalet.id);

    setLoadingReviews(true);
    void fetchChaletReviews(chalet.id).then((res) => {
      if (!active) return;
      setReviews(res.data ?? []);
      setLoadingReviews(false);
    });
    return () => {
      active = false;
    };
  }, [chalet.id, chalet.includesPasses, chalet.isDemo]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const user = await getCurrentAuthUser();
      if (!active) return;
      setIsAuthenticatedUser(Boolean(user));
      if (user) {
        const prof = await fetchMyProfile();
        if (!active || !prof.data) return;
        setGuestName((prev) => prev || prof.data?.name || '');
        setGuestPhone((prev) => prev || prof.data?.phone || '');
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const blockedSet = useMemo(() => getBlockedDatesSet(chalet), [chalet]);

  const initialAvailableDate = useMemo(() => {
    if (initialCheckIn && !blockedSet.has(initialCheckIn)) return initialCheckIn;
    const probe = new Date();
    for (let i = 0; i < 45; i += 1) {
      const candidate = formatIsoDate(probe);
      if (!blockedSet.has(candidate)) return candidate;
      probe.setDate(probe.getDate() + 1);
    }
    return todayIso;
  }, [blockedSet, initialCheckIn, todayIso]);

  const [checkIn, setCheckIn] = useState(initialAvailableDate);
  const [checkOut, setCheckOut] = useState(() => {
    if (
      initialCheckIn &&
      initialCheckOut &&
      calculateNightsBetween(initialCheckIn, initialCheckOut) > 0
    ) {
      return initialCheckOut;
    }
    return addDaysIso(initialAvailableDate, isMonthlyOnlyProperty(chalet) ? 30 : 3);
  });
  const [guests, setGuests] = useState(Math.min(2, chalet.maxGuests || 2));
  const [showNightlyDetails, setShowNightlyDetails] = useState(false);
  const bookingSidebarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCheckIn(initialAvailableDate);
    if (
      initialCheckIn &&
      initialCheckOut &&
      calculateNightsBetween(initialCheckIn, initialCheckOut) > 0
    ) {
      setCheckOut(initialCheckOut);
    } else {
      setCheckOut(addDaysIso(initialAvailableDate, isMonthlyOnlyProperty(chalet) ? 30 : 3));
    }
    setGuests(Math.min(2, chalet.maxGuests || 2));
    setShowNightlyDetails(false);
  }, [chalet, initialAvailableDate, initialCheckIn, initialCheckOut]);

  const isMonthlyOnly = isMonthlyOnlyProperty(chalet);
  const isBroker = chalet.advertiserRole === 'مكتب / وسيط';

  const nights = Math.max(1, calculateNightsBetween(checkIn, checkOut));
  const conflictingDates = useMemo(
    () => (isMonthlyOnly ? [] : findConflictingDates(checkIn, nights, blockedSet)),
    [blockedSet, checkIn, isMonthlyOnly, nights]
  );
  const hasBlockedConflict = conflictingDates.length > 0;

  const parsedRuleFees = useMemo(
    () => extractChaletFeesFromRules(chalet.rules ?? []),
    [chalet.rules]
  );

  const effectiveChaletForQuote = useMemo(
    () => ({
      ...chalet,
      cleaningFee: chalet.cleaningFee ?? parsedRuleFees.cleaningFee,
      securityDeposit: chalet.securityDeposit ?? parsedRuleFees.securityDeposit,
    }),
    [chalet, parsedRuleFees.cleaningFee, parsedRuleFees.securityDeposit]
  );

  const quote = useMemo(
    () => calculateInformationalQuote(effectiveChaletForQuote, nights, checkIn),
    [effectiveChaletForQuote, nights, checkIn]
  );

  const splitCost = useMemo(
    () =>
      calculateSplitCostPerPerson({
        totalWithFees: quote.estimatedTotalWithFees,
        subtotal: quote.subtotal,
        nights: quote.nights,
        groupSize: isMonthlyOnly ? 1 : guests,
      }),
    [guests, isMonthlyOnly, quote.estimatedTotalWithFees, quote.nights, quote.subtotal]
  );

  const guestPolicyLabel = useMemo(
    () => localizeGuestPolicy(resolveChaletGuestPolicy(chalet), lang),
    [chalet, lang]
  );

  const ratingSummary = useMemo(() => {
    if (chalet.isDemo) {
      const baseline = getDemoBaselineRating(chalet);
      return computeCombinedRatingSummary({
        baseAvg: baseline.baseAvg,
        baseCount: baseline.baseCount,
        reviews,
        treatReviewsAsFullSource: false,
      });
    }
    return computeCombinedRatingSummary({
      baseAvg: chalet.ratingAvg ?? 0,
      baseCount: chalet.ratingCount ?? 0,
      reviews,
      treatReviewsAsFullSource: reviews.length > 0,
    });
  }, [chalet, reviews]);

  const effectiveRatingCount = ratingSummary.ratingCount;
  const effectiveRatingAvg = ratingSummary.ratingAvg;
  const starDistribution = useMemo(() => computeStarDistribution(reviews), [reviews]);

  const similarChalets = useMemo(() => {
    if (!allChalets.length) return [];
    const targetMonthly = isMonthlyOnlyProperty(chalet);
    return allChalets
      .filter((item) => item.id !== chalet.id && item.availabilityStatus === 'active')
      .map((item) => {
        let score = 0;
        if (item.city === chalet.city) score += 5;
        if (item.governorate === chalet.governorate) score += 3;
        if (isMonthlyOnlyProperty(item) === targetMonthly) score += 4;
        if (item.propertyType === chalet.propertyType) score += 2;
        if (item.ownerVerified) score += 1;
        const priceDiff = Math.abs(item.pricePerNight - chalet.pricePerNight);
        return { item, score, priceDiff };
      })
      .sort((a, b) => b.score - a.score || a.priceDiff - b.priceDiff)
      .slice(0, 3)
      .map((entry) => entry.item);
  }, [allChalets, chalet]);

  const groupPollMessage = useMemo(
    () =>
      buildWhatsAppGroupPollMessage({
        primaryChalet: effectiveChaletForQuote,
        candidateChalets: comparedChalets.length > 0 ? comparedChalets : similarChalets,
        checkIn,
        checkOut,
        nights: quote.nights,
        groupSize: isMonthlyOnly ? 1 : guests,
        splitCost,
      }),
    [
      checkIn,
      checkOut,
      comparedChalets,
      effectiveChaletForQuote,
      guests,
      isMonthlyOnly,
      quote.nights,
      similarChalets,
      splitCost,
    ]
  );

  const effectiveEstimatorNights = Math.max(1, estimatorNightsOverride ?? quote.nights);
  const effectiveEstimatorGuests = Math.max(
    1,
    Math.min(chalet.maxGuests || 20, estimatorGuestsOverride ?? guests)
  );
  const estimatorQuote = useMemo(
    () =>
      effectiveEstimatorNights === quote.nights
        ? quote
        : calculateInformationalQuote(effectiveChaletForQuote, effectiveEstimatorNights, checkIn),
    [checkIn, effectiveChaletForQuote, effectiveEstimatorNights, quote]
  );

  const tripCostEstimate = useMemo(
    () =>
      estimateTripTotalCost({
        chalet: effectiveChaletForQuote,
        accommodationSubtotal: estimatorQuote.subtotal,
        nights: estimatorQuote.nights,
        guests: effectiveEstimatorGuests,
        departureCity,
        transportMode,
        includeBeachPasses,
      }),
    [
      departureCity,
      effectiveChaletForQuote,
      effectiveEstimatorGuests,
      estimatorQuote.nights,
      estimatorQuote.subtotal,
      includeBeachPasses,
      transportMode,
    ]
  );

  const locationDisplay = [
    localizeGovernorate(chalet.governorate, lang),
    localizeCity(chalet.city, lang),
    chalet.areaOrVillage,
  ]
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
    .join(' • ');

  const selectImage = (index: number) => {
    const total = chalet.images.length;
    if (total === 0) return;
    setImageError(false);
    setActiveImageIndex((index + total) % total);
  };

  const handleDateRangeSelect = (nextIn: string, nextOut: string) => {
    setCheckIn(nextIn);
    setStepValidationError('');
    setServerQuote(null);
    if (nextOut && calculateNightsBetween(nextIn, nextOut) > 0) {
      setCheckOut(nextOut);
    } else {
      setCheckOut(addDaysIso(nextIn, isMonthlyOnly ? 30 : 3));
    }
  };

  const validateStepOne = (): string | null => {
    if (!checkIn || checkIn < todayIso) {
      return isEn
        ? 'Please choose a valid check-in date from today onwards.'
        : 'يرجى اختيار تاريخ وصول صالح من اليوم فصاعداً.';
    }
    if (!isMonthlyOnly && (!checkOut || calculateNightsBetween(checkIn, checkOut) <= 0)) {
      return isEn
        ? 'Please choose a check-out date at least 1 night after check-in.'
        : 'يرجى اختيار تاريخ مغادرة بعد تاريخ الوصول بليلة واحدة على الأقل.';
    }
    if (hasBlockedConflict) {
      return isEn
        ? 'Selected dates conflict with booked or blocked dates. Please choose different dates.'
        : 'التواريخ المختارة تتعارض مع مواعيد محجوزة أو مغلقة، يرجى اختيار تواريخ أخرى.';
    }
    if (!isMonthlyOnly && (guests < 1 || guests > (chalet.maxGuests || 1))) {
      return isEn
        ? `Guest count must be between 1 and ${formatNum(chalet.maxGuests || 1, lang)}.`
        : `عدد الضيوف يجب أن يكون بين ١ و ${formatNum(chalet.maxGuests || 1, lang)} أفراد.`;
    }
    if (guestName.trim().length < 2) {
      return isEn
        ? 'Please enter your full name (at least 2 characters) to continue.'
        : 'يرجى كتابة الاسم الكامل (حرفين على الأقل) للمتابعة.';
    }
    if (!isValidEgyptianMobile(guestPhone)) {
      return isEn
        ? 'Please enter a valid Egyptian mobile number (11 digits starting with 010, 011, 012, or 015).'
        : 'يرجى إدخال رقم موبايل مصري صحيح (١١ رقماً يبدأ بـ 010 أو 011 أو 012 أو 015).';
    }
    return null;
  };

  const handleProceedToReview = async () => {
    const validationErr = validateStepOne();
    if (validationErr) {
      setStepValidationError(validationErr);
      return;
    }
    setStepValidationError('');
    setBookingSubmitError('');

    if (!chalet.isDemo) {
      setLoadingServerQuote(true);
      try {
        const res = await fetchServerBookingQuote({
          chaletId: chalet.id,
          checkIn,
          checkOut: isMonthlyOnly ? addDaysIso(checkIn, 30) : checkOut,
          rentalDuration: isMonthlyOnly ? 'monthly' : nights >= 7 && nights % 7 === 0 ? 'weekly' : 'daily',
        });
        if (res.error) {
          setStepValidationError(res.error);
          return;
        }
        setServerQuote(res.data);
      } finally {
        setLoadingServerQuote(false);
      }
    }
    setBookingStep(2);
  };

  const handleConfirmBookingRequest = async () => {
    setBookingSubmitError('');
    if (!policyAccepted) {
      setBookingSubmitError(
        isEn
          ? 'Please accept the cancellation policy and check-in/check-out times first.'
          : 'يرجى الموافقة على شروط الإلغاء ومواعيد الدخول والخروج أولاً.'
      );
      return;
    }
    if (chalet.isDemo) {
      setBookingSubmitError(
        isEn
          ? 'This is a demo preview listing — please select a live published unit to submit an actual booking.'
          : 'هذه وحدة تجريبية للمعاينة فقط — لإتمام حجز فعلي اختر وحدة منشورة.'
      );
      return;
    }

    setSubmittingBooking(true);
    try {
      const duration = isMonthlyOnly
        ? 'monthly'
        : nights >= 7 && nights % 7 === 0
        ? 'weekly'
        : 'daily';
      const effectiveNotes = isHold24hMode
        ? [bookingNotes.trim(), isEn ? '[24h Protected Hold]' : '[حجز مبدئي محمي ٢٤ ساعة]']
            .filter(Boolean)
            .join(' — ')
        : bookingNotes;
      const res = await createBookingViaRpc({
        chaletId: chalet.id,
        checkIn,
        nights: isMonthlyOnly ? 30 : nights,
        duration,
        guests: isMonthlyOnly ? 1 : guests,
        guestName,
        guestPhone,
        notes: effectiveNotes,
        policyAccepted: true,
        channel: 'form',
      });
      if (res.error || !res.data) {
        setBookingSubmitError(
          res.error ?? (isEn ? 'Could not submit booking request right now.' : 'تعذر إرسال طلب الحجز الآن.')
        );
        return;
      }
      registerPendingBookingExpiration(
        res.data,
        isHold24hMode ? PROTECTED_HOLD_WINDOW_MS : undefined
      );
      if (isHold24hMode) {
        void submitAiLeadInquiryRpc({
          chaletId: chalet.id,
          visitorName: guestName,
          visitorPhone: guestPhone,
          checkIn,
          checkOut,
          nights,
          guests,
          estimatedTotal: quote.estimatedTotalWithFees,
          summaryText: effectiveNotes,
          source: 'hold_24h',
        });
        void dispatchWebhookAlert({
          eventType: 'inquiry',
          title: 'طلب حجز مبدئي محمي ٢٤ ساعة',
          message: `${guestName} طلب حجز مبدئي لوحدة ${chalet.title} من ${checkIn} إلى ${checkOut}`,
        });
      }
      setConfirmedBooking(res.data);
      markLocalChaletInteraction(chalet.id, 'booking');
      setInteractionStatus({ isVerifiedInteraction: true, interactionSource: 'booking' });
      setBookingStep(3);
    } finally {
      setSubmittingBooking(false);
    }
  };

  const whatsappMessage = useMemo(
    () =>
      buildSmartWhatsAppInquiryMessage(chalet, {
        checkIn,
        checkOut,
        guests,
        quote,
      }),
    [chalet, checkIn, checkOut, guests, quote]
  );

  const effectivePhone = chalet.isDemo
    ? (chalet.ownerPhone ?? '').trim()
    : (revealedPhones[chalet.id] ?? '').trim();
  const hasRevealedPhone = effectivePhone.replace(/\D/g, '').length >= 8;
  const whatsappHref = hasRevealedPhone ? buildWhatsAppPhoneUrl(effectivePhone, whatsappMessage) : '';

  const ensureContactPhone = async (): Promise<string | null> => {
    if (effectivePhone) {
      markLocalChaletInteraction(chalet.id, 'contact_reveal');
      setInteractionStatus((prev) =>
        prev.isVerifiedInteraction
          ? prev
          : { isVerifiedInteraction: true, interactionSource: 'contact_reveal' }
      );
      return effectivePhone;
    }
    setRevealingContact(true);
    setContactError(null);
    try {
      const res = await revealListingContact(chalet.id);
      if (res.error || !res.data) {
        setContactError(
          res.error ??
            (isEn
              ? 'Advertiser phone number is currently unavailable for this listing.'
              : 'رقم التواصل غير متاح حالياً لهذا الإعلان.')
        );
        return null;
      }
      setRevealedPhones((prev) => ({ ...prev, [chalet.id]: res.data }));
      void trackChaletConversionRpc(chalet.id, 'reveal');
      markLocalChaletInteraction(chalet.id, 'contact_reveal');
      setInteractionStatus((prev) =>
        prev.isVerifiedInteraction
          ? prev
          : { isVerifiedInteraction: true, interactionSource: 'contact_reveal' }
      );
      return res.data;
    } finally {
      setRevealingContact(false);
    }
  };

  const handleOpenWhatsApp = async () => {
    if (hasBlockedConflict) return;
    const phone = await ensureContactPhone();
    if (!phone) return;
    void trackChaletConversionRpc(chalet.id, 'whatsapp');
    const url = buildWhatsAppPhoneUrl(phone, whatsappMessage);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleRevealPhoneOnly = async () => {
    await ensureContactPhone();
  };

  const handleSubmitVideoTour = async (e: React.FormEvent) => {
    e.preventDefault();
    setVideoTourError('');
    setVideoTourSuccess('');
    const cleanName = (videoTourName || guestName).trim();
    const cleanPhone = (videoTourPhone || guestPhone).trim();
    if (cleanName.length < 2) {
      setVideoTourError(
        isEn
          ? 'Please enter your full name to confirm the tour slot.'
          : 'يرجى إدخال اسمك الكامل لتأكيد موعد المعاينة.'
      );
      return;
    }
    if (!isValidEgyptianMobile(cleanPhone)) {
      setVideoTourError(
        isEn
          ? 'Please enter a valid Egyptian mobile number (11 digits starting with 010/011/012/015).'
          : 'يرجى إدخال رقم موبايل مصري صحيح (١١ رقماً يبدأ بـ 010/011/012/015).'
      );
      return;
    }
    setSubmittingVideoTour(true);
    try {
      const formattedSlotLabel = `${
        videoTourDate ? formatDateLocale(videoTourDate, lang) : isEn ? 'Today' : 'اليوم'
      } (${videoTourSlot})`;
      const summaryText = `طلب معاينة فيديو مباشرة (٥ دقائق) — التاريخ: ${videoTourDate || todayIso} • الوقت: ${videoTourSlot}`;
      if (!chalet.isDemo) {
        const res = await submitAiLeadInquiryRpc({
          chaletId: chalet.id,
          visitorName: cleanName,
          visitorPhone: cleanPhone,
          checkIn: videoTourDate || checkIn,
          checkOut,
          nights,
          guests,
          estimatedTotal: quote.estimatedTotalWithFees,
          summaryText,
          source: 'video_tour',
        });
        if (res.error) {
          setVideoTourError(res.error);
          return;
        }
        void dispatchWebhookAlert({
          eventType: 'inquiry',
          title: 'طلب معاينة فيديو مباشرة (٥ دقائق)',
          message: `${cleanName} (${cleanPhone}) طلب معاينة فيديو لوحدة ${chalet.title} — ${formattedSlotLabel}`,
        });
      }
      markLocalChaletInteraction(chalet.id, 'video_tour');
      setInteractionStatus((prev) =>
        prev.isVerifiedInteraction
          ? prev
          : { isVerifiedInteraction: true, interactionSource: 'video_tour' }
      );
      setVideoTourSuccess(
        isEn
          ? `Live video tour request (${formattedSlotLabel}) submitted! You can also open WhatsApp to confirm immediately.`
          : `تم تسجيل طلب معاينة الفيديو المباشرة (${formattedSlotLabel}) بنجاح! يمكنك أيضاً فتح واتساب لتأكيد المكالمة مع المعلن فوراً.`
      );
    } finally {
      setSubmittingVideoTour(false);
    }
  };

  const sortedBlockedDates = useMemo(
    () => [...chalet.blockedDates].filter((d) => d >= todayIso).sort(),
    [chalet.blockedDates, todayIso]
  );

  const shareUrl = useMemo(() => getChaletShareUrl(chalet.id), [chalet.id]);

  const handleQuickCopyLink = async () => {
    await copyChaletLink(shareUrl);
    setQuickCopied(true);
    window.setTimeout(() => setQuickCopied(false), 2200);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportError('');
    setReportSuccess('');
    if (chalet.isDemo) {
      setReportError(
        isEn
          ? 'This is a demo preview unit and cannot be reported.'
          : 'هذه وحدة تجريبية للمعاينة فقط ولا يمكن إرسال بلاغ عليها.'
      );
      return;
    }
    setSubmittingReport(true);
    try {
      const res = await submitListingReportRpc(chalet.id, reportReason, reportDetails);
      if (res.error) {
        setReportError(res.error);
        return;
      }
      setReportSuccess(
        isEn
          ? 'Your report was received. Our team will review this listing shortly.'
          : 'تم استلام بلاغك بنجاح وستقوم الإدارة بمراجعة الإعلان قريباً.'
      );
      setReportDetails('');
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    setReviewSuccess('');
    if (reviewerName.trim().length < 2) {
      setReviewError(
        isEn
          ? 'Please enter your name (at least 2 characters) before submitting.'
          : 'يرجى كتابة اسمك (حرفين على الأقل) قبل إرسال التقييم.'
      );
      return;
    }
    setSubmittingReview(true);
    try {
      if (chalet.isDemo) {
        if (hasRecentLocalReviewForChalet(chalet.id)) {
          setReviewError(
            isEn ? 'You have already reviewed this listing.' : 'لقد قمت بتقييم هذه الوحدة مسبقاً.'
          );
          return;
        }
        const { allForChalet } = saveLocalChaletReview({
          chaletId: chalet.id,
          reviewerName,
          rating: reviewRating,
          comment: reviewComment,
          isVerifiedInteraction: interactionStatus.isVerifiedInteraction,
          interactionSource: interactionStatus.interactionSource,
        });
        setReviews(allForChalet);
        const baseline = getDemoBaselineRating(chalet);
        const nextSummary = computeCombinedRatingSummary({
          baseAvg: baseline.baseAvg,
          baseCount: baseline.baseCount,
          reviews: allForChalet,
          treatReviewsAsFullSource: false,
        });
        onRatingUpdated?.(chalet.id, nextSummary.ratingAvg, nextSummary.ratingCount);
        setReviewerName('');
        setReviewComment('');
        setReviewRating(5);
        setReviewSuccess(
          isEn
            ? 'Thank you! Your review has been saved and the average rating updated.'
            : 'شكراً لك! تم حفظ تقييمك وتحديث متوسط التقييم.'
        );
        return;
      }

      const res = await submitChaletReviewRpc(chalet.id, reviewerName, reviewRating, reviewComment);
      if (res.error || !res.data) {
        setReviewError(
          res.error ?? (isEn ? 'Could not submit review right now.' : 'تعذر إضافة التقييم الآن.')
        );
        return;
      }
      const nextReviews = [res.data, ...reviews];
      setReviews(nextReviews);
      const nextSummary = computeCombinedRatingSummary({
        reviews: nextReviews,
        treatReviewsAsFullSource: true,
      });
      onRatingUpdated?.(chalet.id, nextSummary.ratingAvg, nextSummary.ratingCount);
      setReviewerName('');
      setReviewComment('');
      setReviewRating(5);
      setReviewSuccess(
        isEn ? 'Thank you! Your review has been published.' : 'شكراً لك! تم إضافة تقييمك بنجاح.'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-8 sm:px-6 sm:py-10 lg:pb-12">
      {/* Top Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-stone-200/70 bg-white px-4 py-2 text-xs font-semibold text-[#0B3954] shadow-xs transition hover:border-stone-300 hover:bg-[#FAF9F6] sm:text-sm"
        >
          <ArrowRight className={`h-4 w-4 ${isEn ? 'rotate-180' : ''}`} />
          <span>{isEn ? 'Back to Listings' : 'العودة إلى الوحدات'}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {chalet.isFeatured && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#D4A373] px-3 py-1 text-xs font-bold text-[#1F2937] shadow-xs">
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? 'Featured' : 'إعلان مميز'}
            </span>
          )}
          <span className="rounded-full border border-stone-200/70 bg-white px-3.5 py-1 text-xs font-semibold text-[#0B3954] shadow-xs">
            {localizePropertyType(chalet.propertyType, lang)}
          </span>

          <button
            type="button"
            onClick={() => void handleQuickCopyLink()}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-xs transition ${
              quickCopied
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'border-stone-200/70 bg-white text-[#0B3954] hover:bg-[#FAF9F6]'
            }`}
          >
            {quickCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>
              {quickCopied ? (isEn ? 'Copied' : 'تم النسخ') : isEn ? 'Copy Link' : 'نسخ الرابط'}
            </span>
          </button>

          <ShareChaletButton chalet={chalet} variant="detail" />
        </div>
      </div>

      {/* Organized Image Gallery */}
      <div className="overflow-hidden rounded-2xl border border-stone-200/70 bg-white shadow-xs">
        <ChaletGallery
          images={chalet.images}
          title={chalet.title}
          resort={
            chalet.areaOrVillage ||
            localizeCity(chalet.city, lang) ||
            localizeGovernorate(chalet.governorate, lang)
          }
          activeImageIndex={activeImageIndex}
          imageError={imageError}
          onImageError={() => setImageError(true)}
          onSelectImage={selectImage}
          onOpenLightbox={() => setIsLightboxOpen(true)}
        />
      </div>

      {/* Main Details & Sticky WhatsApp Booking Card */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Unit Details Column (7 cols) */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-stone-200/70 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex flex-wrap items-center gap-2">
              {isBroker ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0B3954] px-3 py-1 text-xs font-semibold text-white">
                  <Briefcase className="h-3.5 w-3.5 text-[#D4A373]" />
                  {isEn ? 'Broker / Agency' : 'مكتب / وسيط'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {isEn ? 'Direct Owner' : 'مالك مباشر'}
                </span>
              )}

              {chalet.ownerVerified && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                  <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
                  {isBroker
                    ? isEn
                      ? 'Verified Agency'
                      : 'مكتب موثّق'
                    : isEn
                    ? 'Verified Owner'
                    : 'مالك موثّق'}
                </span>
              )}

              {chalet.verifiedLivePhotos && (
                <span
                  data-testid="verified-live-photos-badge"
                  className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-900"
                >
                  <Camera className="h-3.5 w-3.5 text-sky-600" />
                  {isEn ? 'Verified Live Photos' : 'صور حقيقية موثقة'}
                </span>
              )}

              {isResortAmbassador && (
                <span
                  data-testid="detail-resort-ambassador-badge"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#D4A373] bg-[#FAF6F0] px-3 py-1 text-xs font-bold text-[#0B3954]"
                >
                  <Award className="h-3.5 w-3.5 text-[#D4A373]" />
                  {isEn ? 'Verified Area Ambassador' : 'خبير المنطقة المعتمد'}
                </span>
              )}

              {getListingFreshnessInfo(
                chalet.lastConfirmedAt || chalet.updatedAt,
                chalet.createdAt,
                undefined,
                lang
              ).isRecentlyConfirmed && (
                <span
                  data-testid="detail-recently-confirmed-badge"
                  className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                  {isEn ? 'Availability Recently Confirmed' : 'تم تحديث التوافر حديثاً'}
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-200/70 bg-[#FAF9F6] px-3 py-1 text-xs font-semibold text-[#0B3954]">
                <Users className="h-3.5 w-3.5 text-[#D4A373]" />
                {guestPolicyLabel}
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-200/70 bg-[#FAF9F6] px-3 py-1 text-xs font-semibold text-[#1F2937]">
                <MapPin className="h-3.5 w-3.5 text-[#D4A373]" />
                {locationDisplay}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-xl font-bold leading-snug text-[#1F2937] sm:text-2xl">
                {chalet.title}
              </h1>
              <a
                href="#reviews-rating-section"
                className="inline-flex items-center gap-2 rounded-xl border border-stone-200/70 bg-[#FAF6F0] px-3 py-1.5 transition hover:border-[#D4A373]"
              >
                <StarRatingDisplay
                  ratingAvg={effectiveRatingAvg}
                  ratingCount={effectiveRatingCount}
                  size="sm"
                />
              </a>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4 text-center">
              <div>
                <BedDouble className="mx-auto h-5 w-5 text-[#0B3954]" />
                <div className="mt-1.5 text-xs font-bold text-[#1F2937] sm:text-sm">
                  {formatNum(chalet.bedrooms, lang)} {isEn ? 'Bedrooms' : 'غرف نوم'}
                </div>
              </div>
              <div className="border-x border-stone-200/80">
                <Bath className="mx-auto h-5 w-5 text-[#0B3954]" />
                <div className="mt-1.5 text-xs font-bold text-[#1F2937] sm:text-sm">
                  {formatNum(chalet.bathrooms, lang)} {isEn ? 'Bathrooms' : 'حمام'}
                </div>
              </div>
              <div>
                <Users className="mx-auto h-5 w-5 text-[#0B3954]" />
                <div className="mt-1.5 text-xs font-bold text-[#1F2937] sm:text-sm">
                  {isEn ? `Up to ${formatNum(chalet.maxGuests, lang)} Guests` : `حتى ${formatNum(chalet.maxGuests, lang)} أفراد`}
                </div>
              </div>
            </div>

            <div className="mt-6">
              <h2 className="text-base font-bold text-[#0B3954]">
                {isEn ? 'Property Overview' : 'تفاصيل الوحدة'}
              </h2>
              <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-[#6B7280]">
                {chalet.description ||
                  (isEn
                    ? 'Distinctive property available for direct rental on AgzStay.'
                    : 'وحدة مميزة متاحة للإيجار المباشر عبر منصة AgzStay.')}
              </p>
            </div>

            {chalet.amenities.length > 0 && (
              <div className="mt-6 border-t border-stone-100 pt-6">
                <h2 className="text-base font-bold text-[#0B3954]">
                  {isEn ? 'Amenities & Features' : 'المرافق والمميزات'}
                </h2>
                {INFRASTRUCTURE_AMENITIES.some((item) => chalet.amenities.includes(item.id)) && (
                  <div className="mt-3 flex flex-wrap gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-900">
                      <Zap className="h-3.5 w-3.5 text-emerald-600" />
                      {isEn ? 'Infrastructure Reliability:' : 'اعتمادية البنية التحتية:'}
                    </span>
                    {INFRASTRUCTURE_AMENITIES.filter((item) =>
                      chalet.amenities.includes(item.id)
                    ).map((item) => (
                      <span
                        key={item.id}
                        className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 shadow-2xs"
                      >
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        {localizeAmenity(item.id, lang)}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {chalet.amenities.map((amenity) => (
                    <span
                      key={amenity}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3.5 py-2 text-xs font-semibold text-[#1F2937]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#D4A373]" />
                      {localizeAmenity(amenity, lang)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {parsedRuleFees.displayRules.length > 0 && (
              <div className="mt-6 border-t border-stone-100 pt-6">
                <h2 className="text-base font-bold text-[#0B3954]">
                  {isEn ? 'House Rules & Host Notes' : 'شروط وملاحظات المعلن'}
                </h2>
                <ul className="mt-3 space-y-2 text-sm text-[#6B7280]">
                  {parsedRuleFees.displayRules.map((rule, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4A373]" />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Live Monthly Availability Calendar */}
            {!isMonthlyOnly && (
              <div className="mt-6 border-t border-stone-100 pt-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-bold text-[#0B3954]">
                      <Calendar className="h-4 w-4 text-[#D4A373]" />
                      <span>{isEn ? 'Live Availability Calendar' : 'تقويم التوافر الفوري للوحدة'}</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-[#6B7280]">
                      {isEn
                        ? 'Select your check-in and check-out dates on the calendar to compute nights & estimated cost instantly.'
                        : 'اختر تاريخ الوصول والمغادرة مباشرة من التقويم لحساب عدد الليالي والتكلفة التقديرية فوراً.'}
                    </p>
                  </div>
                  {sortedBlockedDates.length > 0 && (
                    <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700">
                      {formatNum(sortedBlockedDates.length, lang)}{' '}
                      {isEn ? 'blocked days' : 'أيام محجوزة'}
                    </span>
                  )}
                </div>

                <InlineAvailabilityCalendar
                  mode="renter-range"
                  blockedDates={blockedSet}
                  checkInDate={checkIn}
                  checkOutDate={checkOut}
                  minDateIso={todayIso}
                  onSelectRange={handleDateRangeSelect}
                />

                {/* Instant Auto-Calculated Total Summary Directly Below Calendar */}
                <div
                  data-testid="calendar-auto-total-banner"
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4A373]/70 bg-[#FAF6F0] p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#0B3954]">
                      <span>
                        {isEn ? '' : 'من '}
                        {formatDateLocale(checkIn, lang)} {isEn ? '→' : '←'}{' '}
                        {formatDateLocale(checkOut, lang)}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0B3954] shadow-2xs">
                        {formatNum(quote.nights, lang)}{' '}
                        {isEn
                          ? quote.nights === 1
                            ? 'night'
                            : 'nights'
                          : quote.nights === 1
                          ? 'ليلة'
                          : 'ليالٍ'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#6B7280]">
                      {hasBlockedConflict
                        ? isEn
                          ? 'Selected range overlaps blocked dates — please choose available dates.'
                          : 'الفترة المحددة تتقاطع مع أيام محجوزة — يرجى اختيار تواريخ متاحة.'
                        : quote.hasDynamicPricing
                        ? isEn
                          ? `Includes ${formatNum(quote.regularNightsCount, lang)} regular${
                              quote.weekendNightsCount > 0
                                ? ` + ${formatNum(quote.weekendNightsCount, lang)} weekend`
                                : ''
                            }${
                              quote.seasonalNightsCount > 0
                                ? ` + ${formatNum(quote.seasonalNightsCount, lang)} seasonal`
                                : ''
                            }${
                              quote.cleaningFee > 0
                                ? ` + cleaning ${formatCurrency(quote.cleaningFee, lang)}`
                                : ''
                            }`
                          : `يشمل ${formatNum(quote.regularNightsCount, lang)} عادية${
                              quote.weekendNightsCount > 0
                                ? ` + ${formatNum(quote.weekendNightsCount, lang)} ويك إند`
                                : ''
                            }${
                              quote.seasonalNightsCount > 0
                                ? ` + ${formatNum(quote.seasonalNightsCount, lang)} موسم`
                                : ''
                            }${
                              quote.cleaningFee > 0
                                ? ` + نظافة ${formatCurrency(quote.cleaningFee, lang)}`
                                : ''
                            }`
                        : `${formatCurrency(quote.unitPrice, lang)} × ${formatNum(
                            quote.nights,
                            lang
                          )} ${
                            isEn
                              ? quote.nights === 1
                                ? 'night'
                                : 'nights'
                              : quote.nights === 1
                              ? 'ليلة'
                              : 'ليالٍ'
                          }${
                            quote.cleaningFee > 0
                              ? isEn
                                ? ` + cleaning ${formatCurrency(quote.cleaningFee, lang)}`
                                : ` + نظافة ${formatCurrency(quote.cleaningFee, lang)}`
                              : ''
                          }`}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-end">
                      <span className="block text-[10px] font-semibold text-[#6B7280]">
                        {isEn ? 'Auto-Calculated Total' : 'التكلفة الإجمالية التلقائية'}
                      </span>
                      <strong className="text-base font-extrabold text-[#0B3954]">
                        {formatCurrency(quote.estimatedTotalWithFees, lang)}
                      </strong>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        bookingSidebarRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        })
                      }
                      className="min-h-[40px] rounded-xl bg-[#0B3954] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#082A3E]"
                    >
                      {isEn ? 'Price & Booking' : 'تفاصيل السعر والحجز'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Interactive Trip Cost Estimator */}
          <section
            data-testid="trip-cost-estimator"
            aria-label={isEn ? 'All-in Trip Cost Estimator' : 'حاسبة تكلفة الرحلة الشاملة'}
            className="rounded-2xl border border-[#D4A373]/70 bg-white p-6 shadow-xs sm:p-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B3954] text-white">
                  <Calculator className="h-5 w-5 text-[#D4A373]" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#0B3954]">
                    {isEn ? 'All-in Trip Cost Estimator' : 'حاسبة تكلفة الرحلة الشاملة'}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    {isEn
                      ? 'Estimate your complete trip budget (stay + cleaning + round-trip travel + beach access).'
                      : 'احسب ميزانية رحلتك الكاملة (الإقامة + النظافة + الانتقال ذهاباً وإياباً + رسوم الشاطئ).'}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-[#FAF6F0] px-3 py-1 text-[11px] font-bold text-[#0B3954]">
                {isEn ? 'Est. distance:' : 'المسافة التقديرية:'}{' '}
                {formatNum(tripCostEstimate.distanceKmOneWay, lang)} {isEn ? 'km' : 'كم'}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label
                  htmlFor="estimator-nights-input"
                  className="mb-1.5 block text-[11px] font-bold text-[#6B7280]"
                >
                  {isEn ? 'Nights' : 'عدد الليالي'}
                </label>
                <input
                  id="estimator-nights-input"
                  type="number"
                  min={1}
                  max={60}
                  value={effectiveEstimatorNights}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                    setEstimatorNightsOverride(v);
                  }}
                  className="h-[46px] w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs font-bold text-[#0B3954] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="estimator-guests-input"
                  className="mb-1.5 block text-[11px] font-bold text-[#6B7280]"
                >
                  {isEn ? 'Guests' : 'عدد الأفراد'}
                </label>
                <input
                  id="estimator-guests-input"
                  type="number"
                  min={1}
                  max={Math.max(1, chalet.maxGuests || 20)}
                  value={effectiveEstimatorGuests}
                  onChange={(e) => {
                    const v = Math.max(
                      1,
                      Math.min(chalet.maxGuests || 20, Number(e.target.value) || 1)
                    );
                    setEstimatorGuestsOverride(v);
                  }}
                  className="h-[46px] w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs font-bold text-[#0B3954] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-bold text-[#6B7280]">
                  {isEn ? 'Departure City' : 'مدينة الانطلاق'}
                </span>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200/80 bg-[#FAF9F6] p-1">
                  {(['القاهرة', 'الإسكندرية'] as const).map((cityOpt) => (
                    <button
                      key={cityOpt}
                      type="button"
                      onClick={() => setDepartureCity(cityOpt)}
                      className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                        departureCity === cityOpt
                          ? 'bg-[#0B3954] text-white shadow-2xs'
                          : 'text-[#6B7280] hover:text-[#0B3954]'
                      }`}
                    >
                      {cityOpt === 'القاهرة'
                        ? isEn
                          ? 'Cairo'
                          : 'القاهرة'
                        : isEn
                        ? 'Alexandria'
                        : 'الإسكندرية'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-bold text-[#6B7280]">
                  {isEn ? 'Travel Mode' : 'وسيلة السفر'}
                </span>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200/80 bg-[#FAF9F6] p-1">
                  <button
                    type="button"
                    onClick={() => setTransportMode('car')}
                    className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg text-xs font-bold transition ${
                      transportMode === 'car'
                        ? 'bg-[#0B3954] text-white shadow-2xs'
                        : 'text-[#6B7280] hover:text-[#0B3954]'
                    }`}
                  >
                    <Car className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Car' : 'سيارة'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransportMode('bus')}
                    className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg text-xs font-bold transition ${
                      transportMode === 'bus'
                        ? 'bg-[#0B3954] text-white shadow-2xs'
                        : 'text-[#6B7280] hover:text-[#0B3954]'
                    }`}
                  >
                    <Bus className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Bus' : 'أتوبيس'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-end sm:col-span-2 lg:col-span-1">
                <label className="flex h-[46px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs font-bold text-[#0B3954]">
                  <span>
                    {chalet.includesPasses
                      ? isEn
                        ? 'Beach Passes Included'
                        : 'تذاكر الشاطئ مشمولة'
                      : isEn
                      ? 'Include Beach Passes'
                      : 'إضافة تقدير دخول الشاطئ'}
                  </span>
                  <input
                    type="checkbox"
                    disabled={Boolean(chalet.includesPasses)}
                    checked={chalet.includesPasses ? false : includeBeachPasses}
                    onChange={(e) => setIncludeBeachPasses(e.target.checked)}
                    className="h-4 w-4 accent-[#0B3954]"
                  />
                </label>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4 text-xs sm:grid-cols-4">
              <div>
                <span className="block text-[11px] text-[#6B7280]">
                  {isEn ? 'Stay' : 'الإقامة'} ({formatNum(tripCostEstimate.nights, lang)}{' '}
                  {isEn ? 'nights' : 'ليالٍ'})
                </span>
                <strong className="mt-0.5 block text-sm font-bold text-[#0B3954]">
                  {formatCurrency(tripCostEstimate.accommodationSubtotal, lang)}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] text-[#6B7280]">
                  {isEn ? 'Cleaning & Prep' : 'النظافة وتجهيز الوحدة'}
                </span>
                <strong className="mt-0.5 block text-sm font-bold text-[#1F2937]">
                  {tripCostEstimate.cleaningFee > 0
                    ? formatCurrency(tripCostEstimate.cleaningFee, lang)
                    : formatCurrency(0, lang)}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] text-[#6B7280]">
                  {transportMode === 'car'
                    ? isEn
                      ? 'Fuel & Round-Trip Tolls'
                      : 'وقود وبوابات ذهاب وعودة'
                    : isEn
                    ? `Bus Tickets (${formatNum(effectiveEstimatorGuests, lang)} guests)`
                    : `تذاكر باص (${formatNum(effectiveEstimatorGuests, lang)} أفراد)`}
                </span>
                <strong className="mt-0.5 block text-sm font-bold text-[#1F2937]">
                  {formatCurrency(tripCostEstimate.estimatedTransportFee, lang)}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] text-[#6B7280]">
                  {isEn ? 'Est. Beach Fees' : 'تقدير رسوم الشاطئ'}
                </span>
                <strong className="mt-0.5 block text-sm font-bold text-[#1F2937]">
                  {chalet.includesPasses
                    ? isEn
                      ? 'Included Free'
                      : 'شامل مجاناً'
                    : formatCurrency(tripCostEstimate.beachPassesFee, lang)}
                </strong>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0B3954] px-4 py-3 text-white">
              <div>
                <span className="block text-[11px] text-stone-200">
                  {isEn
                    ? `Estimated Total Trip Budget (${formatNum(effectiveEstimatorGuests, lang)} guests)`
                    : `التكلفة الشاملة التقديرية للرحلة (${formatNum(effectiveEstimatorGuests, lang)} أفراد)`}
                </span>
                <strong className="text-lg font-extrabold text-[#FAF9F6]">
                  {formatCurrency(tripCostEstimate.totalEstimatedCost, lang)}
                </strong>
              </div>
              <div className="rounded-xl bg-white/10 px-3 py-1.5 text-end">
                <span className="block text-[10px] text-stone-200">
                  {isEn ? 'Estimated Per Person' : 'نصيب الفرد التقديري'}
                </span>
                <strong className="text-sm font-extrabold text-[#D4A373]">
                  {formatCurrency(tripCostEstimate.perPersonCost, lang)} /{' '}
                  {isEn ? 'guest' : 'فرد'}
                </strong>
              </div>
            </div>
            <p className="mt-2.5 text-[11px] font-medium text-[#6B7280]">
              {isEn
                ? 'Note: Travel, beach fees, and total trip costs above are planning estimates only and not guaranteed final quotes.'
                : 'ملاحظة: جميع أرقام الانتقالات ورسوم الشاطئ والتكلفة الإجمالية الواردة أعلاه هي أسعار تقديرية استرشادية للتخطيط فقط وليست سعراً نهائياً مضموناً.'}
            </p>
          </section>

          {/* Advertiser / Office Quick Card */}
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0B3954] text-white">
                {isBroker ? (
                  <Briefcase className="h-5 w-5 text-[#D4A373]" />
                ) : (
                  <ShieldCheck className="h-5 w-5 text-[#D4A373]" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[#0B3954]">{chalet.ownerName}</span>
                  {chalet.ownerVerified && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
                      {isBroker
                        ? isEn
                          ? 'Verified Agency'
                          : 'مكتب موثّق'
                        : isEn
                        ? 'Verified Owner'
                        : 'مالك موثّق'}
                    </span>
                  )}
                  {isResortAmbassador && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#D4A373] bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B3954]">
                      <Award className="h-3.5 w-3.5 text-[#D4A373]" />
                      {isEn ? 'Verified Area Ambassador' : 'خبير المنطقة المعتمد'}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  {isBroker
                    ? isEn
                      ? 'Broker / Agency'
                      : 'مكتب / وسيط عقاري'
                    : isEn
                    ? 'Direct Owner'
                    : 'مالك مباشر'}{' '}
                  •{' '}
                  {isEn
                    ? 'Browse all listings & reviews from this advertiser'
                    : 'تصفح كل وحدات وتقييمات المعلن'}
                </p>
              </div>
            </div>

            {onOpenHostProfile && (
              <button
                type="button"
                onClick={() => onOpenHostProfile(chalet)}
                className="min-h-[42px] rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-4 py-2 text-xs font-bold text-[#0B3954] transition hover:border-[#D4A373] hover:bg-white"
              >
                {isEn ? 'View Advertiser Profile & Units' : 'عرض ملف ووحدات المعلن'}
              </button>
            )}
          </section>

          <ChaletShareActions chalet={chalet} />

          {/* Guest Reviews & Ratings Section */}
          <section
            id="reviews-rating-section"
            aria-label={isEn ? 'Guest reviews & ratings' : 'تقييمات وآراء المستأجرين'}
            className="rounded-2xl border border-stone-200/70 bg-white p-6 shadow-xs sm:p-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-5">
              <div>
                <h2 className="text-base font-bold text-[#0B3954]">
                  {isEn ? 'Guest Reviews & Ratings' : 'تقييمات وآراء الزوار'}
                </h2>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  {isEn
                    ? 'Verified tenant experiences and star ratings for this property'
                    : 'تجارب المستأجرين وتقييمات النجوم للوحدة ومستوى الخدمة'}
                </p>
              </div>
              <div className="rounded-2xl border border-[#D4A373]/60 bg-[#FAF6F0] px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  {effectiveRatingCount > 0 ? (
                    <span className="text-2xl font-extrabold text-[#0B3954]">
                      {effectiveRatingAvg.toFixed(1)}
                    </span>
                  ) : null}
                  <div>
                    <StarRatingDisplay
                      ratingAvg={effectiveRatingAvg}
                      ratingCount={effectiveRatingCount}
                      size="md"
                    />
                    {effectiveRatingCount > 0 && (
                      <span className="mt-0.5 block text-[11px] font-bold text-[#9A7B4F]">
                        {isEn
                          ? effectiveRatingAvg >= 4.8
                            ? 'Exceptional'
                            : effectiveRatingAvg >= 4.4
                            ? 'Wonderful'
                            : effectiveRatingAvg >= 4.0
                            ? 'Very Good'
                            : effectiveRatingAvg >= 3.5
                            ? 'Good'
                            : 'Fair'
                          : getArabicRatingLabel(effectiveRatingAvg)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {reviews.length > 0 && (
              <div
                data-testid="rating-distribution-breakdown"
                className="mt-4 rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-4"
              >
                <div className="space-y-1.5">
                  {starDistribution.map((row) => (
                    <div key={row.stars} className="flex items-center gap-2.5 text-[11px]">
                      <span className="inline-flex w-10 shrink-0 items-center justify-end gap-0.5 font-bold text-[#0B3954]">
                        <span>{formatNum(row.stars, lang)}</span>
                        <Star className="h-3 w-3 fill-[#D4A373] text-[#D4A373]" />
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-200/80">
                        <div
                          className="h-full rounded-full bg-[#D4A373] transition-all duration-300"
                          style={{ width: `${row.percent}%` }}
                        />
                      </div>
                      <span className="w-10 shrink-0 text-end font-semibold text-[#6B7280]">
                        {formatNum(row.count, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {loadingReviews ? (
              <div className="py-6 text-center text-xs text-[#6B7280]">
                {isEn ? 'Loading reviews...' : 'جاري تحميل التقييمات...'}
              </div>
            ) : reviews.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-5 text-center text-xs text-[#6B7280]">
                {effectiveRatingCount > 0
                  ? isEn
                    ? 'Write the first comment to share your experience with this unit.'
                    : 'أضف أول تعليق مكتوب لتقييم هذه الوحدة ومشاركة تجربتك مع الزوار.'
                  : isEn
                  ? 'No reviews yet for this unit — be the first to share your stay!'
                  : 'لا توجد تقييمات مسجلة لهذه الوحدة بعد — كن أول من يشارك تجربته.'}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {reviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#0B3954]">{rev.reviewerName}</span>
                        {rev.isVerifiedInteraction && (
                          <span
                            data-testid="verified-review-badge"
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800"
                          >
                            <BadgeCheck className="h-3 w-3 text-emerald-600" />
                            <span>{isEn ? 'Verified Review' : 'تقييم موثق'}</span>
                          </span>
                        )}
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#9A7B4F]">
                          {isEn
                            ? rev.rating >= 5
                              ? 'Exceptional'
                              : rev.rating >= 4
                              ? 'Very Good'
                              : rev.rating >= 3
                              ? 'Good'
                              : 'Fair'
                            : getArabicRatingLabel(rev.rating)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1" dir="ltr">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`h-3.5 w-3.5 ${
                              i < rev.rating
                                ? 'fill-[#D4A373] text-[#D4A373]'
                                : 'text-stone-300'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    {rev.comment && (
                      <p className="mt-2 text-xs leading-relaxed text-[#4B5563]">{rev.comment}</p>
                    )}
                    <span className="mt-2 block text-[10px] text-[#6B7280]">
                      {formatDateLocale(rev.createdAt.slice(0, 10), lang)}
                    </span>
                  </article>
                ))}
              </div>
            )}

            {/* Add Review Form */}
            <form onSubmit={handleSubmitReview} className="mt-5 border-t border-stone-100 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#0B3954]">
                  {isEn ? 'Add Your Review' : 'أضف تقييمك للوحدة'}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {interactionStatus.isVerifiedInteraction ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                      <BadgeCheck className="h-3 w-3 text-emerald-600" />
                      <span>
                        {isEn
                          ? 'Your review will carry the "Verified Review" badge'
                          : 'سيظهر تقييمك بشارة «تقييم موثق» بعد تواصلك أو حجزك'}
                      </span>
                    </span>
                  ) : (
                    <span className="rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-2.5 py-1 text-[10px] font-semibold text-[#4B5563]">
                      {isEn
                        ? 'To earn the "Verified Review" badge: reveal phone, request a video tour, or book first — you can still post a regular review now'
                        : 'لتوثيق تقييمك بشارة «تقييم موثق»: اكشف رقم المعلن أو اطلب معاينة فيديو أو احجز الوحدة أولاً — يمكنك إضافة تقييم عادي الآن'}
                    </span>
                  )}
                  {chalet.isDemo && (
                    <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[10px] font-semibold text-[#6B7280]">
                      {isEn ? 'Interactive Demo • Saved Locally' : 'معاينة تفاعلية • يُحفظ محلياً'}
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs font-semibold text-[#6B7280]">
                    {isEn ? 'Star Rating:' : 'التقييم بالنجوم:'}
                  </span>
                  <StarRatingPicker
                    value={reviewRating}
                    onChange={setReviewRating}
                    size="md"
                    disabled={submittingReview}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={reviewerName}
                    onChange={(e) => setReviewerName(e.target.value)}
                    placeholder={isEn ? 'Your name (e.g. Mahmoud Hassan)' : 'اسمك (مثال: محمود حسن)'}
                    className="h-10 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={600}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={isEn ? 'Brief comment about your stay (optional)' : 'تعليق مختصر عن تجربتك (اختياري)'}
                    className="h-10 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                  />
                </div>

                {reviewError && (
                  <p className="text-xs font-semibold text-red-700" role="alert">
                    {reviewError}
                  </p>
                )}
                {reviewSuccess && (
                  <p className="text-xs font-semibold text-emerald-700" role="status">
                    {reviewSuccess}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submittingReview}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0B3954] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#082A3E] disabled:opacity-60"
                >
                  {submittingReview && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {submittingReview
                      ? isEn
                        ? 'Publishing...'
                        : 'جاري النشر...'
                      : isEn
                      ? 'Submit Review'
                      : 'نشر التقييم'}
                  </span>
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Sticky Sidebar Booking & Direct Contact Card (5 cols) */}
        <aside ref={bookingSidebarRef} className="lg:col-span-5">
          <div className="rounded-2xl border border-stone-200/70 bg-white p-6 shadow-xs lg:sticky lg:top-24">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4">
              <div>
                <span className="block text-xs font-semibold text-[#6B7280]">
                  {localizePriceUnit(chalet, lang)}
                </span>
                <div className="mt-0.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold text-[#0B3954]">
                    {formatCurrency(quote.unitPrice, lang)}
                  </span>
                  <span className="text-xs font-semibold text-[#6B7280]">
                    / {localizePriceUnit(chalet, lang, true)}
                  </span>
                </div>
                {!isMonthlyOnly && (
                  <div className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[#D4A373]/70 bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-bold text-[#0B3954]">
                    <span>
                      {isEn
                        ? `Total (${formatNum(quote.nights, lang)} ${
                            quote.nights === 1 ? 'night' : 'nights'
                          }):`
                        : `إجمالي ${formatNum(quote.nights, lang)} ${
                            quote.nights === 1 ? 'ليلة' : 'ليالٍ'
                          }:`}
                    </span>
                    <span className="text-xs font-extrabold">
                      {formatCurrency(quote.estimatedTotalWithFees, lang)}
                    </span>
                    {quote.hasDynamicPricing && (
                      <span className="font-medium text-[#6B7280]">
                        ({isEn ? 'avg' : 'متوسط'} {formatCurrency(quote.averageNightlyPrice, lang)}/
                        {isEn ? 'night' : 'ليلة'})
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="text-end">
                <span className="block text-[11px] font-medium text-[#6B7280]">
                  {isEn ? 'Advertiser' : 'المعلن'}
                </span>
                {onOpenHostProfile ? (
                  <button
                    type="button"
                    onClick={() => onOpenHostProfile(chalet)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#0B3954] underline-offset-4 hover:underline"
                  >
                    <span>{chalet.ownerName}</span>
                    {chalet.ownerVerified && (
                      <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
                    )}
                  </button>
                ) : (
                  <span className="text-xs font-bold text-[#1F2937]">{chalet.ownerName}</span>
                )}
              </div>
            </div>

            {/* Guided 3-Step Booking Stepper Header */}
            <div className="mt-4">
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-1.5 text-center text-[11px] font-bold">
                {(
                  [
                    { step: 1, label: isEn ? '1. Dates & Info' : '١. الوحدة والتواريخ' },
                    { step: 2, label: isEn ? '2. Price & Terms' : '٢. السعر والشروط' },
                    { step: 3, label: isEn ? '3. Confirmation' : '٣. تأكيد الحجز' },
                  ] as const
                ).map((item) => {
                  const active = bookingStep === item.step;
                  const done = bookingStep > item.step;
                  return (
                    <div
                      key={item.step}
                      className={`rounded-xl px-2 py-2 transition ${
                        active
                          ? 'bg-[#0B3954] text-white shadow-xs'
                          : done
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'text-[#6B7280]'
                      }`}
                    >
                      {item.label}
                    </div>
                  );
                })}
              </div>
            </div>

            {bookingStep === 1 && (
              <>
                {/* Step 1: Dates, Guests & Contact Details */}
                <div className="mt-4 space-y-3.5">
                  {isMonthlyOnly ? (
                    <ArabicSingleDateField
                      label={isEn ? 'Preferred Viewing / Move-in Date' : 'تاريخ المعاينة / السكن المقترح'}
                      value={checkIn}
                      minDateIso={todayIso}
                      onChange={(nextIn) => handleDateRangeSelect(nextIn, addDaysIso(nextIn, 30))}
                    />
                  ) : (
                    <ArabicDateRangeField
                      checkInDate={checkIn}
                      checkOutDate={checkOut}
                      minDateIso={todayIso}
                      blockedDates={blockedSet}
                      allowClear={false}
                      onChange={handleDateRangeSelect}
                    />
                  )}

                  {!isMonthlyOnly && (
                    <div>
                      <label
                        htmlFor="detail-guests"
                        className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
                      >
                        {isEn ? 'Guests' : 'عدد الأفراد'}
                      </label>
                      <select
                        id="detail-guests"
                        value={guests}
                        onChange={(e) => {
                          setGuests(Number(e.target.value));
                          setStepValidationError('');
                        }}
                        className="h-11 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                      >
                        {Array.from({ length: Math.max(1, chalet.maxGuests) }).map((_, i) => (
                          <option key={i + 1} value={i + 1}>
                            {formatNum(i + 1, lang)}{' '}
                            {isEn ? (i + 1 === 1 ? 'Guest' : 'Guests') : 'أفراد'}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="booking-guest-name"
                        className="mb-1 block text-xs font-semibold text-[#6B7280]"
                      >
                        {isEn ? 'Full Name' : 'الاسم الكامل'}
                      </label>
                      <input
                        id="booking-guest-name"
                        type="text"
                        value={guestName}
                        onChange={(e) => {
                          setGuestName(e.target.value);
                          setStepValidationError('');
                        }}
                        placeholder={isEn ? 'Your full name' : 'الاسم الثلاثي'}
                        className="h-11 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="booking-guest-phone"
                        className="mb-1 block text-xs font-semibold text-[#6B7280]"
                      >
                        {isEn ? 'Egyptian Mobile Number' : 'رقم الموبايل المصري'}
                      </label>
                      <input
                        id="booking-guest-phone"
                        type="tel"
                        dir="ltr"
                        value={guestPhone}
                        onChange={(e) => {
                          setGuestPhone(e.target.value);
                          setStepValidationError('');
                        }}
                        placeholder="01012345678"
                        className="h-11 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-start text-xs text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="booking-notes"
                      className="mb-1 block text-xs font-semibold text-[#6B7280]"
                    >
                      {isEn ? 'Notes for Advertiser (Optional)' : 'ملاحظات للمعلن (اختياري)'}
                    </label>
                    <input
                      id="booking-notes"
                      type="text"
                      maxLength={300}
                      value={bookingNotes}
                      onChange={(e) => setBookingNotes(e.target.value)}
                      placeholder={
                        isEn
                          ? 'Expected arrival time or questions...'
                          : 'وقت الوصول المتوقع أو أي استفسار...'
                      }
                      className="h-11 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {hasBlockedConflict && (
                    <div
                      className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800"
                      role="alert"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      <span>
                        {isEn
                          ? `Sorry, some selected dates are blocked by the host: ${conflictingDates
                              .map((d) => formatDateLocale(d, lang))
                              .join(', ')}. Please select other dates.`
                          : `عذراً، بعض التواريخ المختارة مغلقة من قِبل المعلن: ${conflictingDates
                              .map((d) => formatDateLocale(d, lang))
                              .join(' ، ')}. يرجى اختيار تواريخ أخرى.`}
                      </span>
                    </div>
                  )}

                  {stepValidationError && (
                    <div
                      className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800"
                      role="alert"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      <span>{stepValidationError}</span>
                    </div>
                  )}
                </div>

                {/* Flexible Weekend & Seasonal Rate Info Strip */}
                {!isMonthlyOnly &&
                  ((chalet.weekendPrice ?? 0) > 0 || (chalet.seasonalPrice ?? 0) > 0) && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {(chalet.weekendPrice ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-xl border border-[#D4A373]/60 bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-bold text-[#0B3954]">
                          {isEn ? 'Weekend (Thu/Fri):' : 'الويك إند (خميس/جمعة):'}{' '}
                          {formatCurrency(chalet.weekendPrice!, lang)}
                        </span>
                      )}
                      {(chalet.seasonalPrice ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                          {chalet.seasonalLabel || (isEn ? 'Seasonal Rate' : 'سعر الموسم')}:{' '}
                          {formatCurrency(chalet.seasonalPrice!, lang)}
                          {chalet.seasonalStart && chalet.seasonalEnd
                            ? ` (${formatDateLocale(
                                chalet.seasonalStart,
                                lang
                              )} - ${formatDateLocale(chalet.seasonalEnd, lang)})`
                            : ''}
                        </span>
                      )}
                    </div>
                  )}

                {/* Transparent Automatic Cost Calculator */}
                <div className="mt-4 space-y-2.5 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-2">
                    <span className="text-[11px] font-bold text-[#0B3954]">
                      {isEn ? 'Transparent Auto Cost Breakdown' : 'حاسبة التكلفة التلقائية الشفافة'}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {isEn ? 'Live Auto-Update' : 'تحديث تلقائي فوري'}
                    </span>
                  </div>

                  {!isMonthlyOnly && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-[11px]">
                      <span className="font-semibold text-[#6B7280]">
                        {formatDateLocale(checkIn, lang)} {isEn ? '→' : '←'}{' '}
                        {formatDateLocale(checkOut, lang)}
                      </span>
                      <strong className="text-[#0B3954]">
                        {formatNum(quote.nights, lang)}{' '}
                        {isEn
                          ? quote.nights === 1
                            ? 'night'
                            : 'nights'
                          : quote.nights === 1
                          ? 'ليلة'
                          : 'ليالٍ'}
                      </strong>
                    </div>
                  )}

                  {isMonthlyOnly ? (
                    <div className="flex items-center justify-between text-[#1F2937]">
                      <span>{isEn ? 'Listed Monthly Rent' : 'الإيجار الشهري المعلن'}</span>
                      <strong>{formatCurrency(quote.subtotal, lang)}</strong>
                    </div>
                  ) : quote.hasDynamicPricing ? (
                    <div className="space-y-1.5 text-[#4B5563]">
                      {quote.regularNightsCount > 0 && (
                        <div className="flex items-center justify-between">
                          <span>
                            {formatCurrency(quote.unitPrice, lang)} ×{' '}
                            {formatNum(quote.regularNightsCount, lang)}{' '}
                            {isEn ? 'regular nights' : 'ليالٍ عادية'}
                          </span>
                          <strong className="text-[#1F2937]">
                            {formatCurrency(quote.unitPrice * quote.regularNightsCount, lang)}
                          </strong>
                        </div>
                      )}
                      {quote.weekendNightsCount > 0 && chalet.weekendPrice && (
                        <div className="flex items-center justify-between text-[#9A7B4F]">
                          <span>
                            {formatCurrency(chalet.weekendPrice, lang)} ×{' '}
                            {formatNum(quote.weekendNightsCount, lang)}{' '}
                            {isEn ? 'weekend nights' : 'ليالي ويك إند'}
                          </span>
                          <strong>
                            {formatCurrency(chalet.weekendPrice * quote.weekendNightsCount, lang)}
                          </strong>
                        </div>
                      )}
                      {quote.seasonalNightsCount > 0 && chalet.seasonalPrice && (
                        <div className="flex items-center justify-between text-amber-800">
                          <span>
                            {formatCurrency(chalet.seasonalPrice, lang)} ×{' '}
                            {formatNum(quote.seasonalNightsCount, lang)}{' '}
                            {isEn ? 'seasonal nights' : 'ليالي موسم'}
                          </span>
                          <strong>
                            {formatCurrency(chalet.seasonalPrice * quote.seasonalNightsCount, lang)}
                          </strong>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-[#4B5563]">
                      <span>
                        {formatCurrency(quote.unitPrice, lang)} × {formatNum(quote.nights, lang)}{' '}
                        {isEn
                          ? quote.nights === 1
                            ? 'night'
                            : 'nights'
                          : quote.nights === 1
                          ? 'ليلة'
                          : 'ليالٍ'}
                      </span>
                      <strong className="text-[#1F2937]">{formatCurrency(quote.subtotal, lang)}</strong>
                    </div>
                  )}

                  {!isMonthlyOnly && quote.nightlyRates.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowNightlyDetails((prev) => !prev)}
                        aria-expanded={showNightlyDetails}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B3954] hover:underline"
                      >
                        {showNightlyDetails ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {showNightlyDetails
                            ? isEn
                              ? 'Hide nightly rate breakdown'
                              : 'إخفاء تفصيل سعر كل ليلة'
                            : isEn
                            ? `Show nightly rate breakdown (${formatNum(quote.nightlyRates.length, lang)})`
                            : `عرض تفصيل سعر كل ليلة (${formatNum(quote.nightlyRates.length, lang)})`}
                        </span>
                      </button>

                      {showNightlyDetails && (
                        <div className="mt-2 max-h-44 space-y-1 overflow-y-auto rounded-xl border border-stone-200/70 bg-white p-2.5">
                          {quote.nightlyRates.map((night) => {
                            const rateTypeBadge = isEn
                              ? night.rateType === 'seasonal'
                                ? 'Seasonal'
                                : night.rateType === 'weekend'
                                ? 'Weekend'
                                : 'Regular'
                              : night.rateLabel;
                            const nightLabel = isEn
                              ? formatDateLocale(night.dateIso, lang)
                              : `${night.weekdayName} ${night.arabicDate}`;
                            return (
                              <div
                                key={night.dateIso}
                                className="flex items-center justify-between gap-2 border-b border-stone-100 py-1 text-[11px] last:border-b-0"
                              >
                                <span className="text-[#4B5563]">
                                  {nightLabel}
                                  <span
                                    className={`ms-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                      night.rateType === 'seasonal'
                                        ? 'bg-amber-50 text-amber-800'
                                        : night.rateType === 'weekend'
                                        ? 'bg-[#FAF6F0] text-[#9A7B4F]'
                                        : 'bg-stone-100 text-[#6B7280]'
                                    }`}
                                  >
                                    {rateTypeBadge}
                                  </span>
                                </span>
                                <strong className="text-[#0B3954]">
                                  {formatCurrency(night.price, lang)}
                                </strong>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {quote.cleaningFee > 0 && (
                    <div className="flex items-center justify-between text-[#6B7280]">
                      <span>{isEn ? 'Cleaning & Prep Fee:' : 'رسوم النظافة والتجهيز:'}</span>
                      <strong className="text-[#1F2937]">
                        {formatCurrency(quote.cleaningFee, lang)}
                      </strong>
                    </div>
                  )}

                  {quote.securityDeposit > 0 && (
                    <div className="flex items-center justify-between text-[#6B7280]">
                      <span>
                        {isEn ? 'Refundable Security Deposit:' : 'التأمين المسترد عند الاستلام:'}
                      </span>
                      <strong className="text-emerald-700">
                        {formatCurrency(quote.securityDeposit, lang)} ({isEn ? 'Refundable' : 'مسترد'})
                      </strong>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-stone-200/70 pt-2 text-[#0B3954]">
                    <span className="font-bold">
                      {isMonthlyOnly
                        ? isEn
                          ? 'Estimated Monthly Total'
                          : 'الإجمالي الشهري التقديري'
                        : isEn
                        ? 'Estimated Stay Total'
                        : 'الإجمالي التقديري للإقامة'}
                    </span>
                    <strong className="text-base font-extrabold">
                      {formatCurrency(quote.estimatedTotalWithFees, lang)}
                    </strong>
                  </div>

                  <div className="flex items-center justify-between text-[#6B7280]">
                    <span>{isEn ? 'Booking Deposit:' : 'جدية الحجز (العربون):'}</span>
                    <strong className="text-[#1F2937]">
                      {quote.hasInformationalDeposit
                        ? isEn
                          ? formatCurrency(quote.depositAmount, lang)
                          : quote.depositDisplayText
                        : isEn
                        ? 'Agreed upon contact'
                        : 'تُحدد عند الاتفاق'}
                    </strong>
                  </div>

                  {!isMonthlyOnly && (
                    <p className="rounded-xl bg-white px-3 py-2 text-[11px] leading-relaxed text-[#6B7280]">
                      {isEn
                        ? 'Note: Nightly rates may vary across weekdays, weekends (Thu/Fri), and official holidays; the exact total updates automatically when dates change.'
                        : 'تنويه: قد يختلف سعر الليلة بين أيام الأسبوع والويك إند (الخميس والجمعة) والمواسم والأعياد الرسمية؛ يتم احتساب السعر الدقيق تلقائياً فور تغيير التواريخ.'}
                    </p>
                  )}
                </div>

                {!isMonthlyOnly && (
                  <div
                    data-testid="group-split-cost-box"
                    className="mt-3 rounded-2xl border border-[#D4A373]/70 bg-[#FAF6F0] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="block text-[11px] font-bold text-[#0B3954]">
                          {isEn
                            ? `Per-Guest Nightly Share (${formatNum(splitCost.groupSize, lang)} guests)`
                            : `نصيب الفرد في الليلة (${formatNum(splitCost.groupSize, lang)} أفراد)`}
                        </span>
                        <span className="text-[11px] text-[#6B7280]">
                          {isEn ? 'Per guest full stay:' : 'إجمالي الفرد لكامل الإقامة:'}{' '}
                          <strong className="text-[#1F2937]">
                            {formatCurrency(splitCost.perPersonTotal, lang)}
                          </strong>
                        </span>
                      </div>
                      <strong className="rounded-xl bg-white px-3 py-1.5 text-sm font-extrabold text-[#0B3954] shadow-2xs">
                        {formatCurrency(splitCost.perPersonPerNight, lang)} /{' '}
                        {isEn ? 'guest' : 'فرد'}
                      </strong>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(groupPollMessage)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-50"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                        <span>
                          {isEn ? 'Send Group Poll on WhatsApp' : 'أرسل تصويت الجروب على واتساب'}
                        </span>
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          await copyChaletLink(groupPollMessage);
                          setGroupPollCopied(true);
                          window.setTimeout(() => setGroupPollCopied(false), 2200);
                        }}
                        className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#0B3954] hover:bg-stone-50"
                      >
                        {groupPollCopied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-[#D4A373]" />
                        )}
                        <span>
                          {groupPollCopied
                            ? isEn
                              ? 'Copied'
                              : 'تم النسخ'
                            : isEn
                            ? 'Copy Poll'
                            : 'نسخ التصويت'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {chalet.ownerVerified && !isMonthlyOnly && (
                  <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                        <div>
                          <span className="block font-bold text-emerald-950">
                            {isEn
                              ? '24h Protected Hold (Zero Upfront Payment)'
                              : 'حجز مبدئي محمي ٢٤ ساعة (بدون تحويل مقدم)'}
                          </span>
                          <span className="text-[11px] text-emerald-800">
                            {isEn
                              ? 'Available for this listing because it belongs to a verified advertiser.'
                              : 'متاح لهذه الوحدة لأنها تابعة لمعلن موثّق.'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="hold-24h-button"
                        onClick={() => setIsHold24hMode((prev) => !prev)}
                        className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold transition ${
                          isHold24hMode
                            ? 'bg-emerald-700 text-white'
                            : 'border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100'
                        }`}
                      >
                        {isHold24hMode
                          ? isEn
                            ? 'Enabled ✓'
                            : 'مفعّل ✓'
                          : isEn
                          ? 'Enable 24h Hold'
                          : 'تفعيل ٢٤ ساعة'}
                      </button>
                    </div>

                    {isHold24hMode && (
                      <ul className="mt-2.5 space-y-1 border-t border-emerald-200/80 pt-2 text-[11px] text-emerald-900">
                        {(isEn
                          ? [
                              'Locks your selected dates for 24 hours with zero upfront money transfer.',
                              'Do not send any deposit before contacting the verified host on WhatsApp and reviewing details.',
                              'Track remaining confirmation time anytime from your "My Bookings" page.',
                            ]
                          : get24hHoldProtectionSteps()
                        ).map((step, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-700" />
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={hasBlockedConflict || loadingServerQuote}
                  onClick={() => void handleProceedToReview()}
                  className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B3954] px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#082A3E] disabled:opacity-60"
                >
                  {loadingServerQuote && <RefreshCw className="h-4 w-4 animate-spin" />}
                  <span>
                    {loadingServerQuote
                      ? isEn
                        ? 'Checking rate & availability...'
                        : 'جاري مراجعة السعر والتوافر...'
                      : isHold24hMode
                      ? isEn
                        ? 'Continue 24h Protected Hold Request'
                        : 'متابعة طلب الحجز المبدئي (٢٤ ساعة)'
                      : isEn
                      ? 'Next Step: Review Price & Terms'
                      : 'الخطوة التالية: مراجعة السعر والشروط'}
                  </span>
                </button>
              </>
            )}

            {bookingStep === 2 && (
              <div className="mt-4 space-y-4">
                <div className="space-y-2.5 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4 text-xs">
                  <div className="flex items-center justify-between border-b border-stone-200/70 pb-2">
                    <span className="font-bold text-[#0B3954]">
                      {isEn ? 'Verified Final Price Summary' : 'ملخص السعر النهائي المعتمد'}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {isEn ? 'Server Calculated' : 'محتسب من الخادم'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[#6B7280]">
                    <span>{isEn ? 'Dates:' : 'التواريخ:'}</span>
                    <span className="font-bold text-[#1F2937]">
                      {formatDateLocale(checkIn, lang)} {isEn ? '→' : '←'}{' '}
                      {formatDateLocale(isMonthlyOnly ? addDaysIso(checkIn, 30) : checkOut, lang)}
                    </span>
                  </div>

                  {!isMonthlyOnly && (
                    <div className="flex items-center justify-between text-[#6B7280]">
                      <span>{isEn ? 'Guests:' : 'عدد الضيوف:'}</span>
                      <span className="font-bold text-[#1F2937]">
                        {formatNum(guests, lang)} {isEn ? 'guests' : 'أفراد'}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[#6B7280]">
                    <span>{isEn ? 'Final Total:' : 'الإجمالي النهائي:'}</span>
                    <strong className="text-base text-[#0B3954]">
                      {formatCurrency(serverQuote?.totalPrice ?? quote.subtotal, lang)}
                    </strong>
                  </div>

                  <div className="flex items-center justify-between text-[#6B7280]">
                    <span>{isEn ? 'Booking Deposit:' : 'جدية الحجز (العربون):'}</span>
                    <strong className="text-[#1F2937]">
                      {formatCurrency(serverQuote?.depositAmount ?? quote.depositAmount, lang)}
                    </strong>
                  </div>

                  <div className="flex items-center justify-between text-[#6B7280]">
                    <span>{isEn ? 'Balance at Check-in:' : 'المتبقي عند الاستلام:'}</span>
                    <strong className="text-[#1F2937]">
                      {formatCurrency(
                        serverQuote?.remainingAmount ??
                          Math.max(0, quote.subtotal - quote.depositAmount),
                        lang
                      )}
                    </strong>
                  </div>
                </div>

                {/* Check-in / Check-out & Cancellation Policy */}
                <div className="space-y-2 rounded-2xl border border-[#D4A373]/70 bg-[#FAF6F0] p-4 text-xs">
                  <div className="font-bold text-[#0B3954]">
                    {isEn
                      ? 'Check-in / Check-out & Cancellation Policy'
                      : 'مواعيد الدخول والخروج وسياسة الإلغاء'}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-xl bg-white p-2.5">
                      <span className="block text-[#6B7280]">
                        {isEn ? 'Check-in Time' : 'موعد الدخول'}
                      </span>
                      <strong className="text-[#0B3954]">
                        {serverQuote?.checkinTime ?? (isEn ? '14:00 (2:00 PM)' : '١٤:٠٠ (٢:٠٠ عصراً)')}
                      </strong>
                    </div>
                    <div className="rounded-xl bg-white p-2.5">
                      <span className="block text-[#6B7280]">
                        {isEn ? 'Check-out Time' : 'موعد الخروج'}
                      </span>
                      <strong className="text-[#0B3954]">
                        {serverQuote?.checkoutTime ?? (isEn ? '12:00 (12:00 PM)' : '١٢:٠٠ (١٢:٠٠ ظهراً)')}
                      </strong>
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#4B5563]">
                    <strong>{isEn ? 'Cancellation Policy:' : 'سياسة الإلغاء:'}</strong>{' '}
                    {serverQuote?.cancellationPolicy ??
                      (isEn
                        ? 'Free cancellation up to 10 days before check-in; afterwards the booking deposit (if any) applies.'
                        : 'إلغاء مجاني قبل موعد الوصول بـ ١٠ أيام على الأقل؛ بعد ذلك يُخصم مبلغ جدية الحجز (إن وُجد).')}
                  </p>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-stone-200/80 bg-white p-3 text-xs">
                  <input
                    type="checkbox"
                    checked={policyAccepted}
                    onChange={(e) => {
                      setPolicyAccepted(e.target.checked);
                      setBookingSubmitError('');
                    }}
                    className="mt-0.5 h-4 w-4 rounded accent-[#0B3954]"
                  />
                  <span className="font-semibold leading-relaxed text-[#1F2937]">
                    {isEn
                      ? 'I have read and accept the price breakdown, check-in/out times, and cancellation terms.'
                      : 'أقر بقراءة ملخص السعر ومواعيد الدخول والخروج وشروط الإلغاء والموافقة عليها.'}
                  </span>
                </label>

                {!isAuthenticatedUser && !chalet.isDemo && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                    <p className="font-bold">
                      {isEn
                        ? 'Submitting an online booking request requires signing in first.'
                        : 'يتطلب إرسال طلب الحجز الإلكتروني تسجيل الدخول أولاً.'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {onNavigate && (
                        <button
                          type="button"
                          onClick={() => onNavigate('bookings')}
                          className="min-h-[38px] rounded-lg bg-[#0B3954] px-3 py-1.5 text-xs font-bold text-white"
                        >
                          {isEn ? 'Sign In / My Account' : 'تسجيل الدخول / حسابي'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {bookingSubmitError && (
                  <div
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800"
                    role="alert"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span>{bookingSubmitError}</span>
                  </div>
                )}

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => setBookingStep(1)}
                    className="min-h-[46px] flex-1 rounded-xl border border-stone-200/80 bg-white px-4 py-2.5 text-xs font-bold text-[#0B3954] hover:bg-[#FAF9F6]"
                  >
                    {isEn ? 'Edit Details' : 'تعديل البيانات'}
                  </button>
                  <button
                    type="button"
                    disabled={submittingBooking}
                    onClick={() => void handleConfirmBookingRequest()}
                    className="inline-flex min-h-[46px] flex-[2] items-center justify-center gap-2 rounded-xl bg-[#0B3954] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#082A3E] disabled:opacity-60"
                  >
                    {submittingBooking && <RefreshCw className="h-4 w-4 animate-spin" />}
                    <span>
                      {submittingBooking
                        ? isEn
                          ? 'Submitting...'
                          : 'جاري التأكيد...'
                        : isEn
                        ? 'Confirm & Send Booking Request'
                        : 'تأكيد وإرسال طلب الحجز'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {bookingStep === 3 && confirmedBooking && (
              <div className="mt-4 space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
                  <div>
                    <h3 className="text-sm font-extrabold text-emerald-950">
                      {isEn ? 'Booking Request Sent Successfully!' : 'تم إرسال طلب الحجز بنجاح!'}
                    </h3>
                    <p className="mt-1 text-emerald-900">
                      {isEn ? 'Booking Ref:' : 'رقم الحجز:'}{' '}
                      <strong dir="ltr">{confirmedBooking.id}</strong> —{' '}
                      {isEn ? 'Status:' : 'الحالة:'}{' '}
                      <span className="rounded-full bg-white px-2 py-0.5 font-bold text-[#0B3954]">
                        {isEn ? 'Under Review' : 'قيد المراجعة'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl bg-white p-3 text-[#1F2937]">
                  <div className="flex justify-between">
                    <span className="text-[#6B7280]">{isEn ? 'Dates:' : 'التواريخ:'}</span>
                    <strong>
                      {formatDateLocale(confirmedBooking.checkIn, lang)} {isEn ? '→' : '←'}{' '}
                      {formatDateLocale(confirmedBooking.checkOut, lang)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6B7280]">
                      {isEn ? 'Confirmed Total:' : 'الإجمالي المعتمد:'}
                    </span>
                    <strong className="text-[#0B3954]">
                      {formatCurrency(confirmedBooking.totalPrice, lang)}
                    </strong>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                  {isEn
                    ? 'Please confirm your request with the host via WhatsApp within 30 minutes to keep date priority — track your countdown on "My Bookings".'
                    : 'يرجى تأكيد الطلب مع المعلن عبر واتساب خلال ٣٠ دقيقة للحفاظ على أولوية التواريخ — يمكنك متابعة العداد التنازلي من صفحة «حجوزاتي».'}
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={revealingContact}
                    onClick={async () => {
                      const phone = await ensureContactPhone();
                      if (!phone) return;
                      void trackChaletConversionRpc(chalet.id, 'whatsapp');
                      markBookingWhatsAppConfirmed(confirmedBooking.id);
                      const msg = buildBookingWhatsAppConfirmationMessage(confirmedBooking);
                      window.open(buildWhatsAppPhoneUrl(phone, msg), '_blank', 'noopener,noreferrer');
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>
                      {revealingContact
                        ? isEn
                          ? 'Opening WhatsApp...'
                          : 'جاري فتح واتساب...'
                        : isEn
                        ? 'Confirm Booking via WhatsApp Now'
                        : 'تأكيد الحجز عبر واتساب الآن'}
                    </span>
                  </button>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('bookings')}
                      className="min-h-[44px] w-full rounded-xl bg-[#0B3954] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#082A3E]"
                    >
                      {isEn ? 'View Booking in "My Bookings"' : 'عرض تفاصيل الحجز في «حجوزاتي»'}
                    </button>
                  )}
                  {onOpenSupport && (
                    <button
                      type="button"
                      onClick={() => onOpenSupport(confirmedBooking.id)}
                      className="min-h-[42px] w-full rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-bold text-[#0B3954] hover:bg-[#FAF9F6]"
                    >
                      {isEn ? 'Request Help or Modification' : 'طلب مساعدة أو تعديل لهذا الحجز'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Mandatory Security Alert Box Above WhatsApp CTA */}
            <div
              className={`mt-5 rounded-2xl border p-4 text-xs leading-relaxed ${
                isBroker
                  ? 'border-amber-400 bg-amber-50 text-amber-950 shadow-xs'
                  : 'border-[#D4A373] bg-[#FAF6F0] text-[#1F2937]'
              }`}
              role="note"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert
                  className={`mt-0.5 h-5 w-5 shrink-0 ${
                    isBroker ? 'text-amber-700' : 'text-[#0B3954]'
                  }`}
                />
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold text-[#0B3954]">
                      {isEn ? 'Safety Notice Before Contact or Payment' : 'تنبيه أمني قبل التواصل أو الدفع'}
                    </span>
                    {isBroker && (
                      <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                        {isEn ? 'Advertiser: Broker / Agency' : 'معلن: مكتب / وسيط'}
                      </span>
                    )}
                  </div>
                  <p className="font-semibold leading-relaxed">
                    {isEn ? EXACT_RENTER_SECURITY_WARNING_EN : EXACT_RENTER_SECURITY_WARNING}
                  </p>
                  {isBroker && (
                    <p className="rounded-xl border border-amber-300 bg-white px-3 py-2 text-[11px] font-bold text-amber-950">
                      {isEn
                        ? 'Broker Warning: This listing is managed by a real estate broker/agency — do not transfer any deposit before inspecting the property, verifying ID & owner authorization, and agreeing on all terms on WhatsApp.'
                        : 'تحذير خاص بالوسيط: هذا الإعلان مقدم من مكتب / وسيط عقاري — لا تحوّل أي عربون قبل المعاينة الفعلية للوحدة، ومراجعة إثبات الشخصية والتفويض الرسمي، والاتفاق على كافة الشروط عبر واتساب أولاً.'}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {contactError && (
              <div
                className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800"
                role="alert"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{contactError}</span>
              </div>
            )}

            {/* Protected Contact Reveal & Smart Post-Reveal WhatsApp Action */}
            <div className="mt-5 space-y-2.5">
              {hasBlockedConflict ? (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[48px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-stone-200 px-4 py-3 text-sm font-bold text-[#6B7280]"
                >
                  <MessageCircle className="h-5 w-5" />
                  <span>
                    {isEn ? 'Please choose available dates first' : 'يرجى اختيار تواريخ متاحة أولاً'}
                  </span>
                </button>
              ) : hasRevealedPhone ? (
                <div className="space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      {isEn ? 'Advertiser Phone Revealed' : 'تم كشف رقم المعلن بنجاح'}
                    </span>
                    <strong dir="ltr" className="text-sm font-extrabold text-[#0B3954]">
                      {effectivePhone}
                    </strong>
                  </div>

                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => void trackChaletConversionRpc(chalet.id, 'whatsapp')}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-5 w-5" />
                    <span>
                      {isEn
                        ? 'Chat on WhatsApp (Pre-filled Dates)'
                        : 'تواصل عبر واتساب (رسالة جاهزة بالتواريخ)'}
                    </span>
                  </a>

                  <a
                    href={`tel:${effectivePhone}`}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-stone-200/80 bg-white px-4 py-2.5 text-xs font-bold text-[#0B3954] transition hover:bg-[#FAF9F6]"
                  >
                    <Phone className="h-4 w-4 text-[#D4A373]" />
                    <span>
                      {isEn ? 'Direct Phone Call' : 'اتصال هاتفي مباشر'} (
                      <span dir="ltr">{effectivePhone}</span>)
                    </span>
                  </a>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={revealingContact}
                    onClick={() => void handleRevealPhoneOnly()}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B3954] px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#082A3E] disabled:opacity-60"
                  >
                    {revealingContact ? (
                      <RefreshCw className="h-5 w-5 animate-spin" />
                    ) : (
                      <Phone className="h-5 w-5 text-[#D4A373]" />
                    )}
                    <span>
                      {revealingContact
                        ? isEn
                          ? 'Revealing phone number...'
                          : 'جاري كشف رقم المعلن...'
                        : isEn
                        ? 'Reveal Phone & Chat on WhatsApp'
                        : 'كشف رقم هاتف المعلن والتواصل عبر واتساب'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={revealingContact}
                    onClick={() => void handleOpenWhatsApp()}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>
                      {isEn
                        ? 'Open WhatsApp Directly with Pre-filled Inquiry'
                        : 'فتح واتساب مباشرة برسالة استفسار جاهزة'}
                    </span>
                  </button>
                </>
              )}

              {/* Live Video Tour 5-Minute Request */}
              <div className="rounded-2xl border border-[#D4A373]/70 bg-[#FAF6F0]/70 p-3">
                <button
                  type="button"
                  data-testid="video-tour-request-button"
                  onClick={() => {
                    setVideoTourError('');
                    setVideoTourSuccess('');
                    setIsVideoTourOpen((prev) => !prev);
                  }}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#0B3954]/20 bg-white px-4 py-2 text-xs font-bold text-[#0B3954] shadow-2xs transition hover:border-[#0B3954] hover:bg-[#FAF9F6]"
                >
                  <Video className="h-4 w-4 text-[#D4A373]" />
                  <span>
                    {isEn
                      ? 'Request Live 5-Min Video Tour'
                      : 'طلب معاينة فيديو مباشرة (5 دقائق)'}
                  </span>
                </button>

                {isVideoTourOpen && (
                  <form onSubmit={handleSubmitVideoTour} className="mt-3 space-y-2.5 text-xs">
                    <p className="text-[11px] leading-relaxed text-[#4B5563]">
                      {isEn
                        ? 'Schedule a quick 5-minute WhatsApp video walkthrough to inspect the unit live before paying.'
                        : 'احجز مكالمة فيديو سريعة (٥ دقائق) لمعاينة الوحدة على الطبيعة عبر واتساب قبل التحويل.'}
                    </p>
                    <input
                      type="text"
                      required
                      value={videoTourName || guestName}
                      onChange={(e) => setVideoTourName(e.target.value)}
                      placeholder={isEn ? 'Your full name' : 'اسمك الكامل'}
                      className="h-9 w-full rounded-lg border border-stone-200 bg-white px-3 text-xs text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                    />
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={videoTourPhone || guestPhone}
                      onChange={(e) => setVideoTourPhone(e.target.value)}
                      placeholder="01012345678"
                      className="h-9 w-full rounded-lg border border-stone-200 bg-white px-3 text-left text-xs text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6B7280]">
                          {isEn ? 'Preferred Date' : 'اليوم المفضل'}
                        </label>
                        <input
                          type="date"
                          required
                          min={todayIso}
                          value={videoTourDate}
                          onChange={(e) => setVideoTourDate(e.target.value)}
                          className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6B7280]">
                          {isEn ? 'Time Slot' : 'الفترة / الساعة'}
                        </label>
                        <select
                          value={videoTourSlot}
                          onChange={(e) => setVideoTourSlot(e.target.value)}
                          className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
                        >
                          <option value="١١:٠٠ ص - ٢:٠٠ م">
                            {isEn ? '11:00 AM - 2:00 PM' : '١١:٠٠ ص - ٢:٠٠ م'}
                          </option>
                          <option value="٢:٠٠ م - ٥:٠٠ م">
                            {isEn ? '2:00 PM - 5:00 PM' : '٢:٠٠ م - ٥:٠٠ م'}
                          </option>
                          <option value="٥:٠٠ م - ٨:٠٠ م">
                            {isEn ? '5:00 PM - 8:00 PM' : '٥:٠٠ م - ٨:٠٠ م'}
                          </option>
                          <option value="في أقرب وقت متاح">
                            {isEn ? 'As soon as possible' : 'في أقرب وقت متاح'}
                          </option>
                        </select>
                      </div>
                    </div>

                    {videoTourError && (
                      <p className="text-[11px] font-semibold text-red-700" role="alert">
                        {videoTourError}
                      </p>
                    )}

                    {videoTourSuccess ? (
                      <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-[11px] text-emerald-900">
                        <p className="font-bold">{videoTourSuccess}</p>
                        <button
                          type="button"
                          onClick={async () => {
                            const phone = await ensureContactPhone();
                            if (!phone) return;
                            void trackChaletConversionRpc(chalet.id, 'whatsapp');
                            const dateStr = videoTourDate
                              ? formatDateLocale(videoTourDate, lang)
                              : isEn
                              ? 'Today'
                              : 'اليوم';
                            const msg = isEn
                              ? `Hi, I'm requesting a 5-minute live video tour for "${chalet.title}" on AgzStay. Preferred slot: ${dateStr} (${videoTourSlot}).`
                              : `مرحباً، أطلب معاينة فيديو مباشرة (٥ دقائق) لوحدة "${chalet.title}" على AgzStay في الموعد المقترح: ${dateStr} (${videoTourSlot}).`;
                            window.open(buildWhatsAppPhoneUrl(phone, msg), '_blank', 'noopener,noreferrer');
                          }}
                          className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>
                            {isEn ? 'Send Tour Slot via WhatsApp' : 'إرسال موعد المعاينة عبر واتساب'}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="submit"
                        disabled={submittingVideoTour}
                        className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B3954] px-3 py-2 font-bold text-white hover:bg-[#082A3E] disabled:opacity-60"
                      >
                        {submittingVideoTour && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                        <span>
                          {submittingVideoTour
                            ? isEn
                              ? 'Sending Request...'
                              : 'جاري إرسال الطلب...'
                            : isEn
                            ? 'Confirm Video Tour Request'
                            : 'تأكيد طلب معاينة الفيديو'}
                        </span>
                      </button>
                    )}
                  </form>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setReportError('');
                  setReportSuccess('');
                  setIsReportOpen(true);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-[#6B7280] transition hover:bg-red-50 hover:text-red-700"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>{isEn ? 'Report Listing Violation' : 'الإبلاغ عن مخالفة في هذا الإعلان'}</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Similar Listings Section */}
      {similarChalets.length > 0 && onSelectChalet && (
        <section
          aria-label={isEn ? 'Similar Listings' : 'وحدات مشابهة'}
          className="mt-12 border-t border-stone-200/70 pt-8"
        >
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#0B3954] sm:text-xl">
                {isEn ? 'Similar Properties Nearby' : 'وحدات مشابهة في نفس المنطقة أو الفئة'}
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                {isEn
                  ? 'Additional options that may fit your budget and dates'
                  : 'خيارات إضافية قد تناسب ميزانيتك وتواريخك'}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {similarChalets.map((item) => (
              <PropertyCard
                key={item.id}
                property={item}
                isFavorite={favorites.includes(item.id)}
                ambassadorOwnerIds={ambassadorOwnerIds}
                onToggleFavorite={onToggleFavorite ?? (() => {})}
                onSelect={onSelectChalet}
                onRatingUpdated={onRatingUpdated}
              />
            ))}
          </div>
        </section>
      )}

      {/* Comfortable Mobile Sticky Bottom Contact Bar with Total Cost & Fast WhatsApp */}
      {!hasBlockedConflict && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200/80 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-md lg:hidden">
          <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
            <div>
              <span className="block text-[10px] font-semibold text-[#6B7280]">
                {isMonthlyOnly
                  ? isEn
                    ? 'Listed Monthly Rent'
                    : 'الإيجار الشهري المعلن'
                  : isEn
                  ? `Estimated Total (${formatNum(quote.nights, lang)} ${
                      quote.nights === 1 ? 'night' : 'nights'
                    })`
                  : `الإجمالي التقديري (${formatNum(quote.nights, lang)} ${
                      quote.nights === 1 ? 'ليلة' : 'ليالٍ'
                    })`}
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-extrabold text-[#0B3954]">
                  {formatCurrency(quote.estimatedTotalWithFees, lang)}
                </span>
                {!isMonthlyOnly && (
                  <span className="text-[10px] font-semibold text-[#6B7280]">
                    ({formatCurrency(quote.unitPrice, lang)} / {isEn ? 'night' : 'ليلة'})
                  </span>
                )}
              </div>
            </div>
            {hasRevealedPhone ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{isEn ? 'Quick WhatsApp' : 'واتساب سريع'}</span>
              </a>
            ) : (
              <button
                type="button"
                disabled={revealingContact}
                onClick={() => void handleOpenWhatsApp()}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <MessageCircle className="h-4 w-4" />
                <span>
                  {revealingContact
                    ? isEn
                      ? 'Opening...'
                      : 'جاري الفتح...'
                    : isEn
                    ? 'Quick WhatsApp'
                    : 'واتساب سريع'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {isLightboxOpen && (
        <ImageLightboxModal
          images={chalet.images}
          title={chalet.title}
          initialIndex={activeImageIndex}
          onIndexChange={(idx) => {
            setImageError(false);
            setActiveImageIndex(idx);
          }}
          onClose={() => setIsLightboxOpen(false)}
        />
      )}

      {/* Listing Violation Report Modal */}
      {isReportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-listing-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <Flag className="h-4 w-4 text-red-600" />
                <h2 id="report-listing-title" className="text-base font-bold text-[#0B3954]">
                  {isEn ? 'Report Listing Violation' : 'الإبلاغ عن إعلان مخالف'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-stone-100"
                aria-label={isEn ? 'Close' : 'إغلاق'}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {reportSuccess ? (
              <div className="mt-5 space-y-4 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <p className="text-sm font-bold text-emerald-900">{reportSuccess}</p>
                <button
                  type="button"
                  onClick={() => setIsReportOpen(false)}
                  className="min-h-[42px] w-full rounded-xl bg-[#0B3954] px-4 py-2 text-xs font-bold text-white"
                >
                  {isEn ? 'OK' : 'حسناً'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="report-reason"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    {isEn ? 'Reason' : 'سبب البلاغ'}
                  </label>
                  <select
                    id="report-reason"
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="h-11 w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-xs font-semibold text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                  >
                    <option value="سعر مختلف عن الحقيقة">
                      {isEn ? 'Price differs from reality' : 'سعر مختلف عن الحقيقة'}
                    </option>
                    <option value="صور أو بيانات غير مطابقة للواقع">
                      {isEn ? 'Photos or info inaccurate' : 'صور أو بيانات غير مطابقة للواقع'}
                    </option>
                    <option value="رقم لا يرد أو غير صحيح">
                      {isEn ? 'Phone unanswered or invalid' : 'رقم لا يرد أو غير صحيح'}
                    </option>
                    <option value="اشتباه احتيال أو طلب تحويل مسبق">
                      {isEn
                        ? 'Suspected scam / upfront transfer demand'
                        : 'اشتباه احتيال أو طلب تحويل مسبق'}
                    </option>
                    <option value="وحدة مكررة أو غير متاحة">
                      {isEn ? 'Duplicate or unavailable listing' : 'وحدة مكررة أو غير متاحة'}
                    </option>
                    <option value="مخالفة أخرى">{isEn ? 'Other violation' : 'مخالفة أخرى'}</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="report-details"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    {isEn ? 'Additional Details (Optional)' : 'تفاصيل إضافية (اختياري)'}
                  </label>
                  <textarea
                    id="report-details"
                    rows={3}
                    maxLength={500}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder={
                      isEn
                        ? 'Add any details to help our team investigate...'
                        : 'اكتب أي تفاصيل تساعد الإدارة في التحقق...'
                    }
                    className="w-full rounded-xl border border-stone-200/80 bg-[#FAF9F6] p-3 text-xs text-[#1F2937] focus:border-[#0B3954] focus:bg-white focus:outline-none"
                  />
                </div>

                {reportError && (
                  <div
                    className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
                    role="alert"
                  >
                    {reportError}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsReportOpen(false)}
                    className="min-h-[42px] rounded-xl border border-stone-200/70 px-4 py-2 text-xs font-bold text-[#6B7280]"
                  >
                    {isEn ? 'Cancel' : 'إلغاء'}
                  </button>
                  <button
                    type="submit"
                    disabled={submittingReport}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    {submittingReport && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                    <span>
                      {submittingReport
                        ? isEn
                          ? 'Submitting...'
                          : 'جاري الإرسال...'
                        : isEn
                        ? 'Submit Report'
                        : 'إرسال البلاغ'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
