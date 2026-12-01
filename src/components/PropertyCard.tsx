import { useEffect, useRef, useState, type FormEvent, type TouchEvent as ReactTouchEvent } from 'react';
import {
  Award,
  BadgeCheck,
  Bath,
  BedDouble,
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  Heart,
  Home,
  ListPlus,
  MapPin,
  RefreshCw,
  Ruler,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { isMonthlyOnlyProperty } from '@/data/chalets';
import { ImageLightboxModal } from '@/components/ImageLightboxModal';
import { ShareChaletButton } from '@/components/ShareChaletButton';
import { StarRatingDisplay, StarRatingPicker } from '@/components/StarRating';
import {
  fetchChaletReviews,
  hasLocalChaletInteraction,
  submitChaletReviewRpc,
} from '@/services/agzstayRepository';
import type { Chalet } from '@/types/chalet';
import {
  computeSwipeTargetIndex,
  getVisibleDotIndices,
  normalizeSlideIndex,
  shouldMountCarouselSlide,
} from '@/utils/carouselSwipe';
import {
  computeCombinedRatingSummary,
  getDemoBaselineRating,
  hasRecentLocalReviewForChalet,
  saveLocalChaletReview,
} from '@/utils/chaletRatings';
import {
  formatCurrency,
  formatNum,
  localizeCity,
  localizeGovernorate,
  localizePriceUnit,
  localizePropertyType,
} from '@/utils/i18nHelpers';
import { useLanguage } from '@/utils/useLanguage';
import { buildResponsiveImageAttributes } from '@/utils/imageOptimization';
import { getListingFreshnessInfo } from '@/utils/listingFreshness';
import { isResortAmbassadorUnit } from '@/utils/pricingInsights';

interface PropertyCardProps {
  property: Chalet;
  isFavorite: boolean;
  isCompared?: boolean;
  isShortlisted?: boolean;
  ambassadorOwnerIds?: string[] | Set<string>;
  onToggleFavorite: (id: string) => void;
  onToggleCompare?: (id: string) => void;
  onToggleShortlist?: (id: string) => void;
  onSelect: (property: Chalet) => void;
  onOpenHostProfile?: (property: Chalet) => void;
  onRatingUpdated?: (chaletId: string, ratingAvg: number, ratingCount: number) => void;
}

export function PropertyCard({
  property,
  isFavorite,
  isCompared = false,
  isShortlisted = false,
  ambassadorOwnerIds,
  onToggleFavorite,
  onToggleCompare,
  onToggleShortlist,
  onSelect,
  onOpenHostProfile,
  onRatingUpdated,
}: PropertyCardProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const ambassadorList =
    ambassadorOwnerIds instanceof Set
      ? Array.from(ambassadorOwnerIds)
      : ambassadorOwnerIds;
  const isResortAmbassador = isResortAmbassadorUnit(property, ambassadorList);
  const images = property.images.length > 0 ? property.images : [''];
  const totalImages = images.length;

  const [activeIndex, setActiveIndex] = useState(0);
  const [failedSlides, setFailedSlides] = useState<Record<number, boolean>>({});
  const [loadedSlides, setLoadedSlides] = useState<Record<number, boolean>>({});
  const [visitedSlides, setVisitedSlides] = useState<Record<number, boolean>>({ 0: true });
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  // Interactive Star Rating state
  const [isRateOpen, setIsRateOpen] = useState(false);
  const [quickRating, setQuickRating] = useState(5);
  const [quickName, setQuickName] = useState('');
  const [quickComment, setQuickComment] = useState('');
  const [submittingQuickRate, setSubmittingQuickRate] = useState(false);
  const [quickRateError, setQuickRateError] = useState('');
  const [quickRateSuccess, setQuickRateSuccess] = useState('');
  const [ratingOverride, setRatingOverride] = useState<{
    ratingAvg: number;
    ratingCount: number;
  } | null>(null);

  useEffect(() => {
    setRatingOverride(null);
  }, [property.id, property.ratingAvg, property.ratingCount]);

  useEffect(() => {
    setActiveIndex(0);
    setFailedSlides({});
    setLoadedSlides({});
    setVisitedSlides({ 0: true });
  }, [property.id]);

  const touchStartRef = useRef<{ x: number; y: number; horizontalLocked: boolean } | null>(null);
  const suppressCardClickRef = useRef(false);

  const safeActiveIndex = normalizeSlideIndex(activeIndex, totalImages);
  const visibleDots = getVisibleDotIndices(totalImages, safeActiveIndex, 5);

  useEffect(() => {
    setVisitedSlides((prev) => (prev[safeActiveIndex] ? prev : { ...prev, [safeActiveIndex]: true }));
  }, [safeActiveIndex]);

  const goToSlide = (nextIdx: number) => {
    if (totalImages <= 1) return;
    setActiveIndex(normalizeSlideIndex(nextIdx, totalImages));
  };

  const handleTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (totalImages <= 1 || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      horizontalLocked: false,
    };
    setIsSwiping(true);
  };

  const handleTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || totalImages <= 1 || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.horizontalLocked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        start.horizontalLocked = true;
      } else if (Math.abs(dy) > 12) {
        touchStartRef.current = null;
        setIsSwiping(false);
        setDragOffsetX(0);
        return;
      }
    }

    if (start.horizontalLocked) {
      suppressCardClickRef.current = true;
      setDragOffsetX(Math.max(-140, Math.min(140, dx)));
    }
  };

  const handleTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    setIsSwiping(false);

    if (!start || totalImages <= 1 || e.changedTouches.length === 0) {
      setDragOffsetX(0);
      return;
    }

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    const target = computeSwipeTargetIndex({
      deltaX: dx,
      deltaY: dy,
      currentIndex: safeActiveIndex,
      total: totalImages,
      thresholdPx: 36,
    });

    if (target !== null) {
      suppressCardClickRef.current = true;
      setActiveIndex(target);
      window.setTimeout(() => {
        suppressCardClickRef.current = false;
      }, 220);
    } else if (start.horizontalLocked) {
      window.setTimeout(() => {
        suppressCardClickRef.current = false;
      }, 150);
    }

    setDragOffsetX(0);
  };

  const handleCardClick = () => {
    if (suppressCardClickRef.current || isLightboxOpen) {
      suppressCardClickRef.current = false;
      return;
    }
    onSelect(property);
  };

  const locationDisplay = [
    localizeGovernorate(property.governorate, lang),
    localizeCity(property.city, lang),
    property.areaOrVillage,
  ]
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
    .join(' • ');

  const isDirectOwner = property.advertiserRole === 'مالك مباشر';
  const isVerifiedByAgzStay = Boolean(property.isVerified ?? property.ownerVerified);
  const periodWord = localizePriceUnit(property, lang);
  const freshness = getListingFreshnessInfo(
    property.lastConfirmedAt || property.updatedAt,
    property.createdAt,
    undefined,
    lang
  );

  const displayRatingAvg = ratingOverride?.ratingAvg ?? property.ratingAvg ?? 0;
  const displayRatingCount = ratingOverride?.ratingCount ?? property.ratingCount ?? 0;

  const handleQuickRateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setQuickRateError('');
    setQuickRateSuccess('');

    if (quickName.trim().length < 2) {
      setQuickRateError(
        isEn
          ? 'Please enter your name (at least 2 characters).'
          : 'اكتب اسمك (حرفين على الأقل) لإضافة التقييم.'
      );
      return;
    }

    setSubmittingQuickRate(true);
    try {
      if (property.isDemo) {
        if (hasRecentLocalReviewForChalet(property.id)) {
          setQuickRateError(
            isEn
              ? 'You have already rated this unit recently.'
              : 'لقد قمت بتقييم هذه الوحدة مسبقاً.'
          );
          return;
        }
        const interaction = hasLocalChaletInteraction(property.id);
        const { allForChalet } = saveLocalChaletReview({
          chaletId: property.id,
          reviewerName: quickName,
          rating: quickRating,
          comment: quickComment,
          isVerifiedInteraction: interaction.isVerified,
          interactionSource: interaction.source,
        });
        const baseline = getDemoBaselineRating(property);
        const summary = computeCombinedRatingSummary({
          baseAvg: baseline.baseAvg,
          baseCount: baseline.baseCount,
          reviews: allForChalet,
          treatReviewsAsFullSource: false,
        });
        setRatingOverride(summary);
        onRatingUpdated?.(property.id, summary.ratingAvg, summary.ratingCount);
      } else {
        const res = await submitChaletReviewRpc(
          property.id,
          quickName,
          quickRating,
          quickComment
        );
        if (res.error || !res.data) {
          setQuickRateError(
            res.error ?? (isEn ? 'Could not save your rating right now.' : 'تعذر حفظ التقييم حالياً.')
          );
          return;
        }
        const reviewsRes = await fetchChaletReviews(property.id);
        let nextSummary: { ratingAvg: number; ratingCount: number };
        if (reviewsRes.data && reviewsRes.data.length > 0) {
          nextSummary = computeCombinedRatingSummary({
            reviews: reviewsRes.data,
            treatReviewsAsFullSource: true,
          });
        } else {
          const prevCount = Math.max(0, displayRatingCount);
          const nextCount = prevCount + 1;
          const nextAvg =
            Math.round(((displayRatingAvg * prevCount + quickRating) / nextCount) * 10) / 10;
          nextSummary = { ratingAvg: nextAvg, ratingCount: nextCount };
        }
        setRatingOverride(nextSummary);
        onRatingUpdated?.(property.id, nextSummary.ratingAvg, nextSummary.ratingCount);
      }

      setQuickName('');
      setQuickComment('');
      setQuickRating(5);
      setQuickRateSuccess(isEn ? 'Thank you! Your rating has been saved.' : 'تم تسجيل تقييمك بنجاح!');
      window.setTimeout(() => {
        setQuickRateSuccess('');
        setIsRateOpen(false);
      }, 1500);
    } finally {
      setSubmittingQuickRate(false);
    }
  };

  return (
    <article
      onClick={handleCardClick}
      className={`group flex cursor-pointer flex-col rounded-2xl border bg-white shadow-xs transition duration-300 hover:-translate-y-0.5 hover:shadow-md ${
        property.isFeatured ? 'border-[#D4A373]/80' : 'border-stone-200/70'
      }`}
    >
      {/* Interactive Swipeable aspect-[4/3] Carousel Container */}
      <div
        className="relative aspect-[4/3] w-full touch-pan-y select-none overflow-hidden rounded-t-2xl bg-stone-100"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          touchStartRef.current = null;
          setIsSwiping(false);
          setDragOffsetX(0);
        }}
      >
        {/* Horizontal LTR Slide Track for natural finger-following physics */}
        <div
          dir="ltr"
          style={{
            transform: `translate3d(calc(-${safeActiveIndex * 100}% + ${dragOffsetX}px), 0, 0)`,
            transition: isSwiping ? 'none' : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="flex h-full w-full"
        >
          {images.map((src, idx) => {
            const hasFailed = Boolean(failedSlides[idx]) || !src;
            const shouldMount = shouldMountCarouselSlide(
              idx,
              safeActiveIndex,
              totalImages,
              visitedSlides
            );
            const isLoaded = Boolean(loadedSlides[idx]);
            const responsiveImage = buildResponsiveImageAttributes(
              src,
              '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px'
            );

            return (
              <div key={`${property.id}-slide-${idx}`} className="h-full w-full shrink-0">
                {!hasFailed && responsiveImage.src ? (
                  shouldMount ? (
                    <div
                      className={`h-full w-full ${
                        isLoaded ? 'bg-stone-100' : 'animate-pulse bg-stone-200/70'
                      }`}
                    >
                      <img
                        src={responsiveImage.src}
                        srcSet={responsiveImage.srcSet}
                        sizes={responsiveImage.sizes}
                        alt={
                          isEn
                            ? `${property.title} - Photo ${idx + 1}`
                            : `${property.title} - صورة ${idx + 1}`
                        }
                        width={640}
                        height={480}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        onLoad={() =>
                          setLoadedSlides((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }))
                        }
                        onError={() =>
                          setFailedSlides((prev) => ({ ...prev, [idx]: true }))
                        }
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                    </div>
                  ) : (
                    <div aria-hidden="true" className="h-full w-full bg-stone-200/60" />
                  )
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-[#0B3954] p-4 text-white">
                    <Home className="h-10 w-10 text-[#D4A373]" />
                    <span className="mt-2 text-xs font-semibold">
                      {property.areaOrVillage || localizeGovernorate(property.governorate, lang)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Subtle Bottom Readability Gradient */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />

        {/* Top Image Badges (Max 2: Property Type + Featured) */}
        <div className="pointer-events-none absolute start-3 top-3 flex flex-wrap items-center gap-1.5">
          {property.isFeatured && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#D4A373] px-2.5 py-1 text-[11px] font-bold text-[#1F2937] shadow-xs">
              <Sparkles className="h-3 w-3" />
              {isEn ? 'Featured' : 'إعلان مُميز'}
            </span>
          )}
          <span className="rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#0B3954] shadow-xs backdrop-blur-sm">
            {localizePropertyType(property.propertyType, lang)}
          </span>
        </div>

        {/* Top-End Quick Favorite Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(property.id);
          }}
          aria-label={
            isFavorite
              ? isEn
                ? 'Remove from favorites'
                : 'إزالة من المفضلة'
              : isEn
              ? 'Add to favorites'
              : 'إضافة إلى المفضلة'
          }
          className="absolute end-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-[#1F2937] shadow-xs backdrop-blur-sm transition hover:scale-105"
        >
          <Heart
            className={`h-4 w-4 ${isFavorite ? 'fill-[#D4A373] text-[#D4A373]' : 'text-[#6B7280]'}`}
          />
        </button>

        {/* Carousel Prev / Next Arrows */}
        {totalImages > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goToSlide(safeActiveIndex - 1);
              }}
              aria-label={isEn ? 'Previous photo' : 'الصورة السابقة'}
              className="absolute right-2.5 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#0B3954] shadow-sm backdrop-blur-sm transition hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goToSlide(safeActiveIndex + 1);
              }}
              aria-label={isEn ? 'Next photo' : 'الصورة التالية'}
              className="absolute left-2.5 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#0B3954] shadow-sm backdrop-blur-sm transition hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </>
        )}

        {/* Bottom-Start Interactive Pagination Dots */}
        {totalImages > 1 && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-3 start-3 z-10 flex items-center gap-1.5 rounded-full bg-slate-900/50 px-2.5 py-1.5 backdrop-blur-xs"
            role="tablist"
            aria-label={isEn ? 'Unit photo navigation' : 'التنقل بين صور الوحدة'}
          >
            {visibleDots.map((dotIdx) => {
              const isActive = dotIdx === safeActiveIndex;
              return (
                <button
                  key={dotIdx}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={
                    isEn
                      ? `View photo ${dotIdx + 1} of ${totalImages}`
                      : `عرض الصورة ${dotIdx + 1} من ${totalImages}`
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    goToSlide(dotIdx);
                  }}
                  className={`h-1.5 rounded-full transition-all ${
                    isActive ? 'w-4 bg-[#D4A373]' : 'w-1.5 bg-white/65 hover:bg-white'
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* Bottom-End Zoom-In Detail Inspector Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsLightboxOpen(true);
          }}
          aria-label={
            isEn
              ? 'Zoom photo to inspect details and view'
              : 'تكبير الصورة للتركيز على تفاصيل الأثاث والإطلالة'
          }
          title={isEn ? 'Zoom image' : 'تكبير الصورة للمعاينة الدقيقة'}
          className="absolute bottom-2.5 end-3 z-10 inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-[#0B3954] shadow-sm backdrop-blur-sm transition hover:bg-white"
        >
          <ZoomIn className="h-3.5 w-3.5 text-[#D4A373]" />
          <span>{isEn ? 'Zoom' : 'تكبير'}</span>
          {totalImages > 1 && (
            <span className="border-s border-stone-200 ps-1.5 text-[10px] font-semibold text-[#6B7280]">
              {safeActiveIndex + 1}/{totalImages}
            </span>
          )}
        </button>
      </div>

      {/* Balanced Whitespace Card Body */}
      <div className="flex flex-1 flex-col p-5">
        {/* Single Clean Trust & Role Row (Zero Duplicates) */}
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {isDirectOwner ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              {isEn ? 'Direct Owner' : 'مالك مباشر'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#0B3954]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0B3954]">
              <Briefcase className="h-3.5 w-3.5 text-[#D4A373]" />
              {isEn ? 'Broker / Agency' : 'مكتب / وسيط'}
            </span>
          )}
          {isVerifiedByAgzStay && (
            <span
              data-testid="verified-unit-badge"
              title={
                isEn
                  ? 'Advertiser and unit details reviewed & verified'
                  : 'تمت مراجعة وتوثيق بيانات المعلن والوحدة'
              }
              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800"
            >
              <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>{isEn ? 'Verified' : 'موثّق'}</span>
            </span>
          )}
          {isResortAmbassador && (
            <span
              data-testid="resort-ambassador-badge"
              title={
                isEn
                  ? 'Certified Area Expert with verified identity and active Pro plan'
                  : 'وسيط / مكتب معتمد في المنطقة بباقة احترافية وهوية موثقة'
              }
              className="inline-flex items-center gap-1 rounded-full border border-[#D4A373] bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B3954]"
            >
              <Award className="h-3.5 w-3.5 text-[#D4A373]" />
              <span>{isEn ? 'Area Expert' : 'خبير المنطقة'}</span>
            </span>
          )}
          {freshness.isRecentlyConfirmed && (
            <span
              data-testid="recently-confirmed-badge"
              title={freshness.statusLabel}
              className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800"
            >
              <Check className="h-3 w-3 text-teal-600" />
              <span>{isEn ? 'Recently Confirmed' : 'تم تحديث التوافر حديثاً'}</span>
            </span>
          )}
        </div>

        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-base font-bold leading-snug text-[#1F2937] transition group-hover:text-[#0B3954]">
            {property.title}
          </h3>
        </div>

        {/* Visual Star Rating Summary & Inline Quick-Rate Trigger */}
        <div
          onClick={(e) => e.stopPropagation()}
          data-testid="card-rating-bar"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5"
        >
          <StarRatingDisplay
            ratingAvg={displayRatingAvg}
            ratingCount={displayRatingCount}
            size="sm"
          />
          <button
            type="button"
            data-testid="card-rate-toggle"
            aria-expanded={isRateOpen}
            onClick={(e) => {
              e.stopPropagation();
              setQuickRateError('');
              setQuickRateSuccess('');
              setIsRateOpen((prev) => !prev);
            }}
            className="inline-flex min-h-[28px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3954] shadow-2xs ring-1 ring-stone-200/80 transition hover:bg-[#FAF6F0] hover:ring-[#D4A373]"
          >
            {isRateOpen ? (
              <>
                <X className="h-3 w-3 text-[#6B7280]" />
                <span>{isEn ? 'Close' : 'إغلاق'}</span>
              </>
            ) : (
              <>
                <Star className="h-3 w-3 fill-[#D4A373] text-[#D4A373]" />
                <span>{isEn ? 'Rate Unit' : 'قيّم الوحدة'}</span>
              </>
            )}
          </button>
        </div>

        {isRateOpen && (
          <form
            data-testid="card-rate-panel"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleQuickRateSubmit}
            className="mt-2.5 space-y-2.5 rounded-xl border border-[#D4A373]/70 bg-[#FAF6F0] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#0B3954]">
                {isEn ? 'Your rating:' : 'تقييمك للوحدة:'}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsRateOpen(false);
                }}
                aria-label={isEn ? 'Close rating panel' : 'إغلاق لوحة التقييم'}
                className="rounded-md p-1 text-[#6B7280] hover:bg-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <StarRatingPicker
              value={quickRating}
              onChange={setQuickRating}
              size="sm"
              disabled={submittingQuickRate}
            />

            <input
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder={isEn ? 'Your name (e.g. Ahmed Ali)' : 'اسمك (مثال: أحمد علي)'}
              className="h-9 w-full rounded-lg border border-stone-200/80 bg-white px-2.5 text-xs text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
            />

            <input
              type="text"
              maxLength={300}
              value={quickComment}
              onChange={(e) => setQuickComment(e.target.value)}
              placeholder={
                isEn
                  ? 'Share your experience & location notes (optional)'
                  : 'رأيك في الإقامة والموقع (اختياري)'
              }
              className="h-9 w-full rounded-lg border border-stone-200/80 bg-white px-2.5 text-xs text-[#1F2937] focus:border-[#0B3954] focus:outline-none"
            />

            {quickRateError && (
              <p className="text-[11px] font-semibold text-red-700" role="alert">
                {quickRateError}
              </p>
            )}
            {quickRateSuccess && (
              <p className="text-[11px] font-semibold text-emerald-700" role="status">
                {quickRateSuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={submittingQuickRate}
              className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B3954] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#082B40] disabled:opacity-60"
            >
              {submittingQuickRate && <RefreshCw className="h-3 w-3 animate-spin" />}
              <span>
                {submittingQuickRate
                  ? isEn
                    ? 'Saving...'
                    : 'جاري الحفظ...'
                  : isEn
                  ? 'Submit Rating'
                  : 'إرسال التقييم'}
              </span>
            </button>
          </form>
        )}

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#D4A373]" />
            <span className="line-clamp-1 font-medium">{locationDisplay}</span>
          </span>
          {onOpenHostProfile && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenHostProfile(property);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FAF9F6] px-2 py-0.5 text-[11px] font-semibold text-[#0B3954] transition hover:bg-[#D4A373]/20"
            >
              <span>{property.ownerName}</span>
            </button>
          )}
        </div>

        {/* Consistent Specs Row */}
        <div className="mt-4 flex flex-wrap items-center gap-3 border-y border-stone-200/70 py-2.5 text-xs font-medium text-[#6B7280]">
          <span className="inline-flex items-center gap-1">
            <BedDouble className="h-3.5 w-3.5 text-[#0B3954]" />
            {formatNum(property.bedrooms, lang)} {isEn ? 'Beds' : 'غرف'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Bath className="h-3.5 w-3.5 text-[#0B3954]" />
            {formatNum(property.bathrooms, lang)} {isEn ? 'Baths' : 'حمام'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5 text-[#0B3954]" />
            {formatNum(property.maxGuests, lang)} {isEn ? 'Guests' : 'أفراد'}
          </span>
          {(property.areaSqm ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1">
              <Ruler className="h-3.5 w-3.5 text-[#D4A373]" />
              {formatNum(property.areaSqm!, lang)} {isEn ? 'm²' : 'م²'}
            </span>
          )}
        </div>

        {/* Clear Price + Consistent Actions */}
        <div className="mt-auto flex items-end justify-between gap-2 pt-4">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-bold text-[#0B3954]">
                {formatCurrency(property.pricePerNight, lang)}
              </span>
              <span className="text-xs font-semibold text-[#6B7280]">/ {periodWord}</span>
            </div>
            {!isMonthlyOnlyProperty(property) && (property.weekendPrice ?? 0) > 0 && (
              <span className="mt-0.5 block text-[11px] font-semibold text-[#9A7B4F]">
                {isEn ? 'Weekend:' : 'الويك إند:'} {formatCurrency(property.weekendPrice!, lang)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {onToggleShortlist && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleShortlist(property.id);
                }}
                aria-pressed={isShortlisted}
                aria-label={
                  isShortlisted
                    ? isEn
                      ? 'Remove from Smart Shortlist'
                      : 'إزالة من رابط الترشيح الذكي'
                    : isEn
                    ? 'Add to Smart Shortlist'
                    : 'أضف لرابط الترشيح الذكي'
                }
                title={
                  isShortlisted
                    ? isEn
                      ? 'In Smart Shortlist'
                      : 'مضاف لرابط الترشيح'
                    : isEn
                    ? 'Add to Smart Shortlist Link'
                    : 'إضافة لرابط الترشيح الذكي للبروكر'
                }
                className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                  isShortlisted
                    ? 'border-[#0B3954] bg-[#0B3954] text-white'
                    : 'border-stone-200/80 bg-white text-[#6B7280] hover:border-[#D4A373] hover:text-[#0B3954]'
                }`}
              >
                {isShortlisted ? (
                  <Check className="h-4 w-4 text-[#D4A373]" />
                ) : (
                  <ListPlus className="h-4 w-4 text-[#0B3954]" />
                )}
              </button>
            )}
            {onToggleCompare && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCompare(property.id);
                }}
                aria-pressed={isCompared}
                aria-label={
                  isCompared
                    ? isEn
                      ? 'Remove from comparison'
                      : 'إزالة من المقارنة'
                    : isEn
                    ? 'Add to comparison'
                    : 'أضف للمقارنة'
                }
                title={
                  isCompared
                    ? isEn
                      ? 'Remove from comparison'
                      : 'إزالة من المقارنة'
                    : isEn
                    ? 'Compare (up to 3 units)'
                    : 'أضف للمقارنة (حتى ٣ وحدات)'
                }
                className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                  isCompared
                    ? 'border-[#D4A373] bg-[#FAF6F0] text-[#0B3954]'
                    : 'border-stone-200/80 bg-white text-[#6B7280] hover:border-[#D4A373] hover:text-[#0B3954]'
                }`}
              >
                {isCompared ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <GitCompareArrows className="h-4 w-4 text-[#D4A373]" />
                )}
              </button>
            )}
            <ShareChaletButton chalet={property} variant="card" label={isEn ? 'WhatsApp' : 'واتساب'} />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(property);
              }}
              className="min-h-[40px] rounded-xl bg-[#0B3954] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#082B40]"
            >
              {isEn ? 'Details' : 'عرض التفاصيل'}
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Interactive Zoom & Pan Lightbox */}
      {isLightboxOpen && (
        <ImageLightboxModal
          images={images.filter(Boolean)}
          title={property.title}
          initialIndex={safeActiveIndex}
          onIndexChange={(nextIdx) => setActiveIndex(nextIdx)}
          onClose={() => setIsLightboxOpen(false)}
        />
      )}
    </article>
  );
}
