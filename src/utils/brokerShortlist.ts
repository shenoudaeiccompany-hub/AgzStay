import type { Chalet } from '@/types/chalet';
import {
  formatCurrency,
  formatNum,
  localizeCity,
  localizeGovernorate,
  localizePriceUnit,
  localizePropertyType,
} from '@/utils/i18nHelpers';
import type { AppLanguage } from '@/utils/useLanguage';

export interface BrokerShortlistPayload {
  ids: string[];
  title: string;
  brokerName: string;
}

const MAX_SHORTLIST_IDS = 12;

export function sanitizeShortlistIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const clean = raw.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_SHORTLIST_IDS) break;
  }
  return out;
}

export function buildBrokerShortlistUrl(
  params: {
    ids: string[];
    title?: string;
    brokerName?: string;
  },
  origin = typeof window !== 'undefined' ? window.location.origin : 'https://agzstay.com'
): string {
  const cleanIds = sanitizeShortlistIds(params.ids);
  const url = new URL('/shortlist', origin);
  if (cleanIds.length > 0) {
    url.searchParams.set('ids', cleanIds.join(','));
  }
  const cleanTitle = (params.title ?? '').trim().slice(0, 80);
  const cleanBroker = (params.brokerName ?? '').trim().slice(0, 60);
  if (cleanTitle) url.searchParams.set('title', cleanTitle);
  if (cleanBroker) url.searchParams.set('by', cleanBroker);
  return url.toString();
}

export function parseBrokerShortlistFromLocation(
  pathname: string,
  search: string
): BrokerShortlistPayload | null {
  try {
    const params = new URLSearchParams(search);
    const idsParam = params.get('ids') || params.get('shortlist') || '';
    const isShortlistPath = pathname === '/shortlist' || pathname.startsWith('/shortlist/');
    if (!isShortlistPath && !params.has('shortlist')) {
      return null;
    }
    const ids = sanitizeShortlistIds(idsParam.split(','));
    return {
      ids,
      title: (params.get('title') ?? '').trim(),
      brokerName: (params.get('by') ?? '').trim(),
    };
  } catch {
    return null;
  }
}

export function buildShortlistWhatsAppMessage({
  chalets,
  shareUrl,
  title,
  brokerName,
  lang = 'ar',
}: {
  chalets: Chalet[];
  shareUrl: string;
  title?: string;
  brokerName?: string;
  lang?: AppLanguage;
}): string {
  const isEn = lang === 'en';
  const lines: string[] = [];
  if (isEn) {
    lines.push(
      title?.trim()
        ? `Curated Recommendations: ${title.trim()}`
        : `Curated Property Shortlist on AgzStay (${formatNum(chalets.length, 'en')} units)`
    );
    if (brokerName?.trim()) {
      lines.push(`Prepared by: ${brokerName.trim()}`);
    }
    lines.push('');
    chalets.forEach((unit, idx) => {
      const loc = [
        localizeGovernorate(unit.governorate, 'en'),
        localizeCity(unit.city, 'en'),
        unit.areaOrVillage,
      ]
        .filter(Boolean)
        .join(' - ');
      lines.push(
        `${idx + 1}. ${unit.title} (${localizePropertyType(unit.propertyType, 'en')})`
      );
      lines.push(
        `   ${loc} | ${formatCurrency(unit.pricePerNight, 'en')} / ${localizePriceUnit(unit, 'en')} | ${unit.bedrooms} BR`
      );
    });
    lines.push('');
    lines.push(`View full photos, dates & direct contact in one link:\n${shareUrl}`);
  } else {
    lines.push(
      title?.trim()
        ? `ترشيحات خاصة لك: ${title.trim()}`
        : `ترشيحات وحدات مختارة على AgzStay (${formatNum(chalets.length, 'ar')} وحدات)`
    );
    if (brokerName?.trim()) {
      lines.push(`مقدمة من: ${brokerName.trim()}`);
    }
    lines.push('');
    chalets.forEach((unit, idx) => {
      const loc = [unit.governorate, unit.city, unit.areaOrVillage]
        .filter(Boolean)
        .join(' - ');
      lines.push(`${formatNum(idx + 1, 'ar')}. ${unit.title} (${unit.propertyType})`);
      lines.push(
        `   ${loc} | ${formatCurrency(unit.pricePerNight, 'ar')} / ${localizePriceUnit(unit, 'ar')} | ${formatNum(unit.bedrooms, 'ar')} غرف`
      );
    });
    lines.push('');
    lines.push(`شاهد الصور والتفاصيل والتوافر في رابط واحد منسّق:\n${shareUrl}`);
  }
  return lines.join('\n');
}
