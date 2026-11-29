import type { Chalet } from '@/types/chalet';
import { getShortPriceUnitLabel } from '@/data/chalets';
import { formatArabicDate } from '@/utils/bookingPricing';
import { getChaletShareUrl } from '@/utils/shareChalet';

export const PROTECTED_HOLD_HOURS = 24;
export const PROTECTED_HOLD_WINDOW_MS = PROTECTED_HOLD_HOURS * 60 * 60 * 1000;

export interface SplitCostBreakdown {
  groupSize: number;
  totalWithFees: number;
  nightlyTotalSubtotal: number;
  perPersonTotal: number;
  perPersonPerNight: number;
}

export function calculateSplitCostPerPerson(params: {
  totalWithFees: number;
  subtotal: number;
  nights: number;
  groupSize: number;
}): SplitCostBreakdown {
  const safeGroup = Math.max(1, Math.min(40, Math.round(params.groupSize || 1)));
  const safeNights = Math.max(1, Math.round(params.nights || 1));
  const safeTotal = Math.max(0, Math.round(params.totalWithFees || 0));
  const safeSubtotal = Math.max(0, Math.round(params.subtotal || 0));

  return {
    groupSize: safeGroup,
    totalWithFees: safeTotal,
    nightlyTotalSubtotal: safeSubtotal,
    perPersonTotal: Math.ceil(safeTotal / safeGroup),
    perPersonPerNight: Math.ceil(safeTotal / (safeNights * safeGroup)),
  };
}

export function buildWhatsAppGroupPollMessage(params: {
  primaryChalet: Chalet;
  candidateChalets?: Chalet[];
  checkIn: string;
  checkOut: string;
  nights: number;
  groupSize: number;
  splitCost: SplitCostBreakdown;
}): string {
  const { primaryChalet, candidateChalets = [], checkIn, checkOut, nights, groupSize, splitCost } = params;
  const options: Chalet[] = [
    primaryChalet,
    ...candidateChalets.filter((c) => c.id !== primaryChalet.id),
  ].slice(0, 3);

  const lines: string[] = [
    `🏖️ *تصويت جروب الحجز على AgzStay*`,
    `📅 المواعيد المقترحة: من ${formatArabicDate(checkIn)} إلى ${formatArabicDate(checkOut)} (${nights.toLocaleString('ar-EG')} ليالٍ)`,
    `👥 عدد الأفراد: ${groupSize.toLocaleString('ar-EG')} أفراد`,
    '',
  ];

  options.forEach((unit, idx) => {
    const loc = [unit.areaOrVillage, unit.city, unit.governorate].filter(Boolean).slice(0, 2).join(' - ');
    const shareUrl = getChaletShareUrl(unit.id);
    const estPersonNight =
      idx === 0
        ? splitCost.perPersonPerNight
        : Math.ceil((unit.pricePerNight + (unit.cleaningFee ?? 0) / Math.max(1, nights)) / groupSize);

    lines.push(
      `${(idx + 1).toLocaleString('ar-EG')}️⃣ *${unit.title}*`,
      `📍 ${loc}`,
      `💵 ${Math.round(unit.pricePerNight).toLocaleString('ar-EG')} ج.م/${getShortPriceUnitLabel(unit)} (تقريباً *${estPersonNight.toLocaleString('ar-EG')} ج.م* للفرد/ليلة)`,
      `🔗 ${shareUrl}`,
      ''
    );
  });

  if (options.length === 1) {
    lines.push(
      `💰 نصيب الفرد لكامل الإقامة (شامل الرسوم): *${splitCost.perPersonTotal.toLocaleString('ar-EG')} ج.م*`,
      ''
    );
  }

  lines.push('👇 *رد برقم الخيار الأنسب لك عشان نثبّت الحجز المبدئي!*');
  return lines.join('\n');
}

export function get24hHoldProtectionSteps(): string[] {
  return [
    'تثبيت التواريخ المختارة لك لمدة ٢٤ ساعة كأولوية حجز مبدئي بدون تحويل أي أموال مقدماً.',
    'لا تقم بتحويل أي عربون أو مبلغ مالي قبل التواصل مع المالك الموثّق عبر واتساب ومراجعة تفاصيل الوحدة.',
    'يمكنك متابعة حالة الحجز والوقت المتبقي للتأكيد في أي لحظة من صفحة «حجوزاتي».',
  ];
}
