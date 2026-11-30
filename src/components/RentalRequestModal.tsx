import { useState, type FormEvent } from 'react';
import {
  BedDouble,
  CheckCircle2,
  MapPin,
  Megaphone,
  Phone,
  RefreshCw,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ArabicDateRangeField } from '@/components/ArabicCalendarPicker';
import { ALL_GOVERNORATE_NAMES } from '@/data/egyptLocations';
import { submitRentalRequestRpc } from '@/services/agzstayRepository';
import type { RentalRequestRecord } from '@/types/chalet';
import { formatCurrency, formatNum, localizeGovernorate } from '@/utils/i18nHelpers';
import { useLanguage } from '@/utils/useLanguage';

interface RentalRequestModalProps {
  initialGovernorate?: string;
  onClose: () => void;
  onCreated?: (request: RentalRequestRecord) => void;
}

export function RentalRequestModal({
  initialGovernorate,
  onClose,
  onCreated,
}: RentalRequestModalProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [requesterName, setRequesterName] = useState('');
  const [requesterPhone, setRequesterPhone] = useState('');
  const [governorate, setGovernorate] = useState(
    initialGovernorate && initialGovernorate !== 'الكل' ? initialGovernorate : 'مطروح'
  );
  const [areaOrVillage, setAreaOrVillage] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [bedrooms, setBedrooms] = useState(2);
  const [guests, setGuests] = useState(4);
  const [maxBudget, setMaxBudget] = useState('4500');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdRequest, setCreatedRequest] = useState<RentalRequestRecord | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (requesterName.trim().length < 2) {
      setErrorMsg(
        isEn
          ? 'Please enter your full name (at least 2 characters).'
          : 'يرجى إدخال اسمك الكامل (حرفين على الأقل).'
      );
      return;
    }

    setSubmitting(true);
    const res = await submitRentalRequestRpc({
      requesterName,
      requesterPhone,
      governorate,
      areaOrVillage,
      checkIn: checkIn || undefined,
      checkOut: checkOut || undefined,
      bedrooms,
      guests,
      maxBudget: Number(maxBudget) || 0,
      notes,
    });
    setSubmitting(false);

    if (res.error || !res.data) {
      setErrorMsg(
        res.error ??
          (isEn ? 'Could not submit open request right now.' : 'تعذر إرسال الطلب المفتوح الآن.')
      );
      return;
    }

    setCreatedRequest(res.data);
    onCreated?.(res.data);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rental-request-modal-title"
      data-testid="rental-request-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-stone-200/80 bg-[#FAF9F6] p-5 shadow-xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone-200/70 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1E3A5F] text-white">
              <Megaphone className="h-5 w-5 text-[#C5A880]" />
            </div>
            <div>
              <h2
                id="rental-request-modal-title"
                className="text-base font-extrabold text-[#1E3A5F] sm:text-lg"
              >
                {isEn
                  ? 'Request Your Stay & Receive Offers'
                  : 'اطلب وحدتك ونحن نرشحها لك'}
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                {isEn
                  ? 'Set your destination and budget and we will broadcast your request to verified owners and brokers to send matching available units right away.'
                  : 'حدد المنطقة والميزانية وسنبث طلبك للمُلاك والبروكرز الموثقين ليرسلوا لك أفضل الوحدات المتاحة فوراً.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close modal' : 'إغلاق النافذة'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-200/80 bg-white text-[#6B7280] transition hover:text-[#1E3A5F]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdRequest ? (
          <div className="mt-5 space-y-4 rounded-2xl border border-emerald-200 bg-white p-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h3 className="text-base font-extrabold text-[#1E3A5F]">
              {isEn ? 'Your Open Request Has Been Broadcast!' : 'تم بث طلبك المفتوح بنجاح!'}
            </h3>
            <p className="text-xs leading-relaxed text-[#4B5563]">
              {isEn ? (
                <>
                  Your request in <strong>{localizeGovernorate(createdRequest.governorate, lang)}</strong>
                  {createdRequest.areaOrVillage ? ` (${createdRequest.areaOrVillage})` : ''} is now
                  visible to verified owners and brokers in their portal, and matching hosts will
                  contact you directly. You can track all received offers under{' '}
                  <strong>“My Bookings → My Open Requests”</strong>.
                </>
              ) : (
                <>
                  أصبح طلبك في <strong>{createdRequest.governorate}</strong>
                  {createdRequest.areaOrVillage ? ` (${createdRequest.areaOrVillage})` : ''} مرئياً الآن للمُلاك والبروكرز المعتمدين في لوحتهم، وسيتواصل معك المعلنون الأنسب لميزانيتك مباشرة. يمكنك متابعة جميع الترشيحات الواردة من صفحة <strong>«حجوزاتي ← طلباتي المفتوحة»</strong>.
                </>
              )}
            </p>
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 text-start text-xs text-[#1F2937]">
              <p>
                • {isEn ? 'Target Budget:' : 'الميزانية المستهدفة:'}{' '}
                <strong>
                  {createdRequest.maxBudget > 0
                    ? isEn
                      ? `${formatCurrency(createdRequest.maxBudget, lang)} / night`
                      : `${formatCurrency(createdRequest.maxBudget, lang)} / ليلة`
                    : isEn
                    ? 'Flexible based on specs'
                    : 'مرنة حسب المواصفات'}
                </strong>
              </p>
              <p className="mt-1">
                • {isEn ? 'Specs:' : 'المواصفات:'}{' '}
                {isEn
                  ? `${formatNum(createdRequest.bedrooms, lang)} bedrooms • ${formatNum(createdRequest.guests, lang)} guests`
                  : `${formatNum(createdRequest.bedrooms, lang)} غرف • ${formatNum(createdRequest.guests, lang)} أفراد`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1E3A5F] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#172E4D]"
            >
              {isEn ? 'Continue Browsing Units' : 'متابعة تصفح الوحدات'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1E3A5F]">
                  {isEn ? 'Full Name' : 'الاسم الكامل'}
                </label>
                <input
                  type="text"
                  required
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                  placeholder={isEn ? 'e.g. Karim Mansour' : 'مثال: كريم منصور'}
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-white px-3 text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#1E3A5F]">
                  {isEn ? 'Mobile / WhatsApp Number' : 'رقم الموبايل / واتساب'}
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={requesterPhone}
                    onChange={(e) => setRequesterPhone(e.target.value)}
                    placeholder="01012345678"
                    className="h-11 w-full rounded-xl border border-stone-200/80 bg-white pe-9 ps-3 text-left text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1E3A5F]">
                  {isEn ? 'Target Governorate / Destination' : 'المحافظة / الوجهة المطلوبة'}
                </label>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                  <select
                    value={governorate}
                    onChange={(e) => setGovernorate(e.target.value)}
                    className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-white pe-9 ps-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                  >
                    {ALL_GOVERNORATE_NAMES.map((gov) => (
                      <option key={gov} value={gov}>
                        {localizeGovernorate(gov, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#1E3A5F]">
                  {isEn
                    ? 'Preferred Village or Area (Optional)'
                    : 'القرية أو المنطقة المفضلة (اختياري)'}
                </label>
                <input
                  type="text"
                  value={areaOrVillage}
                  onChange={(e) => setAreaOrVillage(e.target.value)}
                  placeholder={
                    isEn ? 'e.g. Marassi, Porto Sokhna, El Gouna...' : 'مثال: مراسي، بورتو السخنة، الجونة...'
                  }
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-white px-3 text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                />
              </div>
            </div>

            <ArabicDateRangeField
              checkInDate={checkIn}
              checkOutDate={checkOut}
              onChange={(ci, co) => {
                setCheckIn(ci);
                setCheckOut(co);
              }}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-bold text-[#1E3A5F]">
                  <BedDouble className="h-3.5 w-3.5 text-[#C5A880]" />
                  <span>{isEn ? 'Bedrooms' : 'عدد الغرف'}</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={bedrooms}
                  onChange={(e) => setBedrooms(Math.max(1, Number(e.target.value) || 1))}
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-white px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-bold text-[#1E3A5F]">
                  <Users className="h-3.5 w-3.5 text-[#C5A880]" />
                  <span>{isEn ? 'Guests' : 'عدد الأفراد'}</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={guests}
                  onChange={(e) => setGuests(Math.max(1, Number(e.target.value) || 1))}
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-white px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-bold text-[#1E3A5F]">
                  <Wallet className="h-3.5 w-3.5 text-[#C5A880]" />
                  <span>{isEn ? 'Nightly Budget (EGP)' : 'ميزانية الليلة (ج.م)'}</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={250}
                  value={maxBudget}
                  onChange={(e) => setMaxBudget(e.target.value)}
                  placeholder="4500"
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-white px-3 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#1E3A5F]">
                {isEn ? 'Additional Notes (Optional)' : 'تفاصيل إضافية (اختياري)'}
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isEn
                    ? 'e.g. Family trip, beachfront 1st row or private pool preferred...'
                    : 'مثال: عائلة، مطلوب صف أول على البحر أو حمام سباحة خاص...'
                }
                className="w-full rounded-xl border border-stone-200/80 bg-white p-3 text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
              />
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
              >
                {errorMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-[11px] text-emerald-900">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                {isEn
                  ? 'Your request is only shared with registered owners & brokers and is never published publicly.'
                  : 'يصل طلبك فقط للمُلاك والبروكرز المسجلين ولا يُنشر للعموم.'}
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#172E4D] disabled:opacity-60"
            >
              {submitting ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Megaphone className="h-4 w-4 text-[#C5A880]" />
              )}
              <span>
                {submitting
                  ? isEn
                    ? 'Broadcasting request to hosts...'
                    : 'جاري بث الطلب للمعلنين...'
                  : isEn
                  ? 'Broadcast Request & Receive Offers'
                  : 'بث الطلب الآن واستقبال الترشيحات'}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
