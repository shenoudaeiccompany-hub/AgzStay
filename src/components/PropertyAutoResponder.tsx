import { useMemo, useState } from 'react';
import {
  Bot,
  Calendar,
  CheckCircle2,
  MessageCircle,
  RefreshCw,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { formatEGP } from '@/data/chalets';
import {
  askPropertyAutoResponderWithGemini,
  findAvailableSameBrokerAlternatives,
  type AutoResponderTurn,
} from '@/services/geminiConcierge';
import type { Chalet } from '@/types/chalet';
import {
  addDaysIso,
  calculateInformationalQuote,
  calculateNightsBetween,
  formatArabicDate,
  formatIsoDate,
  isChaletAvailableForRange,
} from '@/utils/bookingPricing';

interface PropertyAutoResponderProps {
  chalet: Chalet;
  sameOwnerUnits: Chalet[];
  checkIn: string;
  checkOut: string;
  guests: number;
  onUpdateInquiryParams: (checkIn: string, checkOut: string, guests: number) => void;
  onSelectAlternativeChalet?: (unit: Chalet) => void;
  onSendSummaryViaWhatsApp: (summaryOverride: {
    checkIn: string;
    checkOut: string;
    nights: number;
    guests: number;
    estimatedTotal: number;
    visitorName?: string;
    visitorPhone?: string;
    summaryText?: string;
  }) => void;
  sendingWhatsApp?: boolean;
}

export function PropertyAutoResponder({
  chalet,
  sameOwnerUnits,
  checkIn,
  checkOut,
  guests,
  onUpdateInquiryParams,
  onSelectAlternativeChalet,
  onSendSummaryViaWhatsApp,
  sendingWhatsApp = false,
}: PropertyAutoResponderProps) {
  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const currentNights = useMemo(
    () => Math.max(1, calculateNightsBetween(checkIn, checkOut) || 2),
    [checkIn, checkOut]
  );

  const [isExpanded, setIsExpanded] = useState(true);
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [history, setHistory] = useState<AutoResponderTurn[]>([
    {
      role: 'assistant',
      text: `أهلاً بحضرتك! أنا المساعد الآلي الخاص بـ "${chalet.ownerName}". اسألني عن أي تفاصيل تخص "${chalet.title}" (السعر، المواعيد المتاحة، نظام النزلاء، رسوم النظافة أو التأمين)، وسأرد عليك فوراً من بيانات الوحدة الحقيقية.`,
    },
  ]);
  const [suggestedUnitIds, setSuggestedUnitIds] = useState<string[]>([]);

  const isSelectedRangeAvailable = useMemo(
    () =>
      !checkIn ||
      !checkOut ||
      isChaletAvailableForRange(chalet, checkIn, checkOut),
    [chalet, checkIn, checkOut]
  );

  const fallbackAlternatives = useMemo(() => {
    if (isSelectedRangeAvailable) return [];
    return findAvailableSameBrokerAlternatives(sameOwnerUnits, checkIn, currentNights);
  }, [isSelectedRangeAvailable, sameOwnerUnits, checkIn, currentNights]);

  const suggestedUnits = useMemo(() => {
    const mergedIds = new Set([
      ...suggestedUnitIds,
      ...fallbackAlternatives.map((u) => u.id),
    ]);
    return sameOwnerUnits.filter((u) => mergedIds.has(u.id)).slice(0, 3);
  }, [suggestedUnitIds, fallbackAlternatives, sameOwnerUnits]);

  const quote = useMemo(
    () => calculateInformationalQuote(chalet, currentNights, checkIn),
    [chalet, currentNights, checkIn]
  );

  const handleAsk = async (preset?: string) => {
    const text = (preset ?? question).trim();
    if (!text) return;
    if (!preset) setQuestion('');
    setErrorMsg('');

    const nextHistory: AutoResponderTurn[] = [...history, { role: 'user', text }];
    setHistory(nextHistory);
    setLoading(true);

    try {
      const res = await askPropertyAutoResponderWithGemini({
        chalet,
        sameOwnerUnits,
        history,
        userMessage: text,
        currentCheckIn: checkIn,
        currentCheckOut: checkOut,
        currentGuests: guests,
      });

      if (res.error || !res.data) {
        setErrorMsg(res.error ?? 'تعذر الحصول على رد فوري.');
        return;
      }

      const data = res.data;
      setHistory((prev) => [...prev, { role: 'assistant', text: data.reply }]);

      if (data.suggestedAlternativeUnitIds.length > 0) {
        setSuggestedUnitIds(data.suggestedAlternativeUnitIds);
      }

      if (data.extractedCheckIn || data.extractedNights || data.extractedGuests) {
        const nextCheckIn = data.extractedCheckIn || checkIn || todayIso;
        const nextNights = data.extractedNights || currentNights;
        const nextCheckOut = addDaysIso(nextCheckIn, nextNights);
        const nextGuests = Math.min(
          Math.max(1, chalet.maxGuests),
          data.extractedGuests || guests
        );
        onUpdateInquiryParams(nextCheckIn, nextCheckOut, nextGuests);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="المساعد الآلي للرد على استفسارات الوحدة"
      className="rounded-2xl border border-[#C5A880]/70 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E3A5F] text-[#C5A880]">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-[#1E3A5F] sm:text-base">
              اسأل عن الوحدة الآن (رد فوري)
            </h2>
            <p className="text-[11px] text-[#6B7280]">
              إجابات فورية معتمدة على بيانات الوحدة الحقيقية • وتجهيز ملخص واتساب للبروكر
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-[#1E3A5F] hover:bg-stone-100"
        >
          {isExpanded ? 'تصغير' : 'فتح المحادثة'}
        </button>
      </div>

      {isExpanded && (
        <div className="mt-4 space-y-4">
          {/* Collected Inquiry Parameters Strip (Check-in, Nights, Guests) */}
          <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="responder-checkin"
                className="mb-1 flex items-center gap-1 text-[11px] font-bold text-[#1E3A5F]"
              >
                <Calendar className="h-3.5 w-3.5 text-[#C5A880]" />
                <span>تاريخ الوصول</span>
              </label>
              <input
                id="responder-checkin"
                type="date"
                min={todayIso}
                value={checkIn}
                onChange={(e) => {
                  const nextIn = e.target.value;
                  if (nextIn) {
                    onUpdateInquiryParams(nextIn, addDaysIso(nextIn, currentNights), guests);
                  }
                }}
                className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-[#1F2937]"
              />
            </div>

            <div>
              <label
                htmlFor="responder-nights"
                className="mb-1 block text-[11px] font-bold text-[#1E3A5F]"
              >
                عدد الليالي
              </label>
              <select
                id="responder-nights"
                value={currentNights}
                onChange={(e) => {
                  const nights = Math.max(1, Number(e.target.value));
                  const baseIn = checkIn || todayIso;
                  onUpdateInquiryParams(baseIn, addDaysIso(baseIn, nights), guests);
                }}
                className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-[#1F2937]"
              >
                {[1, 2, 3, 4, 5, 6, 7, 10, 14, 30].map((n) => (
                  <option key={n} value={n}>
                    {n.toLocaleString('ar-EG')} {n === 1 ? 'ليلة' : 'ليالٍ'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="responder-guests"
                className="mb-1 flex items-center gap-1 text-[11px] font-bold text-[#1E3A5F]"
              >
                <Users className="h-3.5 w-3.5 text-[#C5A880]" />
                <span>عدد الأفراد</span>
              </label>
              <select
                id="responder-guests"
                value={guests}
                onChange={(e) =>
                  onUpdateInquiryParams(
                    checkIn || todayIso,
                    checkOut || addDaysIso(todayIso, currentNights),
                    Number(e.target.value)
                  )
                }
                className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-[#1F2937]"
              >
                {Array.from({ length: Math.max(1, chalet.maxGuests) }).map((_, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {(idx + 1).toLocaleString('ar-EG')} أفراد
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Chat Transcript */}
          <div className="max-h-64 space-y-2.5 overflow-y-auto rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-3.5">
            {history.map((turn, idx) => (
              <div
                key={idx}
                className={`flex ${turn.role === 'user' ? 'justify-start' : 'justify-end'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                    turn.role === 'user'
                      ? 'bg-[#1E3A5F] text-white'
                      : 'border border-stone-200/80 bg-white text-[#1F2937]'
                  }`}
                >
                  {turn.text}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-end">
                <span className="inline-flex items-center gap-1.5 rounded-2xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#6B7280]">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#C5A880]" />
                  <span>بيراجع بيانات الوحدة...</span>
                </span>
              </div>
            )}
          </div>

          {/* Alternative Units from the Same Broker if Booked / Suggested */}
          {suggestedUnits.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[#1E3A5F]">
                <Sparkles className="h-4 w-4 text-[#C5A880]" />
                <span>
                  {!isSelectedRangeAvailable
                    ? `التاريخ المحدد غير متاح — وحدات متاحة بديلة لدى ${chalet.ownerName}:`
                    : `خيارات بديلة متاحة لدى ${chalet.ownerName}:`}
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {suggestedUnits.map((alt) => (
                  <button
                    key={alt.id}
                    type="button"
                    onClick={() => onSelectAlternativeChalet?.(alt)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white p-2.5 text-right transition hover:border-[#1E3A5F]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-[#1E3A5F]">{alt.title}</div>
                      <div className="truncate text-[11px] text-[#6B7280]">
                        {alt.areaOrVillage || alt.city} • {formatEGP(alt.pricePerNight)} / ليلة
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg bg-[#FAF9F6] px-2 py-1 text-[10px] font-bold text-[#1E3A5F]">
                      عرض
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quick Inquiry Chips */}
          <div className="flex flex-wrap gap-1.5">
            {[
              'هل الوحدة فاضية في الويك إند الجاي؟',
              'إيه رسوم النظافة والتأمين المسترد؟',
              'مسموح بالشباب ولا عائلات فقط؟',
              'كام الإجمالي لـ ٣ ليالٍ؟',
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={loading}
                onClick={() => void handleAsk(chip)}
                className="rounded-full border border-stone-200 bg-[#FAF9F6] px-3 py-1 text-[11px] font-semibold text-[#1E3A5F] transition hover:border-[#C5A880] hover:bg-white"
              >
                {chip}
              </button>
            ))}
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900"
            >
              {errorMsg}
            </p>
          )}

          {/* Chat Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAsk();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="اكتب سؤالك بالعامية (مثال: ينفع لعيلة ٥ أفراد وتأمينها كام؟)"
              aria-label="اسأل عن الوحدة"
              className="h-11 flex-1 rounded-xl border border-stone-200 bg-[#FAF9F6] px-3.5 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              aria-label="إرسال السؤال"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1E3A5F] px-4 text-xs font-bold text-white transition hover:bg-[#172E4D] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>اسأل</span>
            </button>
          </form>

          {/* Optional Visitor Contact Strip for Lead Tracking */}
          <div className="grid grid-cols-1 gap-2 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="responder-visitor-name"
                className="mb-1 block text-[11px] font-bold text-[#1E3A5F]"
              >
                اسمك (لتثبيت الاستفسار لدى المعلن)
              </label>
              <input
                id="responder-visitor-name"
                type="text"
                maxLength={60}
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                placeholder="مثال: أ. كريم محمد"
                className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="responder-visitor-phone"
                className="mb-1 block text-[11px] font-bold text-[#1E3A5F]"
              >
                رقم الموبايل / واتساب (اختياري)
              </label>
              <input
                id="responder-visitor-phone"
                type="tel"
                dir="ltr"
                maxLength={20}
                value={visitorPhone}
                onChange={(e) => setVisitorPhone(e.target.value)}
                placeholder="01012345678"
                className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-right text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
              />
            </div>
          </div>

          {/* Summary Preview + Direct Broker WhatsApp CTA */}
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 sm:flex-row sm:items-center">
            <div className="space-y-0.5 text-xs">
              <div className="inline-flex items-center gap-1.5 font-extrabold text-emerald-950">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>ملخص طلبك الجاهز للإرسال:</span>
              </div>
              <p className="text-[11px] font-semibold text-emerald-900">
                وصول {checkIn ? formatArabicDate(checkIn) : 'حسب التوافر'} •{' '}
                {currentNights.toLocaleString('ar-EG')} ليالٍ •{' '}
                {guests.toLocaleString('ar-EG')} أفراد • الإجمالي التقديري:{' '}
                <strong>{formatEGP(quote.estimatedTotalWithFees)}</strong>
              </p>
            </div>

            <button
              type="button"
              disabled={sendingWhatsApp}
              onClick={() => {
                const resolvedCheckOut =
                  checkOut || addDaysIso(checkIn || todayIso, currentNights);
                const lastUserQuestion =
                  [...history].reverse().find((t) => t.role === 'user')?.text ?? '';
                const summaryText = `استفسار جاد على "${chalet.title}": وصول ${
                  checkIn ? formatArabicDate(checkIn) : 'مرن'
                } لمدة ${currentNights} ليالٍ لـ ${guests} أفراد — التقدير ${formatEGP(
                  quote.estimatedTotalWithFees
                )}${lastUserQuestion ? ` | ملاحظة: ${lastUserQuestion.slice(0, 140)}` : ''}`;

                onSendSummaryViaWhatsApp({
                  checkIn,
                  checkOut: resolvedCheckOut,
                  nights: currentNights,
                  guests,
                  estimatedTotal: quote.estimatedTotalWithFees,
                  visitorName: visitorName.trim() || undefined,
                  visitorPhone: visitorPhone.trim() || undefined,
                  summaryText,
                });
              }}
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              <MessageCircle className="h-4 w-4" />
              <span>إرسال الملخص للبروكر عبر واتساب</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
