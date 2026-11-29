import type { BookingRecord, BookingStatus } from '@/types/chalet';
import { formatArabicDate } from '@/utils/bookingPricing';

export const BOOKING_EXPIRATION_STORAGE_KEY = 'agzstay_booking_whatsapp_deadlines_v1';

/** Default 30-minute confirmation window via WhatsApp for pending bookings. */
export const DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS = 30 * 60 * 1000;

/** Warn urgently when remaining confirmation time drops to 10 minutes or less. */
export const URGENT_REMAINING_THRESHOLD_MS = 10 * 60 * 1000;

export interface BookingExpirationEntry {
  bookingId: string;
  chaletId?: string;
  startedAt: number;
  expiresAt: number;
  whatsappConfirmedAt?: number;
}

export interface BookingCountdownState {
  remainingMs: number;
  isConfirmedViaWhatsApp: boolean;
  isExpired: boolean;
  isUrgent: boolean;
  formattedRemaining: string;
  progressPercent: number;
}

export function isPendingWhatsAppConfirmationStatus(status: BookingStatus): boolean {
  return status === 'pending' || status === 'pending_verification';
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return (globalThis as unknown as { localStorage?: Storage }).localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

export function readBookingExpirationMap(): Record<string, BookingExpirationEntry> {
  const storage = getStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(BOOKING_EXPIRATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const clean: Record<string, BookingExpirationEntry> = {};
    for (const [id, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const obj = val as Record<string, unknown>;
      const startedAt = Number(obj.startedAt);
      const expiresAt = Number(obj.expiresAt);
      if (!Number.isFinite(startedAt) || !Number.isFinite(expiresAt)) continue;
      const confirmedRaw = obj.whatsappConfirmedAt;
      const whatsappConfirmedAt =
        confirmedRaw !== undefined && Number.isFinite(Number(confirmedRaw))
          ? Number(confirmedRaw)
          : undefined;
      clean[id] = {
        bookingId: String(obj.bookingId || id),
        chaletId: typeof obj.chaletId === 'string' ? obj.chaletId : undefined,
        startedAt,
        expiresAt,
        whatsappConfirmedAt,
      };
    }
    return clean;
  } catch {
    return {};
  }
}

export function writeBookingExpirationMap(
  map: Record<string, BookingExpirationEntry>
): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(BOOKING_EXPIRATION_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

/**
 * Registers or retrieves the localStorage WhatsApp confirmation deadline for a pending booking.
 */
export function registerPendingBookingExpiration(
  booking: Pick<BookingRecord, 'id' | 'chaletId' | 'status' | 'createdAt' | 'expiresAt'>,
  windowMs = DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS,
  nowMs = Date.now()
): BookingExpirationEntry | null {
  if (!booking.id || !isPendingWhatsAppConfirmationStatus(booking.status)) {
    return null;
  }

  const map = readBookingExpirationMap();
  const existing = map[booking.id];
  if (existing) {
    return existing;
  }

  const createdMs = booking.createdAt ? Date.parse(booking.createdAt) : Number.NaN;
  const startedAt =
    Number.isFinite(createdMs) && createdMs <= nowMs && nowMs - createdMs <= windowMs
      ? createdMs
      : nowMs;

  let expiresAt = startedAt + windowMs;
  if (booking.expiresAt) {
    const serverExpMs = Date.parse(booking.expiresAt);
    if (Number.isFinite(serverExpMs) && serverExpMs > startedAt && serverExpMs < expiresAt) {
      expiresAt = serverExpMs;
    }
  }

  const entry: BookingExpirationEntry = {
    bookingId: booking.id,
    chaletId: booking.chaletId,
    startedAt,
    expiresAt,
  };
  map[booking.id] = entry;
  writeBookingExpirationMap(map);
  return entry;
}

/**
 * Synchronizes localStorage countdown entries against the currently loaded bookings list:
 * - Creates missing deadlines for pending bookings
 * - Prunes entries for bookings that are no longer pending
 */
export function syncPendingBookingsExpiration(
  bookings: BookingRecord[],
  windowMs = DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS,
  nowMs = Date.now()
): Record<string, BookingExpirationEntry> {
  const map = readBookingExpirationMap();
  let changed = false;

  const statusById = new Map<string, BookingRecord>();
  for (const b of bookings) {
    statusById.set(b.id, b);
    if (isPendingWhatsAppConfirmationStatus(b.status) && !map[b.id]) {
      const createdMs = b.createdAt ? Date.parse(b.createdAt) : Number.NaN;
      const startedAt =
        Number.isFinite(createdMs) && createdMs <= nowMs && nowMs - createdMs <= windowMs
          ? createdMs
          : nowMs;
      let expiresAt = startedAt + windowMs;
      if (b.expiresAt) {
        const serverExpMs = Date.parse(b.expiresAt);
        if (Number.isFinite(serverExpMs) && serverExpMs > startedAt && serverExpMs < expiresAt) {
          expiresAt = serverExpMs;
        }
      }
      map[b.id] = {
        bookingId: b.id,
        chaletId: b.chaletId,
        startedAt,
        expiresAt,
      };
      changed = true;
    }
  }

  for (const id of Object.keys(map)) {
    const match = statusById.get(id);
    if (match && !isPendingWhatsAppConfirmationStatus(match.status)) {
      delete map[id];
      changed = true;
    }
  }

  if (changed) {
    writeBookingExpirationMap(map);
  }
  return map;
}

export function markBookingWhatsAppConfirmed(
  bookingId: string,
  nowMs = Date.now()
): Record<string, BookingExpirationEntry> {
  const map = readBookingExpirationMap();
  const current = map[bookingId] ?? {
    bookingId,
    startedAt: nowMs,
    expiresAt: nowMs + DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS,
  };
  map[bookingId] = {
    ...current,
    whatsappConfirmedAt: nowMs,
  };
  writeBookingExpirationMap(map);
  return map;
}

export function formatCountdownClock(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function getBookingCountdownState(
  entry: BookingExpirationEntry,
  nowMs = Date.now()
): BookingCountdownState {
  const isConfirmedViaWhatsApp = Boolean(entry.whatsappConfirmedAt);
  const remainingMs = isConfirmedViaWhatsApp ? 0 : Math.max(0, entry.expiresAt - nowMs);
  const totalDuration = Math.max(1000, entry.expiresAt - entry.startedAt);
  const isExpired = !isConfirmedViaWhatsApp && remainingMs <= 0;
  const isUrgent =
    !isConfirmedViaWhatsApp &&
    remainingMs > 0 &&
    remainingMs <= URGENT_REMAINING_THRESHOLD_MS;

  const progressPercent = isConfirmedViaWhatsApp
    ? 100
    : Math.max(0, Math.min(100, Math.round((remainingMs / totalDuration) * 100)));

  return {
    remainingMs,
    isConfirmedViaWhatsApp,
    isExpired,
    isUrgent,
    formattedRemaining: formatCountdownClock(remainingMs),
    progressPercent,
  };
}

export function buildBookingWhatsAppConfirmationMessage(
  booking: Pick<
    BookingRecord,
    | 'id'
    | 'ownerName'
    | 'chaletTitle'
    | 'destinationLabel'
    | 'resort'
    | 'checkIn'
    | 'checkOut'
    | 'nights'
    | 'guests'
    | 'totalPrice'
  >
): string {
  const ref = booking.id.slice(0, 8).toUpperCase();
  return [
    `مرحباً ${booking.ownerName}، أؤكد عبر منصة AgzStay طلب الحجز رقم #${ref}:`,
    `الوحدة: ${booking.chaletTitle} (${booking.destinationLabel || booking.resort})`,
    `التواريخ: من ${formatArabicDate(booking.checkIn)} إلى ${formatArabicDate(booking.checkOut)} (${booking.nights.toLocaleString('ar-EG')} ليالٍ)`,
    `عدد الأفراد: ${booking.guests.toLocaleString('ar-EG')} أفراد`,
    `الإجمالي المعتمد: ${Math.round(booking.totalPrice).toLocaleString('ar-EG')} ج.م`,
    'أرجو تأكيد التوافر واستكمال التفاصيل.',
  ].join('\n');
}
