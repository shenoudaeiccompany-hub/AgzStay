import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponse extends ServerResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): this;
  send(body: string): void;
}

interface ChaletMetaRow {
  id: string;
  title?: string;
  governorate?: string | null;
  city?: string | null;
  area_or_village?: string | null;
  property_type?: string | null;
  description?: string;
  price_per_night?: number;
  bedrooms?: number;
  max_guests?: number;
  images?: string[] | null;
  owner_id?: string | null;
  owner_name?: string | null;
}

interface BrokerProfileMetaRow {
  owner_id: string;
  slug: string;
  display_name?: string;
  bio?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function readParam(req: VercelRequest, name: string): string {
  const fromQuery = req.query?.[name];
  if (typeof fromQuery === 'string' && fromQuery.trim()) {
    return fromQuery.trim();
  }
  if (Array.isArray(fromQuery) && fromQuery[0]) {
    return fromQuery[0].trim();
  }
  try {
    const parsed = new URL(req.url ?? '/', 'https://agzstay.com');
    const qVal = parsed.searchParams.get(name);
    if (qVal) return qVal.trim();
  } catch {
    // ignore
  }
  return '';
}

function resolveTarget(req: VercelRequest): { kind: 'chalet' | 'broker'; value: string } {
  const brokerSlug = readParam(req, 'brokerSlug');
  if (brokerSlug) return { kind: 'broker', value: brokerSlug };

  const chaletId = readParam(req, 'id');
  if (chaletId) return { kind: 'chalet', value: chaletId };

  try {
    const parsed = new URL(req.url ?? '/', 'https://agzstay.com');
    const brokerMatch = parsed.pathname.match(/\/(?:b|host)\/([^/]+)/);
    if (brokerMatch?.[1]) {
      return { kind: 'broker', value: decodeURIComponent(brokerMatch[1]) };
    }
    const chaletMatch = parsed.pathname.match(/\/(?:unit|chalet)\/([^/]+)/);
    if (chaletMatch?.[1]) {
      return { kind: 'chalet', value: decodeURIComponent(chaletMatch[1]) };
    }
  } catch {
    // ignore
  }
  return { kind: 'chalet', value: '' };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const proto = String(req.headers['x-forwarded-proto'] ?? 'https');
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'agzstay.com');
  const origin = `${proto}://${host}`;
  const target = resolveTarget(req);

  const supabaseUrl = (
    process.env.VITE_SUPABASE_URL ||
    process.env.VITE_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).replace(/\/+$/, '');
  const supabaseKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    '';

  if (target.kind === 'broker' && target.value) {
    let brokerProfile: BrokerProfileMetaRow | null = null;
    let firstBrokerChalet: ChaletMetaRow | null = null;
    let unitsCount = 0;
    let minPrice: number | null = null;
    let brokerLocations: string[] = [];

    if (supabaseUrl && supabaseKey) {
      try {
        const bpUrl = `${supabaseUrl}/rest/v1/broker_profiles?slug=eq.${encodeURIComponent(
          target.value
        )}&select=owner_id,slug,display_name,bio&limit=1`;
        const bpRes = await fetch(bpUrl, {
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
            Accept: 'application/json',
          },
        });
        if (bpRes.ok) {
          const rows = (await bpRes.json()) as BrokerProfileMetaRow[];
          if (Array.isArray(rows) && rows[0]) brokerProfile = rows[0];
        }

        const ownerFilter = brokerProfile?.owner_id
          ? `owner_id=eq.${encodeURIComponent(brokerProfile.owner_id)}`
          : '';
        if (ownerFilter) {
          const chUrl = `${supabaseUrl}/rest/v1/chalets?${ownerFilter}&availability_status=eq.active&select=id,owner_id,title,images,owner_name,governorate,city,price_per_night&limit=30`;
          const chRes = await fetch(chUrl, {
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
              Accept: 'application/json',
            },
          });
          if (chRes.ok) {
            const cRows = (await chRes.json()) as ChaletMetaRow[];
            if (Array.isArray(cRows)) {
              unitsCount = cRows.length;
              firstBrokerChalet = cRows[0] ?? null;
              const validPrices = cRows
                .map((r) => Number(r.price_per_night ?? 0))
                .filter((p) => Number.isFinite(p) && p > 0);
              if (validPrices.length > 0) {
                minPrice = Math.min(...validPrices);
              }
              brokerLocations = Array.from(
                new Set(cRows.map((r) => r.governorate || r.city || '').filter(Boolean))
              ).slice(0, 3);
            }
          }
        } else if (target.value.includes('--')) {
          const shortId = target.value.slice(target.value.lastIndexOf('--') + 2).toLowerCase();
          if (shortId) {
            const chUrl = `${supabaseUrl}/rest/v1/chalets?availability_status=eq.active&select=id,owner_id,title,images,owner_name,governorate,city,price_per_night&limit=100`;
            const chRes = await fetch(chUrl, {
              headers: {
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`,
                Accept: 'application/json',
              },
            });
            if (chRes.ok) {
              const allRows = (await chRes.json()) as ChaletMetaRow[];
              const matched = Array.isArray(allRows)
                ? allRows.filter((r) =>
                    String(r.owner_id ?? '')
                      .replace(/[^a-zA-Z0-9]/g, '')
                      .toLowerCase()
                      .startsWith(shortId)
                  )
                : [];
              if (matched.length > 0) {
                unitsCount = matched.length;
                firstBrokerChalet = matched[0] ?? null;
                const validPrices = matched
                  .map((r) => Number(r.price_per_night ?? 0))
                  .filter((p) => Number.isFinite(p) && p > 0);
                if (validPrices.length > 0) {
                  minPrice = Math.min(...validPrices);
                }
                brokerLocations = Array.from(
                  new Set(matched.map((r) => r.governorate || r.city || '').filter(Boolean))
                ).slice(0, 3);
              }
            }
          }
        }
      } catch {
        // Fallback to default broker metadata below
      }
    }

    const displayName =
      brokerProfile?.display_name ||
      firstBrokerChalet?.owner_name ||
      target.value.split('--')[0]?.replace(/-/g, ' ') ||
      'كتالوج المعلن';
    const canonicalUrl = `${origin}/b/${encodeURIComponent(target.value)}`;
    const priceHint =
      minPrice !== null ? ` • تبدأ من ${minPrice.toLocaleString('ar-EG')} ج.م` : '';
    const locationHint =
      brokerLocations.length > 0 ? ` • ${brokerLocations.join('، ')}` : '';
    const title = `كتالوج ${displayName} (${
      unitsCount > 0 ? `${unitsCount.toLocaleString('ar-EG')} وحدة متاحة` : 'وحدات مختارة'
    }${priceHint}) | AgzStay`;
    const description =
      brokerProfile?.bio ||
      `تصفح وحدات ${displayName} المتاحة على AgzStay${locationHint}${priceHint} بدون إعلانات منافسين مع تقويم التوافر المباشر.`;
    const imageUrl =
      firstBrokerChalet?.images && firstBrokerChalet.images[0]
        ? firstBrokerChalet.images[0]
        : `${origin}/icon-512.png`;

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description,
      url: canonicalUrl,
      image: imageUrl,
    };

    const html = `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="ar_EG" />
    <meta property="og:site_name" content="AgzStay - إجازة ستاي" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:image" content="${escapeHtml(imageUrl)}" />
    <meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />
    <meta property="og:image:alt" content="${escapeHtml(title)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
    <script type="application/ld+json">${safeJsonLd(jsonLd)}</script>
  </head>
  <body>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(description)}</p>
    <a href="${escapeHtml(canonicalUrl)}">فتح الكتالوج على AgzStay</a>
  </body>
</html>`;

    res.status(200);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.send(html);
    return;
  }

  const chaletId = target.value;
  let chalet: ChaletMetaRow | null = null;

  if (supabaseUrl && supabaseKey && chaletId) {
    try {
      const apiUrl = `${supabaseUrl}/rest/v1/chalets?id=eq.${encodeURIComponent(
        chaletId
      )}&availability_status=eq.active&select=id,title,governorate,city,area_or_village,property_type,description,price_per_night,bedrooms,max_guests,images&limit=1`;
      const response = await fetch(apiUrl, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Accept: 'application/json',
        },
      });
      if (response.ok) {
        const rows = (await response.json()) as ChaletMetaRow[];
        if (Array.isArray(rows) && rows[0]) {
          chalet = rows[0];
        }
      }
    } catch {
      // Fallback to default platform metadata below
    }
  }

  const canonicalUrl = chaletId
    ? `${origin}/chalet/${encodeURIComponent(chaletId)}`
    : `${origin}/`;

  const locationLabel = [chalet?.governorate, chalet?.city, chalet?.area_or_village]
    .filter(Boolean)
    .join(' - ');

  const title = chalet?.title
    ? `${chalet.title} | ${locationLabel || 'AgzStay'} — AgzStay`
    : 'AgzStay - إجازة ستاي | شاليهات، شقق مفروشة، وشقق فاضية للإيجار في مصر';

  const isMonthly = chalet?.property_type === 'شقة فاضية';
  const priceText =
    typeof chalet?.price_per_night === 'number'
      ? `السعر يبدأ من ${chalet.price_per_night.toLocaleString('ar-EG')} ج.م${isMonthly ? '/شهر' : '/ليلة'} • `
      : '';

  const description = chalet
    ? `${priceText}${locationLabel} — ${(chalet.description ?? '').slice(0, 140)}`
    : 'منصة AgzStay - إجازة ستاي للإيجار اليومي والأسبوعي والشهري للشاليهات والشقق المفروشة والفاضية والفيلات في ٢٧ محافظة مصرية.';

  const imageUrl =
    chalet?.images && chalet.images[0] ? chalet.images[0] : `${origin}/icon-512.png`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Accommodation',
    name: chalet?.title ?? 'وحدة إيجار على AgzStay',
    description,
    url: canonicalUrl,
    image: imageUrl,
    numberOfBedrooms: chalet?.bedrooms ?? undefined,
    occupancy: chalet?.max_guests
      ? {
          '@type': 'QuantitativeValue',
          maxValue: chalet.max_guests,
        }
      : undefined,
    address: locationLabel
      ? {
          '@type': 'PostalAddress',
          addressLocality: chalet?.area_or_village || chalet?.city || chalet?.governorate || '',
          addressRegion: chalet?.governorate || '',
          addressCountry: 'EG',
        }
      : undefined,
  };

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="ar_EG" />
    <meta property="og:site_name" content="AgzStay - إجازة ستاي" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:image" content="${escapeHtml(imageUrl)}" />
    <meta property="og:image:alt" content="${escapeHtml(title)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
    <script type="application/ld+json">${safeJsonLd(jsonLd)}</script>
  </head>
  <body>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(description)}</p>
    <a href="${escapeHtml(canonicalUrl)}">عرض الوحدة على AgzStay</a>
  </body>
</html>`;

  res.status(200);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.send(html);
}
