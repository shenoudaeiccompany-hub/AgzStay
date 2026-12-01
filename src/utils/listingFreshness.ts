export interface ListingFreshnessInfo {
  hasTimestamp: boolean;
  daysSinceUpdate: number;
  isStale: boolean;
  formattedDate: string;
  statusLabel: string;
}

export const STALE_LISTING_THRESHOLD_DAYS = 30;

export function getListingFreshnessInfo(
  updatedAt?: string | null,
  createdAt?: string | null,
  nowMs: number = Date.now(),
  lang: 'ar' | 'en' = 'ar'
): ListingFreshnessInfo {
  const isEn = lang === 'en';
  const effectiveRaw = updatedAt || createdAt || '';
  if (!effectiveRaw) {
    return {
      hasTimestamp: false,
      daysSinceUpdate: 0,
      isStale: false,
      formattedDate: isEn ? 'Not recorded' : 'غير مسجل بعد',
      statusLabel: isEn
        ? 'Confirm pricing & availability periodically'
        : 'يُفضل تأكيد تحديث الأسعار والتوافر دورياً',
    };
  }

  const parsedMs = new Date(effectiveRaw).getTime();
  if (!Number.isFinite(parsedMs)) {
    return {
      hasTimestamp: false,
      daysSinceUpdate: 0,
      isStale: false,
      formattedDate: isEn ? 'Not recorded' : 'غير مسجل بعد',
      statusLabel: isEn
        ? 'Confirm pricing & availability periodically'
        : 'يُفضل تأكيد تحديث الأسعار والتوافر دورياً',
    };
  }

  const diffMs = Math.max(0, nowMs - parsedMs);
  const daysSinceUpdate = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const isStale = daysSinceUpdate > STALE_LISTING_THRESHOLD_DAYS;

  let formattedDate = '';
  try {
    formattedDate = new Intl.DateTimeFormat(isEn ? 'en-US' : 'ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(parsedMs));
  } catch {
    formattedDate = new Date(parsedMs).toISOString().slice(0, 10);
  }

  const formattedDays = daysSinceUpdate.toLocaleString(isEn ? 'en-US' : 'ar-EG');
  const statusLabel = isEn
    ? isStale
      ? `Not updated for ${formattedDays} days — refresh calendar & prices`
      : daysSinceUpdate === 0
      ? 'Updated today'
      : `Updated ${formattedDays} day${daysSinceUpdate === 1 ? '' : 's'} ago`
    : isStale
    ? `لم يتم التحديث منذ ${formattedDays} يوماً — يُنصح بتحديث التقويم والأسعار`
    : daysSinceUpdate === 0
    ? 'محدّث اليوم'
    : daysSinceUpdate <= 7
    ? `محدّث منذ ${formattedDays} أيام`
    : `آخر تحديث قبل ${formattedDays} يوماً`;

  return {
    hasTimestamp: true,
    daysSinceUpdate,
    isStale,
    formattedDate,
    statusLabel,
  };
}
