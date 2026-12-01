import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { addDaysIso, formatIsoDate, parseIsoDate } from '@/utils/bookingPricing';
import { formatDateLocale, formatNum } from '@/utils/i18nHelpers';
import { useLanguage } from '@/utils/useLanguage';

const ARABIC_MONTHS_FULL = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const ENGLISH_MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

// Egyptian week starts Saturday -> Friday
const WEEKDAY_HEADERS_AR = ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'];
const WEEKDAY_HEADERS_EN = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'];

interface CalendarMonthViewProps {
  minDateIso: string;
  selectedStart: string;
  selectedEnd: string;
  blockedDates?: Set<string>;
  onSelectDay: (iso: string) => void;
}

function CalendarGrid({
  minDateIso,
  selectedStart,
  selectedEnd,
  blockedDates,
  onSelectDay,
}: CalendarMonthViewProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const monthNames = isEn ? ENGLISH_MONTHS_FULL : ARABIC_MONTHS_FULL;
  const weekdayHeaders = isEn ? WEEKDAY_HEADERS_EN : WEEKDAY_HEADERS_AR;
  const initialDate = useMemo(() => {
    const seed = selectedStart || minDateIso || formatIsoDate(new Date());
    const parsed = parseIsoDate(seed);
    return { year: parsed.getFullYear(), month: parsed.getMonth() };
  }, [minDateIso, selectedStart]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const minParsed = useMemo(() => parseIsoDate(minDateIso || todayIso), [minDateIso, todayIso]);

  const canGoPrev =
    viewYear > minParsed.getFullYear() ||
    (viewYear === minParsed.getFullYear() && viewMonth > minParsed.getMonth());

  const handlePrevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    // Saturday = 0, Sunday = 1, ..., Friday = 6
    const startOffset = (firstDay.getDay() + 1) % 7;

    const list: ({ iso: string; day: number } | null)[] = [];
    for (let i = 0; i < startOffset; i += 1) {
      list.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = formatIsoDate(new Date(viewYear, viewMonth, d));
      list.push({ iso, day: d });
    }
    return list;
  }, [viewYear, viewMonth]);

  return (
    <div>
      {/* Month Header */}
      <div className="flex items-center justify-between border-b border-stone-100 pb-3">
        <button
          type="button"
          onClick={handlePrevMonth}
          disabled={!canGoPrev}
          aria-label={isEn ? 'Previous month' : 'الشهر السابق'}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200/70 bg-[#FAF9F6] text-[#1E3A5F] transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        <span className="text-sm font-bold text-[#1E3A5F]">
          {monthNames[viewMonth]} {viewYear.toLocaleString(isEn ? 'en-US' : 'ar-EG', { useGrouping: false })}
        </span>

        <button
          type="button"
          onClick={handleNextMonth}
          aria-label={isEn ? 'Next month' : 'الشهر التالي'}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200/70 bg-[#FAF9F6] text-[#1E3A5F] transition hover:bg-stone-100"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>

      {/* Weekday Headers */}
      <div className="mt-3 grid grid-cols-7 gap-1 text-center">
        {weekdayHeaders.map((wd) => (
          <div key={wd} className="py-1 text-[11px] font-bold text-[#6B7280]">
            {wd}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((cell, idx) => {
          if (!cell) {
            return <div key={`empty-${idx}`} className="h-9" />;
          }

          const isPast = Boolean(minDateIso && cell.iso < minDateIso);
          const isBlocked = Boolean(blockedDates?.has(cell.iso));
          const isDisabled = isPast || isBlocked;

          const isStart = Boolean(selectedStart && cell.iso === selectedStart);
          const isEnd = Boolean(selectedEnd && cell.iso === selectedEnd);
          const isInRange = Boolean(
            selectedStart &&
              selectedEnd &&
              cell.iso > selectedStart &&
              cell.iso < selectedEnd
          );
          const isToday = cell.iso === todayIso;

          let btnStyle =
            'bg-transparent text-[#1F2937] hover:bg-[#FAF9F6] hover:text-[#1E3A5F]';

          if (isStart || isEnd) {
            btnStyle = 'bg-[#1E3A5F] font-bold text-white shadow-xs';
          } else if (isInRange) {
            btnStyle = 'bg-[#C5A880]/25 font-semibold text-[#1E3A5F]';
          } else if (isBlocked) {
            btnStyle = 'cursor-not-allowed bg-red-50/70 text-red-400 line-through';
          } else if (isPast) {
            btnStyle = 'cursor-not-allowed text-stone-300';
          }

          return (
            <button
              key={cell.iso}
              type="button"
              disabled={isDisabled}
              onClick={() => onSelectDay(cell.iso)}
              aria-label={formatDateLocale(cell.iso, lang)}
              aria-pressed={isStart || isEnd}
              className={`flex h-9 w-full items-center justify-center rounded-xl text-xs transition ${btnStyle} ${
                isToday && !isStart && !isEnd ? 'ring-1 ring-[#C5A880]' : ''
              }`}
            >
              {formatNum(cell.day, lang)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface ArabicDateRangeFieldProps {
  checkInDate: string;
  checkOutDate: string;
  minDateIso?: string;
  checkInLabel?: string;
  checkOutLabel?: string;
  checkInPlaceholder?: string;
  checkOutPlaceholder?: string;
  blockedDates?: Set<string>;
  allowClear?: boolean;
  allowSameDay?: boolean;
  defaultSpanDays?: number;
  onChange: (checkIn: string, checkOut: string) => void;
}

export function ArabicDateRangeField({
  checkInDate,
  checkOutDate,
  minDateIso,
  checkInLabel,
  checkOutLabel,
  checkInPlaceholder,
  checkOutPlaceholder,
  blockedDates,
  allowClear = true,
  allowSameDay = false,
  defaultSpanDays = 3,
  onChange,
}: ArabicDateRangeFieldProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const resolvedCheckInLabel = checkInLabel ?? (isEn ? 'Check-in' : 'تاريخ الوصول');
  const resolvedCheckOutLabel = checkOutLabel ?? (isEn ? 'Check-out' : 'تاريخ المغادرة');
  const resolvedCheckInPlaceholder =
    checkInPlaceholder ?? (isEn ? 'Select date' : 'اختر من التقويم');
  const resolvedCheckOutPlaceholder =
    checkOutPlaceholder ?? (isEn ? 'Select date' : 'اختر من التقويم');
  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const effectiveMin = minDateIso || todayIso;

  const [openStep, setOpenStep] = useState<'checkIn' | 'checkOut' | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openStep) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenStep(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenStep(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openStep]);

  const handleDaySelect = (iso: string) => {
    if (openStep === 'checkIn' || !checkInDate) {
      const nextOut =
        checkOutDate && checkOutDate > iso
          ? checkOutDate
          : addDaysIso(iso, defaultSpanDays);
      onChange(iso, nextOut);
      setOpenStep('checkOut');
      return;
    }

    // Selecting check-out
    if (allowSameDay ? iso < checkInDate : iso <= checkInDate) {
      // Restart range from newly clicked earlier date
      onChange(iso, addDaysIso(iso, defaultSpanDays));
      setOpenStep('checkOut');
      return;
    }

    onChange(checkInDate, iso);
    setOpenStep(null);
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-[#6B7280]">
            {resolvedCheckInLabel}
          </span>
          <button
            type="button"
            onClick={() => setOpenStep((prev) => (prev === 'checkIn' ? null : 'checkIn'))}
            aria-expanded={openStep === 'checkIn'}
            className={`flex h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 text-start text-xs font-semibold transition ${
              openStep === 'checkIn'
                ? 'border-[#1E3A5F] bg-white text-[#1E3A5F] ring-2 ring-[#1E3A5F]/15'
                : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880] hover:bg-white'
            }`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Calendar className="h-4 w-4 shrink-0 text-[#C5A880]" />
              <span className={checkInDate ? 'text-[#1F2937]' : 'text-[#6B7280]'}>
                {checkInDate ? formatDateLocale(checkInDate, lang) : resolvedCheckInPlaceholder}
              </span>
            </span>
          </button>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-[#6B7280]">
            {resolvedCheckOutLabel}
          </span>
          <button
            type="button"
            onClick={() => setOpenStep((prev) => (prev === 'checkOut' ? null : 'checkOut'))}
            aria-expanded={openStep === 'checkOut'}
            className={`flex h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 text-start text-xs font-semibold transition ${
              openStep === 'checkOut'
                ? 'border-[#1E3A5F] bg-white text-[#1E3A5F] ring-2 ring-[#1E3A5F]/15'
                : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880] hover:bg-white'
            }`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Calendar className="h-4 w-4 shrink-0 text-[#C5A880]" />
              <span className={checkOutDate ? 'text-[#1F2937]' : 'text-[#6B7280]'}>
                {checkOutDate ? formatDateLocale(checkOutDate, lang) : resolvedCheckOutPlaceholder}
              </span>
            </span>
          </button>
        </div>
      </div>

      {openStep && (
        <div
          role="dialog"
          aria-label={isEn ? 'Select dates from calendar' : 'اختيار التواريخ من التقويم'}
          className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 mx-auto w-[min(340px,calc(100vw-2rem))] max-w-full rounded-2xl border border-stone-200 bg-white p-4 shadow-xl sm:right-0 sm:left-auto sm:w-[340px]"
        >
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-[#FAF9F6] px-3 py-2 text-xs">
            <span className="font-bold text-[#1E3A5F]">
              {openStep === 'checkIn'
                ? isEn
                  ? `1. Select ${resolvedCheckInLabel}`
                  : `١. اختر ${resolvedCheckInLabel}`
                : isEn
                ? `2. Select ${resolvedCheckOutLabel}`
                : `٢. اختر ${resolvedCheckOutLabel}`}
            </span>
            <button
              type="button"
              onClick={() => setOpenStep(null)}
              aria-label={isEn ? 'Close calendar' : 'إغلاق التقويم'}
              className="rounded-lg p-1 text-[#6B7280] hover:bg-stone-200/60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <CalendarGrid
            minDateIso={effectiveMin}
            selectedStart={checkInDate}
            selectedEnd={checkOutDate}
            blockedDates={blockedDates}
            onSelectDay={handleDaySelect}
          />

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-[11px]">
            {allowClear && (checkInDate || checkOutDate) ? (
              <button
                type="button"
                onClick={() => {
                  onChange('', '');
                  setOpenStep(null);
                }}
                className="font-semibold text-red-600 hover:underline"
              >
                {isEn ? 'Clear dates' : 'مسح التواريخ'}
              </button>
            ) : (
              <span className="text-[#6B7280]">
                {isEn ? 'Click a day to select directly' : 'اضغط على اليوم للاختيار مباشرة'}
              </span>
            )}
            <button
              type="button"
              onClick={() => setOpenStep(null)}
              className="rounded-lg bg-[#1E3A5F] px-3 py-1 font-bold text-white hover:bg-[#172E4D]"
            >
              {isEn ? 'Done' : 'تم'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface ArabicSingleDateFieldProps {
  label: string;
  value: string;
  minDateIso?: string;
  blockedDates?: Set<string>;
  onChange: (dateIso: string) => void;
}

export function ArabicSingleDateField({
  label,
  value,
  minDateIso,
  blockedDates,
  onChange,
}: ArabicSingleDateFieldProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const effectiveMin = minDateIso || todayIso;

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <span className="mb-1.5 block text-xs font-semibold text-[#6B7280]">{label}</span>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className={`flex h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 text-start text-xs font-semibold transition ${
          isOpen
            ? 'border-[#1E3A5F] bg-white text-[#1E3A5F] ring-2 ring-[#1E3A5F]/15'
            : 'border-stone-200/80 bg-[#FAF9F6] text-[#1F2937] hover:border-[#C5A880] hover:bg-white'
        }`}
      >
        <span className="inline-flex items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-[#C5A880]" />
          <span>{value ? formatDateLocale(value, lang) : isEn ? 'Select date' : 'اختر من التقويم'}</span>
        </span>
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={label}
          className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 mx-auto w-[min(330px,calc(100vw-2rem))] max-w-full rounded-2xl border border-stone-200 bg-white p-4 shadow-xl sm:right-0 sm:left-auto sm:w-[330px]"
        >
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-[#FAF9F6] px-3 py-2 text-xs">
            <span className="font-bold text-[#1E3A5F]">{label}</span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={isEn ? 'Close calendar' : 'إغلاق التقويم'}
              className="rounded-lg p-1 text-[#6B7280] hover:bg-stone-200/60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <CalendarGrid
            minDateIso={effectiveMin}
            selectedStart={value}
            selectedEnd=""
            blockedDates={blockedDates}
            onSelectDay={(iso) => {
              onChange(iso);
              setIsOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}

interface InlineAvailabilityCalendarProps {
  mode: 'renter-range' | 'owner-toggle';
  blockedDates: Set<string>;
  checkInDate?: string;
  checkOutDate?: string;
  minDateIso?: string;
  disabled?: boolean;
  onSelectRange?: (checkIn: string, checkOut: string) => void;
  onToggleDate?: (dateIso: string) => void;
}

export function InlineAvailabilityCalendar({
  mode,
  blockedDates,
  checkInDate = '',
  checkOutDate = '',
  minDateIso,
  disabled = false,
  onSelectRange,
  onToggleDate,
}: InlineAvailabilityCalendarProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const monthNames = isEn ? ENGLISH_MONTHS_FULL : ARABIC_MONTHS_FULL;
  const weekdayHeaders = isEn ? WEEKDAY_HEADERS_EN : WEEKDAY_HEADERS_AR;
  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const effectiveMin = minDateIso || todayIso;

  const initialMonth = useMemo(() => {
    const seed = (mode === 'renter-range' && checkInDate) || effectiveMin || todayIso;
    const parsed = parseIsoDate(seed);
    return { year: parsed.getFullYear(), month: parsed.getMonth() };
  }, [checkInDate, effectiveMin, mode, todayIso]);

  const [viewYear, setViewYear] = useState(initialMonth.year);
  const [viewMonth, setViewMonth] = useState(initialMonth.month);
  const [pickingEnd, setPickingEnd] = useState(false);
  const [rangeNotice, setRangeNotice] = useState('');

  const minParsed = useMemo(() => parseIsoDate(effectiveMin), [effectiveMin]);

  const canGoPrev =
    viewYear > minParsed.getFullYear() ||
    (viewYear === minParsed.getFullYear() && viewMonth > minParsed.getMonth());

  const handlePrevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startOffset = (firstDay.getDay() + 1) % 7;

    const list: ({ iso: string; day: number } | null)[] = [];
    for (let i = 0; i < startOffset; i += 1) {
      list.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = formatIsoDate(new Date(viewYear, viewMonth, d));
      list.push({ iso, day: d });
    }
    return list;
  }, [viewYear, viewMonth]);

  const monthBlockedCount = useMemo(
    () =>
      cells.filter((cell) => cell && cell.iso >= effectiveMin && blockedDates.has(cell.iso)).length,
    [blockedDates, cells, effectiveMin]
  );

  const monthAvailableCount = useMemo(
    () =>
      cells.filter((cell) => cell && cell.iso >= effectiveMin && !blockedDates.has(cell.iso))
        .length,
    [blockedDates, cells, effectiveMin]
  );

  const hasBlockedInRange = (startIso: string, endIso: string): boolean => {
    let cursor = startIso;
    for (let i = 0; i < 120; i += 1) {
      if (cursor >= endIso) break;
      if (blockedDates.has(cursor)) return true;
      cursor = addDaysIso(cursor, 1);
    }
    return false;
  };

  const handleDayClick = (iso: string) => {
    if (disabled || iso < effectiveMin) return;
    setRangeNotice('');

    if (mode === 'owner-toggle') {
      onToggleDate?.(iso);
      return;
    }

    if (blockedDates.has(iso)) return;

    if (!pickingEnd || !checkInDate || iso <= checkInDate) {
      const candidateOut = addDaysIso(iso, 1);
      const safeOut = blockedDates.has(candidateOut) ? addDaysIso(iso, 1) : addDaysIso(iso, 2);
      const finalOut = hasBlockedInRange(iso, safeOut) ? addDaysIso(iso, 1) : safeOut;
      onSelectRange?.(iso, finalOut);
      setPickingEnd(true);
      return;
    }

    if (hasBlockedInRange(checkInDate, iso)) {
      setRangeNotice(
        isEn
          ? 'Selected range includes booked dates — starting a new range from this day.'
          : 'الفترة المختارة تحتوي على أيام محجوزة — تم بدء اختيار جديد من هذا اليوم.'
      );
      onSelectRange?.(iso, addDaysIso(iso, 1));
      setPickingEnd(true);
      return;
    }

    onSelectRange?.(checkInDate, iso);
    setPickingEnd(false);
  };

  return (
    <div className="rounded-2xl border border-stone-200/80 bg-[#FAF9F6] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrevMonth}
            disabled={!canGoPrev || disabled}
            aria-label={isEn ? 'Previous month' : 'الشهر السابق'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200/80 bg-white text-[#1E3A5F] transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <span className="min-w-[115px] text-center text-sm font-bold text-[#1E3A5F]">
            {monthNames[viewMonth]}{' '}
            {viewYear.toLocaleString(isEn ? 'en-US' : 'ar-EG', { useGrouping: false })}
          </span>

          <button
            type="button"
            onClick={handleNextMonth}
            disabled={disabled}
            aria-label={isEn ? 'Next month' : 'الشهر التالي'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200/80 bg-white text-[#1E3A5F] transition hover:bg-stone-100 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-emerald-800">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            {isEn ? 'Available' : 'متاح'} ({formatNum(monthAvailableCount, lang)})
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-red-700">
            <span className="h-2 w-2 rounded-full bg-red-500" />
            {isEn ? 'Booked' : 'محجوز'} ({formatNum(monthBlockedCount, lang)})
          </span>
        </div>
      </div>

      {/* Weekday Headers */}
      <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
        {weekdayHeaders.map((wd) => (
          <div key={wd} className="py-1 text-[11px] font-bold text-[#6B7280]">
            {wd}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="mt-1 grid grid-cols-7 gap-1.5">
        {cells.map((cell, idx) => {
          if (!cell) {
            return <div key={`inline-empty-${idx}`} className="h-10" />;
          }

          const isPast = Boolean(effectiveMin && cell.iso < effectiveMin);
          const isBlocked = blockedDates.has(cell.iso);
          const isToday = cell.iso === todayIso;

          const isStart = mode === 'renter-range' && Boolean(checkInDate && cell.iso === checkInDate);
          const isEnd = mode === 'renter-range' && Boolean(checkOutDate && cell.iso === checkOutDate);
          const isInRange =
            mode === 'renter-range' &&
            Boolean(checkInDate && checkOutDate && cell.iso > checkInDate && cell.iso < checkOutDate);

          const isCellDisabled =
            disabled || isPast || (mode === 'renter-range' && isBlocked);

          let cellClass =
            'border border-stone-200/80 bg-white text-[#1F2937] hover:border-[#1E3A5F] hover:text-[#1E3A5F]';

          if (mode === 'owner-toggle') {
            if (isPast) {
              cellClass = 'cursor-not-allowed border-transparent bg-stone-100/70 text-stone-300';
            } else if (isBlocked) {
              cellClass =
                'border-red-300 bg-red-50 font-bold text-red-700 line-through hover:bg-red-100';
            } else {
              cellClass =
                'border-emerald-200/80 bg-white font-semibold text-[#1E3A5F] hover:border-red-300 hover:bg-red-50/40';
            }
          } else {
            if (isStart || isEnd) {
              cellClass = 'border-[#1E3A5F] bg-[#1E3A5F] font-bold text-white shadow-xs';
            } else if (isInRange) {
              cellClass = 'border-[#C5A880]/60 bg-[#C5A880]/25 font-semibold text-[#1E3A5F]';
            } else if (isBlocked) {
              cellClass =
                'cursor-not-allowed border-red-200/70 bg-red-50 text-red-500 line-through';
            } else if (isPast) {
              cellClass = 'cursor-not-allowed border-transparent bg-stone-100/60 text-stone-300';
            }
          }

          return (
            <button
              key={cell.iso}
              type="button"
              disabled={isCellDisabled}
              onClick={() => handleDayClick(cell.iso)}
              aria-label={`${formatDateLocale(cell.iso, lang)} — ${
                isBlocked ? (isEn ? 'Booked' : 'محجوز') : isEn ? 'Available' : 'متاح'
              }`}
              aria-pressed={mode === 'owner-toggle' ? isBlocked : isStart || isEnd}
              className={`flex h-10 w-full flex-col items-center justify-center rounded-xl text-xs transition ${cellClass} ${
                isToday && !isStart && !isEnd ? 'ring-1 ring-[#C5A880]' : ''
              }`}
            >
              <span>{formatNum(cell.day, lang)}</span>
            </button>
          );
        })}
      </div>

      {/* Footer Guidance */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-2.5 text-[11px] text-[#6B7280]">
        {mode === 'owner-toggle' ? (
          <span>
            {isEn
              ? 'Click any date to toggle between available and booked immediately.'
              : 'اضغط على أي يوم في التقويم لتبديل حالته فوراً بين متاح ومحجوز.'}
          </span>
        ) : (
          <span>
            {pickingEnd
              ? isEn
                ? 'Step 2: Select your check-out date to calculate nights & cost.'
                : 'الخطوة ٢: اضغط على يوم المغادرة لحساب عدد الليالي والتكلفة فوراً.'
              : isEn
              ? 'Select check-in then check-out date to calculate nights.'
              : 'اضغط على يوم الوصول ثم يوم المغادرة لتحديد فترة الإقامة وحساب الليالي.'}
          </span>
        )}
        {mode === 'renter-range' && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded bg-[#1E3A5F]" />
              {isEn ? 'Selected' : 'مختار'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded border border-stone-300 bg-white" />
              {isEn ? 'Available' : 'متاح'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded bg-red-200" />
              {isEn ? 'Booked' : 'محجوز'}
            </span>
          </div>
        )}
      </div>

      {rangeNotice && (
        <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
          {rangeNotice}
        </p>
      )}
    </div>
  );
}

