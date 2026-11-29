import { beforeEach, describe, expect, it } from 'vitest';
import type { BookingRecord } from '@/types/chalet';
import {
  BOOKING_EXPIRATION_STORAGE_KEY,
  DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS,
  buildBookingWhatsAppConfirmationMessage,
  formatCountdownClock,
  getBookingCountdownState,
  markBookingWhatsAppConfirmed,
  readBookingExpirationMap,
  registerPendingBookingExpiration,
  syncPendingBookingsExpiration,
} from '@/utils/bookingExpiration';
import myBookingsSource from '@/components/MyBookingsPage.tsx?raw';
import propertyDetailSource from '@/components/PropertyDetailPage.tsx?raw';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

function makeMockBooking(overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    id: 'bk-12345678-test',
    chaletId: 'chalet-1',
    renterId: 'renter-1',
    chaletTitle: 'شاليه مراسي صف أول',
    resort: 'مراسي',
    destinationLabel: 'مطروح - مراسي',
    ownerName: 'م. طارق',
    guestName: 'أحمد حسن',
    guestPhone: '01012345678',
    checkIn: '2026-07-10',
    checkOut: '2026-07-13',
    nights: 3,
    rentalDuration: 'daily',
    guests: 4,
    totalPrice: 15000,
    depositAmount: 3000,
    remainingAmount: 12000,
    policyAccepted: true,
    notes: '',
    status: 'pending',
    createdAt: '2026-07-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('localStorage booking expiration countdown and WhatsApp confirmation', () => {
  beforeEach(() => {
    const mem = createMemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: mem,
      configurable: true,
      writable: true,
    });
  });

  it('registers pending booking expiration in localStorage without overwriting existing deadlines', () => {
    const now = Date.parse('2026-07-01T10:05:00.000Z');
    const pending = makeMockBooking();

    const first = registerPendingBookingExpiration(
      pending,
      DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS,
      now
    );
    expect(first).not.toBeNull();
    expect(first!.startedAt).toBe(Date.parse(pending.createdAt));
    expect(first!.expiresAt).toBe(
      Date.parse(pending.createdAt) + DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS
    );

    // Calling again later must preserve original deadline
    const second = registerPendingBookingExpiration(
      pending,
      DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS,
      now + 60_000
    );
    expect(second).toEqual(first);

    // Non-pending booking should not register a timer
    const confirmed = makeMockBooking({ id: 'bk-conf', status: 'confirmed' });
    expect(registerPendingBookingExpiration(confirmed)).toBeNull();
    expect(readBookingExpirationMap()['bk-conf']).toBeUndefined();
  });

  it('computes active, urgent, expired, and WhatsApp-confirmed countdown states accurately', () => {
    const start = 1_700_000_000_000;
    const entry = {
      bookingId: 'bk-1',
      startedAt: start,
      expiresAt: start + 30 * 60 * 1000,
    };

    const activeState = getBookingCountdownState(entry, start + 5 * 60 * 1000);
    expect(activeState.isExpired).toBe(false);
    expect(activeState.isUrgent).toBe(false);
    expect(activeState.formattedRemaining).toBe('25:00');

    const urgentState = getBookingCountdownState(entry, start + 25 * 60 * 1000);
    expect(urgentState.isExpired).toBe(false);
    expect(urgentState.isUrgent).toBe(true);
    expect(urgentState.formattedRemaining).toBe('05:00');

    const expiredState = getBookingCountdownState(entry, start + 35 * 60 * 1000);
    expect(expiredState.isExpired).toBe(true);
    expect(expiredState.formattedRemaining).toBe('00:00');

    // Once confirmed via WhatsApp, timer clears urgency/expiration
    const map = markBookingWhatsAppConfirmed('bk-1', start + 26 * 60 * 1000);
    const confirmedState = getBookingCountdownState(map['bk-1'], start + 40 * 60 * 1000);
    expect(confirmedState.isConfirmedViaWhatsApp).toBe(true);
    expect(confirmedState.isExpired).toBe(false);
    expect(confirmedState.isUrgent).toBe(false);
  });

  it('syncs loaded bookings and prunes entries once a booking is confirmed or cancelled', () => {
    const now = Date.parse('2026-07-01T10:10:00.000Z');
    const pending = makeMockBooking({ id: 'bk-a', status: 'pending' });
    const confirmed = makeMockBooking({ id: 'bk-b', status: 'confirmed' });

    registerPendingBookingExpiration(
      makeMockBooking({ id: 'bk-b', status: 'pending' }),
      DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS,
      now
    );

    const synced = syncPendingBookingsExpiration(
      [pending, confirmed],
      DEFAULT_WHATSAPP_CONFIRM_WINDOW_MS,
      now
    );
    expect(synced['bk-a']).toBeDefined();
    expect(synced['bk-b']).toBeUndefined();
    expect(globalThis.localStorage.getItem(BOOKING_EXPIRATION_STORAGE_KEY)).toContain('bk-a');
  });

  it('formats countdown clocks and WhatsApp booking confirmation messages clearly', () => {
    expect(formatCountdownClock(125_000)).toBe('02:05');
    expect(formatCountdownClock(3_665_000)).toBe('01:01:05');

    const msg = buildBookingWhatsAppConfirmationMessage(makeMockBooking());
    expect(msg).toContain('#BK-12345');
    expect(msg).toContain('شاليه مراسي صف أول');
    expect(msg).toContain((15000).toLocaleString('ar-EG'));
  });

  it('wires booking expiration countdown & alert UI into MyBookingsPage and PropertyDetailPage', () => {
    expect(myBookingsSource).toContain('syncPendingBookingsExpiration');
    expect(myBookingsSource).toContain('booking-expiration-alert');
    expect(myBookingsSource).toContain('booking-expiration-card');
    expect(myBookingsSource).toContain('markBookingWhatsAppConfirmed');
    expect(propertyDetailSource).toContain('registerPendingBookingExpiration');
  });
});
