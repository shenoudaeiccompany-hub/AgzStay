import {
  BadgeCheck,
  Check,
  GitCompareArrows,
  MapPin,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Chalet } from '@/types/chalet';
import {
  extractChaletFeesFromRules,
  matchesProximity,
  resolveChaletGuestPolicy,
} from '@/utils/chaletFilters';
import {
  formatCurrency,
  formatNum,
  localizeCity,
  localizeGovernorate,
  localizeGuestPolicy,
  localizePriceUnit,
  localizeProximity,
} from '@/utils/i18nHelpers';
import { useLanguage, type AppLanguage } from '@/utils/useLanguage';

interface CompareFloatingBarProps {
  chalets: Chalet[];
  onRemove: (id: string) => void;
  onClear: () => void;
  onOpenModal: () => void;
}

export function CompareFloatingBar({
  chalets,
  onRemove,
  onClear,
  onOpenModal,
}: CompareFloatingBarProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  if (chalets.length === 0) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-3 z-40 mx-auto max-w-4xl px-3 sm:px-6"
      role="region"
      aria-label={isEn ? 'Smart unit comparison bar' : 'شريط المقارنة الذكية للوحدات'}
    >
      <div className="flex flex-col gap-3 rounded-2xl border border-[#C5A880] bg-[#1E3A5F] p-3.5 text-white shadow-xl sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-2.5 py-1 text-xs font-bold text-[#C5A880]">
            <GitCompareArrows className="h-4 w-4" />
            <span>
              {isEn
                ? `Compare (${formatNum(chalets.length, lang)} / 3)`
                : `المقارنة (${formatNum(chalets.length, lang)} / ٣)`}
            </span>
          </span>

          {chalets.map((unit) => (
            <span
              key={unit.id}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              <span className="max-w-[120px] truncate">{unit.title}</span>
              <button
                type="button"
                onClick={() => onRemove(unit.id)}
                aria-label={
                  isEn ? `Remove ${unit.title} from comparison` : `إزالة ${unit.title} من المقارنة`
                }
                className="rounded-full p-0.5 text-slate-300 hover:bg-white/20 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{isEn ? 'Clear' : 'مسح'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenModal}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#C5A880] px-4 py-1.5 text-xs font-extrabold text-[#1F2937] shadow-xs transition hover:bg-[#b5976d]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {isEn
                ? `Compare Now (${formatNum(chalets.length, lang)})`
                : `قارن الآن (${formatNum(chalets.length, lang)})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface CompareChaletsModalProps {
  chalets: Chalet[];
  onClose: () => void;
  onRemove: (id: string) => void;
  onSelectChalet: (chalet: Chalet) => void;
}

function getProximityLabel(chalet: Chalet, lang: AppLanguage): string {
  if (matchesProximity(chalet, 'beachfront')) return localizeProximity('beachfront', lang);
  if (matchesProximity(chalet, 'sea-view')) return localizeProximity('sea-view', lang);
  if (matchesProximity(chalet, 'compound-pool')) return localizeProximity('compound-pool', lang);
  return chalet.areaOrVillage || localizeCity(chalet.city, lang);
}

export function CompareChaletsModal({
  chalets,
  onClose,
  onRemove,
  onSelectChalet,
}: CompareChaletsModalProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  if (chalets.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/60 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Smart unit comparison table' : 'جدول المقارنة الذكية للوحدات'}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200/80 bg-[#FAF9F6] px-5 py-4 sm:px-7">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E3A5F] text-[#C5A880]">
              <GitCompareArrows className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#1E3A5F] sm:text-lg">
                {isEn
                  ? `Smart Unit Comparison (${formatNum(chalets.length, lang)})`
                  : `المقارنة الذكية للوحدات (${formatNum(chalets.length, lang)})`}
              </h2>
              <p className="text-[11px] text-[#6B7280]">
                {isEn
                  ? 'Side-by-side comparison of rates, view, guest policy, amenities, and extra fees'
                  : 'مقارنة شاملة للأسعار، الإطلالة، نوع النزلاء، التجهيزات والرسوم الإضافية'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close comparison table' : 'إغلاق جدول المقارنة'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-[#6B7280] hover:bg-stone-100 hover:text-[#1E3A5F]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-auto p-4 sm:p-6">
          <table className="w-full min-w-[600px] border-collapse text-start text-xs">
            <thead>
              <tr className="border-b border-stone-200">
                <th className="w-36 bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Features' : 'المواصفات'}
                </th>
                {chalets.map((unit) => (
                  <th key={unit.id} className="min-w-[180px] p-3 align-top">
                    <div className="space-y-2">
                      {unit.images[0] && (
                        <img
                          src={unit.images[0]}
                          alt={unit.title}
                          loading="lazy"
                          className="h-28 w-full rounded-xl object-cover"
                        />
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <span className="line-clamp-2 text-sm font-bold text-[#1E3A5F]">
                          {unit.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemove(unit.id)}
                          aria-label={isEn ? `Remove ${unit.title}` : `حذف ${unit.title}`}
                          className="shrink-0 rounded-lg p-1 text-[#6B7280] hover:bg-red-50 hover:text-red-600"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="flex items-center gap-1 text-[11px] font-medium text-[#6B7280]">
                        <MapPin className="h-3 w-3 shrink-0 text-[#C5A880]" />
                        <span className="truncate">
                          {localizeGovernorate(unit.governorate, lang)} •{' '}
                          {unit.areaOrVillage || localizeCity(unit.city, lang)}
                        </span>
                      </p>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Base Rate' : 'السعر الأساسي'}
                </td>
                {chalets.map((unit) => (
                  <td key={unit.id} className="p-3">
                    <strong className="text-sm text-[#1E3A5F]">
                      {formatCurrency(unit.pricePerNight, lang)}
                    </strong>{' '}
                    <span className="text-[#6B7280]">/ {localizePriceUnit(unit, lang, true)}</span>
                    {(unit.weekendPrice ?? 0) > 0 && (
                      <div className="mt-1 text-[11px] font-semibold text-[#9A7B4F]">
                        {isEn ? 'Weekend:' : 'الويك إند:'} {formatCurrency(unit.weekendPrice!, lang)}
                      </div>
                    )}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'View & Location' : 'الإطلالة والموقع'}
                </td>
                {chalets.map((unit) => (
                  <td key={unit.id} className="p-3 font-semibold text-[#1F2937]">
                    {getProximityLabel(unit, lang)}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Guest Policy' : 'نوع النزلاء'}
                </td>
                {chalets.map((unit) => (
                  <td key={unit.id} className="p-3 font-semibold text-[#1F2937]">
                    {localizeGuestPolicy(resolveChaletGuestPolicy(unit), lang)}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Air Conditioning' : 'التكييف'}
                </td>
                {chalets.map((unit) => {
                  const hasAc = unit.amenities.includes('ac');
                  return (
                    <td key={unit.id} className="p-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          hasAc
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-stone-100 text-[#6B7280]'
                        }`}
                      >
                        {hasAc ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                        {hasAc ? (isEn ? 'A/C Available' : 'تكييف متوفر') : isEn ? 'Not listed' : 'غير مذكور'}
                      </span>
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Wi-Fi' : 'الواي فاي'}
                </td>
                {chalets.map((unit) => {
                  const hasWifi = unit.amenities.includes('wifi');
                  return (
                    <td key={unit.id} className="p-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          hasWifi
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-stone-100 text-[#6B7280]'
                        }`}
                      >
                        {hasWifi ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                        {hasWifi ? (isEn ? 'Wi-Fi Available' : 'واي فاي متاح') : isEn ? 'Not listed' : 'غير مذكور'}
                      </span>
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Cleaning Fee' : 'رسوم النظافة'}
                </td>
                {chalets.map((unit) => {
                  const fees = extractChaletFeesFromRules(unit.rules ?? []);
                  const clean = unit.cleaningFee ?? fees.cleaningFee;
                  return (
                    <td key={unit.id} className="p-3 font-semibold text-[#1F2937]">
                      {clean > 0
                        ? formatCurrency(clean, lang)
                        : isEn
                        ? 'Included / Not specified'
                        : 'غير محددة / مشمولة'}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Security Deposit' : 'التأمين المسترد'}
                </td>
                {chalets.map((unit) => {
                  const fees = extractChaletFeesFromRules(unit.rules ?? []);
                  const deposit = unit.securityDeposit ?? fees.securityDeposit;
                  return (
                    <td key={unit.id} className="p-3 font-semibold text-emerald-700">
                      {deposit > 0
                        ? isEn
                          ? `${formatCurrency(deposit, lang)} (Refundable)`
                          : `${formatCurrency(deposit, lang)} (مسترد)`
                        : isEn
                        ? 'Not specified'
                        : 'غير محدد'}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Rooms & Capacity' : 'الغرف والسعة'}
                </td>
                {chalets.map((unit) => (
                  <td key={unit.id} className="p-3 text-[#4B5563]">
                    {isEn
                      ? `${unit.bedrooms} Beds • ${unit.bathrooms} Baths • Up to ${unit.maxGuests} guests`
                      : `${unit.bedrooms} غرف • ${unit.bathrooms} حمام • حتى ${unit.maxGuests} أفراد`}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Advertiser & Verification' : 'المعلن والتوثيق'}
                </td>
                {chalets.map((unit) => (
                  <td key={unit.id} className="p-3">
                    <div className="font-bold text-[#1E3A5F]">{unit.ownerName}</div>
                    {unit.ownerVerified && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                        <BadgeCheck className="h-3.5 w-3.5" />
                        {isEn ? 'Verified Advertiser' : 'معلن موثّق'}
                      </span>
                    )}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="bg-[#FAF9F6] p-3 font-bold text-[#1E3A5F]">
                  {isEn ? 'Action' : 'الإجراء'}
                </td>
                {chalets.map((unit) => (
                  <td key={unit.id} className="p-3">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectChalet(unit);
                      }}
                      className="min-h-[40px] w-full rounded-xl bg-[#1E3A5F] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#172E4D]"
                    >
                      {isEn ? 'View Unit Details' : 'عرض تفاصيل الوحدة'}
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
