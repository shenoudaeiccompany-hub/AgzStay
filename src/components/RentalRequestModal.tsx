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
      setErrorMsg('يرجى إدخال اسمك الكامل (حرفين على الأقل).');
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
      setErrorMsg(res.error ?? 'تعذر إرسال الطلب المفتوح الآن.');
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
                اطلب وحدتك ونحن نرشحها لك
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                حدد المنطقة والميزانية وسنبث طلبك للمُلاك والبروكرز الموثقين ليرسلوا لك أفضل الوحدات المتاحة فوراً.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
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
              تم بث طلبك المفتوح بنجاح!
            </h3>
            <p className="text-xs leading-relaxed text-[#4B5563]">
              أصبح طلبك في <strong>{createdRequest.governorate}</strong>
              {createdRequest.areaOrVillage ? ` (${createdRequest.areaOrVillage})` : ''} مرئياً الآن للمُلاك والبروكرز المعتمدين في لوحتهم، وسيتواصل معك المعلنون الأنسب لميزانيتك مباشرة.
            </p>
            <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 text-right text-xs text-[#1F2937]">
              <p>
                • الميزانية المستهدفة:{' '}
                <strong>
                  {createdRequest.maxBudget > 0
                    ? `${createdRequest.maxBudget.toLocaleString('ar-EG')} ج.م / ليلة`
                    : 'مرنة حسب المواصفات'}
                </strong>
              </p>
              <p className="mt-1">
                • المواصفات: {createdRequest.bedrooms} غرف • {createdRequest.guests} أفراد
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1E3A5F] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#172E4D]"
            >
              متابعة تصفح الوحدات
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1E3A5F]">الاسم الكامل</label>
                <input
                  type="text"
                  required
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                  placeholder="مثال: كريم منصور"
                  className="h-11 w-full rounded-xl border border-stone-200/80 bg-white px-3 text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#1E3A5F]">
                  رقم الموبايل / واتساب
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={requesterPhone}
                    onChange={(e) => setRequesterPhone(e.target.value)}
                    placeholder="01012345678"
                    className="h-11 w-full rounded-xl border border-stone-200/80 bg-white pl-3 pr-9 text-left text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1E3A5F]">
                  المحافظة / الوجهة المطلوبة
                </label>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C5A880]" />
                  <select
                    value={governorate}
                    onChange={(e) => setGovernorate(e.target.value)}
                    className="h-11 w-full appearance-none rounded-xl border border-stone-200/80 bg-white pl-3 pr-9 text-sm font-semibold text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none"
                  >
                    {ALL_GOVERNORATE_NAMES.map((gov) => (
                      <option key={gov} value={gov}>
                        {gov}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#1E3A5F]">
                  القرية أو المنطقة المفضلة (اختياري)
                </label>
                <input
                  type="text"
                  value={areaOrVillage}
                  onChange={(e) => setAreaOrVillage(e.target.value)}
                  placeholder="مثال: مراسي، بورتو السخنة، الجونة..."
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
                  <span>عدد الغرف</span>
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
                  <span>عدد الأفراد</span>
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
                  <span>ميزانية الليلة (ج.م)</span>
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
                تفاصيل إضافية (اختياري)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: عائلة، مطلوب صف أول على البحر أو حمام سباحة خاص..."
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
                يصل طلبك فقط للمُلاك والبروكرز المسجلين ولا يُنشر للعموم.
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
              <span>{submitting ? 'جاري بث الطلب للمعلنين...' : 'بث الطلب الآن واستقبال الترشيحات'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
