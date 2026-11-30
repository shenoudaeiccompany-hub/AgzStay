import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Headphones,
  History,
  Home,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { ArabicDateRangeField } from '@/components/ArabicCalendarPicker';
import { RentalRequestModal } from '@/components/RentalRequestModal';
import { formatEGP } from '@/data/chalets';
import {
  cancelBookingViaRpc,
  fetchBookingAuditTimeline,
  fetchMyBookingsPage,
  fetchMyRentalRequests,
  getCurrentAuthUser,
  isValidEgyptianMobile,
  modifyBookingViaRpc,
  onAuthStateChange,
  revealListingContact,
  sendPasswordResetEmail,
  signInWithEmailPassword,
  signInWithGoogleOAuth,
  signOutAuth,
  signUpRenterAccount,
  updateMyRentalRequestStatus,
} from '@/services/agzstayRepository';
import type {
  AuthUserSummary,
  BookingAuditEvent,
  BookingRecord,
  BookingStatus,
  RentalRequestRecord,
  RentalRequestStatus,
  RouteSection,
} from '@/types/chalet';
import {
  buildBookingWhatsAppConfirmationMessage,
  getBookingCountdownState,
  isPendingWhatsAppConfirmationStatus,
  markBookingWhatsAppConfirmed,
  syncPendingBookingsExpiration,
  type BookingExpirationEntry,
} from '@/utils/bookingExpiration';
import {
  buildWhatsAppPhoneUrl,
  calculateNightsBetween,
  formatArabicDate,
  formatIsoDate,
} from '@/utils/bookingPricing';

import {
  formatCurrency,
  formatDateLocale,
  formatDateTimeLocale,
  formatNum,
  localizeBookingStatus,
  localizeGovernorate,
} from '@/utils/i18nHelpers';
import { useLanguage } from '@/utils/useLanguage';

interface MyBookingsPageProps {
  onNavigate: (section: RouteSection) => void;
  onOpenSupport: (bookingId?: string) => void;
  onSelectChaletId?: (chaletId: string) => void;
}

type BookingFilterGroup = 'all' | 'active_review' | 'confirmed_group' | 'completed' | 'closed_group';

const PAGE_SIZE = 8;

const STATUS_META: Record<
  BookingStatus,
  { badgeClass: string; group: Exclude<BookingFilterGroup, 'all'> }
> = {
  pending: {
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    group: 'active_review',
  },
  pending_verification: {
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    group: 'active_review',
  },
  approved: {
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    group: 'active_review',
  },
  payment_submitted: {
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    group: 'active_review',
  },
  confirmed: {
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    group: 'confirmed_group',
  },
  modified: {
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    group: 'confirmed_group',
  },
  completed: {
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    group: 'completed',
  },
  cancelled: {
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    group: 'closed_group',
  },
  rejected: {
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    group: 'closed_group',
  },
  expired: {
    badgeClass: 'bg-stone-100 text-stone-600 border-stone-200',
    group: 'closed_group',
  },
};

function canModifyOrCancel(status: BookingStatus): boolean {
  return (
    status === 'pending' ||
    status === 'pending_verification' ||
    status === 'approved' ||
    status === 'confirmed' ||
    status === 'modified'
  );
}

export function MyBookingsPage({
  onNavigate,
  onOpenSupport,
  onSelectChaletId,
}: MyBookingsPageProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);

  // Auth panel state
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  // Bookings list & pagination state
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState('');
  const [filterGroup, setFilterGroup] = useState<BookingFilterGroup>('all');
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Expandable audit timeline per booking (cached to avoid redundant requests)
  const [expandedTimelineIds, setExpandedTimelineIds] = useState<Record<string, boolean>>({});
  const [timelineByBookingId, setTimelineByBookingId] = useState<
    Record<string, BookingAuditEvent[]>
  >({});
  const [loadingTimelineId, setLoadingTimelineId] = useState<string | null>(null);

  // Modify booking modal state
  const [editingBooking, setEditingBooking] = useState<BookingRecord | null>(null);
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editGuests, setEditGuests] = useState(2);
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState('');
  const [submittingEdit, setSubmittingEdit] = useState(false);

  // Cancel booking modal state
  const [cancellingBooking, setCancellingBooking] = useState<BookingRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // LocalStorage Booking Expiration countdown & WhatsApp confirmation state
  const [expirationMap, setExpirationMap] = useState<Record<string, BookingExpirationEntry>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmingWhatsAppId, setConfirmingWhatsAppId] = useState<string | null>(null);

  // Open Rental Requests & Host Offers state
  const [activeTab, setActiveTab] = useState<'bookings' | 'requests'>('bookings');
  const [myRequests, setMyRequests] = useState<RentalRequestRecord[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [updatingRequestId, setUpdatingRequestId] = useState<string | null>(null);
  const [isNewRequestModalOpen, setIsNewRequestModalOpen] = useState(false);

  const todayIso = useMemo(() => formatIsoDate(new Date()), []);

  const loadBookings = useCallback(async (targetPage: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoadingBookings(true);
    setListError('');
    try {
      const res = await fetchMyBookingsPage(targetPage, PAGE_SIZE);
      if (res.error || !res.data) {
        setListError(
          res.error ?? (isEn ? 'Could not load bookings right now.' : 'تعذر تحميل الحجوزات الآن.')
        );
        return;
      }
      setBookings((prev) => (append ? [...prev, ...res.data!.items] : res.data!.items));
      setHasMore(res.data.hasMore);
      setPage(targetPage);
    } finally {
      setLoadingBookings(false);
      setLoadingMore(false);
    }
  }, [isEn]);

  const loadMyRequests = useCallback(async () => {
    setLoadingRequests(true);
    setRequestsError('');
    try {
      const res = await fetchMyRentalRequests();
      if (res.error) {
        setRequestsError(res.error);
      }
      setMyRequests(res.data ?? []);
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  const handleUpdateRentalRequestStatus = async (
    requestId: string,
    nextStatus: RentalRequestStatus
  ) => {
    setUpdatingRequestId(requestId);
    const res = await updateMyRentalRequestStatus(requestId, nextStatus);
    setUpdatingRequestId(null);
    if (res.error) {
      setActionBanner({
        type: 'error',
        text: res.error,
      });
      return;
    }
    setMyRequests((prev) =>
      prev.map((item) => (item.id === requestId ? { ...item, status: nextStatus } : item))
    );
    setActionBanner({
      type: 'success',
      text: isEn
        ? nextStatus === 'fulfilled'
          ? 'Request marked as fulfilled successfully.'
          : nextStatus === 'closed'
          ? 'Open request closed successfully.'
          : 'Request reopened to receive new offers.'
        : nextStatus === 'fulfilled'
        ? 'تم إغلاق الطلب كطلب ملبّى بنجاح.'
        : nextStatus === 'closed'
        ? 'تم إغلاق الطلب المفتوح بنجاح.'
        : 'تم إعادة فتح الطلب لاستقبال العروض.',
    });
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      setAuthChecking(true);
      try {
        const user = await getCurrentAuthUser();
        if (!active) return;
        setAuthUser(user);
        if (user) {
          await Promise.all([loadBookings(0, false), loadMyRequests()]);
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    };
    void init();

    const unsubscribe = onAuthStateChange((user) => {
      setAuthUser(user);
      if (user) {
        void Promise.all([loadBookings(0, false), loadMyRequests()]);
      } else {
        setBookings([]);
        setMyRequests([]);
        setHasMore(false);
        setPage(0);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadBookings, loadMyRequests]);

  useEffect(() => {
    setExpirationMap(syncPendingBookingsExpiration(bookings));
  }, [bookings]);

  const hasTickingTimers = useMemo(
    () =>
      bookings.some((b) => {
        if (!isPendingWhatsAppConfirmationStatus(b.status)) return false;
        const entry = expirationMap[b.id];
        if (!entry || entry.whatsappConfirmedAt) return false;
        return entry.expiresAt > nowMs;
      }),
    [bookings, expirationMap, nowMs]
  );

  useEffect(() => {
    if (!hasTickingTimers) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasTickingTimers]);

  const pendingExpirationSummary = useMemo(() => {
    let unconfirmedCount = 0;
    let expiredCount = 0;
    let shortestRemainingMs: number | null = null;
    let shortestFormatted = '';

    for (const b of bookings) {
      if (!isPendingWhatsAppConfirmationStatus(b.status)) continue;
      const entry = expirationMap[b.id];
      if (!entry) continue;
      const state = getBookingCountdownState(entry, nowMs);
      if (state.isConfirmedViaWhatsApp) continue;
      unconfirmedCount += 1;
      if (state.isExpired) {
        expiredCount += 1;
      } else if (shortestRemainingMs === null || state.remainingMs < shortestRemainingMs) {
        shortestRemainingMs = state.remainingMs;
        shortestFormatted = state.formattedRemaining;
      }
    }

    return {
      unconfirmedCount,
      expiredCount,
      shortestRemainingMs,
      shortestFormatted,
    };
  }, [bookings, expirationMap, nowMs]);

  const handleConfirmPendingViaWhatsApp = async (booking: BookingRecord) => {
    setConfirmingWhatsAppId(booking.id);
    try {
      const res = await revealListingContact(booking.chaletId);
      if (res.error || !res.data) {
        setActionBanner({
          type: 'error',
          text:
            res.error ??
            (isEn
              ? 'Could not retrieve advertiser phone to confirm via WhatsApp right now.'
              : 'تعذر الحصول على رقم المعلن لتأكيد الحجز عبر واتساب الآن.'),
        });
        return;
      }
      const nextMap = markBookingWhatsAppConfirmed(booking.id);
      setExpirationMap(nextMap);
      const msg = buildBookingWhatsAppConfirmationMessage(booking);
      window.open(buildWhatsAppPhoneUrl(res.data, msg), '_blank', 'noopener,noreferrer');
      setActionBanner({
        type: 'success',
        text: isEn
          ? `WhatsApp opened and booking #${booking.id.slice(0, 8).toUpperCase()} confirmation recorded.`
          : `تم فتح واتساب وتوثيق إرسال تأكيد الحجز رقم #${booking.id.slice(0, 8).toUpperCase()} بنجاح.`,
      });
    } finally {
      setConfirmingWhatsAppId(null);
    }
  };

  const filteredBookings = useMemo(() => {
    if (filterGroup === 'all') return bookings;
    return bookings.filter((b) => STATUS_META[b.status]?.group === filterGroup);
  }, [bookings, filterGroup]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError(isEn ? 'Please enter a valid email address.' : 'يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }

    if (authMode === 'forgot') {
      setAuthLoading(true);
      try {
        const res = await sendPasswordResetEmail(cleanEmail, '/bookings');
        if (res.error) {
          setAuthError(res.error);
          return;
        }
        setAuthNotice(
          isEn
            ? 'A password reset link has been sent to your email.'
            : 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.'
        );
      } finally {
        setAuthLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setAuthError(
        isEn
          ? 'Password must be at least 6 characters.'
          : 'كلمة المرور يجب أن تتكون من ٦ أحرف على الأقل.'
      );
      return;
    }

    if (authMode === 'signup') {
      if (fullName.trim().length < 2) {
        setAuthError(
          isEn
            ? 'Please enter your full name (at least 2 characters).'
            : 'يرجى كتابة الاسم الكامل (حرفين على الأقل).'
        );
        return;
      }
      if (!isValidEgyptianMobile(phone)) {
        setAuthError(
          isEn
            ? 'Please enter a valid Egyptian mobile starting with 010, 011, 012, or 015.'
            : 'يرجى إدخال رقم هاتف مصري صحيح يبدأ بـ 010 أو 011 أو 012 أو 015.'
        );
        return;
      }
    }

    setAuthLoading(true);
    try {
      if (authMode === 'login') {
        const res = await signInWithEmailPassword(cleanEmail, password);
        if (res.error || !res.data) {
          setAuthError(res.error ?? (isEn ? 'Could not sign in.' : 'تعذر تسجيل الدخول.'));
          return;
        }
        setAuthUser(res.data);
        await loadBookings(0, false);
      } else {
        const res = await signUpRenterAccount({
          email: cleanEmail,
          password,
          name: fullName,
          phone,
        });
        if (res.error || !res.data) {
          setAuthError(res.error ?? (isEn ? 'Could not create account.' : 'تعذر إنشاء الحساب الجديد.'));
          return;
        }
        if (res.data.needsEmailConfirmation) {
          setAuthNotice(
            isEn
              ? 'Account created! Please confirm your email then sign in.'
              : 'تم إنشاء الحساب! يرجى تأكيد بريدك الإلكتروني ثم تسجيل الدخول.'
          );
          setAuthMode('login');
        } else {
          setAuthUser(res.data.user);
          await loadBookings(0, false);
        }
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleToggleTimeline = async (bookingId: string) => {
    const isCurrentlyOpen = Boolean(expandedTimelineIds[bookingId]);
    setExpandedTimelineIds((prev) => ({ ...prev, [bookingId]: !isCurrentlyOpen }));
    if (isCurrentlyOpen || timelineByBookingId[bookingId]) {
      return;
    }
    setLoadingTimelineId(bookingId);
    try {
      const res = await fetchBookingAuditTimeline(bookingId);
      if (!res.error && res.data) {
        setTimelineByBookingId((prev) => ({ ...prev, [bookingId]: res.data! }));
      }
    } finally {
      setLoadingTimelineId(null);
    }
  };

  const openEditModal = (booking: BookingRecord) => {
    setEditingBooking(booking);
    setEditCheckIn(booking.checkIn);
    setEditCheckOut(booking.checkOut);
    setEditGuests(Math.max(1, booking.guests));
    setEditNote(booking.modificationNote ?? '');
    setEditError('');
  };

  const handleConfirmModify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    setEditError('');

    const nights = calculateNightsBetween(editCheckIn, editCheckOut);
    if (!editCheckIn || !editCheckOut || nights < 1) {
      setEditError(
        isEn
          ? 'Please select valid check-in and check-out dates (at least 1 night).'
          : 'يرجى اختيار تاريخ وصول ومغادرة صحيحين (ليلة واحدة على الأقل).'
      );
      return;
    }
    if (editCheckIn < todayIso) {
      setEditError(
        isEn ? 'Check-in date cannot be in the past.' : 'لا يمكن تحديد تاريخ وصول في الماضي.'
      );
      return;
    }
    if (editGuests < 1 || editGuests > 25) {
      setEditError(isEn ? 'Please enter a valid number of guests.' : 'يرجى تحديد عدد ضيوف صحيح.');
      return;
    }

    setSubmittingEdit(true);
    try {
      const res = await modifyBookingViaRpc({
        bookingId: editingBooking.id,
        checkIn: editCheckIn,
        checkOut: editCheckOut,
        guests: editGuests,
        note: editNote,
      });

      if (res.error || !res.data) {
        setEditError(res.error ?? (isEn ? 'Could not save booking update.' : 'تعذر حفظ تعديل الحجز.'));
        return;
      }

      const updated = res.data;
      setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      // Invalidate cached audit timeline for this booking so next toggle loads latest audit entry
      setTimelineByBookingId((prev) => {
        const copy = { ...prev };
        delete copy[updated.id];
        return copy;
      });
      setEditingBooking(null);
      setActionBanner({
        type: 'success',
        text: isEn
          ? `Booking modified and server price recalculated (${formatCurrency(updated.totalPrice, lang)}).`
          : `تم تعديل الحجز وإعادة احتساب السعر من الخادم بنجاح (${formatCurrency(updated.totalPrice, lang)}).`,
      });
    } finally {
      setSubmittingEdit(false);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingBooking) return;
    setCancelError('');
    setSubmittingCancel(true);
    try {
      const res = await cancelBookingViaRpc(cancellingBooking.id, cancelReason);
      if (res.error || !res.data) {
        setCancelError(res.error ?? (isEn ? 'Could not cancel booking right now.' : 'تعذر إلغاء الحجز الآن.'));
        return;
      }

      const updated = res.data;
      setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setTimelineByBookingId((prev) => {
        const copy = { ...prev };
        delete copy[updated.id];
        return copy;
      });
      setCancellingBooking(null);
      setCancelReason('');
      setActionBanner({
        type: 'success',
        text: isEn
          ? 'Booking cancelled and logged in your activity timeline.'
          : 'تم إلغاء الحجز وتسجيل التحديث في سجل العمليات بنجاح.',
      });
    } finally {
      setSubmittingCancel(false);
    }
  };

  if (authChecking) {
    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6" aria-busy="true">
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl border border-stone-200/70 bg-white p-6" />
          <div className="h-44 animate-pulse rounded-2xl border border-stone-200/70 bg-white p-6" />
          <div className="h-44 animate-pulse rounded-2xl border border-stone-200/70 bg-white p-6" />
        </div>
      </main>
    );
  }

  if (!authUser) {
    return (
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-stone-200/70 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E3A5F] text-white">
            <Lock className="h-6 w-6 text-[#C5A880]" />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-[#1E3A5F]">
            {isEn ? 'My Bookings & Open Requests' : 'حجوزاتي ومتابعة الطلبات'}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280] sm:text-sm">
            {isEn
              ? 'Sign in to track your bookings, view activity history, modify dates, or contact customer support.'
              : 'سجّل دخولك لمتابعة حالة حجوزاتك، الاطلاع على سجل التحديثات، تعديل المواعيد، أو التواصل مع خدمة العملاء.'}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-[#FAF9F6] p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
                setAuthNotice('');
              }}
              className={`min-h-[42px] rounded-lg text-xs font-bold transition ${
                authMode === 'login' ? 'bg-[#1E3A5F] text-white' : 'text-[#6B7280]'
              }`}
            >
              {isEn ? 'Sign In' : 'تسجيل الدخول'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError('');
                setAuthNotice('');
              }}
              className={`min-h-[42px] rounded-lg text-xs font-bold transition ${
                authMode === 'signup' ? 'bg-[#1E3A5F] text-white' : 'text-[#6B7280]'
              }`}
            >
              {isEn ? 'Create Renter Account' : 'إنشاء حساب مستأجر'}
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
            {authMode === 'signup' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1F2937]">
                    {isEn ? 'Full Name' : 'الاسم الكامل'}
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={isEn ? 'Ahmed Mahmoud' : 'أحمد محمود'}
                    className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1F2937]">
                    {isEn ? 'Egyptian Mobile Number' : 'رقم الموبايل المصري'}
                  </label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01012345678"
                    className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-start text-sm focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#1F2937]">
                {isEn ? 'Email Address' : 'البريد الإلكتروني'}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pe-10 ps-3 text-left text-sm focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {authMode !== 'forgot' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#1F2937]">
                    {isEn ? 'Password' : 'كلمة المرور'}
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('forgot');
                        setAuthError('');
                      }}
                      className="text-[11px] font-semibold text-[#1E3A5F] hover:underline"
                    >
                      {isEn ? 'Forgot password?' : 'نسيت كلمة المرور؟'}
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-left text-sm focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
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

            {authNotice && (
              <div
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
                role="status"
              >
                {authNotice}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-3 text-sm font-bold text-white shadow-xs hover:bg-[#172E4D] disabled:opacity-60"
            >
              {authLoading && <RefreshCw className="h-4 w-4 animate-spin" />}
              <span>
                {authMode === 'forgot'
                  ? isEn
                    ? 'Send Reset Link'
                    : 'إرسال رابط الاستعادة'
                  : authMode === 'signup'
                  ? isEn
                    ? 'Create Account & View Bookings'
                    : 'إنشاء حساب وعرض حجوزاتي'
                  : isEn
                  ? 'Sign In'
                  : 'تسجيل الدخول'}
              </span>
            </button>

            {authMode !== 'forgot' && (
              <>
                <div className="relative flex items-center py-1 text-center text-[11px] font-semibold text-[#6B7280]">
                  <div className="flex-1 border-t border-stone-200/70" />
                  <span className="px-3">{isEn ? 'Or Quick Sign In' : 'أو الدخول السريع'}</span>
                  <div className="flex-1 border-t border-stone-200/70" />
                </div>
                <button
                  type="button"
                  data-testid="bookings-google-oauth-btn"
                  disabled={authLoading}
                  onClick={async () => {
                    setAuthError('');
                    setAuthLoading(true);
                    const res = await signInWithGoogleOAuth('/bookings');
                    setAuthLoading(false);
                    if (res.error) setAuthError(res.error);
                  }}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-stone-200/80 bg-white px-4 py-2.5 text-xs font-bold text-[#1E3A5F] shadow-2xs transition hover:border-[#C5A880] hover:bg-[#FAF9F6] disabled:opacity-60"
                >
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#FAF6F0] text-xs font-extrabold text-[#1E3A5F]">
                    G
                  </span>
                  <span>{isEn ? 'Continue with Google' : 'المتابعة بحساب Google'}</span>
                </button>
              </>
            )}

            {authMode === 'forgot' && (
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className="min-h-[40px] w-full text-xs font-bold text-[#6B7280] hover:text-[#1E3A5F]"
              >
                {isEn ? 'Back to Sign In' : 'العودة لتسجيل الدخول'}
              </button>
            )}
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF9F6] px-3 py-1 text-xs font-bold text-[#1E3A5F]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#C5A880]" />
            <span>
              {isEn
                ? 'Verified account — private access to your bookings'
                : 'حساب موثّق للوصول لحجوزاتك فقط'}
            </span>
          </span>
          <h1 className="mt-2.5 text-2xl font-bold text-[#1E3A5F]">
            {isEn ? 'My Bookings' : 'حجوزاتي'}
          </h1>
          <p className="mt-1 text-xs text-[#6B7280]">
            {isEn ? 'Signed in as:' : 'مسجّل باسم:'}{' '}
            <span dir="ltr" className="font-semibold text-[#1F2937]">{authUser.email}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void Promise.all([loadBookings(0, false), loadMyRequests()])}
            disabled={loadingBookings || loadingRequests}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-2 text-xs font-bold text-[#1E3A5F] hover:bg-stone-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loadingBookings || loadingRequests ? 'animate-spin' : ''}`} />
            <span>{isEn ? 'Refresh' : 'تحديث'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenSupport()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#C5A880] px-4 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#b5976d]"
          >
            <Headphones className="h-4 w-4" />
            <span>{isEn ? 'Customer Support' : 'خدمة العملاء'}</span>
          </button>

          <button
            type="button"
            onClick={() => void signOutAuth()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
          >
            <LogOut className="h-4 w-4" />
            <span>{isEn ? 'Sign Out' : 'خروج'}</span>
          </button>
        </div>
      </div>

      {actionBanner && (
        <div
          role={actionBanner.type === 'error' ? 'alert' : 'status'}
          className={`mt-4 flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-bold ${
            actionBanner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {actionBanner.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            )}
            <span>{actionBanner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            aria-label={isEn ? 'Dismiss alert' : 'إغلاق التنبيه'}
            className="p-1"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {pendingExpirationSummary.unconfirmedCount > 0 && (
        <div
          data-testid="booking-expiration-alert"
          role="alert"
          className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-xs shadow-2xs ${
            pendingExpirationSummary.expiredCount > 0
              ? 'border-red-300 bg-red-50 text-red-900'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                pendingExpirationSummary.expiredCount > 0 ? 'text-red-600' : 'text-amber-600'
              }`}
            />
            <div>
              <p className="font-extrabold">
                {pendingExpirationSummary.expiredCount > 0
                  ? isEn
                    ? `Timeout Alert: ${formatNum(pendingExpirationSummary.expiredCount, lang)} booking request(s) exceeded the WhatsApp confirmation window`
                    : `تنبيه انتهاء المهلة: لديك ${formatNum(pendingExpirationSummary.expiredCount, lang)} طلب حجز تجاوز مهلة التأكيد عبر واتساب`
                  : isEn
                  ? `Confirmation Alert: ${formatNum(pendingExpirationSummary.unconfirmedCount, lang)} pending request(s) awaiting WhatsApp confirmation`
                  : `تنبيه تأكيد الحجز: لديك ${formatNum(pendingExpirationSummary.unconfirmedCount, lang)} طلب قيد المراجعة بانتظار التأكيد عبر واتساب`}
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">
                {pendingExpirationSummary.expiredCount > 0
                  ? isEn
                    ? 'Send your WhatsApp confirmation to the advertiser immediately so your request does not expire or lose priority.'
                    : 'أرسل رسالة التأكيد للمعلن عبر واتساب فوراً حتى لا تنتهي صلاحية طلبك أو تذهب التواريخ لحجز آخر.'
                  : isEn
                  ? 'Send your WhatsApp confirmation before the countdown ends to keep your selected dates prioritized.'
                  : 'أرسل تأكيد الحجز عبر واتساب قبل انتهاء العداد التنازلي للحفاظ على أولوية التواريخ المختارة.'}
              </p>
            </div>
          </div>

          {pendingExpirationSummary.shortestFormatted && (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 font-bold text-[#1E3A5F] shadow-2xs">
              <Clock className="h-3.5 w-3.5 text-amber-600" />
              <span>{isEn ? 'Remaining:' : 'المتبقي:'}</span>
              <span dir="ltr" className="font-mono text-sm font-extrabold">
                {pendingExpirationSummary.shortestFormatted}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Top-Level Page Section Switcher: Bookings vs Open Rental Requests */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200/70 bg-white p-2 shadow-2xs">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="tab-my-bookings"
            onClick={() => setActiveTab('bookings')}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              activeTab === 'bookings'
                ? 'bg-[#1E3A5F] text-white shadow-xs'
                : 'text-[#6B7280] hover:bg-[#FAF9F6] hover:text-[#1E3A5F]'
            }`}
          >
            <Calendar className="h-4 w-4 text-[#C5A880]" />
            <span>{isEn ? 'My Bookings' : 'حجوزاتي'}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                activeTab === 'bookings' ? 'bg-white/15 text-white' : 'bg-stone-100 text-[#1E3A5F]'
              }`}
            >
              {formatNum(bookings.length, lang)}
            </span>
          </button>

          <button
            type="button"
            data-testid="tab-my-rental-requests"
            onClick={() => setActiveTab('requests')}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              activeTab === 'requests'
                ? 'bg-[#1E3A5F] text-white shadow-xs'
                : 'text-[#6B7280] hover:bg-[#FAF9F6] hover:text-[#1E3A5F]'
            }`}
          >
            <Megaphone className="h-4 w-4 text-[#C5A880]" />
            <span>
              {isEn ? 'My Open Requests & Host Offers' : 'طلباتي المفتوحة وعروض السماسرة'}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                activeTab === 'requests' ? 'bg-white/15 text-white' : 'bg-stone-100 text-[#1E3A5F]'
              }`}
            >
              {formatNum(myRequests.length, lang)}
            </span>
          </button>
        </div>

        <button
          type="button"
          data-testid="new-rental-request-from-bookings-btn"
          onClick={() => setIsNewRequestModalOpen(true)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#C5A880]/60 bg-[#FAF6F0] px-4 py-2 text-xs font-bold text-[#1E3A5F] transition hover:bg-[#C5A880]/20"
        >
          <Plus className="h-4 w-4 text-[#C5A880]" />
          <span>{isEn ? 'New Stay Request' : 'طلب وحدة جديد'}</span>
        </button>
      </div>

      {activeTab === 'requests' ? (
        <section data-testid="my-rental-requests-section" className="mt-5 space-y-4">
          {loadingRequests && myRequests.length === 0 ? (
            <div className="space-y-4" aria-busy="true">
              {Array.from({ length: 2 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-44 animate-pulse rounded-2xl border border-stone-200/70 bg-white p-5"
                />
              ))}
            </div>
          ) : requestsError && myRequests.length === 0 ? (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-800"
            >
              <p>{requestsError}</p>
              <button
                type="button"
                onClick={() => void loadMyRequests()}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-5 py-2 text-xs font-bold text-red-700 shadow-xs"
              >
                <RefreshCw className="h-4 w-4" />
                <span>{isEn ? 'Try Again' : 'إعادة المحاولة'}</span>
              </button>
            </div>
          ) : myRequests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FAF9F6] text-[#1E3A5F]">
                <Megaphone className="h-6 w-6 text-[#C5A880]" />
              </div>
              <h2 className="mt-3 text-base font-bold text-[#1F2937]">
                {isEn
                  ? 'You haven’t submitted any open requests yet'
                  : 'لم تُرسل أي طلبات مفتوحة بعد'}
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#6B7280]">
                {isEn
                  ? 'Choose your destination, dates, and budget to notify verified owners and brokers instantly. Their matching unit offers will appear right here for you to compare.'
                  : 'حدد المنطقة والتواريخ والميزانية ليصل طلبك فوراً للمُلاك والبروكرز الموثقين، وستظهر لك جميع الوحدات التي يرشحونها لك هنا لمقارنتها والتواصل معهم.'}
              </p>
              <button
                type="button"
                onClick={() => setIsNewRequestModalOpen(true)}
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#172E4D]"
              >
                <Megaphone className="h-4 w-4 text-[#C5A880]" />
                <span>{isEn ? 'Request Your Unit Now' : 'اطلب وحدتك الآن'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {myRequests.map((req) => {
                const offers = req.offers ?? [];
                const statusBadge =
                  req.status === 'fulfilled'
                    ? {
                        label: isEn ? 'Fulfilled' : 'تم تلبية الطلب',
                        cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
                      }
                    : req.status === 'closed'
                    ? {
                        label: isEn ? 'Closed' : 'طلب مغلق',
                        cls: 'border-stone-200 bg-stone-100 text-stone-600',
                      }
                    : {
                        label: isEn ? 'Active • Receiving Offers' : 'نشط • يستقبل ترشيحات',
                        cls: 'border-sky-200 bg-sky-50 text-sky-800',
                      };
                const isUpdating = updatingRequestId === req.id;

                return (
                  <article
                    key={req.id}
                    data-testid={`my-rental-request-card-${req.id}`}
                    className="rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold ${statusBadge.cls}`}
                          >
                            {statusBadge.label}
                          </span>
                          <span className="text-[11px] text-[#6B7280]">
                            {formatDateTimeLocale(req.createdAt, lang)}
                          </span>
                        </div>
                        <h3 className="mt-2 flex flex-wrap items-center gap-1.5 text-base font-bold text-[#1E3A5F]">
                          <MapPin className="h-4 w-4 text-[#C5A880]" />
                          <span>{localizeGovernorate(req.governorate, lang)}</span>
                          {req.areaOrVillage && (
                            <span className="text-sm font-semibold text-[#6B7280]">
                              — {req.areaOrVillage}
                            </span>
                          )}
                        </h3>
                      </div>

                      <div className="rounded-xl bg-[#FAF9F6] px-3.5 py-2 text-end">
                        <div className="flex items-center gap-1 text-[11px] text-[#6B7280]">
                          <Wallet className="h-3.5 w-3.5 text-[#C5A880]" />
                          <span>{isEn ? 'Target Budget' : 'الميزانية المستهدفة'}</span>
                        </div>
                        <div className="text-sm font-extrabold text-[#1E3A5F]">
                          {req.maxBudget > 0
                            ? isEn
                              ? `${formatCurrency(req.maxBudget, lang)} / night`
                              : `${formatCurrency(req.maxBudget, lang)} / ليلة`
                            : isEn
                            ? 'Flexible'
                            : 'مرنة'}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-3 text-xs text-[#4B5563]">
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#FAF9F6] px-3 py-1.5 font-semibold">
                        <BedDouble className="h-3.5 w-3.5 text-[#C5A880]" />
                        {isEn
                          ? `${formatNum(req.bedrooms, lang)} bedrooms`
                          : `${formatNum(req.bedrooms, lang)} غرف`}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#FAF9F6] px-3 py-1.5 font-semibold">
                        <Users className="h-3.5 w-3.5 text-[#C5A880]" />
                        {isEn
                          ? `${formatNum(req.guests, lang)} guests`
                          : `${formatNum(req.guests, lang)} أفراد`}
                      </span>
                      {req.checkIn && req.checkOut && (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#FAF9F6] px-3 py-1.5 font-semibold">
                          <Calendar className="h-3.5 w-3.5 text-[#C5A880]" />
                          {formatDateLocale(req.checkIn, lang)} {isEn ? '→' : '←'}{' '}
                          {formatDateLocale(req.checkOut, lang)}
                        </span>
                      )}
                    </div>

                    {req.notes && (
                      <p className="mt-3 rounded-xl bg-[#FAF9F6] px-3.5 py-2.5 text-xs text-[#4B5563]">
                        {req.notes}
                      </p>
                    )}

                    {/* Incoming Host / Broker Offers */}
                    <div className="mt-5 border-t border-stone-100 pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="flex items-center gap-1.5 text-xs font-extrabold text-[#1E3A5F] sm:text-sm">
                          <Sparkles className="h-4 w-4 text-[#C5A880]" />
                          <span>
                            {isEn
                              ? `Owner & Broker Offers (${formatNum(offers.length, lang)})`
                              : `ترشيحات المُلاك والبروكرز (${formatNum(offers.length, lang)})`}
                          </span>
                        </h4>

                        {req.status === 'active' ? (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() =>
                                void handleUpdateRentalRequestStatus(req.id, 'fulfilled')
                              }
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{isEn ? 'Unit Chosen' : 'تم اختيار وحدة'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() =>
                                void handleUpdateRentalRequestStatus(req.id, 'closed')
                              }
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#6B7280] hover:bg-stone-50 disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>{isEn ? 'Close Request' : 'إغلاق الطلب'}</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => void handleUpdateRentalRequestStatus(req.id, 'active')}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-60"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>{isEn ? 'Reopen Request' : 'إعادة فتح الطلب'}</span>
                          </button>
                        )}
                      </div>

                      {offers.length === 0 ? (
                        <div className="mt-3 rounded-xl border border-dashed border-stone-200 bg-[#FAF9F6] px-4 py-4 text-center text-xs text-[#6B7280]">
                          {isEn
                            ? 'No advertiser has sent an offer for this request yet. Verified owners & brokers can see your request and their offers will appear right here.'
                            : 'لم يرشّح أي معلن وحدة لهذا الطلب بعد. يظهر طلبك الآن للمُلاك والبروكرز الموثقين وستظهر عروضهم هنا فور إرسالها.'}
                        </div>
                      ) : (
                        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                          {offers.map((offer) => {
                            const waMsg = (
                              isEn
                                ? [
                                    `Hello ${offer.hostName},`,
                                    `Regarding your offer for "${offer.chaletTitle}" on my AgzStay stay request (${localizeGovernorate(req.governorate, lang)}).`,
                                    offer.offeredPrice > 0
                                      ? `Proposed rate: ${offer.offeredPrice.toLocaleString('en-US')} EGP / night`
                                      : '',
                                    'I would like to know availability and full details.',
                                  ]
                                : [
                                    `السلام عليكم ${offer.hostName}،`,
                                    `بخصوص ترشيحك لوحدة "${offer.chaletTitle}" على طلبي المفتوح في AgzStay (${req.governorate}).`,
                                    offer.offeredPrice > 0
                                      ? `السعر المقترح: ${offer.offeredPrice.toLocaleString('ar-EG')} ج.م / ليلة`
                                      : '',
                                    'أرغب في معرفة التفاصيل والتوافر.',
                                  ]
                            )
                              .filter(Boolean)
                              .join('\n');
                            const waUrl = offer.hostPhone
                              ? buildWhatsAppPhoneUrl(offer.hostPhone, waMsg)
                              : '';

                            return (
                              <div
                                key={offer.id}
                                data-testid={`rental-offer-card-${offer.id}`}
                                className="flex flex-col justify-between rounded-xl border border-stone-200/80 bg-[#FAF9F6] p-4"
                              >
                                <div>
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <h5 className="text-sm font-bold text-[#1E3A5F]">
                                        {offer.chaletTitle || (isEn ? 'Suggested Unit' : 'وحدة مرشحة')}
                                      </h5>
                                      <p className="mt-0.5 text-[11px] font-semibold text-[#6B7280]">
                                        {isEn ? 'By:' : 'بواسطة:'} {offer.hostName}
                                      </p>
                                    </div>
                                    <span className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-extrabold text-[#1E3A5F] shadow-2xs">
                                      {offer.offeredPrice > 0
                                        ? isEn
                                          ? `${formatCurrency(offer.offeredPrice, lang)} / night`
                                          : `${formatCurrency(offer.offeredPrice, lang)} / ليلة`
                                        : isEn
                                        ? 'Negotiable'
                                        : 'حسب الاتفاق'}
                                    </span>
                                  </div>

                                  {offer.message && (
                                    <p className="mt-2.5 rounded-lg bg-white px-3 py-2 text-xs leading-relaxed text-[#4B5563]">
                                      {offer.message}
                                    </p>
                                  )}
                                  <p className="mt-2 text-[10px] text-[#6B7280]">
                                    {isEn ? 'Sent at' : 'أُرسل في'}{' '}
                                    {formatDateTimeLocale(offer.createdAt, lang)}
                                  </p>
                                </div>

                                <div className="mt-3 flex flex-wrap gap-2">
                                  {offer.chaletId && onSelectChaletId && (
                                    <button
                                      type="button"
                                      onClick={() => onSelectChaletId(offer.chaletId!)}
                                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1E3A5F] px-3 py-2 text-xs font-bold text-white hover:bg-[#172E4D]"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5 text-[#C5A880]" />
                                      <span>{isEn ? 'View Unit' : 'معاينة الوحدة'}</span>
                                    </button>
                                  )}
                                  {waUrl && (
                                    <a
                                      href={waUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2 text-xs font-bold text-white hover:bg-[#1FB858]"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" />
                                      <span>{isEn ? 'Host WhatsApp' : 'واتساب المعلن'}</span>
                                    </a>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Status Filters */}
          <div className="mt-5 flex flex-wrap gap-2">
            {(
              [
                {
                  id: 'all',
                  label: isEn
                    ? `All (${formatNum(bookings.length, lang)})`
                    : `الكل (${formatNum(bookings.length, lang)})`,
                },
                { id: 'active_review', label: isEn ? 'Under Review' : 'قيد المراجعة' },
                { id: 'confirmed_group', label: isEn ? 'Confirmed / Modified' : 'مؤكد / معدّل' },
                { id: 'completed', label: isEn ? 'Completed' : 'مكتمل' },
                { id: 'closed_group', label: isEn ? 'Cancelled / Expired' : 'ملغى / منتهٍ' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterGroup(tab.id)}
                className={`min-h-[42px] rounded-xl px-4 py-2 text-xs font-bold transition ${
                  filterGroup === tab.id
                    ? 'bg-[#1E3A5F] text-white shadow-xs'
                    : 'border border-stone-200/70 bg-white text-[#1F2937] hover:bg-stone-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Bookings Content */}
          <div className="mt-5">
        {loadingBookings && bookings.length === 0 ? (
          <div className="space-y-4" aria-busy="true">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-44 animate-pulse rounded-2xl border border-stone-200/70 bg-white p-5"
              />
            ))}
          </div>
        ) : listError ? (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-800"
          >
            <p>{listError}</p>
            <button
              type="button"
              onClick={() => void loadBookings(0, false)}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-5 py-2 text-xs font-bold text-red-700 shadow-xs"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{isEn ? 'Try Again' : 'إعادة المحاولة'}</span>
            </button>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FAF9F6] text-[#1E3A5F]">
              <Home className="h-6 w-6 text-[#C5A880]" />
            </div>
            <h2 className="mt-3 text-base font-bold text-[#1F2937]">
              {bookings.length === 0
                ? isEn
                  ? 'No bookings recorded in your account yet'
                  : 'لا توجد حجوزات مسجلة في حسابك بعد'
                : isEn
                ? 'No bookings under this filter'
                : 'لا توجد حجوزات في هذا التصنيف'}
            </h2>
            <p className="mt-1 text-xs text-[#6B7280]">
              {isEn
                ? 'Browse available units and choose your preferred dates to send a verified booking request.'
                : 'تصفّح الوحدات المتاحة واختر موعدك المناسب لإرسال طلب حجز موثّق.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#172E4D]"
            >
              <span>{isEn ? 'Browse Available Units' : 'تصفح الوحدات المتاحة'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredBookings.map((booking) => {
              const statusInfo = STATUS_META[booking.status] ?? STATUS_META.pending;
              const isEditable = canModifyOrCancel(booking.status);
              const isTimelineOpen = Boolean(expandedTimelineIds[booking.id]);
              const timeline = timelineByBookingId[booking.id];
              const isTimelineLoading = loadingTimelineId === booking.id;

              return (
                <article
                  key={booking.id}
                  className="rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs sm:p-6"
                >
                  <div className="flex flex-col justify-between gap-4 border-b border-stone-100 pb-4 sm:flex-row sm:items-start">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-3 py-0.5 text-xs font-bold ${statusInfo.badgeClass}`}
                        >
                          {localizeBookingStatus(booking.status, lang)}
                        </span>
                        <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#6B7280]" dir="ltr">
                          #{booking.id.slice(0, 8).toUpperCase()}
                        </span>
                        <span className="text-[11px] text-[#6B7280]">
                          {isEn ? 'Created on' : 'أُنشئ في'}{' '}
                          {formatDateLocale(booking.createdAt.slice(0, 10), lang)}
                        </span>
                      </div>

                      <h2 className="text-lg font-bold text-[#1E3A5F]">
                        {onSelectChaletId ? (
                          <button
                            type="button"
                            onClick={() => onSelectChaletId(booking.chaletId)}
                            className="text-start hover:underline"
                          >
                            {booking.chaletTitle}
                          </button>
                        ) : (
                          booking.chaletTitle
                        )}
                      </h2>

                      <p className="text-xs text-[#6B7280]">
                        {booking.destinationLabel || booking.resort} •{' '}
                        {isEn ? 'Host:' : 'المعلن:'} {booking.ownerName}
                      </p>
                    </div>

                    <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-2.5 text-start sm:min-w-[190px]">
                      <div className="text-[11px] font-semibold text-[#6B7280]">
                        {isEn ? 'System-Verified Total' : 'الإجمالي المعتمد من النظام'}
                      </div>
                      <div className="mt-0.5 text-lg font-extrabold text-[#1E3A5F]">
                        {formatCurrency(booking.totalPrice, lang)}
                      </div>
                      {booking.depositAmount > 0 && (
                        <div className="mt-0.5 text-[11px] text-[#6B7280]">
                          {isEn ? 'Deposit:' : 'المقدم/الجدية:'}{' '}
                          {formatCurrency(booking.depositAmount, lang)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Dates & Guest Details */}
                  <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                    <div className="flex items-center gap-2 rounded-xl bg-[#FAF9F6] px-3.5 py-2.5">
                      <Calendar className="h-4 w-4 shrink-0 text-[#C5A880]" />
                      <div>
                        <div className="text-[11px] text-[#6B7280]">
                          {isEn ? 'Check-in & Check-out' : 'الوصول والمغادرة'}
                        </div>
                        <div className="font-bold text-[#1F2937]">
                          {formatDateLocale(booking.checkIn, lang)} {isEn ? '→' : '←'}{' '}
                          {formatDateLocale(booking.checkOut, lang)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 rounded-xl bg-[#FAF9F6] px-3.5 py-2.5">
                      <Clock className="h-4 w-4 shrink-0 text-[#C5A880]" />
                      <div>
                        <div className="text-[11px] text-[#6B7280]">
                          {isEn ? 'Duration' : 'المدة وعدد الليالي'}
                        </div>
                        <div className="font-bold text-[#1F2937]">
                          {isEn
                            ? `${formatNum(booking.nights, lang)} ${booking.nights === 1 ? 'night' : 'nights'}`
                            : `${formatNum(booking.nights, lang)} ليلة`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 rounded-xl bg-[#FAF9F6] px-3.5 py-2.5">
                      <Users className="h-4 w-4 shrink-0 text-[#C5A880]" />
                      <div>
                        <div className="text-[11px] text-[#6B7280]">
                          {isEn ? 'Guests' : 'الضيوف'}
                        </div>
                        <div className="font-bold text-[#1F2937]">
                          {isEn
                            ? `${formatNum(booking.guests, lang)} guests (${booking.guestName})`
                            : `${formatNum(booking.guests, lang)} أفراد (${booking.guestName})`}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* LocalStorage Booking Expiration Countdown & WhatsApp Confirmation */}
                  {isPendingWhatsAppConfirmationStatus(booking.status) &&
                    expirationMap[booking.id] && (() => {
                      const entry = expirationMap[booking.id];
                      const countdown = getBookingCountdownState(entry, nowMs);
                      const isConfirming = confirmingWhatsAppId === booking.id;

                      if (countdown.isConfirmedViaWhatsApp) {
                        return (
                          <div
                            data-testid="booking-whatsapp-confirmed"
                            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 text-xs"
                          >
                            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                              <span>
                                {isEn
                                  ? 'Confirmed via WhatsApp'
                                  : 'تم تأكيد الطلب عبر واتساب'}{' '}
                                {entry.whatsappConfirmedAt
                                  ? `(${formatDateTimeLocale(new Date(entry.whatsappConfirmedAt).toISOString(), lang)})`
                                  : ''}
                              </span>
                            </span>
                            <button
                              type="button"
                              disabled={isConfirming}
                              onClick={() => void handleConfirmPendingViaWhatsApp(booking)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline disabled:opacity-60"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span>
                                {isEn ? 'Reopen WhatsApp Chat' : 'إعادة فتح محادثة واتساب'}
                              </span>
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div
                          data-testid="booking-expiration-card"
                          className={`mt-3 rounded-xl border p-3.5 text-xs ${
                            countdown.isExpired
                              ? 'border-red-300 bg-red-50 text-red-900'
                              : countdown.isUrgent
                              ? 'border-amber-400 bg-amber-50 text-amber-950'
                              : 'border-[#C5A880]/70 bg-[#FAF6F0] text-[#1E3A5F]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-start gap-2">
                              <Clock
                                className={`mt-0.5 h-4 w-4 shrink-0 ${
                                  countdown.isExpired
                                    ? 'text-red-600'
                                    : countdown.isUrgent
                                    ? 'text-amber-600'
                                    : 'text-[#C5A880]'
                                }`}
                              />
                              <div>
                                <div className="font-extrabold">
                                  {countdown.isExpired
                                    ? isEn
                                      ? 'WhatsApp confirmation window expired'
                                      : 'انتهت مهلة تأكيد الحجز عبر واتساب'
                                    : isEn
                                    ? 'Time remaining to confirm via WhatsApp'
                                    : 'الوقت المتبقي لتأكيد الحجز عبر واتساب'}
                                </div>
                                <p className="mt-0.5 text-[11px] opacity-90">
                                  {countdown.isExpired
                                    ? isEn
                                      ? 'This request was not confirmed via WhatsApp in time — contact the host on WhatsApp now to keep your dates.'
                                      : 'لم يتم تأكيد هذا الطلب عبر واتساب في الوقت المحدد — تواصل الآن مع المعلن عبر واتساب للحفاظ على حجزك.'
                                    : isEn
                                    ? 'Confirm your booking with the host via WhatsApp before the timer expires to keep your request active.'
                                    : 'يرجى تأكيد الطلب مع المعلن عبر واتساب قبل انتهاء المؤقت لتفادي انتهاء صلاحية الطلب.'}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                dir="ltr"
                                className={`inline-flex min-w-[74px] items-center justify-center rounded-xl px-3 py-1.5 font-mono text-sm font-extrabold shadow-2xs ${
                                  countdown.isExpired
                                    ? 'bg-red-600 text-white'
                                    : countdown.isUrgent
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-[#1E3A5F] text-white'
                                }`}
                              >
                                {countdown.formattedRemaining}
                              </span>
                              <button
                                type="button"
                                disabled={isConfirming}
                                onClick={() => void handleConfirmPendingViaWhatsApp(booking)}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
                              >
                                <MessageCircle className="h-4 w-4" />
                                <span>
                                  {isConfirming
                                    ? isEn
                                      ? 'Opening...'
                                      : 'جاري الفتح...'
                                    : countdown.isExpired
                                    ? isEn
                                      ? 'Confirm Now on WhatsApp'
                                      : 'تأكيد فوري عبر واتساب'
                                    : isEn
                                    ? 'Confirm on WhatsApp'
                                    : 'تأكيد عبر واتساب'}
                                </span>
                              </button>
                            </div>
                          </div>

                          {!countdown.isExpired && (
                            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/80">
                              <div
                                style={{ width: `${countdown.progressPercent}%` }}
                                className={`h-full rounded-full transition-all duration-700 ${
                                  countdown.isUrgent ? 'bg-amber-600' : 'bg-[#1E3A5F]'
                                }`}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })()}

                  {(booking.modificationNote || booking.cancellationReason || booking.rejectionReason) && (
                    <div className="mt-3 space-y-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 text-xs">
                      {booking.modificationNote && (
                        <p className="text-[#1E3A5F]">
                          <strong>{isEn ? 'Modification note:' : 'ملاحظة التعديل:'}</strong>{' '}
                          {booking.modificationNote}
                        </p>
                      )}
                      {booking.cancellationReason && (
                        <p className="text-red-700">
                          <strong>{isEn ? 'Cancellation reason:' : 'سبب الإلغاء:'}</strong>{' '}
                          {booking.cancellationReason}
                        </p>
                      )}
                      {booking.rejectionReason && (
                        <p className="text-red-700">
                          <strong>{isEn ? 'Rejection reason:' : 'سبب الرفض:'}</strong>{' '}
                          {booking.rejectionReason}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Actions Bar */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-stone-100 pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {isEditable && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(booking)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1E3A5F]/20 bg-[#FAF9F6] px-4 py-2 text-xs font-bold text-[#1E3A5F] hover:bg-stone-100"
                          >
                            <Edit3 className="h-4 w-4" />
                            <span>{isEn ? 'Edit Dates / Guests' : 'تعديل الموعد / الضيوف'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingBooking(booking);
                              setCancelReason('');
                              setCancelError('');
                            }}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                          >
                            <XCircle className="h-4 w-4" />
                            <span>{isEn ? 'Cancel Booking' : 'إلغاء الحجز'}</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenSupport(booking.id)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#C5A880]/70 bg-[#FAF6F0] px-4 py-2 text-xs font-bold text-[#1E3A5F] hover:bg-[#F3EBDE]"
                      >
                        <Headphones className="h-4 w-4 text-[#C5A880]" />
                        <span>{isEn ? 'Support for Booking' : 'طلب دعم لهذا الحجز'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleToggleTimeline(booking.id)}
                      aria-expanded={isTimelineOpen}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-white px-4 py-2 text-xs font-bold text-[#1F2937] hover:bg-stone-50"
                    >
                      <History className="h-4 w-4 text-[#C5A880]" />
                      <span>
                        {isTimelineOpen
                          ? isEn
                            ? 'Hide Activity Log'
                            : 'إخفاء سجل التحديثات'
                          : isEn
                          ? 'Activity Log'
                          : 'سجل التحديثات'}
                      </span>
                    </button>
                  </div>

                  {/* Audit Timeline Drawer */}
                  {isTimelineOpen && (
                    <div className="mt-4 rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-4">
                      <h3 className="text-xs font-bold text-[#1E3A5F]">
                        {isEn ? 'Booking Activity & Audit Log' : 'سجل التحديثات والعمليات'}
                      </h3>
                      {isTimelineLoading ? (
                        <div className="mt-3 space-y-2" aria-busy="true">
                          <div className="h-7 animate-pulse rounded-lg bg-stone-200/70" />
                          <div className="h-7 animate-pulse rounded-lg bg-stone-200/70" />
                        </div>
                      ) : !timeline || timeline.length === 0 ? (
                        <p className="mt-2 text-xs text-[#6B7280]">
                          {isEn
                            ? `Booking created on ${formatDateTimeLocale(booking.createdAt, lang)} — no additional updates yet.`
                            : `تم تسجيل الحجز في ${formatDateTimeLocale(booking.createdAt, lang)} — لا توجد تحديثات إضافية بعد.`}
                        </p>
                      ) : (
                        <ul className="mt-3 space-y-2.5">
                          {timeline.map((ev) => (
                            <li
                              key={ev.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs shadow-2xs"
                            >
                              <span className="font-semibold text-[#1F2937]">{ev.summaryAr}</span>
                              <span className="text-[11px] text-[#6B7280]">
                                {formatDateTimeLocale(ev.createdAt, lang)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </article>
              );
            })}

            {hasMore && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadBookings(page + 1, true)}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-stone-200/70 bg-white px-6 py-2.5 text-sm font-bold text-[#1E3A5F] shadow-xs hover:bg-stone-50 disabled:opacity-60"
                >
                  {loadingMore && <RefreshCw className="h-4 w-4 animate-spin" />}
                  <span>
                    {loadingMore
                      ? isEn
                        ? 'Loading more...'
                        : 'جاري تحميل المزيد...'
                      : isEn
                      ? 'Show Older Bookings'
                      : 'عرض حجوزات أقدم'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
        </>
      )}

      {isNewRequestModalOpen && (
        <RentalRequestModal
          onClose={() => setIsNewRequestModalOpen(false)}
          onCreated={(created) => {
            setMyRequests((prev) => [created, ...prev]);
            setActiveTab('requests');
          }}
        />
      )}

      {/* Modify Booking Modal */}
      {editingBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Edit booking details' : 'تعديل بيانات الحجز'}
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-200/70 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-[#1E3A5F]">
                  {isEn ? 'Edit Booking' : 'تعديل الحجز'}
                </h2>
                <p className="text-xs text-[#6B7280]">{editingBooking.chaletTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                aria-label={isEn ? 'Close' : 'إغلاق'}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6B7280] hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmModify} className="mt-4 space-y-4">
              <ArabicDateRangeField
                checkInDate={editCheckIn}
                checkOutDate={editCheckOut}
                minDateIso={todayIso}
                allowClear={false}
                onChange={(checkIn, checkOut) => {
                  setEditCheckIn(checkIn);
                  setEditCheckOut(checkOut);
                }}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1F2937]">
                    {isEn ? 'Guests Count' : 'عدد الضيوف'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={editGuests}
                    onChange={(e) => setEditGuests(Math.max(1, Number(e.target.value) || 1))}
                    className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-bold text-[#1F2937]"
                  />
                </div>
                <div className="rounded-xl bg-[#FAF9F6] px-3.5 py-2.5 text-xs">
                  <div className="text-[#6B7280]">
                    {isEn ? 'Updated Nights' : 'الليالي الجديدة'}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-[#1E3A5F]">
                    {formatNum(Math.max(0, calculateNightsBetween(editCheckIn, editCheckOut)), lang)}{' '}
                    {isEn ? 'nights' : 'ليالٍ'}
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1F2937]">
                  {isEn ? 'Modification Note or Reason (Optional)' : 'ملاحظة أو سبب التعديل (اختياري)'}
                </label>
                <textarea
                  rows={2}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder={
                    isEn ? 'e.g. Moving check-in 2 days earlier...' : 'مثال: تقديم موعد الوصول يومين...'
                  }
                  className="w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>

              <p className="rounded-xl bg-[#FAF6F0] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#1E3A5F]">
                {isEn
                  ? 'Availability will be checked and the final total recalculated automatically on the server upon confirmation.'
                  : 'سيتم التحقق من التوافر وإعادة احتساب السعر النهائي تلقائياً داخل قاعدة البيانات عند التأكيد.'}
              </p>

              {editError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                >
                  {editError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  className="min-h-[44px] rounded-xl border border-stone-200/70 px-4 py-2 text-xs font-bold text-[#6B7280]"
                >
                  {isEn ? 'Cancel' : 'تراجع'}
                </button>
                <button
                  type="submit"
                  disabled={submittingEdit}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
                >
                  {submittingEdit && <RefreshCw className="h-4 w-4 animate-spin" />}
                  <span>{isEn ? 'Save Changes' : 'حفظ التعديل'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Booking Modal */}
      {cancellingBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Confirm booking cancellation' : 'تأكيد إلغاء الحجز'}
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200/70 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="text-base font-bold text-red-700">
                {isEn ? 'Confirm Booking Cancellation' : 'تأكيد إلغاء الحجز'}
              </h2>
              <button
                type="button"
                onClick={() => setCancellingBooking(null)}
                aria-label={isEn ? 'Close' : 'إغلاق'}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6B7280] hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmCancel} className="mt-4 space-y-4">
              <p className="text-xs leading-relaxed text-[#4B5563]">
                {isEn ? (
                  <>
                    Are you sure you want to cancel your booking for{' '}
                    <strong className="text-[#1F2937]">{cancellingBooking.chaletTitle}</strong>?
                  </>
                ) : (
                  <>
                    هل أنت متأكد من رغبتك في إلغاء حجز{' '}
                    <strong className="text-[#1F2937]">{cancellingBooking.chaletTitle}</strong>؟
                  </>
                )}
              </p>

              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-950">
                {cancellingBooking.cancellationPolicy ||
                  (isEn
                    ? 'Cancellation policy: Free cancellation at least 10 days before check-in; after that, any agreed reservation deposit may apply.'
                    : 'سياسة الإلغاء: إلغاء مجاني قبل موعد الوصول بـ ١٠ أيام على الأقل؛ بعد ذلك يُخصم مبلغ جدية الحجز (إن وُجد).')}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1F2937]">
                  {isEn ? 'Cancellation Reason (Optional)' : 'سبب الإلغاء (اختياري)'}
                </label>
                <textarea
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder={isEn ? 'e.g. Travel plans changed...' : 'مثال: تغيرت ظروف السفر...'}
                  className="w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>

              {cancelError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                >
                  {cancelError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancellingBooking(null)}
                  className="min-h-[44px] rounded-xl border border-stone-200/70 px-4 py-2 text-xs font-bold text-[#6B7280]"
                >
                  {isEn ? 'Keep Booking' : 'الإبقاء على الحجز'}
                </button>
                <button
                  type="submit"
                  disabled={submittingCancel}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {submittingCancel && <RefreshCw className="h-4 w-4 animate-spin" />}
                  <span>{isEn ? 'Confirm Cancellation' : 'تأكيد الإلغاء'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
