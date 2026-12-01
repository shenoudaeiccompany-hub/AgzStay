import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  Copy,
  ListChecks,
  MessageCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { INITIAL_CHALETS } from '@/data/chalets';
import { fetchChaletsByIds } from '@/services/agzstayRepository';
import type { Chalet } from '@/types/chalet';
import {
  buildBrokerShortlistUrl,
  buildShortlistWhatsAppMessage,
  sanitizeShortlistIds,
} from '@/utils/brokerShortlist';
import { matchesProximity, resolveChaletGuestPolicy } from '@/utils/chaletFilters';
import {
  formatCurrency,
  formatNum,
  localizeCity,
  localizeGovernorate,
  localizeGuestPolicy,
  localizePriceUnit,
  localizePropertyType,
  localizeProximity,
} from '@/utils/i18nHelpers';
import { useLanguage } from '@/utils/useLanguage';
import { PropertyCard } from '@/components/PropertyCard';

interface ShortlistPageProps {
  ids: string[];
  title?: string;
  brokerName?: string;
  knownChalets: Chalet[];
  favorites: string[];
  ambassadorOwnerIds?: Set<string>;
  onToggleFavorite: (id: string) => void;
  onSelectChalet: (chalet: Chalet) => void;
  onBackHome: () => void;
}

export function ShortlistPage({
  ids,
  title,
  brokerName,
  knownChalets,
  favorites,
  ambassadorOwnerIds,
  onToggleFavorite,
  onSelectChalet,
  onBackHome,
}: ShortlistPageProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const cleanIds = useMemo(() => sanitizeShortlistIds(ids), [ids]);

  const [fetchedChalets, setFetchedChalets] = useState<Chalet[]>([]);
  const [loading, setLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const knownMap = useMemo(() => {
    const map = new Map<string, Chalet>();
    for (const c of INITIAL_CHALETS) map.set(c.id, c);
    for (const c of fetchedChalets) map.set(c.id, c);
    for (const c of knownChalets) map.set(c.id, c);
    return map;
  }, [knownChalets, fetchedChalets]);

  const missingIds = useMemo(
    () => cleanIds.filter((id) => !knownMap.has(id)),
    [cleanIds, knownMap]
  );

  useEffect(() => {
    if (missingIds.length === 0) return;
    let active = true;
    setLoading(true);
    void fetchChaletsByIds(missingIds).then((res) => {
      if (!active) return;
      if (res.data && res.data.length > 0) {
        setFetchedChalets((prev) => {
          const merged = new Map(prev.map((p) => [p.id, p]));
          for (const item of res.data ?? []) merged.set(item.id, item);
          return Array.from(merged.values());
        });
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [missingIds]);

  const shortlistedChalets = useMemo(
    () => cleanIds.map((id) => knownMap.get(id)).filter((c): c is Chalet => Boolean(c)),
    [cleanIds, knownMap]
  );

  const shareUrl = useMemo(
    () =>
      buildBrokerShortlistUrl({
        ids: cleanIds,
        title,
        brokerName,
      }),
    [cleanIds, title, brokerName]
  );

  const whatsappShareHref = useMemo(() => {
    const msg = buildShortlistWhatsAppMessage({
      chalets: shortlistedChalets,
      shareUrl,
      title,
      brokerName,
      lang,
    });
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [shortlistedChalets, shareUrl, title, brokerName, lang]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-200/80 bg-white px-4 py-2 text-xs font-bold text-[#0B3954] shadow-xs transition hover:border-[#D4A373] hover:bg-[#FAF9F6]"
        >
          {isEn ? <ArrowLeft className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
          <span>{isEn ? 'Back to All Listings' : 'العودة لكل الوحدات'}</span>
        </button>

        {shortlistedChalets.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-4 py-2 text-xs font-bold text-[#0B3954] shadow-xs transition hover:border-[#D4A373]"
            >
              {copiedLink ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4 text-[#D4A373]" />
              )}
              <span>
                {copiedLink
                  ? isEn
                    ? 'Link Copied'
                    : 'تم نسخ الرابط'
                  : isEn
                  ? 'Copy Shortlist Link'
                  : 'نسخ رابط الترشيح'}
              </span>
            </button>

            <a
              href={whatsappShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{isEn ? 'Forward via WhatsApp' : 'مشاركة عبر واتساب'}</span>
            </a>
          </div>
        )}
      </div>

      {/* Curated Shortlist Hero Banner */}
      <section className="rounded-3xl bg-[#0B3954] p-6 text-white shadow-md sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-[#D4A373]">
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? 'Smart Broker Shortlist' : 'قائمة ترشيحات ذكية منسّقة'}
            </span>
            <h1 className="mt-3 text-2xl font-extrabold text-white sm:text-3xl">
              {title?.trim()
                ? title.trim()
                : isEn
                ? 'Handpicked Units Selected For You'
                : 'وحدات مختارة بعناية لك'}
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-slate-200 sm:text-sm">
              {brokerName?.trim()
                ? isEn
                  ? `Curated by ${brokerName.trim()} — compare prices, photos, and amenities side-by-side and message the advertiser directly on WhatsApp.`
                  : `ترشيحات منسّقة من ${brokerName.trim()} — قارن الأسعار والصور والمزايا بسهولة وتواصل مباشرة عبر واتساب.`
                : isEn
                ? 'Compare these handpicked properties side-by-side and open any unit for full availability and direct WhatsApp contact.'
                : 'قارن بين الوحدات المرشحة في مكان واحد وافتح أي وحدة للاطلاع على التقويم والتواصل المباشر عبر واتساب.'}
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-center">
            <span className="block text-[11px] font-semibold text-slate-200">
              {isEn ? 'Selected Units' : 'الوحدات المختارة'}
            </span>
            <strong className="mt-0.5 block text-2xl font-extrabold text-[#D4A373]">
              {formatNum(shortlistedChalets.length || cleanIds.length, lang)}
            </strong>
          </div>
        </div>
      </section>

      {loading && shortlistedChalets.length === 0 ? (
        <div className="mt-8 flex items-center justify-center gap-2 rounded-2xl border border-stone-200/70 bg-white py-14 text-sm font-bold text-[#0B3954]">
          <RefreshCw className="h-5 w-5 animate-spin text-[#D4A373]" />
          <span>{isEn ? 'Loading shortlisted units...' : 'جاري تحميل الوحدات المرشحة...'}</span>
        </div>
      ) : shortlistedChalets.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <ListChecks className="mx-auto h-10 w-10 text-[#D4A373]" />
          <h2 className="mt-3 text-lg font-bold text-[#0B3954]">
            {isEn ? 'No active units found in this shortlist' : 'لا توجد وحدات متاحة في هذا الرابط'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#6B7280]">
            {isEn
              ? 'The link may be incomplete or the units were paused by the advertiser. Browse all available properties instead.'
              : 'قد يكون الرابط غير مكتمل أو تم إخفاء الوحدات مؤقتاً من المعلن. يمكنك تصفح جميع الوحدات المتاحة الآن.'}
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0B3954] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#092d42]"
          >
            <Building2 className="h-4 w-4 text-[#D4A373]" />
            <span>{isEn ? 'Browse All Listings' : 'استعراض كل الوحدات'}</span>
          </button>
        </div>
      ) : (
        <>
          {/* Quick Side-by-Side Summary Table */}
          {shortlistedChalets.length >= 2 && (
            <section
              aria-label={isEn ? 'Quick highlights comparison' : 'مقارنة سريعة للوحدات المرشحة'}
              className="mt-7 overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs"
            >
              <div className="border-b border-stone-100 bg-[#FAF9F6] px-5 py-3.5">
                <h2 className="text-sm font-bold text-[#0B3954]">
                  {isEn ? 'Quick Side-by-Side Summary' : 'ملخص المقارنة السريعة'}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-100 text-[#6B7280]">
                      <th className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Unit' : 'الوحدة'}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Location' : 'الموقع'}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Price' : 'السعر'}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Capacity' : 'المساحة والسعة'}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {isEn ? 'View & Policy' : 'الإطلالة والسياسة'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {shortlistedChalets.map((unit) => {
                      const policy = resolveChaletGuestPolicy(unit);
                      const viewLabel = matchesProximity(unit, 'beachfront')
                        ? localizeProximity('beachfront', lang)
                        : matchesProximity(unit, 'sea-view')
                        ? localizeProximity('sea-view', lang)
                        : matchesProximity(unit, 'compound-pool')
                        ? localizeProximity('compound-pool', lang)
                        : localizePropertyType(unit.propertyType, lang);
                      return (
                        <tr key={unit.id} className="hover:bg-[#FAF9F6]/70">
                          <td className="px-4 py-3 font-bold text-[#0B3954]">
                            <button
                              type="button"
                              onClick={() => onSelectChalet(unit)}
                              className="text-start underline-offset-2 hover:underline"
                            >
                              {unit.title}
                            </button>
                            {unit.ownerVerified && (
                              <span className="ms-1.5 inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                <BadgeCheck className="h-3 w-3" />
                                {isEn ? 'Verified' : 'موثّق'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-[#4B5563]">
                            {[
                              localizeGovernorate(unit.governorate, lang),
                              localizeCity(unit.city, lang),
                              unit.areaOrVillage,
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </td>
                          <td className="px-4 py-3 font-extrabold text-[#0B3954]">
                            {formatCurrency(unit.pricePerNight, lang)}{' '}
                            <span className="font-normal text-[#6B7280]">
                              / {localizePriceUnit(unit, lang)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#4B5563]">
                            {isEn
                              ? `${formatNum(unit.bedrooms, lang)} BR • ${formatNum(unit.bathrooms, lang)} Bath • ${formatNum(unit.maxGuests, lang)} Guests`
                              : `${formatNum(unit.bedrooms, lang)} غرف • ${formatNum(unit.bathrooms, lang)} حمام • ${formatNum(unit.maxGuests, lang)} أفراد`}
                          </td>
                          <td className="px-4 py-3 text-[#4B5563]">
                            {viewLabel} • {localizeGuestPolicy(policy, lang)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Full Property Cards Grid */}
          <section className="mt-7 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {shortlistedChalets.map((chalet) => (
              <PropertyCard
                key={chalet.id}
                property={chalet}
                isFavorite={favorites.includes(chalet.id)}
                ambassadorOwnerIds={ambassadorOwnerIds}
                onToggleFavorite={onToggleFavorite}
                onSelect={onSelectChalet}
              />
            ))}
          </section>
        </>
      )}
    </main>
  );
}
