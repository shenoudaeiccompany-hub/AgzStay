import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  Check,
  Copy,
  MapPin,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { PropertyCard } from '@/components/PropertyCard';
import { fetchBrokerCatalogProfile } from '@/services/agzstayRepository';
import type { AdvertiserProfileTarget, BrokerCatalogProfile, Chalet } from '@/types/chalet';
import {
  buildBrokerSlug,
  buildDefaultBrokerBio,
  getBrokerCatalogUrl,
} from '@/utils/brokerCatalog';
import { isAdvertiserMatch } from '@/utils/chaletFilters';
import { formatNum, localizeGovernorate } from '@/utils/i18nHelpers';
import { isResortAmbassadorUnit } from '@/utils/pricingInsights';
import { copyChaletLink } from '@/utils/shareChalet';
import { useLanguage } from '@/utils/useLanguage';

interface AdvertiserProfilePageProps {
  target: AdvertiserProfileTarget;
  allChalets: Chalet[];
  favorites: string[];
  compareIds?: string[];
  ambassadorOwnerIds?: string[];
  onBack: () => void;
  onSelectChalet: (chalet: Chalet) => void;
  onToggleFavorite: (id: string) => void;
  onToggleCompare?: (id: string) => void;
  onRatingUpdated?: (chaletId: string, ratingAvg: number, ratingCount: number) => void;
}

export function AdvertiserProfilePage({
  target,
  allChalets,
  favorites,
  compareIds = [],
  ambassadorOwnerIds,
  onBack,
  onSelectChalet,
  onToggleFavorite,
  onToggleCompare,
  onRatingUpdated,
}: AdvertiserProfilePageProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [brokerProfile, setBrokerProfile] = useState<BrokerCatalogProfile | null>(null);
  const [copiedCatalogLink, setCopiedCatalogLink] = useState(false);

  const hostUnits = useMemo(() => {
    const resolvedOwnerId = target.ownerId || brokerProfile?.ownerId;
    const effectiveTarget = {
      ownerId: resolvedOwnerId,
      ownerName: brokerProfile?.displayName || target.ownerName,
    };
    return allChalets.filter(
      (chalet) =>
        chalet.availabilityStatus === 'active' &&
        isAdvertiserMatch(chalet, effectiveTarget)
    );
  }, [allChalets, brokerProfile?.displayName, brokerProfile?.ownerId, target]);

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      const resolved = await fetchBrokerCatalogProfile({
        ownerId: target.ownerId,
        slug: target.slug,
      });
      if (active) setBrokerProfile(resolved);
    };
    void loadProfile();
    return () => {
      active = false;
    };
  }, [target.ownerId, target.slug]);

  const stats = useMemo(() => {
    const first = hostUnits[0];
    const isVerified = hostUnits.some((u) => u.ownerVerified);
    const isBroker = first?.advertiserRole === 'مكتب / وسيط';

    let weightedSum = 0;
    let totalReviews = 0;
    let simpleSum = 0;
    let ratedUnits = 0;

    for (const unit of hostUnits) {
      const avg = Number(unit.ratingAvg ?? 0);
      const count = Number(unit.ratingCount ?? 0);
      if (avg > 0 && count > 0) {
        weightedSum += avg * count;
        totalReviews += count;
      } else if (avg > 0) {
        simpleSum += avg;
        ratedUnits += 1;
      }
    }

    const overallRating =
      totalReviews > 0
        ? Number((weightedSum / totalReviews).toFixed(1))
        : ratedUnits > 0
        ? Number((simpleSum / ratedUnits).toFixed(1))
        : 0;

    const locations = Array.from(
      new Set(hostUnits.map((u) => u.governorate).filter(Boolean))
    );

    const displayName = brokerProfile?.displayName || first?.ownerName || target.ownerName;
    const slug =
      brokerProfile?.slug ||
      target.slug ||
      buildBrokerSlug(displayName, first?.ownerId || target.ownerId);

    const bio =
      brokerProfile?.bio ||
      (isEn
        ? `${isVerified ? 'Verified ' : ''}${isBroker ? 'property agency & broker' : 'direct host'} (${displayName}) featuring ${hostUnits.length} available coastal & residential stays for direct inquiry without middlemen.`
        : buildDefaultBrokerBio(displayName, hostUnits, isBroker, isVerified));

    const isResortAmbassador = hostUnits.some((unit) =>
      isResortAmbassadorUnit(unit, ambassadorOwnerIds)
    );

    return {
      displayName,
      slug,
      bio,
      isVerified,
      isBroker,
      isResortAmbassador,
      unitCount: hostUnits.length,
      overallRating,
      totalReviews,
      locations,
    };
  }, [ambassadorOwnerIds, brokerProfile, hostUnits, isEn, target.ownerId, target.ownerName, target.slug]);

  const catalogUrl = useMemo(() => getBrokerCatalogUrl(stats.slug), [stats.slug]);

  const handleCopyCatalogUrl = async () => {
    const ok = await copyChaletLink(catalogUrl);
    if (ok) {
      setCopiedCatalogLink(true);
      window.setTimeout(() => setCopiedCatalogLink(false), 2600);
    }
  };

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 pb-24 sm:px-6 sm:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-stone-200/70 bg-white px-4 py-2 text-xs font-semibold text-[#1E3A5F] shadow-xs transition hover:bg-[#FAF9F6] sm:text-sm"
        >
          <ArrowRight className={`h-4 w-4 ${isEn ? 'rotate-180' : ''}`} />
          <span>{isEn ? 'Back to Home' : 'العودة إلى الرئيسية'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyCatalogUrl()}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold shadow-xs transition ${
            copiedCatalogLink
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-[#C5A880] bg-[#FAF6F0] text-[#1E3A5F] hover:bg-[#C5A880]/20'
          }`}
        >
          {copiedCatalogLink ? (
            <Check className="h-4 w-4 text-emerald-600" />
          ) : (
            <Copy className="h-4 w-4 text-[#C5A880]" />
          )}
          <span>
            {copiedCatalogLink
              ? isEn
                ? 'Catalog Link Copied!'
                : 'تم نسخ رابط الكتالوج!'
              : isEn
              ? 'Copy Catalog Link'
              : 'نسخ رابط الكتالوج'}
          </span>
        </button>
      </div>

      {/* Dedicated Broker / Office Catalog Header (Zero Competitor Ads) */}
      <section className="rounded-2xl border border-stone-200/70 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#1E3A5F] text-white shadow-xs">
              {stats.isBroker ? (
                <Briefcase className="h-7 w-7 text-[#C5A880]" />
              ) : (
                <Building2 className="h-7 w-7 text-[#C5A880]" />
              )}
            </div>
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${
                    stats.isBroker
                      ? 'bg-[#1E3A5F] text-white'
                      : 'bg-emerald-700 text-white'
                  }`}
                >
                  {stats.isBroker ? (
                    <Briefcase className="h-3.5 w-3.5 text-[#C5A880]" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  {stats.isBroker
                    ? isEn
                      ? 'Broker / Property Management Catalog'
                      : 'كتالوج مكتب / شركة إدارة وحدات'
                    : isEn
                    ? 'Direct Owner Catalog'
                    : 'كتالوج مالك مباشر'}
                </span>

                {stats.isVerified && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
                    <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
                    {stats.isBroker
                      ? isEn
                        ? 'Verified Agency'
                        : 'مكتب موثّق'
                      : isEn
                      ? 'Verified Owner'
                      : 'مالك موثّق'}
                  </span>
                )}

                {stats.isResortAmbassador && (
                  <span
                    data-testid="profile-resort-ambassador-badge"
                    className="inline-flex items-center gap-1 rounded-full border border-[#C5A880] bg-[#FAF6F0] px-3 py-1 text-[11px] font-bold text-[#1E3A5F]"
                  >
                    <Award className="h-3.5 w-3.5 text-[#C5A880]" />
                    <span>{isEn ? 'Certified Resort Ambassador' : 'خبير المنطقة / القرية المعتمد'}</span>
                  </span>
                )}
              </div>

              <h1 className="mt-2.5 text-xl font-bold text-[#1E3A5F] sm:text-2xl">
                {stats.displayName}
              </h1>

              <p className="mt-2 text-xs leading-relaxed text-[#4B5563] sm:text-sm">{stats.bio}</p>

              {stats.locations.length > 0 && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
                  <MapPin className="h-3.5 w-3.5 text-[#C5A880]" />
                  <span>
                    {isEn ? 'Available Governorates:' : 'المحافظات المتاح بها وحدات:'}{' '}
                    {stats.locations.map((g) => localizeGovernorate(g, lang)).join(isEn ? ', ' : '، ')}
                  </span>
                </p>
              )}

              <div className="mt-2 text-[11px] text-[#6B7280]" dir="ltr">
                /b/{stats.slug}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4 text-center sm:min-w-[300px]">
            <div>
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                {isEn ? 'Units' : 'الوحدات'}
              </span>
              <strong className="mt-1 block text-lg font-extrabold text-[#1E3A5F]">
                {formatNum(stats.unitCount, lang)}
              </strong>
            </div>

            <div className="border-x border-stone-200/80 px-2">
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                {isEn ? 'Overall Rating' : 'التقييم العام'}
              </span>
              <strong className="mt-1 inline-flex items-center justify-center gap-1 text-lg font-extrabold text-[#1E3A5F]">
                <Star className="h-4 w-4 fill-[#C5A880] text-[#C5A880]" />
                {stats.overallRating > 0 ? stats.overallRating.toFixed(1) : isEn ? 'New' : 'جديد'}
              </strong>
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-[#6B7280]">
                {isEn ? 'Reviews' : 'التقييمات'}
              </span>
              <strong className="mt-1 block text-lg font-extrabold text-[#1E3A5F]">
                {formatNum(stats.totalReviews, lang)}
              </strong>
            </div>
          </div>
        </div>
      </section>

      {/* Exclusive Broker Units Grid */}
      <section aria-label={isEn ? 'Exclusive catalog units' : 'وحدات الكتالوج الحصري'} className="mt-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#1E3A5F] sm:text-xl">
              {isEn
                ? `Available Units by ${stats.displayName} (${formatNum(stats.unitCount, lang)})`
                : `وحدات ${stats.displayName} المتاحة (${formatNum(stats.unitCount, lang)})`}
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              {isEn
                ? 'Private catalog featuring only this host’s listings — choose any unit for full details and direct contact'
                : 'كتالوج خاص بوحدات هذا المعلن فقط — اختر أي وحدة للتفاصيل والتواصل المباشر'}
            </p>
          </div>
        </div>

        {hostUnits.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-[#6B7280]">
            {isEn
              ? 'No active units are currently listed in this catalog.'
              : 'لا توجد وحدات متاحة مسجلة لهذا الكتالوج حالياً.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {hostUnits.map((unit) => (
              <PropertyCard
                key={unit.id}
                property={unit}
                isFavorite={favorites.includes(unit.id)}
                isCompared={compareIds.includes(unit.id)}
                ambassadorOwnerIds={ambassadorOwnerIds}
                onToggleFavorite={onToggleFavorite}
                onToggleCompare={onToggleCompare}
                onSelect={onSelectChalet}
                onRatingUpdated={onRatingUpdated}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
