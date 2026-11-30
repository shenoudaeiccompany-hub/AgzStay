import { useState } from 'react';
import { Star } from 'lucide-react';
import { getArabicRatingLabel } from '@/utils/chaletRatings';
import { formatNum } from '@/utils/i18nHelpers';
import { useLanguage } from '@/utils/useLanguage';

function getEnglishRatingLabel(rating: number): string {
  switch (Math.round(rating)) {
    case 5:
      return 'Exceptional';
    case 4:
      return 'Very Good';
    case 3:
      return 'Good';
    case 2:
      return 'Fair';
    case 1:
      return 'Needs Improvement';
    default:
      return 'Not Rated';
  }
}

interface StarRatingDisplayProps {
  ratingAvg?: number;
  ratingCount?: number;
  size?: 'sm' | 'md' | 'lg';
  showCountText?: boolean;
  showEmptyLabel?: boolean;
}

export function StarRatingDisplay({
  ratingAvg = 0,
  ratingCount = 0,
  size = 'sm',
  showCountText = true,
  showEmptyLabel = true,
}: StarRatingDisplayProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const hasRatings = ratingCount > 0 && ratingAvg > 0;
  const clampedAvg = hasRatings ? Math.max(0, Math.min(5, ratingAvg)) : 0;

  const iconClass =
    size === 'lg' ? 'h-5 w-5' : size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <div
      className="inline-flex flex-wrap items-center gap-1.5"
      aria-label={
        hasRatings
          ? isEn
            ? `Average rating ${clampedAvg.toFixed(1)} out of 5 based on ${ratingCount} reviews`
            : `متوسط التقييم ${clampedAvg.toFixed(1)} من 5 بناءً على ${ratingCount} تقييم`
          : isEn
          ? 'New listing with no reviews yet'
          : 'وحدة جديدة بدون تقييمات بعد'
      }
    >
      <div className="inline-flex items-center gap-0.5" dir="ltr">
        {[1, 2, 3, 4, 5].map((index) => {
          const fillRatio = Math.max(0, Math.min(1, clampedAvg - (index - 1)));
          const fillPercent = Math.round(fillRatio * 100);
          return (
            <span key={index} className="relative inline-flex shrink-0">
              <Star className={`${iconClass} text-stone-300`} />
              {fillPercent > 0 && (
                <span
                  className="absolute inset-y-0 left-0 overflow-hidden"
                  style={{ width: `${fillPercent}%` }}
                >
                  <Star className={`${iconClass} fill-[#C5A880] text-[#C5A880]`} />
                </span>
              )}
            </span>
          );
        })}
      </div>

      {hasRatings ? (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1E3A5F]">
          <span>{clampedAvg.toFixed(1)}</span>
          {showCountText && (
            <span className="text-[11px] font-medium text-[#6B7280]">
              {isEn
                ? `(${formatNum(ratingCount, lang)} ${ratingCount === 1 ? 'review' : 'reviews'})`
                : `(${formatNum(ratingCount, lang)} ${ratingCount === 1 ? 'تقييم' : 'تقييمات'})`}
            </span>
          )}
        </span>
      ) : (
        showEmptyLabel && (
          <span className="text-[11px] font-semibold text-[#6B7280]">
            {isEn ? 'New • No reviews' : 'جديد • بلا تقييمات'}
          </span>
        )
      )}
    </div>
  );
}

interface StarRatingPickerProps {
  value: number;
  onChange: (rating: number) => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
  showLabel?: boolean;
}

export function StarRatingPicker({
  value,
  onChange,
  size = 'md',
  disabled = false,
  showLabel = true,
}: StarRatingPickerProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [hovered, setHovered] = useState<number | null>(null);
  const activeRating = hovered ?? value;
  const iconClass = size === 'sm' ? 'h-4 w-4' : 'h-6 w-6';
  const btnPadding = size === 'sm' ? 'min-h-[36px] min-w-[34px] p-1' : 'min-h-[42px] min-w-[40px] p-1.5';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className="inline-flex items-center gap-0.5 rounded-xl border border-stone-200/80 bg-white px-1.5 py-0.5"
        role="group"
        aria-label={isEn ? 'Choose star rating' : 'اختيار التقييم بالنجوم'}
        onMouseLeave={() => setHovered(null)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const isFilled = star <= activeRating;
          const label = isEn ? getEnglishRatingLabel(star) : getArabicRatingLabel(star);
          return (
            <button
              key={star}
              type="button"
              disabled={disabled}
              onMouseEnter={() => setHovered(star)}
              onFocus={() => setHovered(star)}
              onBlur={() => setHovered(null)}
              onClick={() => onChange(star)}
              aria-label={isEn ? `${star} out of 5 stars - ${label}` : `${star} من 5 نجوم - ${label}`}
              aria-pressed={star === value}
              className={`inline-flex items-center justify-center rounded-lg transition hover:scale-110 disabled:opacity-60 ${btnPadding}`}
            >
              <Star
                className={`${iconClass} transition-colors ${
                  isFilled ? 'fill-[#C5A880] text-[#C5A880]' : 'text-stone-300'
                }`}
              />
            </button>
          );
        })}
      </div>

      {showLabel && (
        <span className="inline-flex items-center rounded-full bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F]">
          {isEn
            ? `${getEnglishRatingLabel(activeRating)} (${formatNum(activeRating, lang)}/5)`
            : `${getArabicRatingLabel(activeRating)} (${formatNum(activeRating, lang)}/٥)`}
        </span>
      )}
    </div>
  );
}
