import type { AdvertiserProfileTarget, Chalet } from '@/types/chalet';
import { formatEGP, getShortPriceUnitLabel, isMonthlyOnlyProperty } from '@/data/chalets';
import { getAmenityLabel } from '@/data/chalets';
import { getChaletShareUrl } from '@/utils/shareChalet';
import { getGuestPolicyLabel, resolveChaletGuestPolicy } from '@/utils/chaletFilters';

const FALLBACK_PUBLIC_ORIGIN =
  (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.trim().replace(/\/$/, '') ||
  'https://agzstay.com';

/**
 * Produces a deterministic, readable URL slug for a broker/advertiser catalog (`/b/:slug`).
 */
export function buildBrokerSlug(ownerName: string, ownerId?: string): string {
  const cleanName = ownerName
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/(^-+|-+$)/g, '');

  const base = cleanName || 'host';
  if (ownerId && ownerId.trim()) {
    const shortId = ownerId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
    if (shortId) {
      return `${base}--${shortId}`;
    }
  }
  return base;
}

export function getBrokerCatalogUrl(slug: string): string {
  const encodedSlug = encodeURIComponent(slug);
  try {
    const origin = window.location.origin;
    if (origin.startsWith('http') && !origin.includes('appassets.androidplatform.net')) {
      return `${origin}/b/${encodedSlug}`;
    }
  } catch {
    // ignore in tests / SSR
  }
  return `${FALLBACK_PUBLIC_ORIGIN}/b/${encodedSlug}`;
}

export function resolveBrokerTargetFromSlug(
  chalets: Chalet[],
  rawKey: string
): AdvertiserProfileTarget {
  const key = rawKey.trim();

  // 1. Direct ownerId match
  const byOwnerId = chalets.find((c) => c.ownerId === key);
  if (byOwnerId) {
    return {
      ownerId: byOwnerId.ownerId,
      ownerName: byOwnerId.ownerName,
      slug: buildBrokerSlug(byOwnerId.ownerName, byOwnerId.ownerId),
    };
  }

  // 2. Match `--shortId` suffix inside `/b/:slug`
  const doubleDashIdx = key.lastIndexOf('--');
  if (doubleDashIdx !== -1) {
    const shortId = key.slice(doubleDashIdx + 2).toLowerCase();
    if (shortId) {
      const byShortId = chalets.find((c) =>
        (c.ownerId ?? '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().startsWith(shortId)
      );
      if (byShortId) {
        return {
          ownerId: byShortId.ownerId,
          ownerName: byShortId.ownerName,
          slug: buildBrokerSlug(byShortId.ownerName, byShortId.ownerId),
        };
      }
    }
  }

  // 3. Match exact generated slug or ownerName
  const bySlug = chalets.find(
    (c) =>
      buildBrokerSlug(c.ownerName, c.ownerId).toLowerCase() === key.toLowerCase() ||
      buildBrokerSlug(c.ownerName).toLowerCase() === key.toLowerCase() ||
      c.ownerName.trim().toLowerCase() === key.toLowerCase()
  );
  if (bySlug) {
    return {
      ownerId: bySlug.ownerId,
      ownerName: bySlug.ownerName,
      slug: buildBrokerSlug(bySlug.ownerName, bySlug.ownerId),
    };
  }

  return {
    ownerName: key.replace(/--[a-z0-9]+$/i, '').replace(/-/g, ' '),
    slug: key,
  };
}

export function buildDefaultBrokerBio(
  displayName: string,
  units: Chalet[],
  isBroker: boolean,
  isVerified: boolean
): string {
  const governorates = Array.from(new Set(units.map((u) => u.governorate).filter(Boolean)));
  const areasText =
    governorates.length > 0 ? `في ${governorates.slice(0, 3).join('، ')}` : 'في أبرز الوجهات المصرية';
  const roleLabel = isBroker ? 'مكتب / شركة إدارة وحدات سياحية وسكنية' : 'مالك مباشر لوحدات مميزة';
  const verifiedPart = isVerified ? ' — حساب موثّق ومعتمد على منصة AgzStay.' : '.';
  return `${displayName}: ${roleLabel} ${areasText} (${units.length.toLocaleString('ar-EG')} ${
    units.length === 1 ? 'وحدة متاحة' : 'وحدات متاحة'
  })${verifiedPart}`;
}

/**
 * Generates a formatted, ready-to-paste social media post (Facebook / WhatsApp)
 * with emojis, key amenities, transparent pricing, and direct preview link.
 */
export function buildSocialMediaListingCopy(chalet: Chalet, customShareUrl?: string): string {
  const shareUrl = customShareUrl || getChaletShareUrl(chalet.id);
  const location = [chalet.governorate, chalet.city, chalet.areaOrVillage]
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
    .join(' • ');
  const isMonthly = isMonthlyOnlyProperty(chalet);
  const periodWord = getShortPriceUnitLabel(chalet);
  const guestPolicy = getGuestPolicyLabel(resolveChaletGuestPolicy(chalet));

  const topAmenities = chalet.amenities
    .slice(0, 6)
    .map((id) => `✅ ${getAmenityLabel(id)}`)
    .join('  |  ');

  const lines = [
    `🏖️✨ ${chalet.title}`,
    `📍 الموقع: ${location}`,
    `🏡 المواصفات: ${chalet.propertyType} • ${chalet.bedrooms} غرف نوم • ${chalet.bathrooms} حمام • يستوعب حتى ${chalet.maxGuests} أفراد`,
    `👥 نظام النزلاء: ${guestPolicy}`,
    `💰 السعر: ${formatEGP(chalet.pricePerNight)} / ${periodWord}`,
  ];

  if (!isMonthly && chalet.weekendPrice && chalet.weekendPrice > 0) {
    lines.push(`🗓️ سعر الويك إند (الخميس والجمعة): ${formatEGP(chalet.weekendPrice)} / ليلة`);
  }
  if (!isMonthly && chalet.seasonalPrice && chalet.seasonalPrice > 0) {
    lines.push(
      `☀️ سعر ${chalet.seasonalLabel || 'الموسم'}: ${formatEGP(chalet.seasonalPrice)} / ليلة`
    );
  }
  if (chalet.cleaningFee && chalet.cleaningFee > 0) {
    lines.push(`🧹 رسوم النظافة: ${formatEGP(chalet.cleaningFee)}`);
  }
  if (chalet.securityDeposit && chalet.securityDeposit > 0) {
    lines.push(`🛡️ التأمين المسترد: ${formatEGP(chalet.securityDeposit)}`);
  }
  if (topAmenities) {
    lines.push(`🌟 أبرز التجهيزات:\n${topAmenities}`);
  }
  if (chalet.ownerVerified) {
    lines.push(`🏅 إعلان من ${chalet.advertiserRole === 'مكتب / وسيط' ? 'مكتب موثّق' : 'مالك موثّق'} على منصة AgzStay`);
  }
  lines.push(`📲 شاهد الصور والتقويم الفوري وتواصل مباشرة:\n${shareUrl}`);
  lines.push(`#AgzStay #إجازة_ستاي #مصايف_مصر #${chalet.governorate.replace(/\s+/g, '_')}`);

  return lines.join('\n');
}
