import { resolveCoordinatesForLocation } from '@/data/egyptLocations';
import {
  SUBSCRIPTION_PLANS,
  getSubscriptionPlanById,
  normalizeEgyptianPhone,
} from '@/data/subscriptions';
import { isSupabaseConfigured, requireSupabase, supabase } from '@/lib/supabase';
import type {
  AdminOwnerSummary,
  AdvertiserRoleLabel,
  AdvertiserTypeCode,
  AiLeadInquiryRecord,
  AiLeadInquiryStatus,
  AmenityId,
  AuditLogRecord,
  AuthUserSummary,
  BookingAuditEvent,
  BookingRecord,
  BookingStatus,
  BrokerCatalogProfile,
  Chalet,
  ChaletIcalSettings,
  ChaletPricingRuleInput,
  ChaletRevealStat,
  ChaletReviewRecord,
  ChaletViewStat,
  CoBrokeringMarketplaceItem,
  CoBrokeringSetting,
  DepositType,
  FilterState,
  ListingAvailabilityStatus,
  ListingReportRecord,
  ListingReportStatus,
  MySubscriptionSummary,
  NotificationType,
  NotificationWebhookConfig,
  OwnerRevealStats,
  OwnerVerificationRecord,
  OwnerVerificationStatus,
  OwnerViewAnalytics,
  PendingSubscriptionInfo,
  ProfileRole,
  PropertyType,
  RentalDuration,
  RentalRequestOfferRecord,
  RentalRequestRecord,
  RentalRequestStatus,
  RouteSection,
  ServerBookingQuote,
  SubscriptionPlan,
  SubscriptionPlanId,
  SubscriptionRecord,
  SubscriptionStatus,
  SupportTicketCategory,
  SupportTicketRecord,
  SupportTicketStatus,
  UserNotificationRecord,
  UserProfile,
  VerificationDocumentType,
} from '@/types/chalet';
import { MESSAGES, extractErrorCodeKey, formatSupabaseError } from '@/utils/arabicErrors';
import { compressImageWithStats } from '@/utils/imageCompression';
import { extractChaletFeesFromRules } from '@/utils/chaletFilters';

export type RepoResult<T> =
  | { data: T; error: null; errorCode?: undefined }
  | { data: null; error: string; errorCode?: string };

const STORAGE_KEYS = {
  favorites: 'agzstay_favorites_v2',
  pwaDismissed: 'agzstay_pwa_dismissed_v2',
  localRentalRequests: 'agzstay_local_rental_requests_v1',
  localChaletInteractions: 'agzstay_local_interactions_v1',
} as const;

export const agzstayStorageKeys = STORAGE_KEYS;

export function migrateLegacyStorageKeys(): void {
  try {
    const legacyFav = localStorage.getItem('agzstay_favorites_v1');
    if (legacyFav && !localStorage.getItem(STORAGE_KEYS.favorites)) {
      localStorage.setItem(STORAGE_KEYS.favorites, legacyFav);
    }
    // Remove deprecated insecure local sessions from earlier versions
    localStorage.removeItem('agzstay_owner_session_v2');
    sessionStorage.removeItem('agzstay_admin_pin_ok_v2');
  } catch {
    // Ignore storage access restrictions
  }
}

export function loadLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function saveLocalJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function isValidEgyptianMobile(rawPhone: string): boolean {
  const normalized = normalizeEgyptianPhone(rawPhone);
  return /^01[0125]\d{8}$/.test(normalized);
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const RECEIPT_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function sanitizeFileName(rawName: string, forcedExt?: string): string {
  const baseOnly = rawName.split(/[/\\]/).pop() ?? 'file';
  const dotIdx = baseOnly.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? baseOnly.slice(0, dotIdx) : baseOnly;
  const rawExt = dotIdx > 0 ? baseOnly.slice(dotIdx + 1) : '';
  const safeBase =
    rawBase
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40) || 'asset';
  const safeExt =
    forcedExt ||
    rawExt
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 8) ||
    'bin';
  return `${safeBase}.${safeExt}`;
}

function normalizePropertyType(raw: unknown): PropertyType {
  const val = String(raw ?? '').trim();
  switch (val) {
    case 'شقة مفروشة':
    case 'furnished-apartment':
      return 'شقة مفروشة';
    case 'شقة فاضية':
    case 'unfurnished-apartment':
      return 'شقة فاضية';
    case 'شاليه':
    case 'chalet':
    case 'ground-garden':
      return 'شاليه';
    case 'فيلا':
    case 'villa':
    case 'duplex':
      return 'فيلا';
    case 'استوديو':
    case 'studio':
      return 'استوديو';
    default:
      return 'شاليه';
  }
}

function normalizeAdvertiserRole(raw: unknown): AdvertiserRoleLabel {
  const val = String(raw ?? '').trim();
  if (val === 'مكتب / وسيط' || val === 'broker') {
    return 'مكتب / وسيط';
  }
  return 'مالك مباشر';
}

function normalizeDepositType(raw: unknown): DepositType {
  const val = String(raw ?? '').trim();
  if (val === 'fixed' || val === 'ج.م') {
    return 'fixed';
  }
  return 'percent';
}

function mapChaletFromRow(row: Record<string, unknown>, ownerPhoneOverride?: string): Chalet {
  const governorate = String(row.governorate ?? row.destination_label ?? 'القاهرة');
  const city = String(row.city ?? row.area ?? '');
  const areaOrVillage = String(row.area_or_village ?? row.resort ?? '');
  const rawCoords = row.coordinates as { lat?: unknown; lng?: unknown } | null | undefined;
  const parsedLat = Number(rawCoords?.lat);
  const parsedLng = Number(rawCoords?.lng);
  const fallbackCoords = resolveCoordinatesForLocation(governorate, city);

  const depositValueRaw =
    row.deposit_value !== undefined && row.deposit_value !== null
      ? Number(row.deposit_value)
      : row.fixed_deposit_amount !== undefined && row.fixed_deposit_amount !== null
      ? Number(row.fixed_deposit_amount)
      : row.down_payment_percent !== undefined && row.down_payment_percent !== null
      ? Number(row.down_payment_percent)
      : 0;

  const rawRules = Array.isArray(row.rules) ? (row.rules as string[]) : [];
  const parsedFees = extractChaletFeesFromRules(rawRules);

  const weekendPriceRaw =
    row.weekend_price_per_night ?? row.weekend_price;
  const seasonalPriceRaw =
    row.peak_price_per_night ?? row.seasonal_price;
  const cleaningFeeRaw =
    row.cleaning_fee !== undefined && row.cleaning_fee !== null
      ? Number(row.cleaning_fee)
      : parsedFees.cleaningFee;
  const securityDepositRaw =
    row.security_deposit !== undefined && row.security_deposit !== null
      ? Number(row.security_deposit)
      : parsedFees.securityDeposit;

  const rawViewType = typeof row.view_type === 'string' ? row.view_type.trim() : '';
  const viewType: Chalet['viewType'] =
    rawViewType === 'beachfront' ||
    rawViewType === 'sea-view' ||
    rawViewType === 'compound-pool'
      ? rawViewType
      : undefined;

  const rawGuestType = typeof row.guest_type === 'string' ? row.guest_type.trim() : '';
  const guestType: Chalet['guestType'] =
    rawGuestType === 'families_only' ||
    rawGuestType === 'youth_allowed' ||
    rawGuestType === 'mixed' ||
    rawGuestType === 'family' ||
    rawGuestType === 'youth' ||
    rawGuestType === 'all'
      ? rawGuestType
      : undefined;

  return {
    id: String(row.id),
    ownerId: row.owner_id ? String(row.owner_id) : undefined,
    isDemo: false,
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    governorate,
    city,
    areaOrVillage,
    propertyType: normalizePropertyType(row.property_type ?? row.unit_type),
    advertiserRole: normalizeAdvertiserRole(row.advertiser_role ?? row.owner_role_type),
    ownerName: String(row.owner_name ?? 'معلن AgzStay'),
    ownerPhone: ownerPhoneOverride,
    isFeatured: Boolean(row.is_featured ?? row.featured ?? false),
    ownerVerified: Boolean(row.owner_verified ?? false),
    verifiedLivePhotos:
      row.verified_live_photos !== undefined && row.verified_live_photos !== null
        ? Boolean(row.verified_live_photos)
        : undefined,
    guestType,
    viewType,
    includesPasses:
      row.includes_passes !== undefined && row.includes_passes !== null
        ? Boolean(row.includes_passes)
        : undefined,
    icalImportUrl: row.ical_import_url ? String(row.ical_import_url) : undefined,
    allowCoBrokering:
      row.allow_cobrokering !== undefined && row.allow_cobrokering !== null
        ? Boolean(row.allow_cobrokering)
        : undefined,
    cobrokerCommission:
      row.cobroker_commission !== undefined && row.cobroker_commission !== null
        ? Number(row.cobroker_commission)
        : undefined,
    depositType: normalizeDepositType(row.deposit_type),
    depositValue: Number.isFinite(depositValueRaw) ? depositValueRaw : 0,
    pricePerNight: Number(row.price_per_night ?? 0),
    weekendPrice:
      weekendPriceRaw !== undefined && weekendPriceRaw !== null && Number(weekendPriceRaw) > 0
        ? Number(weekendPriceRaw)
        : undefined,
    seasonalPrice:
      seasonalPriceRaw !== undefined && seasonalPriceRaw !== null && Number(seasonalPriceRaw) > 0
        ? Number(seasonalPriceRaw)
        : undefined,
    monthlyPrice:
      row.monthly_price !== undefined && row.monthly_price !== null
        ? Number(row.monthly_price)
        : undefined,
    cleaningFee: Number.isFinite(cleaningFeeRaw) && cleaningFeeRaw > 0 ? cleaningFeeRaw : undefined,
    securityDeposit:
      Number.isFinite(securityDepositRaw) && securityDepositRaw > 0 ? securityDepositRaw : undefined,
    bedrooms: Number(row.bedrooms ?? 1),
    bathrooms: Number(row.bathrooms ?? 1),
    areaSqm:
      row.area_sqm !== undefined && row.area_sqm !== null ? Number(row.area_sqm) : undefined,
    maxGuests: Number(row.max_guests ?? 2),
    beachDistanceMeters:
      row.beach_distance_meters !== undefined && row.beach_distance_meters !== null
        ? Number(row.beach_distance_meters)
        : undefined,
    coordinates: {
      lat: Number.isFinite(parsedLat) ? parsedLat : fallbackCoords.lat,
      lng: Number.isFinite(parsedLng) ? parsedLng : fallbackCoords.lng,
    },
    images: Array.isArray(row.images) ? (row.images as string[]) : [],
    amenities: Array.isArray(row.amenities) ? (row.amenities as AmenityId[]) : [],
    blockedDates: Array.isArray(row.blocked_dates) ? (row.blocked_dates as string[]) : [],
    rules: rawRules,
    availabilityStatus: (row.availability_status as ListingAvailabilityStatus) ?? 'active',
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
    lastConfirmedAt: row.last_confirmed_at ? String(row.last_confirmed_at) : undefined,
    isSuspended: row.is_suspended !== undefined ? Boolean(row.is_suspended) : undefined,
    viewsCount:
      row.views_count !== undefined && row.views_count !== null ? Number(row.views_count) : undefined,
    revealsCount:
      row.reveals_count !== undefined && row.reveals_count !== null
        ? Number(row.reveals_count)
        : undefined,
    whatsappClicks:
      row.whatsapp_clicks !== undefined && row.whatsapp_clicks !== null
        ? Number(row.whatsapp_clicks)
        : undefined,
  };
}

function mapProfileFromRow(row: Record<string, unknown>): UserProfile {
  const roleRaw = String(row.role ?? 'guest');
  const role: ProfileRole =
    roleRaw === 'admin' || roleRaw === 'owner' ? roleRaw : 'guest';
  const advRaw = String(row.advertiser_type ?? 'owner');
  const advertiserType: AdvertiserTypeCode = advRaw === 'broker' ? 'broker' : 'owner';

  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    phone: String(row.phone ?? ''),
    advertiserType,
    role,
    verificationStatus: row.verification_status ? String(row.verification_status) : undefined,
    isSuspended: row.is_suspended !== undefined ? Boolean(row.is_suspended) : undefined,
    suspendedReason: row.suspended_reason ? String(row.suspended_reason) : undefined,
    suspendedAt: row.suspended_at ? String(row.suspended_at) : undefined,
  };
}

function mapSubscriptionFromRow(
  row: Record<string, unknown>,
  profileMap?: Map<string, { name?: string; phone?: string }>
): SubscriptionRecord {
  const statusRaw = String(row.status ?? 'pending');
  const status: SubscriptionStatus =
    statusRaw === 'active' || statusRaw === 'rejected' || statusRaw === 'expired'
      ? statusRaw
      : 'pending';
  const planId = String(row.plan_id ?? 'free');
  const fallbackPlan = getSubscriptionPlanById(planId as SubscriptionPlanId);
  const userId = row.user_id
    ? String(row.user_id)
    : row.owner_id
    ? String(row.owner_id)
    : undefined;
  const profileInfo = userId ? profileMap?.get(userId) : undefined;

  return {
    id: String(row.id),
    userId,
    ownerName: String(row.owner_name ?? profileInfo?.name ?? 'معلن AgzStay'),
    ownerPhone: String(row.owner_phone ?? profileInfo?.phone ?? ''),
    planId,
    planName: String(row.plan_name ?? fallbackPlan.name),
    price: Number(row.price ?? fallbackPlan.price),
    maxUnits: Number(row.max_units ?? fallbackPlan.maxUnits),
    receiptPath: row.receipt_path ? String(row.receipt_path) : undefined,
    receiptUrl: row.receipt_url ? String(row.receipt_url) : undefined,
    status,
    adminNote: row.admin_note
      ? String(row.admin_note)
      : row.note
      ? String(row.note)
      : undefined,
    expiresAt: row.expires_at ? String(row.expires_at) : undefined,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
  };
}

function mapPlanFromRow(row: Record<string, unknown>): SubscriptionPlan {
  const id = String(row.id ?? 'free') as SubscriptionPlanId;
  const fallback = getSubscriptionPlanById(id);
  let features: string[] = fallback.features;
  if (Array.isArray(row.features)) {
    features = row.features.map((f) => String(f)).filter(Boolean);
  } else if (typeof row.features === 'string') {
    try {
      const parsed = JSON.parse(row.features);
      if (Array.isArray(parsed)) {
        features = parsed.map((f) => String(f)).filter(Boolean);
      }
    } catch {
      // keep fallback features
    }
  }

  return {
    id,
    name: String(row.name ?? fallback.name),
    badge: String(row.badge ?? fallback.badge),
    price: Number(row.price ?? fallback.price),
    maxUnits: Number(row.max_units ?? fallback.maxUnits),
    features,
    isFeaturedEligible: Boolean(
      row.is_featured_eligible ?? row.featured_eligible ?? row.is_featured ?? fallback.isFeaturedEligible
    ),
    priorityLabel: String(row.priority_label ?? fallback.priorityLabel),
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : undefined,
  };
}

// ---------- Supabase Auth & Profiles (`006_secure_v2.sql`) ----------

export async function getCurrentAuthUser(): Promise<AuthUserSummary | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (!error && data?.user) {
      return {
        id: data.user.id,
        email: data.user.email ?? '',
      };
    }
    const sessionRes = await supabase.auth.getSession();
    const sessionUser = sessionRes.data?.session?.user;
    if (sessionUser) {
      return {
        id: sessionUser.id,
        email: sessionUser.email ?? '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function onAuthStateChange(
  callback: (user: AuthUserSummary | null, event?: string) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {};
  }
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    const u = session?.user;
    callback(u ? { id: u.id, email: u.email ?? '' } : null, event);
  });
  return () => data.subscription.unsubscribe();
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<RepoResult<AuthUserSummary>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.user) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تسجيل الدخول. تأكد من البريد الإلكتروني وكلمة المرور.'),
      };
    }
    return {
      data: { id: data.user.id, email: data.user.email ?? email.trim() },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إتمام تسجيل الدخول.'),
    };
  }
}

export function isAndroidWebViewOrigin(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      window.location.origin.includes('appassets.androidplatform.net')
    );
  } catch {
    return false;
  }
}

export function resolveAuthRedirectUrl(redirectPath = '/owner'): string | undefined {
  const cleanPath = redirectPath.startsWith('/') ? redirectPath : `/${redirectPath}`;
  try {
    if (
      typeof window !== 'undefined' &&
      window.location.origin.startsWith('http') &&
      !window.location.origin.includes('appassets.androidplatform.net')
    ) {
      return `${window.location.origin}${cleanPath}`;
    }
  } catch {
    // ignore window origin access issues
  }

  const configuredPublicOrigin = (import.meta.env.VITE_PUBLIC_SITE_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  if (configuredPublicOrigin.startsWith('https://') || configuredPublicOrigin.startsWith('http://')) {
    return `${configuredPublicOrigin}${cleanPath}`;
  }
  return undefined;
}

export async function signInWithGoogleOAuth(
  redirectPath = '/owner'
): Promise<RepoResult<boolean>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'تسجيل الدخول عبر Google متاح عند ربط Supabase في البيئة.' };
  }
  try {
    const redirectTo = resolveAuthRedirectUrl(redirectPath);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        ...(redirectTo ? { redirectTo } : {}),
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر فتح تسجيل الدخول عبر Google. تأكد من تفعيل مزوّد Google OAuth في Supabase.'),
      };
    }
    return { data: true, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر الاتصال بخدمة تسجيل الدخول عبر Google.'),
    };
  }
}

export async function signUpOwnerAccount(payload: {
  email: string;
  password: string;
  name: string;
  phone: string;
  advertiserType: AdvertiserTypeCode;
}): Promise<RepoResult<{ user: AuthUserSummary; needsEmailConfirmation: boolean }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }

  const normalizedPhone = normalizeEgyptianPhone(payload.phone);
  if (!isValidEgyptianMobile(normalizedPhone)) {
    return { data: null, error: MESSAGES.phone_invalid, errorCode: 'phone_invalid' };
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email: payload.email.trim(),
      password: payload.password,
      options: {
        data: {
          name: payload.name.trim(),
          phone: normalizedPhone,
          advertiser_type: payload.advertiserType,
        },
      },
    });

    if (error || !data.user) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إنشاء الحساب الجديد.'),
      };
    }

    const summary: AuthUserSummary = {
      id: data.user.id,
      email: data.user.email ?? payload.email.trim(),
    };

    if (data.session) {
      await updateMyProfile({
        name: payload.name.trim(),
        phone: normalizedPhone,
        advertiserType: payload.advertiserType,
      });
      await ensureOwnerRole(payload.advertiserType);
    }

    return {
      data: {
        user: summary,
        needsEmailConfirmation: !data.session,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إنشاء الحساب.'),
    };
  }
}

export async function signUpRenterAccount(payload: {
  email: string;
  password: string;
  name: string;
  phone: string;
}): Promise<RepoResult<{ user: AuthUserSummary; needsEmailConfirmation: boolean }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }

  const normalizedPhone = normalizeEgyptianPhone(payload.phone);
  if (!isValidEgyptianMobile(normalizedPhone)) {
    return { data: null, error: MESSAGES.phone_invalid, errorCode: 'phone_invalid' };
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email: payload.email.trim(),
      password: payload.password,
      options: {
        data: {
          name: payload.name.trim(),
          phone: normalizedPhone,
          advertiser_type: 'owner',
        },
      },
    });

    if (error || !data.user) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إنشاء الحساب الجديد.'),
      };
    }

    const summary: AuthUserSummary = {
      id: data.user.id,
      email: data.user.email ?? payload.email.trim(),
    };

    if (data.session) {
      await updateMyProfile({
        name: payload.name.trim(),
        phone: normalizedPhone,
        advertiserType: 'owner',
      });
    }

    return {
      data: {
        user: summary,
        needsEmailConfirmation: !data.session,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إنشاء الحساب.'),
    };
  }
}

export async function sendPasswordResetEmail(
  email: string,
  redirectPath = '/owner'
): Promise<RepoResult<boolean>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }
  const trimmedEmail = email.trim();
  if (!trimmedEmail || !trimmedEmail.includes('@')) {
    return { data: null, error: 'يرجى إدخال بريد إلكتروني صحيح.' };
  }

  try {
    const redirectTo = resolveAuthRedirectUrl(redirectPath);

    const { error } = await supabase.auth.resetPasswordForEmail(
      trimmedEmail,
      redirectTo ? { redirectTo } : undefined
    );
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إرسال رابط استعادة كلمة المرور.'),
      };
    }
    return { data: true, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إرسال رابط استعادة كلمة المرور.'),
    };
  }
}

export async function updateMyPassword(newPassword: string): Promise<RepoResult<boolean>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }
  if (newPassword.length < 6) {
    return { data: null, error: 'كلمة المرور يجب أن تتكون من ٦ أحرف على الأقل.' };
  }
  try {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحديث كلمة المرور الآن.'),
      };
    }
    return { data: true, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحديث كلمة المرور الآن.'),
    };
  }
}

export async function signOutAuth(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // ignore
  }
}

export async function fetchMyProfile(): Promise<RepoResult<UserProfile | null>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const extRes = await supabase
      .from('profiles')
      .select('id, name, phone, advertiser_type, role, verification_status, is_suspended, suspended_reason, suspended_at')
      .eq('id', user.id)
      .maybeSingle();

    if (extRes.error) {
      const fallbackRes = await supabase
        .from('profiles')
        .select('id, name, phone, advertiser_type, role, verification_status')
        .eq('id', user.id)
        .maybeSingle();

      if (fallbackRes.error) {
        return {
          data: null,
          error: formatSupabaseError(fallbackRes.error, 'تعذر تحميل بيانات الملف الشخصي.'),
        };
      }
      return {
        data: fallbackRes.data ? mapProfileFromRow(fallbackRes.data as Record<string, unknown>) : null,
        error: null,
      };
    }

    return {
      data: extRes.data ? mapProfileFromRow(extRes.data as Record<string, unknown>) : null,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل الملف الشخصي.'),
    };
  }
}

/**
 * Updates ONLY allowed profile columns: name, phone, advertiser_type.
 * Never attempts to modify role or verification_status directly.
 */
export async function updateMyProfile(payload: {
  name: string;
  phone: string;
  advertiserType: AdvertiserTypeCode;
}): Promise<RepoResult<UserProfile>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  const normalizedPhone = normalizeEgyptianPhone(payload.phone);
  if (!isValidEgyptianMobile(normalizedPhone)) {
    return { data: null, error: MESSAGES.phone_invalid, errorCode: 'phone_invalid' };
  }

  try {
    const allowedPatch = {
      name: payload.name.trim(),
      phone: normalizedPhone,
      advertiser_type: payload.advertiserType,
    };

    const { data, error } = await supabase
      .from('profiles')
      .update(allowedPatch)
      .eq('id', user.id)
      .select('id, name, phone, advertiser_type, role, verification_status')
      .single();

    if (error || !data) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحديث بيانات الحساب.'),
      };
    }

    return { data: mapProfileFromRow(data as Record<string, unknown>), error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر حفظ بيانات الحساب.'),
    };
  }
}

export async function ensureOwnerRole(
  advertiserType: AdvertiserTypeCode = 'owner'
): Promise<RepoResult<UserProfile | null>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const profileRes = await fetchMyProfile();
    if (profileRes.data && (profileRes.data.role === 'owner' || profileRes.data.role === 'admin')) {
      return { data: profileRes.data, error: null };
    }

    const { data, error } = await supabase.rpc('become_host', {
      p_advertiser_type: advertiserType,
    });

    if (!error && data && typeof data === 'object') {
      return { data: mapProfileFromRow(data as Record<string, unknown>), error: null };
    }

    // Fallback check for alternative upgrade RPC names if present in DB
    if (error && (error.code === 'PGRST202' || error.message?.includes('become_host'))) {
      const alt = await supabase.rpc('become_owner', { p_advertiser_type: advertiserType });
      if (!alt.error && alt.data && typeof alt.data === 'object') {
        return { data: mapProfileFromRow(alt.data as Record<string, unknown>), error: null };
      }
      const refreshed = await fetchMyProfile();
      return refreshed;
    }

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تفعيل صلاحية المعلن للحساب.'),
      };
    }

    return await fetchMyProfile();
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر ترقية الحساب إلى معلن.'),
    };
  }
}

export async function checkIsAdmin(): Promise<{
  authenticated: boolean;
  isAdmin: boolean;
  email: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { authenticated: false, isAdmin: false, email: '' };
  }

  try {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = !userError && userData?.user ? userData.user : null;
    if (!user) {
      return { authenticated: false, isAdmin: false, email: '' };
    }

    const [rpcRes, profileRes] = await Promise.all([
      supabase.rpc('is_admin'),
      supabase.from('profiles').select('role').eq('id', user.id).single(),
    ]);

    const rpcIsAdmin = !rpcRes.error && rpcRes.data === true;
    const profileRole = (profileRes.data as { role?: string } | null)?.role;
    const profileIsAdmin = !profileRes.error && profileRole === 'admin';

    return {
      authenticated: true,
      isAdmin: rpcIsAdmin || profileIsAdmin,
      email: user.email ?? '',
    };
  } catch {
    return { authenticated: false, isAdmin: false, email: '' };
  }
}

export interface AdminAccessDiagnostic {
  userId: string;
  email: string;
  profileExists: boolean;
  currentRole: string | null;
  rpcIsAdmin: boolean;
  errorMessage: string | null;
}

export async function fetchAdminAccessDiagnostic(): Promise<AdminAccessDiagnostic | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  try {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = !userError && userData?.user ? userData.user : null;
    if (!user) return null;

    const [rpcRes, profileRes] = await Promise.all([
      supabase.rpc('is_admin'),
      supabase.from('profiles').select('id, role').eq('id', user.id).maybeSingle(),
    ]);

    const profileRow = profileRes.data as { id?: string; role?: string } | null;
    const errorMessage = profileRes.error?.message ?? rpcRes.error?.message ?? null;

    return {
      userId: user.id,
      email: user.email ?? '',
      profileExists: Boolean(profileRow?.id),
      currentRole: profileRow?.role ?? null,
      rpcIsAdmin: !rpcRes.error && rpcRes.data === true,
      errorMessage,
    };
  } catch (err) {
    return {
      userId: '',
      email: '',
      profileExists: false,
      currentRole: null,
      rpcIsAdmin: false,
      errorMessage: err instanceof Error ? err.message : 'تعذر فحص حالة الصلاحية.',
    };
  }
}

// ---------- Storage Uploads (`property-images` & private `receipts`) ----------

export interface UploadedImagesBatchResult {
  urls: string[];
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
}

export async function uploadPropertyImagesWithStats(
  files: File[]
): Promise<RepoResult<UploadedImagesBatchResult>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  const urls: string[] = [];
  let originalBytes = 0;
  let compressedBytes = 0;

  try {
    for (const file of files) {
      if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
        return {
          data: null,
          error: `حجم الصورة "${file.name}" غير صالح أو يتجاوز ٥ ميجابايت.`,
        };
      }
      const compressed = await compressImageWithStats(file);
      const isWebp = compressed.mimeType.includes('webp');
      const safeName = sanitizeFileName(file.name, isWebp ? 'webp' : 'jpg');
      const path = `${user.id}/${Date.now()}_${safeName}`;
      const { error } = await supabase.storage
        .from('property-images')
        .upload(path, compressed.blob, { contentType: compressed.mimeType, upsert: false });

      if (error) {
        return {
          data: null,
          error: formatSupabaseError(error, 'تعذر رفع صور الوحدة إلى حاوية property-images.'),
        };
      }

      originalBytes += compressed.originalBytes;
      compressedBytes += compressed.compressedBytes;

      const { data: pub } = supabase.storage.from('property-images').getPublicUrl(path);
      urls.push(pub.publicUrl);
    }

    const savedPercent =
      originalBytes > 0
        ? Math.max(0, Math.round(((originalBytes - compressedBytes) / originalBytes) * 100))
        : 0;

    return {
      data: { urls, originalBytes, compressedBytes, savedPercent },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'حدث خطأ أثناء معالجة ورفع الصور.'),
    };
  }
}

export async function uploadPropertyImages(files: File[]): Promise<RepoResult<string[]>> {
  const res = await uploadPropertyImagesWithStats(files);
  if (res.error || !res.data) {
    return { data: null, error: res.error, errorCode: res.errorCode };
  }
  return { data: res.data.urls, error: null };
}

export async function uploadSubscriptionReceiptFile(
  file: File
): Promise<RepoResult<{ path: string }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return { data: null, error: 'حجم ملف الإيصال يجب أن يكون أقل من ٥ ميجابايت.' };
  }
  const ext = RECEIPT_MIME_EXT[file.type];
  if (!ext) {
    return { data: null, error: 'صيغة الإيصال غير مدعومة (يُقبل JPG, PNG, WebP, PDF).' };
  }

  const safeName = sanitizeFileName(file.name, ext);
  const path = `${user.id}/${Date.now()}_${safeName}`;

  try {
    const { error } = await supabase.storage
      .from('receipts')
      .upload(path, file, { contentType: file.type, upsert: false });

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر رفع إيصال الباقة إلى حاوية receipts.'),
      };
    }

    return { data: { path }, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر رفع صورة الإيصال.'),
    };
  }
}

export async function resolveReceiptPreviewUrl(
  receiptPath?: string,
  legacyReceiptUrl?: string
): Promise<RepoResult<string>> {
  if (receiptPath) {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
    }
    try {
      const signed = await supabase.storage.from('receipts').createSignedUrl(receiptPath, 3600);
      if (!signed.error && signed.data?.signedUrl) {
        return { data: signed.data.signedUrl, error: null };
      }
      return {
        data: null,
        error: formatSupabaseError(signed.error, 'تعذر إنشاء رابط معاينة مؤقت للإيصال.'),
      };
    } catch (err) {
      return { data: null, error: formatSupabaseError(err, 'تعذر فتح الإيصال.') };
    }
  }

  if (legacyReceiptUrl && /^https?:\/\//i.test(legacyReceiptUrl)) {
    return { data: legacyReceiptUrl, error: null };
  }

  return { data: null, error: 'لا يوجد إيصال مرفق لهذا الاشتراك.' };
}

// ---------- Chalets + Private `chalet_contacts` + `reveal_listing_contact` ----------

export const CHALET_PUBLIC_SELECT_COLUMNS =
  'id, owner_id, title, description, governorate, city, area_or_village, property_type, advertiser_role, owner_name, is_featured, owner_verified, deposit_type, deposit_value, price_per_night, weekly_price, monthly_price, bedrooms, bathrooms, area_sqm, max_guests, beach_distance_meters, coordinates, images, amenities, blocked_dates, rules, availability_status, created_at, updated_at' as const;

interface PricingRuleRow {
  weekendPrice?: number;
  seasonalPrice?: number;
  seasonalLabel?: string;
  seasonalStart?: string;
  seasonalEnd?: string;
}

interface RatingSummaryRow {
  ratingAvg: number;
  ratingCount: number;
}

async function fetchPricingRulesMap(
  chaletIds?: string[]
): Promise<Record<string, PricingRuleRow>> {
  if (!isSupabaseConfigured || !supabase) return {};
  if (chaletIds && chaletIds.length === 0) return {};
  try {
    let query = supabase
      .from('chalet_pricing_rules')
      .select('chalet_id, weekend_price, seasonal_price, seasonal_label, seasonal_start, seasonal_end');
    if (chaletIds && chaletIds.length > 0) {
      query = query.in('chalet_id', chaletIds);
    }
    const { data, error } = await query;
    if (error || !Array.isArray(data)) return {};
    const out: Record<string, PricingRuleRow> = {};
    for (const row of data as Record<string, unknown>[]) {
      if (!row.chalet_id) continue;
      out[String(row.chalet_id)] = {
        weekendPrice:
          row.weekend_price !== null && row.weekend_price !== undefined
            ? Number(row.weekend_price)
            : undefined,
        seasonalPrice:
          row.seasonal_price !== null && row.seasonal_price !== undefined
            ? Number(row.seasonal_price)
            : undefined,
        seasonalLabel: row.seasonal_label ? String(row.seasonal_label) : undefined,
        seasonalStart: row.seasonal_start ? String(row.seasonal_start) : undefined,
        seasonalEnd: row.seasonal_end ? String(row.seasonal_end) : undefined,
      };
    }
    return out;
  } catch {
    return {};
  }
}

async function fetchRatingSummariesMap(
  chaletIds?: string[]
): Promise<Record<string, RatingSummaryRow>> {
  if (!isSupabaseConfigured || !supabase) return {};
  if (chaletIds && chaletIds.length === 0) return {};
  try {
    let query = supabase
      .from('chalet_reviews')
      .select('chalet_id, rating')
      .eq('is_approved', true);
    if (chaletIds && chaletIds.length > 0) {
      query = query.in('chalet_id', chaletIds);
    }
    const { data, error } = await query;
    if (error || !Array.isArray(data)) return {};
    const acc = new Map<string, { sum: number; count: number }>();
    for (const row of data as Record<string, unknown>[]) {
      const cid = row.chalet_id ? String(row.chalet_id) : '';
      const rating = Number(row.rating ?? 0);
      if (!cid || rating < 1 || rating > 5) continue;
      const cur = acc.get(cid) ?? { sum: 0, count: 0 };
      cur.sum += rating;
      cur.count += 1;
      acc.set(cid, cur);
    }
    const out: Record<string, RatingSummaryRow> = {};
    for (const [cid, v] of acc.entries()) {
      out[cid] = {
        ratingAvg: Math.round((v.sum / v.count) * 10) / 10,
        ratingCount: v.count,
      };
    }
    return out;
  } catch {
    return {};
  }
}

interface GrowthMetricsRow {
  lastConfirmedAt?: string;
  isSuspended?: boolean;
  viewsCount?: number;
  revealsCount?: number;
  whatsappClicks?: number;
}

let growthColumnsSupported = true;
let suspendedColumnSupported = true;

async function fetchGrowthMetricsMap(
  chaletIds?: string[]
): Promise<Record<string, GrowthMetricsRow>> {
  if (!isSupabaseConfigured || !supabase || !growthColumnsSupported) return {};
  if (chaletIds && chaletIds.length === 0) return {};
  try {
    let query = supabase
      .from('chalets')
      .select('id, last_confirmed_at, is_suspended, views_count, reveals_count, whatsapp_clicks');
    if (chaletIds && chaletIds.length > 0) {
      query = query.in('id', chaletIds);
    }
    const { data, error } = await query;
    if (error) {
      if (error.code === '42703' || error.message?.includes('last_confirmed_at')) {
        growthColumnsSupported = false;
      }
      return {};
    }
    if (!Array.isArray(data)) return {};
    const out: Record<string, GrowthMetricsRow> = {};
    for (const row of data as Record<string, unknown>[]) {
      if (!row.id) continue;
      out[String(row.id)] = {
        lastConfirmedAt: row.last_confirmed_at ? String(row.last_confirmed_at) : undefined,
        isSuspended: row.is_suspended !== undefined ? Boolean(row.is_suspended) : undefined,
        viewsCount:
          row.views_count !== undefined && row.views_count !== null
            ? Number(row.views_count)
            : undefined,
        revealsCount:
          row.reveals_count !== undefined && row.reveals_count !== null
            ? Number(row.reveals_count)
            : undefined,
        whatsappClicks:
          row.whatsapp_clicks !== undefined && row.whatsapp_clicks !== null
            ? Number(row.whatsapp_clicks)
            : undefined,
      };
    }
    return out;
  } catch {
    return {};
  }
}

function enrichChalet(
  chalet: Chalet,
  pricingMap: Record<string, PricingRuleRow>,
  ratingsMap: Record<string, RatingSummaryRow>,
  growthMap: Record<string, GrowthMetricsRow> = {}
): Chalet {
  const pricing = pricingMap[chalet.id];
  const rating = ratingsMap[chalet.id];
  const growth = growthMap[chalet.id];
  if (!pricing && !rating && !growth) return chalet;
  return {
    ...chalet,
    weekendPrice: pricing?.weekendPrice,
    seasonalPrice: pricing?.seasonalPrice,
    seasonalLabel: pricing?.seasonalLabel,
    seasonalStart: pricing?.seasonalStart,
    seasonalEnd: pricing?.seasonalEnd,
    ratingAvg: rating?.ratingAvg,
    ratingCount: rating?.ratingCount,
    lastConfirmedAt: growth?.lastConfirmedAt ?? chalet.lastConfirmedAt,
    isSuspended: growth?.isSuspended ?? chalet.isSuspended,
    viewsCount: growth?.viewsCount ?? chalet.viewsCount,
    revealsCount: growth?.revealsCount ?? chalet.revealsCount,
    whatsappClicks: growth?.whatsappClicks ?? chalet.whatsappClicks,
  };
}

export interface PaginatedChaletsResult {
  items: Chalet[];
  totalCount: number;
  hasMore: boolean;
}

function sanitizePostgrestSearchTerm(raw: string): string {
  return raw
    .trim()
    .replace(/[%_,()*\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export async function fetchChaletsBatch({
  offset = 0,
  limit = 12,
  includeHidden = false,
  filters,
  favoriteIds,
}: {
  offset?: number;
  limit?: number;
  includeHidden?: boolean;
  filters?: Partial<FilterState>;
  favoriteIds?: string[];
} = {}): Promise<RepoResult<PaginatedChaletsResult>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: { items: [], totalCount: 0, hasMore: false }, error: null };
  }

  if (filters?.favoritesOnly && (!favoriteIds || favoriteIds.length === 0)) {
    return { data: { items: [], totalCount: 0, hasMore: false }, error: null };
  }

  const safeOffset = Math.max(0, Math.floor(offset));
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const client = supabase;

  const buildQuery = (withSuspendedCheck: boolean) => {
    let query = client
      .from('chalets')
      .select(CHALET_PUBLIC_SELECT_COLUMNS, { count: 'exact' });

    if (!includeHidden) {
      query = query.eq('availability_status', 'active');
      if (withSuspendedCheck) {
        query = query.eq('is_suspended', false);
      }
    }

    if (filters) {
      if (filters.rentalSegment === 'monthly') {
        query = query.eq('property_type', 'شقة فاضية');
      } else if (filters.rentalSegment === 'vacation') {
        query = query.neq('property_type', 'شقة فاضية');
      }

      if (filters.governorate && filters.governorate !== 'الكل') {
        query = query.eq('governorate', filters.governorate);
      }
      if (filters.city && filters.city !== 'الكل') {
        query = query.eq('city', filters.city);
      }
      if (filters.areaOrVillage && filters.areaOrVillage !== 'الكل') {
        query = query.eq('area_or_village', filters.areaOrVillage);
      }
      if (filters.propertyType && filters.propertyType !== 'الكل') {
        query = query.eq('property_type', filters.propertyType);
      }
      if (filters.advertiserRole && filters.advertiserRole !== 'الكل') {
        query = query.eq('advertiser_role', filters.advertiserRole);
      }
      if (filters.minPrice !== null && filters.minPrice !== undefined && filters.minPrice > 0) {
        query = query.gte('price_per_night', filters.minPrice);
      }
      if (filters.maxPrice !== null && filters.maxPrice !== undefined && filters.maxPrice > 0) {
        query = query.lte('price_per_night', filters.maxPrice);
      }
      if (filters.minBedrooms !== null && filters.minBedrooms !== undefined && filters.minBedrooms > 0) {
        query = query.gte('bedrooms', filters.minBedrooms);
      }
      if (filters.minBathrooms !== null && filters.minBathrooms !== undefined && filters.minBathrooms > 0) {
        query = query.gte('bathrooms', filters.minBathrooms);
      }
      if (filters.minGuests !== null && filters.minGuests !== undefined && filters.minGuests > 0) {
        query = query.gte('max_guests', filters.minGuests);
      }
      if (filters.verifiedOnly) {
        query = query.eq('owner_verified', true);
      }
      if (filters.amenities && filters.amenities.length > 0) {
        query = query.contains('amenities', filters.amenities);
      }
      if (filters.favoritesOnly && favoriteIds && favoriteIds.length > 0) {
        query = query.in('id', favoriteIds);
      }

      const cleanSearch = filters.searchQuery ? sanitizePostgrestSearchTerm(filters.searchQuery) : '';
      if (cleanSearch) {
        const pattern = `%${cleanSearch}%`;
        query = query.or(
          `title.ilike.${pattern},area_or_village.ilike.${pattern},city.ilike.${pattern},governorate.ilike.${pattern},description.ilike.${pattern}`
        );
      }
    }

    query = query.order('is_featured', { ascending: false });
    if (filters?.sortBy === 'price-asc') {
      query = query.order('price_per_night', { ascending: true }).order('created_at', { ascending: false });
    } else if (filters?.sortBy === 'price-desc') {
      query = query.order('price_per_night', { ascending: false }).order('created_at', { ascending: false });
    } else {
      query = query.order('created_at', { ascending: false });
    }

    return query.range(safeOffset, safeOffset + safeLimit - 1);
  };

  try {
    let response = await buildQuery(suspendedColumnSupported);
    if (
      response.error &&
      suspendedColumnSupported &&
      (response.error.code === '42703' || response.error.message?.includes('is_suspended'))
    ) {
      suspendedColumnSupported = false;
      response = await buildQuery(false);
    }

    const { data, count, error } = response;
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل دفعة الوحدات من قاعدة البيانات.'),
      };
    }

    const mapped = (data ?? []).map((row) => mapChaletFromRow(row as Record<string, unknown>));
    const batchIds = mapped.map((c) => c.id);
    const [pricingMap, ratingsMap, growthMap] = await Promise.all([
      fetchPricingRulesMap(batchIds),
      fetchRatingSummariesMap(batchIds),
      fetchGrowthMetricsMap(batchIds),
    ]);
    const items = mapped.map((c) => enrichChalet(c, pricingMap, ratingsMap, growthMap));
    const totalCount = typeof count === 'number' ? count : safeOffset + items.length;
    const hasMore = safeOffset + items.length < totalCount;

    return {
      data: { items, totalCount, hasMore },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر الاتصال بقاعدة البيانات.'),
    };
  }
}

export async function fetchChaletsByIds(ids: string[]): Promise<RepoResult<Chalet[]>> {
  const cleanIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  if (cleanIds.length === 0) {
    return { data: [], error: null };
  }
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  try {
    const { data, error } = await supabase
      .from('chalets')
      .select(CHALET_PUBLIC_SELECT_COLUMNS)
      .in('id', cleanIds);

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل الوحدات المختارة من قاعدة البيانات.'),
      };
    }

    const mapped = (data ?? []).map((row) => mapChaletFromRow(row as Record<string, unknown>));
    const foundIds = mapped.map((c) => c.id);
    const [pricingMap, ratingsMap, growthMap] = await Promise.all([
      fetchPricingRulesMap(foundIds),
      fetchRatingSummariesMap(foundIds),
      fetchGrowthMetricsMap(foundIds),
    ]);
    const byId = new Map<string, Chalet>();
    for (const item of mapped) {
      byId.set(item.id, enrichChalet(item, pricingMap, ratingsMap, growthMap));
    }
    return {
      data: cleanIds.map((id) => byId.get(id)).filter((c): c is Chalet => Boolean(c)),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر الاتصال بقاعدة البيانات.'),
    };
  }
}

export async function fetchAllChaletsFromDb(includeHidden = false): Promise<RepoResult<Chalet[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  try {
    let query = supabase.from('chalets').select(CHALET_PUBLIC_SELECT_COLUMNS);
    if (!includeHidden) {
      query = query.eq('availability_status', 'active');
    }
    const [chaletsRes, pricingMap, ratingsMap, growthMap] = await Promise.all([
      query.order('is_featured', { ascending: false }).order('created_at', { ascending: false }),
      fetchPricingRulesMap(),
      fetchRatingSummariesMap(),
      fetchGrowthMetricsMap(),
    ]);

    if (chaletsRes.error) {
      return {
        data: null,
        error: formatSupabaseError(chaletsRes.error, 'تعذر تحميل قائمة الوحدات من قاعدة البيانات.'),
      };
    }

    return {
      data: (chaletsRes.data ?? []).map((row) =>
        enrichChalet(
          mapChaletFromRow(row as Record<string, unknown>),
          pricingMap,
          ratingsMap,
          growthMap
        )
      ),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر الاتصال بقاعدة البيانات.'),
    };
  }
}

export async function fetchOwnerChalets(): Promise<RepoResult<Chalet[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const [chaletsRes, contactsRes, pricingMap, ratingsMap] = await Promise.all([
      supabase
        .from('chalets')
        .select(CHALET_PUBLIC_SELECT_COLUMNS)
        .eq('owner_id', user.id)
        .order('created_at', { ascending: false }),
      supabase.from('chalet_contacts').select('chalet_id, owner_phone').eq('owner_id', user.id),
      fetchPricingRulesMap(),
      fetchRatingSummariesMap(),
    ]);

    if (chaletsRes.error) {
      return {
        data: null,
        error: formatSupabaseError(chaletsRes.error, 'تعذر تحميل وحداتك من قاعدة البيانات.'),
      };
    }

    const ownerUnitIds = (chaletsRes.data ?? []).map((row) => String((row as Record<string, unknown>).id));
    const growthMap = await fetchGrowthMetricsMap(ownerUnitIds);

    const phoneMap = new Map<string, string>();
    if (!contactsRes.error && Array.isArray(contactsRes.data)) {
      for (const c of contactsRes.data as Record<string, unknown>[]) {
        if (c.chalet_id && c.owner_phone) {
          phoneMap.set(String(c.chalet_id), String(c.owner_phone));
        }
      }
    }

    const mapped = (chaletsRes.data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      return enrichChalet(
        mapChaletFromRow(r, phoneMap.get(String(r.id))),
        pricingMap,
        ratingsMap,
        growthMap
      );
    });

    return { data: mapped, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل وحدات المعلن.'),
    };
  }
}

export async function fetchAdminChaletContactsMap(): Promise<Record<string, string>> {
  if (!isSupabaseConfigured || !supabase) return {};
  try {
    const { data, error } = await supabase.from('chalet_contacts').select('chalet_id, owner_phone');
    if (error || !Array.isArray(data)) return {};
    const result: Record<string, string> = {};
    for (const row of data as Record<string, unknown>[]) {
      if (row.chalet_id && row.owner_phone) {
        result[String(row.chalet_id)] = String(row.owner_phone);
      }
    }
    return result;
  } catch {
    return {};
  }
}

export interface UpsertChaletPayload {
  title: string;
  description: string;
  governorate: string;
  city: string;
  areaOrVillage: string;
  propertyType: PropertyType;
  advertiserRole: AdvertiserRoleLabel;
  ownerName: string;
  ownerPhone: string;
  depositType: DepositType;
  depositValue: number;
  pricePerNight: number;
  monthlyPrice?: number;
  bedrooms: number;
  bathrooms: number;
  areaSqm?: number;
  maxGuests: number;
  images: string[];
  amenities: AmenityId[];
  blockedDates: string[];
  rules: string[];
  availabilityStatus?: ListingAvailabilityStatus;
  /** Admin-only override when explicitly managing featured flag from AdminDashboard */
  isFeatured?: boolean;
  ownerId?: string;
}

export async function insertChaletWithContact(
  payload: UpsertChaletPayload,
  options?: { allowAdminFeatured?: boolean }
): Promise<RepoResult<Chalet>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }

  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  const normalizedPhone = normalizeEgyptianPhone(payload.ownerPhone);
  if (!isValidEgyptianMobile(normalizedPhone)) {
    return { data: null, error: MESSAGES.phone_invalid, errorCode: 'phone_invalid' };
  }

  const coordinates = resolveCoordinatesForLocation(payload.governorate, payload.city);
  const insertRow: Record<string, unknown> = {
    owner_id: user.id,
    title: payload.title.trim(),
    description: payload.description.trim(),
    governorate: payload.governorate,
    city: payload.city.trim(),
    area_or_village: payload.areaOrVillage.trim(),
    property_type: payload.propertyType,
    advertiser_role: payload.advertiserRole,
    owner_name: payload.ownerName.trim(),
    deposit_type: payload.depositType,
    deposit_value: Number.isFinite(payload.depositValue) ? payload.depositValue : 0,
    price_per_night: payload.pricePerNight,
    monthly_price:
      payload.propertyType === 'شقة فاضية' ? payload.pricePerNight : payload.monthlyPrice ?? null,
    bedrooms: payload.bedrooms,
    bathrooms: payload.bathrooms,
    area_sqm: payload.areaSqm ?? null,
    max_guests: payload.maxGuests,
    coordinates,
    images: payload.images,
    amenities: payload.amenities,
    blocked_dates: payload.blockedDates,
    rules: payload.rules,
    availability_status: payload.availabilityStatus ?? 'active',
  };

  if (options?.allowAdminFeatured && payload.isFeatured !== undefined) {
    insertRow.is_featured = payload.isFeatured;
  }

  try {
    const sb = requireSupabase();
    const { data, error } = await sb
      .from('chalets')
      .insert(insertRow)
      .select(CHALET_PUBLIC_SELECT_COLUMNS)
      .single();
    if (error || !data) {
      const codeKey = extractErrorCodeKey(error) ?? undefined;
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر حفظ الوحدة في جدول chalets.'),
        errorCode: codeKey,
      };
    }

    const chaletId = String((data as Record<string, unknown>).id);
    const contactRes = await sb.from('chalet_contacts').upsert(
      {
        chalet_id: chaletId,
        owner_id: user.id,
        owner_phone: normalizedPhone,
      },
      { onConflict: 'chalet_id' }
    );

    if (contactRes.error) {
      return {
        data: null,
        error: formatSupabaseError(
          contactRes.error,
          'تم نشر الوحدة ولكن تعذر حفظ رقم الواتساب في جدول جهات الاتصال.'
        ),
        errorCode: extractErrorCodeKey(contactRes.error) ?? undefined,
      };
    }

    return {
      data: mapChaletFromRow(data as Record<string, unknown>, normalizedPhone),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر نشر الوحدة الآن.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function updateChaletWithContact(
  chaletId: string,
  updates: Partial<UpsertChaletPayload>,
  options?: { allowAdminFeatured?: boolean }
): Promise<RepoResult<Chalet>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }

  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  let normalizedPhone: string | undefined;
  if (updates.ownerPhone !== undefined) {
    normalizedPhone = normalizeEgyptianPhone(updates.ownerPhone);
    if (!isValidEgyptianMobile(normalizedPhone)) {
      return { data: null, error: MESSAGES.phone_invalid, errorCode: 'phone_invalid' };
    }
  }

  const patch: Record<string, unknown> = {};
  if (updates.title !== undefined) patch.title = updates.title.trim();
  if (updates.description !== undefined) patch.description = updates.description.trim();
  if (updates.governorate !== undefined) {
    patch.governorate = updates.governorate;
  }
  if (updates.city !== undefined) patch.city = updates.city.trim();
  if (updates.areaOrVillage !== undefined) {
    patch.area_or_village = updates.areaOrVillage.trim();
  }
  if (updates.propertyType !== undefined) {
    patch.property_type = updates.propertyType;
  }
  if (updates.advertiserRole !== undefined) patch.advertiser_role = updates.advertiserRole;
  if (updates.ownerName !== undefined) patch.owner_name = updates.ownerName.trim();
  if (options?.allowAdminFeatured && updates.isFeatured !== undefined) {
    patch.is_featured = updates.isFeatured;
  }
  if (updates.depositType !== undefined) patch.deposit_type = updates.depositType;
  if (updates.depositValue !== undefined) patch.deposit_value = updates.depositValue;
  if (updates.pricePerNight !== undefined) {
    patch.price_per_night = updates.pricePerNight;
    if (updates.propertyType === 'شقة فاضية') {
      patch.monthly_price = updates.pricePerNight;
    }
  }
  if (updates.bedrooms !== undefined) patch.bedrooms = updates.bedrooms;
  if (updates.bathrooms !== undefined) patch.bathrooms = updates.bathrooms;
  if (updates.areaSqm !== undefined) patch.area_sqm = updates.areaSqm;
  if (updates.maxGuests !== undefined) patch.max_guests = updates.maxGuests;
  if (updates.images !== undefined) patch.images = updates.images;
  if (updates.amenities !== undefined) patch.amenities = updates.amenities;
  if (updates.blockedDates !== undefined) patch.blocked_dates = updates.blockedDates;
  if (updates.rules !== undefined) patch.rules = updates.rules;
  if (updates.availabilityStatus !== undefined) {
    patch.availability_status = updates.availabilityStatus;
  }
  if (updates.governorate !== undefined || updates.city !== undefined) {
    patch.coordinates = resolveCoordinatesForLocation(updates.governorate, updates.city);
  }

  try {
    const { data, error } = await supabase
      .from('chalets')
      .update(patch)
      .eq('id', chaletId)
      .select(CHALET_PUBLIC_SELECT_COLUMNS)
      .single();

    if (error || !data) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحديث بيانات الوحدة.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    if (normalizedPhone !== undefined) {
      const targetOwnerId =
        updates.ownerId || String((data as Record<string, unknown>).owner_id ?? user.id);
      const contactRes = await supabase.from('chalet_contacts').upsert(
        {
          chalet_id: chaletId,
          owner_id: targetOwnerId,
          owner_phone: normalizedPhone,
        },
        { onConflict: 'chalet_id' }
      );
      if (contactRes.error) {
        return {
          data: null,
          error: formatSupabaseError(contactRes.error, 'تم تحديث الوحدة ولكن تعذر تحديث رقم الواتساب.'),
          errorCode: extractErrorCodeKey(contactRes.error) ?? undefined,
        };
      }
    }

    return {
      data: mapChaletFromRow(data as Record<string, unknown>, normalizedPhone),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تعديل الوحدة.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function deleteChaletRecord(chaletId: string): Promise<RepoResult<boolean>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  try {
    const { error } = await supabase.from('chalets').delete().eq('id', chaletId);
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر حذف الوحدة.'),
      };
    }
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatSupabaseError(err, 'تعذر حذف الوحدة.') };
  }
}

export async function revealListingContact(chaletId: string): Promise<RepoResult<string>> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: null,
      error: MESSAGES.contact_not_available,
      errorCode: 'contact_not_available',
    };
  }
  try {
    const { data, error } = await supabase.rpc('reveal_listing_contact', {
      p_chalet_id: chaletId,
    });

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, MESSAGES.contact_not_available),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    let rawPhone = '';
    if (typeof data === 'string') {
      rawPhone = data;
    } else if (Array.isArray(data) && data.length > 0) {
      const first = data[0] as Record<string, unknown> | string;
      rawPhone =
        typeof first === 'string'
          ? first
          : String(first?.owner_phone ?? first?.phone ?? '');
    } else if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      rawPhone = String(obj.owner_phone ?? obj.phone ?? obj.contact ?? '');
    }

    const cleaned = rawPhone.trim();
    if (!cleaned || cleaned.replace(/\D/g, '').length < 8) {
      return {
        data: null,
        error: MESSAGES.contact_not_available,
        errorCode: 'contact_not_available',
      };
    }

    return { data: cleaned, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, MESSAGES.contact_not_available),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

// ---------- Plans & Subscription RPCs (`006_secure_v2.sql`) ----------

export async function fetchPlansFromDb(): Promise<RepoResult<SubscriptionPlan[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: SUBSCRIPTION_PLANS, error: null };
  }
  try {
    const { data, error } = await supabase
      .from('plans')
      .select('id, name, badge, price, max_units, is_featured_eligible, priority_label, features, sort_order, is_active')
      .order('sort_order', { ascending: true });

    if (error) {
      return {
        data: SUBSCRIPTION_PLANS,
        error: null,
      };
    }

    const activeRows = (data ?? []).filter(
      (r) => (r as Record<string, unknown>).is_active !== false
    );
    if (activeRows.length === 0) {
      return { data: SUBSCRIPTION_PLANS, error: null };
    }

    return {
      data: activeRows.map((row) => mapPlanFromRow(row as Record<string, unknown>)),
      error: null,
    };
  } catch {
    return { data: SUBSCRIPTION_PLANS, error: null };
  }
}

export async function fetchMySubscriptionSummary(): Promise<RepoResult<MySubscriptionSummary>> {
  const defaultFree: MySubscriptionSummary = {
    planId: 'free',
    planName: SUBSCRIPTION_PLANS[0].name,
    usedUnits: 0,
    maxUnits: SUBSCRIPTION_PLANS[0].maxUnits,
    expiresAt: null,
    status: 'free',
    isFeaturedEligible: false,
    pendingRequest: null,
    adminNote: null,
  };

  if (!isSupabaseConfigured || !supabase) {
    return { data: defaultFree, error: null };
  }

  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const { data, error } = await supabase.rpc('my_subscription');
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل ملخص اشتراكك الحالي.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    const rawObj = Array.isArray(data)
      ? ((data[0] as Record<string, unknown> | undefined) ?? {})
      : ((data as Record<string, unknown> | null) ?? {});

    const planId = String(rawObj.plan_id ?? rawObj.planId ?? 'free');
    const fallbackPlan = getSubscriptionPlanById(planId as SubscriptionPlanId);
    const maxUnits = Number(rawObj.max_units ?? rawObj.maxUnits ?? fallbackPlan.maxUnits);
    const usedUnits = Number(rawObj.used_units ?? rawObj.usedUnits ?? 0);
    const expiresAt = rawObj.expires_at
      ? String(rawObj.expires_at)
      : rawObj.expiresAt
      ? String(rawObj.expiresAt)
      : null;

    const rawPending = rawObj.pending_request ?? rawObj.pendingRequest ?? null;
    let pendingRequest: PendingSubscriptionInfo | null = null;
    if (rawPending === true) {
      pendingRequest = {
        planName: String(rawObj.pending_plan_name ?? 'طلب ترقية قيد المراجعة'),
        status: 'pending',
      };
    } else if (rawPending && typeof rawPending === 'object') {
      const pObj = rawPending as Record<string, unknown>;
      pendingRequest = {
        id: pObj.id ? String(pObj.id) : undefined,
        planId: pObj.plan_id ? String(pObj.plan_id) : undefined,
        planName: String(
          pObj.plan_name ??
            pObj.planName ??
            getSubscriptionPlanById((pObj.plan_id ?? 'starter') as SubscriptionPlanId).name
        ),
        createdAt: pObj.created_at ? String(pObj.created_at) : undefined,
        status: pObj.status ? String(pObj.status) : 'pending',
      };
    }

    const rawStatus = String(rawObj.status ?? (planId !== 'free' ? 'active' : 'free'));
    const status: MySubscriptionSummary['status'] =
      rawStatus === 'active' ||
      rawStatus === 'pending' ||
      rawStatus === 'rejected' ||
      rawStatus === 'expired'
        ? rawStatus
        : pendingRequest
        ? 'pending'
        : 'free';

    return {
      data: {
        planId,
        planName: String(rawObj.plan_name ?? rawObj.planName ?? fallbackPlan.name),
        usedUnits: Number.isFinite(usedUnits) ? usedUnits : 0,
        maxUnits: Number.isFinite(maxUnits) ? maxUnits : 1,
        expiresAt,
        status,
        isFeaturedEligible: Boolean(
          rawObj.is_featured_eligible ??
            rawObj.isFeaturedEligible ??
            (planId !== 'free' && status === 'active')
        ),
        pendingRequest,
        adminNote: rawObj.admin_note ? String(rawObj.admin_note) : null,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر قراءة تفاصيل الاشتراك.'),
    };
  }
}

export async function submitSubscriptionRequestRpc(
  planId: string,
  receiptPath: string
): Promise<RepoResult<unknown>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const { data, error } = await supabase.rpc('request_subscription', {
      p_plan_id: planId,
      p_receipt_path: receiptPath,
    });

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إرسال طلب الاشتراك للمراجعة.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return { data: data ?? true, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إرسال طلب الاشتراك.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function fetchAllSubscriptionsAdmin(): Promise<RepoResult<SubscriptionRecord[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  try {
    const { data, error } = await supabase
      .from('subscriptions')
      .select('id, user_id, plan_id, plan_name, price, max_units, receipt_path, status, admin_note, expires_at, created_at, reviewed_at')
      .order('created_at', { ascending: false });

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل اشتراكات الباقات.'),
      };
    }

    const rows = (data ?? []) as Record<string, unknown>[];
    const userIds = Array.from(
      new Set(
        rows
          .map((r) => (r.user_id ? String(r.user_id) : r.owner_id ? String(r.owner_id) : ''))
          .filter(Boolean)
      )
    );

    const profileMap = new Map<string, { name?: string; phone?: string }>();
    if (userIds.length > 0) {
      const profRes = await supabase.from('profiles').select('id, name, phone').in('id', userIds);
      if (!profRes.error && Array.isArray(profRes.data)) {
        for (const p of profRes.data as Record<string, unknown>[]) {
          profileMap.set(String(p.id), {
            name: p.name ? String(p.name) : undefined,
            phone: p.phone ? String(p.phone) : undefined,
          });
        }
      }
    }

    return {
      data: rows.map((row) => mapSubscriptionFromRow(row, profileMap)),
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatSupabaseError(err, 'تعذر تحميل الاشتراكات.') };
  }
}

export async function adminReviewSubscriptionRpc(
  subscriptionId: string,
  approve: boolean,
  note?: string
): Promise<RepoResult<unknown>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }

  try {
    const { data, error } = await supabase.rpc('admin_review_subscription', {
      p_id: subscriptionId,
      p_approve: approve,
      p_note: note?.trim() || null,
    });

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر مراجعة طلب الاشتراك.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return { data: data ?? true, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحديث حالة الاشتراك.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function linkLegacyOwner(
  userId: string,
  phone: string
): Promise<RepoResult<{ linkedChalets: number; linkedSubscriptions: number }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }

  try {
    const { data, error } = await supabase.rpc('admin_link_legacy_owner', {
      p_user_id: userId,
      p_phone: normalizeEgyptianPhone(phone),
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر ربط الحساب بالوحدات القديمة.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    const r = data as Record<string, unknown>;
    return {
      data: {
        linkedChalets: Number(r.linked_chalets ?? 0),
        linkedSubscriptions: Number(r.linked_subscriptions ?? 0),
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر ربط الحساب بالوحدات القديمة.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

// ---------- Owner Verification Workflow (`008_verification_reports_and_stats.sql`) ----------

function mapVerificationFromRow(row: Record<string, unknown>): OwnerVerificationRecord {
  const docTypeRaw = String(row.document_type ?? 'national-id');
  const documentType: VerificationDocumentType =
    docTypeRaw === 'resort-card' ||
    docTypeRaw === 'ownership-contract' ||
    docTypeRaw === 'authorization'
      ? docTypeRaw
      : 'national-id';

  const statusRaw = String(row.status ?? 'pending');
  const status: OwnerVerificationStatus =
    statusRaw === 'verified' || statusRaw === 'unverified' ? statusRaw : 'pending';

  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    ownerName: String(row.owner_name ?? 'معلن AgzStay'),
    phone: String(row.phone ?? ''),
    documentType,
    documentNumber: String(row.document_number ?? ''),
    documentPath: String(row.document_path ?? ''),
    status,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : undefined,
    submittedAt: String(row.submitted_at ?? new Date().toISOString()),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
  };
}

export async function uploadVerificationDocumentFile(
  file: File
): Promise<RepoResult<{ path: string }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return { data: null, error: 'حجم مستند التوثيق يجب أن يكون أقل من ٥ ميجابايت.' };
  }
  const ext = RECEIPT_MIME_EXT[file.type];
  if (!ext) {
    return { data: null, error: 'صيغة المستند غير مدعومة (يُقبل JPG, PNG, WebP, PDF).' };
  }

  const safeName = sanitizeFileName(file.name, ext);
  const path = `${user.id}/${Date.now()}_${safeName}`;

  try {
    const { error } = await supabase.storage
      .from('verifications')
      .upload(path, file, { contentType: file.type, upsert: false });

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر رفع مستند التوثيق إلى حاوية verifications.'),
      };
    }

    return { data: { path }, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر رفع مستند التوثيق.'),
    };
  }
}

export async function resolveVerificationDocumentUrl(
  documentPath?: string
): Promise<RepoResult<string>> {
  if (!documentPath) {
    return { data: null, error: 'لا يوجد مستند مرفق لهذا الطلب.' };
  }
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  try {
    const signed = await supabase.storage
      .from('verifications')
      .createSignedUrl(documentPath, 3600);
    if (!signed.error && signed.data?.signedUrl) {
      return { data: signed.data.signedUrl, error: null };
    }
    return {
      data: null,
      error: formatSupabaseError(signed.error, 'تعذر إنشاء رابط معاينة مؤقت لمستند التوثيق.'),
    };
  } catch (err) {
    return { data: null, error: formatSupabaseError(err, 'تعذر فتح مستند التوثيق.') };
  }
}

export async function fetchMyOwnerVerification(): Promise<
  RepoResult<OwnerVerificationRecord | null>
> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const { data, error } = await supabase
      .from('owner_verifications')
      .select('id, owner_id, owner_name, phone, document_type, document_number, document_path, status, rejection_reason, submitted_at, reviewed_at')
      .eq('owner_id', user.id)
      .maybeSingle();

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل حالة توثيق المعلن.'),
      };
    }

    return {
      data: data ? mapVerificationFromRow(data as Record<string, unknown>) : null,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل حالة التوثيق.'),
    };
  }
}

export async function submitOwnerVerificationRpc(payload: {
  ownerName: string;
  phone: string;
  documentType: VerificationDocumentType;
  documentNumber: string;
  documentPath: string;
}): Promise<RepoResult<OwnerVerificationRecord>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  const normalizedPhone = normalizeEgyptianPhone(payload.phone);
  if (!isValidEgyptianMobile(normalizedPhone)) {
    return { data: null, error: MESSAGES.phone_invalid, errorCode: 'phone_invalid' };
  }

  try {
    const { data, error } = await supabase.rpc('submit_owner_verification', {
      p_owner_name: payload.ownerName.trim(),
      p_phone: normalizedPhone,
      p_document_type: payload.documentType,
      p_document_number: payload.documentNumber.trim(),
      p_document_path: payload.documentPath,
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إرسال طلب توثيق المعلن.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return { data: mapVerificationFromRow(data as Record<string, unknown>), error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إرسال طلب التوثيق.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function fetchAllOwnerVerificationsAdmin(): Promise<
  RepoResult<OwnerVerificationRecord[]>
> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  try {
    const { data, error } = await supabase
      .from('owner_verifications')
      .select('id, owner_id, owner_name, phone, document_type, document_number, document_path, status, rejection_reason, submitted_at, reviewed_at')
      .order('submitted_at', { ascending: false });

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل طلبات توثيق الملاك.'),
      };
    }

    return {
      data: (data ?? []).map((r) => mapVerificationFromRow(r as Record<string, unknown>)),
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatSupabaseError(err, 'تعذر تحميل طلبات التوثيق.') };
  }
}

export async function adminReviewOwnerVerificationRpc(
  verificationId: string,
  decision: 'verified' | 'unverified',
  rejectionReason?: string
): Promise<RepoResult<OwnerVerificationRecord>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }

  try {
    const { data, error } = await supabase.rpc('admin_review_owner_verification', {
      p_verification_id: verificationId,
      p_decision: decision,
      p_rejection_reason: rejectionReason?.trim() || null,
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحديث حالة توثيق المعلن.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return { data: mapVerificationFromRow(data as Record<string, unknown>), error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر مراجعة طلب التوثيق.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

// ---------- Owner Contact Reveal Analytics (`get_owner_contact_reveal_stats`) ----------

export async function fetchOwnerContactRevealStats(): Promise<RepoResult<OwnerRevealStats>> {
  const emptyStats: OwnerRevealStats = {
    totalReveals: 0,
    revealsLast7Days: 0,
    revealsLast30Days: 0,
    perChalet: {},
  };

  if (!isSupabaseConfigured || !supabase) {
    return { data: emptyStats, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const { data, error } = await supabase.rpc('get_owner_contact_reveal_stats');
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل إحصائيات كشف الرقم.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    const obj = (data as Record<string, unknown> | null) ?? {};
    const perMap: Record<string, ChaletRevealStat> = {};
    const rows = Array.isArray(obj.per_chalet) ? (obj.per_chalet as Record<string, unknown>[]) : [];
    for (const r of rows) {
      if (!r.chalet_id) continue;
      const cid = String(r.chalet_id);
      perMap[cid] = {
        chaletId: cid,
        totalReveals: Number(r.total_reveals ?? 0),
        revealsLast7Days: Number(r.reveals_last_7_days ?? 0),
        lastRevealedAt: r.last_revealed_at ? String(r.last_revealed_at) : undefined,
      };
    }

    return {
      data: {
        totalReveals: Number(obj.total_reveals ?? 0),
        revealsLast7Days: Number(obj.reveals_last_7_days ?? 0),
        revealsLast30Days: Number(obj.reveals_last_30_days ?? 0),
        perChalet: perMap,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر قراءة إحصائيات التفاعل.'),
    };
  }
}

// ---------- Guarded Listing Violation Reports ----------

function mapListingReportFromRow(
  row: Record<string, unknown>,
  chaletTitleMap?: Map<string, string>
): ListingReportRecord {
  const statusRaw = String(row.status ?? 'open');
  const status: ListingReportStatus =
    statusRaw === 'resolved' || statusRaw === 'dismissed' ? statusRaw : 'open';
  const chaletId = String(row.chalet_id ?? '');

  return {
    id: String(row.id),
    chaletId,
    chaletTitle: row.chalet_title
      ? String(row.chalet_title)
      : chaletTitleMap?.get(chaletId),
    reporterId: row.reporter_id ? String(row.reporter_id) : undefined,
    reason: String(row.reason ?? ''),
    details: String(row.details ?? ''),
    status,
    adminNote: row.admin_note ? String(row.admin_note) : undefined,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
  };
}

export async function submitListingReportRpc(
  chaletId: string,
  reason: string,
  details = ''
): Promise<RepoResult<{ id: string; status: string }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { data: null, error: 'يرجى اختيار سبب البلاغ.' };
  }

  try {
    const { data, error } = await supabase.rpc('submit_listing_report', {
      p_chalet_id: chaletId,
      p_reason: cleanReason,
      p_details: details.trim(),
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إرسال البلاغ الآن.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    const r = data as Record<string, unknown>;
    return {
      data: {
        id: String(r.id ?? ''),
        status: String(r.status ?? 'open'),
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إرسال البلاغ الآن.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function fetchAllListingReportsAdmin(
  chaletsForTitleLookup?: Chalet[]
): Promise<RepoResult<ListingReportRecord[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }

  try {
    const { data, error } = await supabase
      .from('listing_reports')
      .select('id, chalet_id, reporter_id, reason, details, status, admin_note, created_at, reviewed_at')
      .order('created_at', { ascending: false });

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل البلاغات الواردة.'),
      };
    }

    const titleMap = new Map<string, string>();
    for (const c of chaletsForTitleLookup ?? []) {
      titleMap.set(c.id, c.title);
    }

    return {
      data: (data ?? []).map((row) =>
        mapListingReportFromRow(row as Record<string, unknown>, titleMap)
      ),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل البلاغات.'),
    };
  }
}

export async function adminReviewListingReportRpc(
  reportId: string,
  action: 'dismiss' | 'resolve_keep' | 'hide_listing',
  adminNote?: string
): Promise<RepoResult<ListingReportRecord>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }

  try {
    const { data, error } = await supabase.rpc('admin_review_listing_report', {
      p_report_id: reportId,
      p_action: action,
      p_admin_note: adminNote?.trim() || null,
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحديث حالة البلاغ.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return {
      data: mapListingReportFromRow(data as Record<string, unknown>),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر مراجعة البلاغ.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

// ---------- Marketplace Enhancements (`009_marketplace_enhancements.sql`) ----------

export async function upsertChaletPricingRule(
  chaletId: string,
  input: ChaletPricingRuleInput
): Promise<RepoResult<boolean>> {
  const hasAnyRule =
    (input.weekendPrice !== undefined && input.weekendPrice !== null && input.weekendPrice > 0) ||
    (input.seasonalPrice !== undefined && input.seasonalPrice !== null && input.seasonalPrice > 0);

  if (!isSupabaseConfigured || !supabase) {
    return { data: true, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    if (!hasAnyRule) {
      const { error } = await supabase
        .from('chalet_pricing_rules')
        .delete()
        .eq('chalet_id', chaletId);
      if (error) {
        // Ignore missing table if user didn't configure dynamic pricing
        return { data: true, error: null };
      }
      return { data: true, error: null };
    }

    const { error } = await supabase.from('chalet_pricing_rules').upsert(
      {
        chalet_id: chaletId,
        owner_id: user.id,
        weekend_price:
          input.weekendPrice && input.weekendPrice > 0 ? Math.round(input.weekendPrice) : null,
        seasonal_price:
          input.seasonalPrice && input.seasonalPrice > 0 ? Math.round(input.seasonalPrice) : null,
        seasonal_label: input.seasonalLabel?.trim() || '',
        seasonal_start: input.seasonalStart || null,
        seasonal_end: input.seasonalEnd || null,
      },
      { onConflict: 'chalet_id' }
    );

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر حفظ قواعد التسعير المرن (تأكد من تشغيل ترحيل 009).'),
      };
    }

    return { data: true, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر حفظ التسعير المرن.'),
    };
  }
}

function mapReviewFromRow(row: Record<string, unknown>): ChaletReviewRecord {
  return {
    id: String(row.id),
    chaletId: String(row.chalet_id ?? ''),
    reviewerName: String(row.reviewer_name ?? 'زائر'),
    rating: Math.min(5, Math.max(1, Number(row.rating ?? 5))),
    comment: String(row.comment ?? ''),
    isApproved: row.is_approved !== false,
    isVerifiedInteraction: Boolean(row.is_verified_interaction ?? false),
    interactionSource: row.interaction_source ? String(row.interaction_source) : undefined,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export function markLocalChaletInteraction(
  chaletId: string,
  source: 'contact_reveal' | 'booking' | 'video_tour' = 'contact_reveal'
): void {
  if (!chaletId) return;
  const current = loadLocalJson<Record<string, string>>(STORAGE_KEYS.localChaletInteractions, {});
  current[chaletId] = source;
  saveLocalJson(STORAGE_KEYS.localChaletInteractions, current);
}

export function hasLocalChaletInteraction(chaletId: string): {
  isVerified: boolean;
  source: string;
} {
  if (!chaletId) return { isVerified: false, source: '' };
  const current = loadLocalJson<Record<string, string>>(STORAGE_KEYS.localChaletInteractions, {});
  const src = current[chaletId];
  return src ? { isVerified: true, source: src } : { isVerified: false, source: '' };
}

export async function getMyChaletInteractionStatusRpc(chaletId: string): Promise<{
  isVerifiedInteraction: boolean;
  interactionSource: string;
}> {
  const local = hasLocalChaletInteraction(chaletId);
  if (!isSupabaseConfigured || !supabase) {
    return {
      isVerifiedInteraction: local.isVerified,
      interactionSource: local.source,
    };
  }
  try {
    const { data, error } = await supabase.rpc('get_my_chalet_interaction_status', {
      p_chalet_id: chaletId,
    });
    if (error || !data || typeof data !== 'object') {
      return {
        isVerifiedInteraction: local.isVerified,
        interactionSource: local.source,
      };
    }
    const obj = data as Record<string, unknown>;
    const serverVerified = Boolean(obj.is_verified_interaction ?? false);
    const serverSource = obj.interaction_source ? String(obj.interaction_source) : '';
    return {
      isVerifiedInteraction: serverVerified || local.isVerified,
      interactionSource: serverSource || local.source,
    };
  } catch {
    return {
      isVerifiedInteraction: local.isVerified,
      interactionSource: local.source,
    };
  }
}

export async function fetchChaletReviews(
  chaletId: string
): Promise<RepoResult<ChaletReviewRecord[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  try {
    const { data, error } = await supabase
      .from('chalet_reviews')
      .select(
        'id, chalet_id, reviewer_name, rating, comment, is_approved, is_verified_interaction, interaction_source, created_at'
      )
      .eq('chalet_id', chaletId)
      .eq('is_approved', true)
      .order('created_at', { ascending: false });

    if (error) {
      return { data: [], error: null };
    }

    return {
      data: (data ?? []).map((r) => mapReviewFromRow(r as Record<string, unknown>)),
      error: null,
    };
  } catch {
    return { data: [], error: null };
  }
}

export async function submitChaletReviewRpc(
  chaletId: string,
  reviewerName: string,
  rating: number,
  comment = ''
): Promise<RepoResult<ChaletReviewRecord>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  try {
    const { data, error } = await supabase.rpc('submit_chalet_review', {
      p_chalet_id: chaletId,
      p_reviewer_name: reviewerName.trim(),
      p_rating: rating,
      p_comment: comment.trim(),
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إرسال التقييم الآن.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return { data: mapReviewFromRow(data as Record<string, unknown>), error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إرسال التقييم الآن.'),
    };
  }
}

function mapNotificationFromRow(row: Record<string, unknown>): UserNotificationRecord {
  const rawType = String(row.type ?? 'system');
  const type: NotificationType =
    rawType === 'verification' || rawType === 'subscription' || rawType === 'report'
      ? rawType
      : 'system';
  const rawLink = row.link_section ? String(row.link_section) : '';
  const linkSection: RouteSection | undefined =
    rawLink === 'home' ||
    rawLink === 'bookings' ||
    rawLink === 'support' ||
    rawLink === 'pricing' ||
    rawLink === 'owner' ||
    rawLink === 'admin'
      ? rawLink
      : undefined;

  return {
    id: String(row.id),
    userId: String(row.user_id ?? ''),
    type,
    title: String(row.title ?? ''),
    body: String(row.body ?? ''),
    linkSection,
    isRead: Boolean(row.is_read),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function fetchMyNotifications(): Promise<RepoResult<UserNotificationRecord[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: [], error: null };
  }

  try {
    const { data, error } = await supabase
      .from('user_notifications')
      .select('id, user_id, type, title, body, link_section, is_read, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) {
      return { data: [], error: null };
    }

    return {
      data: (data ?? []).map((r) => mapNotificationFromRow(r as Record<string, unknown>)),
      error: null,
    };
  } catch {
    return { data: [], error: null };
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase
      .from('user_notifications')
      .update({ is_read: true })
      .eq('id', notificationId);
  } catch {
    // non-fatal
  }
}

export async function markAllNotificationsRead(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const user = await getCurrentAuthUser();
  if (!user) return;
  try {
    await supabase
      .from('user_notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('is_read', false);
  } catch {
    // non-fatal
  }
}

// ---------- Bookings, Quote RPC, My Bookings Pagination & Audit Timeline (`010`) ----------

const BOOKING_SELECT_COLUMNS =
  'id, chalet_id, renter_id, chalet_title, resort, destination_label, owner_name, guest_name, guest_phone, check_in, check_out, nights, rental_duration, guests, total_price, deposit_amount, remaining_amount, policy_accepted, notes, status, cancellation_policy, cancellation_reason, rejection_reason, modification_note, approved_at, confirmed_at, modified_at, cancelled_at, completed_at, expires_at, created_at, updated_at';

function normalizeBookingStatus(raw: unknown): BookingStatus {
  const s = String(raw ?? 'pending');
  if (
    s === 'pending' ||
    s === 'approved' ||
    s === 'payment_submitted' ||
    s === 'confirmed' ||
    s === 'modified' ||
    s === 'completed' ||
    s === 'cancelled' ||
    s === 'rejected' ||
    s === 'expired' ||
    s === 'pending_verification'
  ) {
    return s;
  }
  return 'pending';
}

function mapBookingFromRow(row: Record<string, unknown>): BookingRecord {
  const durRaw = String(row.rental_duration ?? 'daily');
  const rentalDuration: RentalDuration =
    durRaw === 'weekly' || durRaw === 'monthly' ? durRaw : 'daily';

  return {
    id: String(row.id),
    chaletId: String(row.chalet_id ?? ''),
    renterId: String(row.renter_id ?? ''),
    chaletTitle: String(row.chalet_title ?? ''),
    resort: String(row.resort ?? ''),
    destinationLabel: String(row.destination_label ?? ''),
    ownerName: String(row.owner_name ?? ''),
    guestName: String(row.guest_name ?? ''),
    guestPhone: String(row.guest_phone ?? ''),
    checkIn: String(row.check_in ?? ''),
    checkOut: String(row.check_out ?? ''),
    nights: Math.max(1, Number(row.nights ?? 1)),
    rentalDuration,
    guests: Math.max(1, Number(row.guests ?? 1)),
    totalPrice: Number(row.total_price ?? 0),
    depositAmount: Number(row.deposit_amount ?? 0),
    remainingAmount: Number(row.remaining_amount ?? 0),
    policyAccepted: Boolean(row.policy_accepted),
    notes: String(row.notes ?? ''),
    status: normalizeBookingStatus(row.status),
    cancellationPolicy: row.cancellation_policy ? String(row.cancellation_policy) : undefined,
    cancellationReason: row.cancellation_reason ? String(row.cancellation_reason) : undefined,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : undefined,
    modificationNote: row.modification_note ? String(row.modification_note) : undefined,
    approvedAt: row.approved_at ? String(row.approved_at) : undefined,
    confirmedAt: row.confirmed_at ? String(row.confirmed_at) : undefined,
    modifiedAt: row.modified_at ? String(row.modified_at) : undefined,
    cancelledAt: row.cancelled_at ? String(row.cancelled_at) : undefined,
    completedAt: row.completed_at ? String(row.completed_at) : undefined,
    expiresAt: row.expires_at ? String(row.expires_at) : undefined,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function fetchServerBookingQuote(params: {
  chaletId: string;
  checkIn: string;
  checkOut: string;
  rentalDuration?: RentalDuration;
}): Promise<RepoResult<ServerBookingQuote>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  try {
    const { data, error } = await supabase.rpc('calculate_booking_quote', {
      p_chalet_id: params.chaletId,
      p_check_in: params.checkIn,
      p_check_out: params.checkOut,
      p_rental_duration: params.rentalDuration ?? 'daily',
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر حساب السعر النهائي من الخادم.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    const r = data as Record<string, unknown>;
    return {
      data: {
        nights: Number(r.nights ?? 1),
        regularNights: Number(r.regular_nights ?? 0),
        weekendNights: Number(r.weekend_nights ?? 0),
        seasonalNights: Number(r.seasonal_nights ?? 0),
        unitPrice: Number(r.unit_price ?? 0),
        totalPrice: Number(r.total_price ?? 0),
        depositAmount: Number(r.deposit_amount ?? 0),
        remainingAmount: Number(r.remaining_amount ?? 0),
        isAvailable: r.is_available !== false,
        checkinTime: String(r.checkin_time ?? '١٤:٠٠ (٢:٠٠ عصراً)'),
        checkoutTime: String(r.checkout_time ?? '١٢:٠٠ (١٢:٠٠ ظهراً)'),
        cancellationPolicy: String(
          r.cancellation_policy ??
            'إلغاء مجاني قبل موعد الوصول بـ ١٠ أيام على الأقل؛ بعد ذلك يُخصم مبلغ جدية الحجز (إن وُجد).'
        ),
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر حساب تسعير الحجز من قاعدة البيانات.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function createBookingViaRpc(payload: {
  chaletId: string;
  checkIn: string;
  nights: number;
  duration: RentalDuration;
  guests: number;
  guestName: string;
  guestPhone: string;
  notes?: string;
  policyAccepted: boolean;
  channel?: 'form' | 'whatsapp' | 'phone';
}): Promise<RepoResult<BookingRecord>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  const normalizedPhone = normalizeEgyptianPhone(payload.guestPhone);
  if (!isValidEgyptianMobile(normalizedPhone)) {
    return { data: null, error: MESSAGES.phone_invalid, errorCode: 'phone_invalid' };
  }

  if (!payload.policyAccepted) {
    return { data: null, error: MESSAGES.policy_not_accepted, errorCode: 'policy_not_accepted' };
  }

  try {
    const { data, error } = await supabase.rpc('create_booking', {
      p_chalet_id: payload.chaletId,
      p_check_in: payload.checkIn,
      p_nights: payload.nights,
      p_duration: payload.duration,
      p_guests: payload.guests,
      p_guest_name: payload.guestName.trim(),
      p_guest_phone: normalizedPhone,
      p_notes: (payload.notes ?? '').trim(),
      p_policy_accepted: true,
      p_channel: payload.channel ?? 'form',
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إتمام إرسال طلب الحجز.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return { data: mapBookingFromRow(data as Record<string, unknown>), error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إرسال طلب الحجز.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function fetchMyBookingsPage(
  page = 0,
  pageSize = 10
): Promise<RepoResult<{ items: BookingRecord[]; hasMore: boolean }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: { items: [], hasMore: false }, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  const from = Math.max(0, page) * pageSize;
  const to = from + pageSize; // fetch +1 to detect hasMore without extra count query

  try {
    const { data, error } = await supabase
      .from('bookings')
      .select(BOOKING_SELECT_COLUMNS)
      .eq('renter_id', user.id)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل قائمة حجوزاتك.'),
      };
    }

    const rows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rows.length > pageSize;
    const sliced = hasMore ? rows.slice(0, pageSize) : rows;

    return {
      data: {
        items: sliced.map(mapBookingFromRow),
        hasMore,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل الحجوزات.'),
    };
  }
}

export async function modifyBookingViaRpc(payload: {
  bookingId: string;
  checkIn: string;
  checkOut: string;
  guests?: number;
  note?: string;
}): Promise<RepoResult<BookingRecord>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const { data, error } = await supabase.rpc('modify_my_booking', {
      p_booking_id: payload.bookingId,
      p_check_in: payload.checkIn,
      p_check_out: payload.checkOut,
      p_guests: payload.guests ?? null,
      p_note: (payload.note ?? '').trim(),
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تعديل الحجز في هذه المرحلة.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return { data: mapBookingFromRow(data as Record<string, unknown>), error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تعديل الحجز.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function cancelBookingViaRpc(
  bookingId: string,
  reason = ''
): Promise<RepoResult<BookingRecord>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const { data, error } = await supabase.rpc('cancel_booking', {
      p_booking_id: bookingId,
      p_reason: reason.trim() || null,
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إلغاء الحجز حالياً.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return { data: mapBookingFromRow(data as Record<string, unknown>), error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إلغاء الحجز.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function fetchBookingAuditTimeline(
  bookingId: string
): Promise<RepoResult<BookingAuditEvent[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }

  try {
    const { data, error } = await supabase.rpc('get_my_booking_audit_timeline', {
      p_booking_id: bookingId,
    });

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل سجل التحديثات.'),
      };
    }

    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    return {
      data: rows.map((r) => ({
        id: String(r.id),
        action: String(r.action ?? ''),
        summaryAr: String(r.summary_ar ?? ''),
        createdAt: String(r.created_at ?? new Date().toISOString()),
      })),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل سجل التحديثات.'),
    };
  }
}

// ---------- Customer Support Tickets (`support_tickets` + RPCs) ----------

const SUPPORT_TICKET_SELECT_COLUMNS =
  'id, ticket_code, user_id, booking_id, contact_name, contact_email, contact_phone, category, subject, message, status, admin_reply, responded_at, created_at, updated_at';

function mapSupportTicketFromRow(row: Record<string, unknown>): SupportTicketRecord {
  const catRaw = String(row.category ?? 'inquiry');
  const category: SupportTicketCategory =
    catRaw === 'booking_modify' ||
    catRaw === 'booking_cancel' ||
    catRaw === 'complaint' ||
    catRaw === 'technical'
      ? catRaw
      : 'inquiry';

  const statusRaw = String(row.status ?? 'open');
  const status: SupportTicketStatus =
    statusRaw === 'replied' || statusRaw === 'closed' ? statusRaw : 'open';

  return {
    id: String(row.id),
    ticketCode: String(row.ticket_code ?? ''),
    userId: row.user_id ? String(row.user_id) : undefined,
    bookingId: row.booking_id ? String(row.booking_id) : undefined,
    contactName: String(row.contact_name ?? ''),
    contactEmail: String(row.contact_email ?? ''),
    contactPhone: String(row.contact_phone ?? ''),
    category,
    subject: String(row.subject ?? ''),
    message: String(row.message ?? ''),
    status,
    adminReply: row.admin_reply ? String(row.admin_reply) : undefined,
    respondedAt: row.responded_at ? String(row.responded_at) : undefined,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function submitSupportTicketRpc(payload: {
  category: SupportTicketCategory;
  subject: string;
  message: string;
  bookingId?: string;
  contactName: string;
  contactEmail?: string;
  contactPhone?: string;
}): Promise<RepoResult<{ id: string; ticketCode: string; status: SupportTicketStatus }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ في هذه البيئة.' };
  }

  try {
    const { data, error } = await supabase.rpc('submit_support_ticket', {
      p_category: payload.category,
      p_subject: payload.subject.trim(),
      p_message: payload.message.trim(),
      p_booking_id: payload.bookingId?.trim() || null,
      p_contact_name: payload.contactName.trim(),
      p_contact_email: (payload.contactEmail ?? '').trim(),
      p_contact_phone: (payload.contactPhone ?? '').trim(),
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إرسال طلب الدعم الآن.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    const r = data as Record<string, unknown>;
    return {
      data: {
        id: String(r.id ?? ''),
        ticketCode: String(r.ticket_code ?? ''),
        status: (r.status === 'replied' || r.status === 'closed' ? r.status : 'open') as SupportTicketStatus,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إرسال طلب الدعم.'),
      errorCode: extractErrorCodeKey(err) ?? undefined,
    };
  }
}

export async function fetchMySupportTicketsPage(
  page = 0,
  pageSize = 10
): Promise<RepoResult<{ items: SupportTicketRecord[]; hasMore: boolean }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: { items: [], hasMore: false }, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  const from = Math.max(0, page) * pageSize;
  const to = from + pageSize;

  try {
    const { data, error } = await supabase
      .from('support_tickets')
      .select(SUPPORT_TICKET_SELECT_COLUMNS)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل تذاكر الدعم الخاصة بك.'),
      };
    }

    const rows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rows.length > pageSize;
    const sliced = hasMore ? rows.slice(0, pageSize) : rows;

    return {
      data: {
        items: sliced.map(mapSupportTicketFromRow),
        hasMore,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل التذاكر.'),
    };
  }
}

export async function fetchAdminSupportTicketsPage(
  page = 0,
  pageSize = 20
): Promise<RepoResult<{ items: SupportTicketRecord[]; hasMore: boolean }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: { items: [], hasMore: false }, error: null };
  }

  const from = Math.max(0, page) * pageSize;
  const to = from + pageSize;

  try {
    const { data, error } = await supabase
      .from('support_tickets')
      .select(SUPPORT_TICKET_SELECT_COLUMNS)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل تذاكر الدعم.'),
      };
    }

    const rows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rows.length > pageSize;
    const sliced = hasMore ? rows.slice(0, pageSize) : rows;

    return {
      data: {
        items: sliced.map(mapSupportTicketFromRow),
        hasMore,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل تذاكر الدعم.'),
    };
  }
}

export async function adminUpdateSupportTicketRpc(
  ticketId: string,
  status: SupportTicketStatus,
  adminReply?: string
): Promise<RepoResult<SupportTicketRecord>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }

  try {
    const { data, error } = await supabase.rpc('admin_update_support_ticket', {
      p_ticket_id: ticketId,
      p_status: status,
      p_admin_reply: adminReply?.trim() || null,
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحديث تذكرة الدعم.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return { data: mapSupportTicketFromRow(data as Record<string, unknown>), error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحديث تذكرة الدعم.'),
    };
  }
}

// ---------- Admin Audit Logs (`audit_logs`) ----------

export async function fetchAdminAuditLogsPage(
  page = 0,
  pageSize = 25
): Promise<RepoResult<{ items: AuditLogRecord[]; hasMore: boolean }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: { items: [], hasMore: false }, error: null };
  }

  const from = Math.max(0, page) * pageSize;
  const to = from + pageSize;

  try {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, actor_id, actor_role, action, entity_type, entity_id, summary_ar, old_data, new_data, created_at')
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل سجل التدقيق الأمني.'),
      };
    }

    const rows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rows.length > pageSize;
    const sliced = hasMore ? rows.slice(0, pageSize) : rows;

    return {
      data: {
        items: sliced.map((r) => ({
          id: String(r.id),
          actorId: r.actor_id ? String(r.actor_id) : undefined,
          actorRole: String(r.actor_role ?? 'system'),
          action: String(r.action ?? ''),
          entityType: String(r.entity_type ?? ''),
          entityId: String(r.entity_id ?? ''),
          summaryAr: String(r.summary_ar ?? ''),
          oldData: (r.old_data as Record<string, unknown> | null) ?? null,
          newData: (r.new_data as Record<string, unknown> | null) ?? null,
          createdAt: String(r.created_at ?? new Date().toISOString()),
        })),
        hasMore,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل سجل التدقيق.'),
    };
  }
}

// ---------- Broker Suite & View Analytics (Migration 011) ----------

export async function recordChaletViewRpc(chaletId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !chaletId || chaletId.startsWith('demo-')) {
    return;
  }
  try {
    const incRes = await supabase.rpc('increment_chalet_views', { p_chalet_id: chaletId });
    if (!incRes.error) return;
  } catch {
    // Fallback to record_chalet_view
  }
  try {
    await supabase.rpc('record_chalet_view', { p_chalet_id: chaletId });
  } catch {
    // Graceful no-op if migration 011 is not yet applied
  }
}

export async function fetchOwnerViewAnalytics(): Promise<RepoResult<OwnerViewAnalytics>> {
  const empty: OwnerViewAnalytics = {
    totalViews: 0,
    viewsLast7Days: 0,
    totalReveals: 0,
    totalWhatsappClicks: 0,
    perChaletViews: {},
  };

  if (!isSupabaseConfigured || !supabase) {
    return { data: empty, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const { data, error } = await supabase.rpc('get_owner_chalet_analytics');
    if (error) {
      return { data: empty, error: null };
    }

    const obj = (data as Record<string, unknown> | null) ?? {};
    const perMap: Record<string, ChaletViewStat> = {};
    const rows = Array.isArray(obj.per_chalet_views)
      ? (obj.per_chalet_views as Record<string, unknown>[])
      : [];
    for (const r of rows) {
      if (!r.chalet_id) continue;
      const cid = String(r.chalet_id);
      perMap[cid] = {
        chaletId: cid,
        totalViews: Number(r.total_views ?? 0),
        viewsLast7Days: Number(r.views_last_7_days ?? 0),
        revealsCount:
          r.reveals_count !== undefined && r.reveals_count !== null
            ? Number(r.reveals_count)
            : undefined,
        whatsappClicks:
          r.whatsapp_clicks !== undefined && r.whatsapp_clicks !== null
            ? Number(r.whatsapp_clicks)
            : undefined,
      };
    }

    return {
      data: {
        totalViews: Number(obj.total_views ?? 0),
        viewsLast7Days: Number(obj.views_last_7_days ?? 0),
        totalReveals:
          obj.total_reveals !== undefined && obj.total_reveals !== null
            ? Number(obj.total_reveals)
            : undefined,
        totalWhatsappClicks:
          obj.total_whatsapp_clicks !== undefined && obj.total_whatsapp_clicks !== null
            ? Number(obj.total_whatsapp_clicks)
            : undefined,
        perChaletViews: perMap,
      },
      error: null,
    };
  } catch {
    return { data: empty, error: null };
  }
}

export async function trackChaletConversionRpc(
  chaletId: string,
  eventType: 'reveal' | 'whatsapp'
): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !chaletId || chaletId.startsWith('demo-')) {
    return;
  }
  try {
    await supabase.rpc('track_chalet_conversion', {
      p_chalet_id: chaletId,
      p_event_type: eventType,
    });
  } catch {
    // Graceful no-op if migration 014 is not yet applied
  }
}

export async function adminToggleOwnerSuspensionRpc(
  ownerId: string,
  suspend: boolean,
  reason = ''
): Promise<RepoResult<{ ownerId: string; isSuspended: boolean; affectedUnits: number }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الاتصال بـ Supabase غير مهيأ.' };
  }
  try {
    const { data, error } = await supabase.rpc('admin_toggle_owner_suspension', {
      p_owner_id: ownerId,
      p_suspend: suspend,
      p_reason: reason.trim(),
    });
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحديث حالة حساب المعلن.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }
    const obj = (data as Record<string, unknown> | null) ?? {};
    return {
      data: {
        ownerId: String(obj.owner_id ?? ownerId),
        isSuspended: Boolean(obj.is_suspended ?? suspend),
        affectedUnits: Number(obj.affected_units ?? 0),
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحديث حالة حساب المعلن.'),
    };
  }
}

export async function adminListOwnerSummariesRpc(): Promise<RepoResult<AdminOwnerSummary[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  try {
    const { data, error } = await supabase.rpc('admin_list_owner_summaries');
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل قائمة المعلنين.'),
      };
    }
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    return {
      data: rows.map((row) => ({
        ownerId: String(row.owner_id ?? ''),
        name: String(row.name ?? 'معلن AgzStay'),
        phone: String(row.phone ?? ''),
        advertiserType: row.advertiser_type === 'broker' ? 'broker' : 'owner',
        role:
          row.role === 'admin' || row.role === 'owner'
            ? (row.role as ProfileRole)
            : 'guest',
        verificationStatus: String(row.verification_status ?? 'unverified'),
        isSuspended: Boolean(row.is_suspended),
        suspendedReason: String(row.suspended_reason ?? ''),
        suspendedAt: row.suspended_at ? String(row.suspended_at) : undefined,
        totalUnits: Number(row.total_units ?? 0),
        activeUnits: Number(row.active_units ?? 0),
        createdAt: row.created_at ? String(row.created_at) : undefined,
      })),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل قائمة المعلنين.'),
    };
  }
}

export async function fetchBrokerCatalogProfile(params: {
  ownerId?: string;
  slug?: string;
}): Promise<BrokerCatalogProfile | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    let query = supabase
      .from('broker_profiles')
      .select('owner_id, slug, display_name, bio, updated_at');

    if (params.ownerId) {
      query = query.eq('owner_id', params.ownerId);
    } else if (params.slug) {
      query = query.eq('slug', params.slug);
    } else {
      return null;
    }

    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;
    const row = data as Record<string, unknown>;
    return {
      ownerId: String(row.owner_id ?? ''),
      slug: String(row.slug ?? ''),
      displayName: String(row.display_name ?? ''),
      bio: String(row.bio ?? ''),
      updatedAt: row.updated_at ? String(row.updated_at) : undefined,
    };
  } catch {
    return null;
  }
}

export async function upsertMyBrokerProfileRpc(params: {
  slug: string;
  displayName: string;
  bio: string;
}): Promise<RepoResult<BrokerCatalogProfile>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الخدمة غير متصلة حالياً بقاعدة البيانات.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }

  try {
    const { data, error } = await supabase.rpc('upsert_my_broker_profile', {
      p_slug: params.slug,
      p_display_name: params.displayName,
      p_bio: params.bio,
    });
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر حفظ نبذة الكتالوج.'),
      };
    }
    const row = (data as Record<string, unknown> | null) ?? {};
    return {
      data: {
        ownerId: String(row.owner_id ?? user.id),
        slug: String(row.slug ?? params.slug),
        displayName: String(row.display_name ?? params.displayName),
        bio: String(row.bio ?? params.bio),
        updatedAt: row.updated_at ? String(row.updated_at) : undefined,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر حفظ نبذة المكتب.'),
    };
  }
}

// ============================================================================
// Migration 012: AI Lead Inquiries, iCal Sync, Co-Brokering & Webhook Alerts
// ============================================================================

function mapAiLeadInquiryRow(row: Record<string, unknown>): AiLeadInquiryRecord {
  const rawSource = String(row.source ?? 'auto_responder');
  const source: AiLeadInquiryRecord['source'] =
    rawSource === 'whatsapp_summary' ||
    rawSource === 'hold_24h' ||
    rawSource === 'video_tour'
      ? rawSource
      : 'auto_responder';
  const rawStatus = String(row.status ?? 'new');
  const status: AiLeadInquiryStatus =
    rawStatus === 'contacted' || rawStatus === 'archived' ? rawStatus : 'new';

  return {
    id: String(row.id ?? ''),
    chaletId: String(row.chalet_id ?? ''),
    ownerId: row.owner_id ? String(row.owner_id) : undefined,
    chaletTitle: String(row.chalet_title ?? ''),
    visitorName: String(row.visitor_name ?? 'زائر مهتم'),
    visitorPhone: String(row.visitor_phone ?? ''),
    checkIn: row.check_in ? String(row.check_in) : undefined,
    checkOut: row.check_out ? String(row.check_out) : undefined,
    nights: Number(row.nights ?? 2),
    guests: Number(row.guests ?? 2),
    estimatedTotal: Number(row.estimated_total ?? 0),
    summaryText: String(row.summary_text ?? ''),
    source,
    status,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function submitAiLeadInquiryRpc(params: {
  chaletId: string;
  visitorName?: string;
  visitorPhone?: string;
  checkIn?: string;
  checkOut?: string;
  nights?: number;
  guests?: number;
  estimatedTotal?: number;
  summaryText?: string;
  source?: 'auto_responder' | 'whatsapp_summary' | 'hold_24h' | 'video_tour';
}): Promise<RepoResult<AiLeadInquiryRecord | null>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: null };
  }
  try {
    const { data, error } = await supabase.rpc('submit_ai_lead_inquiry', {
      p_chalet_id: params.chaletId,
      p_visitor_name: (params.visitorName ?? '').trim() || 'زائر مهتم',
      p_visitor_phone: (params.visitorPhone ?? '').trim(),
      p_check_in: params.checkIn || null,
      p_check_out: params.checkOut || null,
      p_nights: Math.max(1, Math.round(params.nights ?? 2)),
      p_guests: Math.max(1, Math.round(params.guests ?? 2)),
      p_estimated_total: Math.max(0, Math.round(params.estimatedTotal ?? 0)),
      p_summary_text: (params.summaryText ?? '').trim(),
      p_source: params.source ?? 'auto_responder',
    });
    if (error) {
      return { data: null, error: formatSupabaseError(error, 'تعذر تسجيل الاستفسار.') };
    }
    const row = (data as Record<string, unknown> | null) ?? null;
    return { data: row ? mapAiLeadInquiryRow(row) : null, error: null };
  } catch {
    return { data: null, error: null };
  }
}

export async function fetchOwnerAiLeadInquiries(): Promise<RepoResult<AiLeadInquiryRecord[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: [], error: null };
  }
  try {
    const { data, error } = await supabase
      .from('ai_lead_inquiries')
      .select(
        'id, chalet_id, owner_id, chalet_title, visitor_name, visitor_phone, check_in, check_out, nights, guests, estimated_total, summary_text, source, status, created_at'
      )
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      return { data: [], error: null };
    }
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    return { data: rows.map(mapAiLeadInquiryRow), error: null };
  } catch {
    return { data: [], error: null };
  }
}

export async function updateAiLeadInquiryStatus(
  inquiryId: string,
  status: AiLeadInquiryStatus
): Promise<RepoResult<boolean>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الخدمة غير متصلة حالياً.' };
  }
  try {
    const { error } = await supabase
      .from('ai_lead_inquiries')
      .update({ status })
      .eq('id', inquiryId);
    if (error) {
      return { data: null, error: formatSupabaseError(error, 'تعذر تحديث حالة الاستفسار.') };
    }
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatSupabaseError(err, 'تعذر تحديث حالة الاستفسار.') };
  }
}

export async function fetchMyChaletIcalSettings(): Promise<
  RepoResult<Record<string, ChaletIcalSettings>>
> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: {}, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: {}, error: null };
  }
  try {
    const { data, error } = await supabase
      .from('chalet_ical_links')
      .select('chalet_id, import_url, auto_sync_enabled, last_synced_at, last_sync_count')
      .eq('owner_id', user.id);

    if (error) {
      return { data: {}, error: null };
    }
    const map: Record<string, ChaletIcalSettings> = {};
    for (const row of (data as Record<string, unknown>[]) ?? []) {
      const id = String(row.chalet_id ?? '');
      if (!id) continue;
      map[id] = {
        chaletId: id,
        importUrl: String(row.import_url ?? ''),
        autoSyncEnabled: Boolean(row.auto_sync_enabled ?? true),
        lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : undefined,
        lastSyncCount: Number(row.last_sync_count ?? 0),
      };
    }
    return { data: map, error: null };
  } catch {
    return { data: {}, error: null };
  }
}

export async function upsertChaletIcalSettingsRpc(params: {
  chaletId: string;
  importUrl: string;
  autoSyncEnabled?: boolean;
}): Promise<RepoResult<ChaletIcalSettings>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الخدمة غير متصلة حالياً.' };
  }
  try {
    const { data, error } = await supabase.rpc('upsert_chalet_ical_settings', {
      p_chalet_id: params.chaletId,
      p_import_url: params.importUrl.trim(),
      p_auto_sync: params.autoSyncEnabled ?? true,
    });
    if (error) {
      return { data: null, error: formatSupabaseError(error, 'تعذر حفظ إعدادات مزامنة iCal.') };
    }
    const row = (data as Record<string, unknown> | null) ?? {};
    return {
      data: {
        chaletId: String(row.chalet_id ?? params.chaletId),
        importUrl: String(row.import_url ?? params.importUrl),
        autoSyncEnabled: Boolean(row.auto_sync_enabled ?? true),
        lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : undefined,
        lastSyncCount: Number(row.last_sync_count ?? 0),
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatSupabaseError(err, 'تعذر حفظ إعدادات iCal.') };
  }
}

export async function syncChaletIcalBlockedDatesRpc(params: {
  chaletId: string;
  dates: string[];
  importUrl?: string;
}): Promise<RepoResult<{ importedCount: number; blockedDates: string[] }>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الخدمة غير متصلة حالياً.' };
  }
  try {
    const { data, error } = await supabase.rpc('sync_chalet_ical_blocked_dates', {
      p_chalet_id: params.chaletId,
      p_dates: params.dates,
      p_import_url: params.importUrl?.trim() || null,
    });
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر حفظ التواريخ المستوردة من ملف التقويم.'),
      };
    }
    const obj = (data as Record<string, unknown> | null) ?? {};
    const blockedDates = Array.isArray(obj.blocked_dates)
      ? obj.blocked_dates.map((d) => String(d))
      : params.dates;
    return {
      data: {
        importedCount: Number(obj.imported_count ?? params.dates.length),
        blockedDates,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر مزامنة التواريخ في قاعدة البيانات.'),
    };
  }
}

export async function fetchMyCoBrokeringSettings(): Promise<
  RepoResult<Record<string, CoBrokeringSetting>>
> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: {}, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: {}, error: null };
  }
  try {
    const { data, error } = await supabase
      .from('chalet_cobrokering')
      .select('chalet_id, owner_id, is_enabled, commission_percent, broker_note, contact_phone')
      .eq('owner_id', user.id);

    if (error) {
      return { data: {}, error: null };
    }
    const map: Record<string, CoBrokeringSetting> = {};
    for (const row of (data as Record<string, unknown>[]) ?? []) {
      const id = String(row.chalet_id ?? '');
      if (!id) continue;
      map[id] = {
        chaletId: id,
        ownerId: String(row.owner_id ?? user.id),
        isEnabled: Boolean(row.is_enabled),
        commissionPercent: Number(row.commission_percent ?? 5),
        brokerNote: String(row.broker_note ?? ''),
        contactPhone: row.contact_phone ? String(row.contact_phone) : '',
      };
    }
    return { data: map, error: null };
  } catch {
    return { data: {}, error: null };
  }
}

export async function upsertChaletCoBrokeringRpc(params: {
  chaletId: string;
  isEnabled: boolean;
  commissionPercent: number;
  brokerNote: string;
}): Promise<RepoResult<CoBrokeringSetting>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الخدمة غير متصلة حالياً.' };
  }
  try {
    const { data, error } = await supabase.rpc('upsert_chalet_cobrokering', {
      p_chalet_id: params.chaletId,
      p_is_enabled: params.isEnabled,
      p_commission_percent: Math.max(0, Math.min(50, params.commissionPercent)),
      p_broker_note: params.brokerNote.trim(),
    });
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحديث إعدادات الترشيح المتبادل.'),
      };
    }
    const row = (data as Record<string, unknown> | null) ?? {};
    return {
      data: {
        chaletId: String(row.chalet_id ?? params.chaletId),
        ownerId: String(row.owner_id ?? ''),
        isEnabled: Boolean(row.is_enabled),
        commissionPercent: Number(row.commission_percent ?? params.commissionPercent),
        brokerNote: String(row.broker_note ?? params.brokerNote),
        contactPhone: row.contact_phone ? String(row.contact_phone) : '',
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحديث إعدادات الترشيح المتبادل.'),
    };
  }
}

export async function fetchCoBrokeringMarketplace(
  activeChalets: Chalet[]
): Promise<RepoResult<CoBrokeringMarketplaceItem[]>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: [], error: null };
  }
  try {
    const { data, error } = await supabase
      .from('chalet_cobrokering')
      .select('chalet_id, owner_id, is_enabled, commission_percent, broker_note, contact_phone')
      .eq('is_enabled', true)
      .neq('owner_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(60);

    if (error) {
      return { data: [], error: null };
    }
    const chaletById = new Map(activeChalets.map((c) => [c.id, c]));
    const items: CoBrokeringMarketplaceItem[] = [];
    for (const row of (data as Record<string, unknown>[]) ?? []) {
      const chaletId = String(row.chalet_id ?? '');
      const unit = chaletById.get(chaletId);
      if (!unit) continue;
      items.push({
        chalet: unit,
        setting: {
          chaletId,
          ownerId: String(row.owner_id ?? ''),
          isEnabled: Boolean(row.is_enabled),
          commissionPercent: Number(row.commission_percent ?? 5),
          brokerNote: String(row.broker_note ?? ''),
          contactPhone: row.contact_phone ? String(row.contact_phone) : '',
        },
      });
    }
    return { data: items, error: null };
  } catch {
    return { data: [], error: null };
  }
}

export async function fetchMyWebhookConfig(): Promise<RepoResult<NotificationWebhookConfig | null>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: null };
  }
  try {
    const { data, error } = await supabase
      .from('notification_webhooks')
      .select('webhook_url, is_enabled, events')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !data) {
      return { data: null, error: null };
    }
    const row = data as Record<string, unknown>;
    return {
      data: {
        webhookUrl: String(row.webhook_url ?? ''),
        isEnabled: Boolean(row.is_enabled),
        events: Array.isArray(row.events) ? row.events.map((e) => String(e)) : ['inquiry', 'subscription'],
      },
      error: null,
    };
  } catch {
    return { data: null, error: null };
  }
}

export async function saveMyWebhookConfig(
  config: NotificationWebhookConfig
): Promise<RepoResult<NotificationWebhookConfig>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'الخدمة غير متصلة حالياً.' };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: null, error: MESSAGES.not_authenticated, errorCode: 'not_authenticated' };
  }
  const cleanUrl = config.webhookUrl.trim();
  if (cleanUrl && !cleanUrl.startsWith('https://')) {
    return {
      data: null,
      error: 'يجب أن يبدأ رابط Webhook ببروتوكول https:// الآمن.',
    };
  }
  try {
    const { data, error } = await supabase
      .from('notification_webhooks')
      .upsert(
        {
          user_id: user.id,
          webhook_url: cleanUrl,
          is_enabled: config.isEnabled && Boolean(cleanUrl),
          events: config.events,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )
      .select('webhook_url, is_enabled, events')
      .single();

    if (error) {
      return { data: null, error: formatSupabaseError(error, 'تعذر حفظ إعدادات Webhook.') };
    }
    const row = (data as Record<string, unknown> | null) ?? {};
    return {
      data: {
        webhookUrl: String(row.webhook_url ?? cleanUrl),
        isEnabled: Boolean(row.is_enabled),
        events: Array.isArray(row.events) ? row.events.map((e) => String(e)) : config.events,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatSupabaseError(err, 'تعذر حفظ إعدادات Webhook.') };
  }
}

export async function dispatchWebhookAlert(params: {
  eventType: string;
  title: string;
  message: string;
  webhookUrl?: string;
}): Promise<{ sent: boolean; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { sent: false, error: 'الخدمة غير متصلة حالياً.' };
  }
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) {
      return { sent: false, error: 'يرجى تسجيل الدخول لإرسال تنبيه Webhook.' };
    }
    const response = await fetch('/api/notify-webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        eventType: params.eventType,
        title: params.title,
        message: params.message,
        webhookUrl: params.webhookUrl?.trim() || undefined,
      }),
    });
    const json = (await response.json()) as { sent?: boolean; error?: string };
    if (!response.ok) {
      return { sent: false, error: json.error ?? 'تعذر إرسال التنبيه.' };
    }
    return { sent: Boolean(json.sent), error: null };
  } catch {
    return { sent: false, error: 'تعذر الاتصال بخدمة التنبيهات حالياً.' };
  }
}

// ============================================================================
// Migration 013: Listing Freshness, Resort Ambassadors, Broadcast Requests & AI Proxy
// ============================================================================

export async function confirmChaletFreshnessRpc(chaletId: string): Promise<RepoResult<string>> {
  const nowIso = new Date().toISOString();
  if (!isSupabaseConfigured || !supabase) {
    return { data: nowIso, error: null };
  }
  try {
    const { data, error } = await supabase.rpc('confirm_chalet_freshness', {
      p_chalet_id: chaletId,
    });
    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تأكيد تحديث الوحدة الآن.'),
      };
    }
    return { data: data ? String(data) : nowIso, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تأكيد تحديث الوحدة.'),
    };
  }
}

export async function fetchResortAmbassadorOwnerIds(): Promise<string[]> {
  if (!isSupabaseConfigured || !supabase) {
    return [];
  }
  try {
    const { data, error } = await supabase.rpc('get_resort_ambassador_owner_ids');
    if (error || !Array.isArray(data)) {
      return [];
    }
    return data.map((item) => String(item)).filter(Boolean);
  } catch {
    return [];
  }
}

function mapRentalRequestOfferRow(row: Record<string, unknown>): RentalRequestOfferRecord {
  return {
    id: String(row.id ?? ''),
    requestId: String(row.request_id ?? ''),
    hostId: String(row.host_id ?? ''),
    hostName: String(row.host_name ?? 'معلن AgzStay'),
    hostPhone: String(row.host_phone ?? ''),
    chaletId: row.chalet_id ? String(row.chalet_id) : undefined,
    chaletTitle: String(row.chalet_title ?? ''),
    offeredPrice: Number(row.offered_price ?? 0),
    message: String(row.message ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapRentalRequestRow(row: Record<string, unknown>): RentalRequestRecord {
  const rawStatus = String(row.status ?? 'active');
  const status: RentalRequestStatus =
    rawStatus === 'fulfilled' || rawStatus === 'closed' ? rawStatus : 'active';
  return {
    id: String(row.id ?? ''),
    requesterId: row.requester_id ? String(row.requester_id) : undefined,
    requesterName: String(row.requester_name ?? 'مستأجر'),
    requesterPhone: String(row.requester_phone ?? ''),
    governorate: String(row.governorate ?? ''),
    areaOrVillage: String(row.area_or_village ?? ''),
    checkIn: row.check_in ? String(row.check_in) : undefined,
    checkOut: row.check_out ? String(row.check_out) : undefined,
    bedrooms: Number(row.bedrooms ?? 2),
    guests: Number(row.guests ?? 4),
    maxBudget: Number(row.max_budget ?? 0),
    notes: String(row.notes ?? ''),
    status,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function submitRentalRequestRpc(params: {
  requesterName: string;
  requesterPhone: string;
  governorate: string;
  areaOrVillage?: string;
  checkIn?: string;
  checkOut?: string;
  bedrooms: number;
  guests: number;
  maxBudget: number;
  notes?: string;
}): Promise<RepoResult<RentalRequestRecord>> {
  const cleanPhone = normalizeEgyptianPhone(params.requesterPhone);
  if (!isValidEgyptianMobile(cleanPhone)) {
    return { data: null, error: MESSAGES.phone_invalid, errorCode: 'phone_invalid' };
  }

  if (!isSupabaseConfigured || !supabase) {
    const localRecord: RentalRequestRecord = {
      id: `local-req-${Date.now()}`,
      requesterName: params.requesterName.trim(),
      requesterPhone: cleanPhone,
      governorate: params.governorate.trim(),
      areaOrVillage: (params.areaOrVillage ?? '').trim(),
      checkIn: params.checkIn || undefined,
      checkOut: params.checkOut || undefined,
      bedrooms: Math.max(1, Math.round(params.bedrooms)),
      guests: Math.max(1, Math.round(params.guests)),
      maxBudget: Math.max(0, Math.round(params.maxBudget)),
      notes: (params.notes ?? '').trim(),
      status: 'active',
      createdAt: new Date().toISOString(),
      offers: [],
    };
    const existing = loadLocalJson<RentalRequestRecord[]>(STORAGE_KEYS.localRentalRequests, []);
    saveLocalJson(STORAGE_KEYS.localRentalRequests, [localRecord, ...existing].slice(0, 30));
    return { data: localRecord, error: null };
  }

  try {
    const { data, error } = await supabase.rpc('submit_rental_request', {
      p_requester_name: params.requesterName.trim(),
      p_requester_phone: cleanPhone,
      p_governorate: params.governorate.trim(),
      p_area_or_village: (params.areaOrVillage ?? '').trim(),
      p_check_in: params.checkIn || null,
      p_check_out: params.checkOut || null,
      p_bedrooms: Math.max(1, Math.round(params.bedrooms)),
      p_guests: Math.max(1, Math.round(params.guests)),
      p_max_budget: Math.max(0, Math.round(params.maxBudget)),
      p_notes: (params.notes ?? '').trim(),
    });

    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إرسال طلبك المفتوح الآن.'),
        errorCode: extractErrorCodeKey(error) ?? undefined,
      };
    }

    return {
      data: mapRentalRequestRow(data as Record<string, unknown>),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إرسال طلبك المفتوح.'),
    };
  }
}

export async function fetchActiveRentalRequests(): Promise<RepoResult<RentalRequestRecord[]>> {
  const localRequests = loadLocalJson<RentalRequestRecord[]>(STORAGE_KEYS.localRentalRequests, []);
  if (!isSupabaseConfigured || !supabase) {
    return { data: localRequests, error: null };
  }
  try {
    const { data, error } = await supabase
      .from('rental_requests')
      .select(
        'id, requester_id, requester_name, requester_phone, governorate, area_or_village, check_in, check_out, bedrooms, guests, max_budget, notes, status, created_at'
      )
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      return { data: localRequests, error: null };
    }

    const mapped = (data ?? []).map((row) =>
      mapRentalRequestRow(row as Record<string, unknown>)
    );

    if (mapped.length === 0) {
      return { data: localRequests, error: null };
    }

    const reqIds = mapped.map((r) => r.id);
    const { data: offersData } = await supabase
      .from('rental_request_offers')
      .select('id, request_id, host_id, host_name, host_phone, chalet_id, chalet_title, offered_price, message, created_at')
      .in('request_id', reqIds)
      .order('created_at', { ascending: false });

    const offersByReq = new Map<string, RentalRequestOfferRecord[]>();
    for (const row of (offersData as Record<string, unknown>[] | null) ?? []) {
      const mappedOffer = mapRentalRequestOfferRow(row);
      const list = offersByReq.get(mappedOffer.requestId) ?? [];
      list.push(mappedOffer);
      offersByReq.set(mappedOffer.requestId, list);
    }

    return {
      data: mapped.map((req) => ({
        ...req,
        offers: offersByReq.get(req.id) ?? [],
      })),
      error: null,
    };
  } catch {
    return { data: localRequests, error: null };
  }
}

export async function submitRentalRequestOfferRpc(params: {
  requestId: string;
  chaletId: string;
  offeredPrice?: number;
  message?: string;
}): Promise<RepoResult<RentalRequestOfferRecord>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'يرجى ربط Supabase لإرسال ترشيحات الوحدات.' };
  }
  try {
    const { data, error } = await supabase.rpc('submit_rental_request_offer', {
      p_request_id: params.requestId,
      p_chalet_id: params.chaletId,
      p_offered_price: Math.max(0, Math.round(params.offeredPrice ?? 0)),
      p_message: (params.message ?? '').trim(),
    });
    if (error || !data || typeof data !== 'object') {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر إرسال ترشيح الوحدة للعميل.'),
      };
    }
    return {
      data: mapRentalRequestOfferRow(data as Record<string, unknown>),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر إرسال ترشيح الوحدة.'),
    };
  }
}

export async function fetchMyRentalRequests(): Promise<RepoResult<RentalRequestRecord[]>> {
  const localRequests = loadLocalJson<RentalRequestRecord[]>(STORAGE_KEYS.localRentalRequests, []);
  if (!isSupabaseConfigured || !supabase) {
    return { data: localRequests, error: null };
  }
  const user = await getCurrentAuthUser();
  if (!user) {
    return { data: localRequests, error: null };
  }
  try {
    const { data, error } = await supabase
      .from('rental_requests')
      .select(
        'id, requester_id, requester_name, requester_phone, governorate, area_or_village, check_in, check_out, bedrooms, guests, max_budget, notes, status, created_at'
      )
      .eq('requester_id', user.id)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحميل طلباتك المفتوحة الآن.'),
      };
    }

    const mapped = (data ?? []).map((row) =>
      mapRentalRequestRow(row as Record<string, unknown>)
    );

    if (mapped.length === 0) {
      return { data: [], error: null };
    }

    const reqIds = mapped.map((r) => r.id);
    const { data: offersData } = await supabase
      .from('rental_request_offers')
      .select(
        'id, request_id, host_id, host_name, host_phone, chalet_id, chalet_title, offered_price, message, created_at'
      )
      .in('request_id', reqIds)
      .order('created_at', { ascending: false });

    const offersByReq = new Map<string, RentalRequestOfferRecord[]>();
    for (const row of (offersData as Record<string, unknown>[] | null) ?? []) {
      const mappedOffer = mapRentalRequestOfferRow(row);
      const list = offersByReq.get(mappedOffer.requestId) ?? [];
      list.push(mappedOffer);
      offersByReq.set(mappedOffer.requestId, list);
    }

    return {
      data: mapped.map((req) => ({
        ...req,
        offers: offersByReq.get(req.id) ?? [],
      })),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحميل طلباتك المفتوحة.'),
    };
  }
}

export async function updateMyRentalRequestStatus(
  requestId: string,
  status: RentalRequestStatus
): Promise<RepoResult<boolean>> {
  const existingLocal = loadLocalJson<RentalRequestRecord[]>(
    STORAGE_KEYS.localRentalRequests,
    []
  );
  const nextLocal = existingLocal.map((item) =>
    item.id === requestId ? { ...item, status } : item
  );
  saveLocalJson(STORAGE_KEYS.localRentalRequests, nextLocal);

  if (!isSupabaseConfigured || !supabase || requestId.startsWith('local-req-')) {
    return { data: true, error: null };
  }

  try {
    const { error } = await supabase
      .from('rental_requests')
      .update({ status })
      .eq('id', requestId);

    if (error) {
      return {
        data: null,
        error: formatSupabaseError(error, 'تعذر تحديث حالة الطلب المفتوح.'),
      };
    }
    return { data: true, error: null };
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err, 'تعذر تحديث حالة الطلب المفتوح.'),
    };
  }
}

export async function askAiAssistant(
  query: string,
  context?: { chaletId?: string; governorate?: string; summary?: string }
): Promise<{ reply: string | null; model?: string; error: string | null }> {
  try {
    const response = await fetch('/api/ai-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, context }),
    });
    const json = (await response.json()) as {
      reply?: string;
      model?: string;
      error?: string;
    };
    if (!response.ok || !json.reply) {
      return {
        reply: null,
        error: json.error ?? 'تعذر الحصول على رد من المساعد الآن.',
      };
    }
    return { reply: json.reply, model: json.model, error: null };
  } catch {
    return { reply: null, error: 'تعذر الاتصال بنقطة المساعد الذكي على الخادم.' };
  }
}
