import type { Chalet } from '@/types/chalet';
import { getShortPriceUnitLabel } from '@/data/chalets';
import type { SeoLandingConfig } from '@/utils/seoLandingRoutes';

const DEFAULT_TITLE =
  'AgzStay - إجازة ستاي | شاليهات، شقق مفروشة، وشقق فاضية للإيجار في مصر';
const DEFAULT_DESCRIPTION =
  'منصة AgzStay - إجازة ستاي للإيجار اليومي والأسبوعي والشهري للشاليهات والشقق المفروشة والفاضية والفيلات في ٢٧ محافظة مصرية مباشرة مع الملاك والمكاتب العقارية.';

function setMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let tag = document.querySelector(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function setCanonicalUrl(url: string): void {
  if (typeof document === 'undefined') return;
  let link = document.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function getOriginSafe(): string {
  try {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
  } catch {
    // ignore
  }
  return 'https://agzstay.com';
}

export function applyDynamicChaletMeta(chalet: Chalet): void {
  if (typeof document === 'undefined') return;
  const origin = getOriginSafe();
  const location = [chalet.governorate, chalet.city, chalet.areaOrVillage]
    .filter(Boolean)
    .join(' - ');
  const priceLabel = `${Math.round(chalet.pricePerNight).toLocaleString('ar-EG')} ج.م/${getShortPriceUnitLabel(chalet)}`;
  const title = `${chalet.title} | ${priceLabel} — AgzStay`;
  const description = `${priceLabel} • ${location} — ${(chalet.description || chalet.title).slice(0, 145)}`;
  const url = `${origin}/chalet/${encodeURIComponent(chalet.id)}`;
  const image = chalet.images[0] || `${origin}/icon-512.png`;

  document.title = title;
  setCanonicalUrl(url);
  setMetaTag('name', 'description', description);
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', url);
  setMetaTag('property', 'og:image', image);
  setMetaTag('property', 'og:image:secure_url', image);
  setMetaTag('property', 'og:image:alt', title);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', image);
}

export function applyDynamicBrokerMeta(params: {
  displayName: string;
  slug: string;
  bio?: string;
  unitsCount: number;
  minPrice?: number;
  locations?: string[];
  previewImage?: string;
}): void {
  if (typeof document === 'undefined') return;
  const origin = getOriginSafe();
  const priceText =
    typeof params.minPrice === 'number' && params.minPrice > 0
      ? ` • تبدأ من ${Math.round(params.minPrice).toLocaleString('ar-EG')} ج.م`
      : '';
  const locText =
    params.locations && params.locations.length > 0
      ? ` • ${params.locations.slice(0, 3).join('، ')}`
      : '';
  const title = `كتالوج ${params.displayName} (${params.unitsCount.toLocaleString('ar-EG')} وحدة${priceText}) | AgzStay`;
  const description =
    params.bio?.trim() ||
    `تصفح كتالوج ${params.displayName} الخاص على AgzStay${locText}${priceText} بدون إعلانات منافسين مع تقويم التوافر وحاسبة التكلفة الشفافة.`;
  const url = `${origin}/b/${encodeURIComponent(params.slug)}`;
  const image = params.previewImage || `${origin}/icon-512.png`;

  document.title = title;
  setCanonicalUrl(url);
  setMetaTag('name', 'description', description);
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', url);
  setMetaTag('property', 'og:image', image);
  setMetaTag('property', 'og:image:secure_url', image);
  setMetaTag('property', 'og:image:alt', title);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', image);
}

export function applySeoLandingMeta(route: SeoLandingConfig, lang: 'ar' | 'en' = 'ar'): void {
  if (typeof document === 'undefined') return;
  const origin = getOriginSafe();
  const isEn = lang === 'en';
  const title = isEn ? route.metaTitleEn : route.metaTitleAr;
  const description = isEn ? route.metaDescriptionEn : route.metaDescriptionAr;
  const url = `${origin}${route.path}`;

  document.title = title;
  setCanonicalUrl(url);
  setMetaTag('name', 'description', description);
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', url);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
}

export function applyStaticPageMeta(
  title: string,
  description: string,
  path: string
): void {
  if (typeof document === 'undefined') return;
  const origin = getOriginSafe();
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${origin}${cleanPath}`;

  document.title = title;
  setCanonicalUrl(url);
  setMetaTag('name', 'description', description);
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', url);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
}

export function resetDefaultMeta(): void {
  if (typeof document === 'undefined') return;
  const origin = getOriginSafe();
  document.title = DEFAULT_TITLE;
  setCanonicalUrl(`${origin}/`);
  setMetaTag('name', 'description', DEFAULT_DESCRIPTION);
  setMetaTag('property', 'og:title', DEFAULT_TITLE);
  setMetaTag('property', 'og:description', DEFAULT_DESCRIPTION);
  setMetaTag('property', 'og:url', `${origin}/`);
  setMetaTag('property', 'og:image', `${origin}/icon-512.png`);
  setMetaTag('name', 'twitter:title', DEFAULT_TITLE);
  setMetaTag('name', 'twitter:description', DEFAULT_DESCRIPTION);
  setMetaTag('name', 'twitter:image', `${origin}/icon-512.png`);
}
