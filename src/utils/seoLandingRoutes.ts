import type { FilterState, RouteSection } from '@/types/chalet';

export type SeoLandingSlug =
  | 'north-coast'
  | 'ain-sokhna'
  | 'el-gouna'
  | 'sheikh-zayed'
  | 'alexandria';

export interface SeoLandingConfig {
  slug: SeoLandingSlug;
  path: `/${SeoLandingSlug}`;
  labelAr: string;
  labelEn: string;
  headlineAr: string;
  headlineEn: string;
  subtitleAr: string;
  subtitleEn: string;
  metaTitleAr: string;
  metaTitleEn: string;
  metaDescriptionAr: string;
  metaDescriptionEn: string;
  highlightsAr: string[];
  highlightsEn: string[];
  filterPreset: Partial<FilterState>;
}

export const SEO_LANDING_ROUTES: SeoLandingConfig[] = [
  {
    slug: 'north-coast',
    path: '/north-coast',
    labelAr: 'الساحل الشمالي',
    labelEn: 'North Coast',
    headlineAr: 'شاليهات وفيلات للإيجار في الساحل الشمالي',
    headlineEn: 'Chalets & Villas for Rent in North Coast, Egypt',
    subtitleAr:
      'اكتشف شاليهات مراسي وهاسيندا باي والعلمين الجديدة ورأس الحكمة مباشرة من الملاك والمكاتب المعتمدة عبر واتساب.',
    subtitleEn:
      'Discover chalets and villas in Marassi, Hacienda Bay, New Alamein, and Ras El Hekma directly from owners and verified brokers.',
    metaTitleAr: 'شاليهات وفيلات للإيجار في الساحل الشمالي | مراسي والعلمين — AgzStay',
    metaTitleEn: 'North Coast Chalets & Villas for Rent | Marassi & Alamein — AgzStay',
    metaDescriptionAr:
      'أفضل شاليهات وفيلات الساحل الشمالي للإيجار اليومي والأسبوعي والشهري في مراسي وهاسيندا وأمواج ورأس الحكمة والعلمين الجديدة بدون عمولات حجز مخفية.',
    metaDescriptionEn:
      'Browse daily, weekly, and seasonal chalets and villas in Egypt’s North Coast with direct WhatsApp advertiser contact.',
    highlightsAr: ['مراسي وسيدي عبد الرحمن', 'هاسيندا وأمواج وتلال', 'العلمين الجديدة ورأس الحكمة'],
    highlightsEn: ['Marassi & Sidi Abdelrahman', 'Hacienda, Amwaj & Telal', 'New Alamein & Ras El Hekma'],
    filterPreset: {
      rentalSegment: 'vacation',
      governorate: 'مطروح',
      city: 'الكل',
      areaOrVillage: 'الكل',
    },
  },
  {
    slug: 'ain-sokhna',
    path: '/ain-sokhna',
    labelAr: 'العين السخنة',
    labelEn: 'Ain Sokhna',
    headlineAr: 'شاليهات للإيجار في العين السخنة والجلالة',
    headlineEn: 'Chalets for Rent in Ain Sokhna & Galala',
    subtitleAr:
      'وحدات قريبة من القاهرة لقضاء عطلة نهاية الأسبوع في المونت جلالة وبورتو السخنة وتلال وستيلا دي ماري بتسعير شفاف.',
    subtitleEn:
      'Weekend and seasonal chalets in Il Monte Galala, Porto Sokhna, Telal, and Stella Di Mare with clear pricing.',
    metaTitleAr: 'شاليهات للإيجار في العين السخنة | المونت جلالة وبورتو — AgzStay',
    metaTitleEn: 'Ain Sokhna Chalets for Rent | Monte Galala & Porto — AgzStay',
    metaDescriptionAr:
      'احجز شاليهك في العين السخنة مباشرة مع المالك أو المكتب العقاري في المونت جلالة، بورتو السخنة، تلال، ولاسيرينا مع حاسبة التكلفة الشاملة.',
    metaDescriptionEn:
      'Find verified weekend and holiday chalets in Ain Sokhna directly from owners and local brokers.',
    highlightsAr: ['المونت جلالة وأزها', 'بورتو وتلال السخنة', 'ستيلا دي ماري ولاسيرينا'],
    highlightsEn: ['Il Monte Galala & Azha', 'Porto & Telal Sokhna', 'Stella Di Mare & La Sirena'],
    filterPreset: {
      rentalSegment: 'vacation',
      governorate: 'السويس',
      city: 'العين السخنة',
      areaOrVillage: 'الكل',
    },
  },
  {
    slug: 'el-gouna',
    path: '/el-gouna',
    labelAr: 'الجونة والبحر الأحمر',
    labelEn: 'El Gouna',
    headlineAr: 'شاليهات وفيلات للإيجار في الجونة',
    headlineEn: 'Chalets, Villas & Studios for Rent in El Gouna',
    subtitleAr:
      'استمتع بإقامة مميزة على اللاجون والمارينا في أبو تيج والداون تاون وكفر الجونة بتواصل مباشر ومواعيد محدثة.',
    subtitleEn:
      'Lagoon-view villas, apartments, and studios across Abu Tig Marina, Downtown, and Kafr El Gouna.',
    metaTitleAr: 'شاليهات وفيلات للإيجار في الجونة | مارينا أبو تيج — AgzStay',
    metaTitleEn: 'El Gouna Villas & Chalets for Rent | Red Sea — AgzStay',
    metaDescriptionAr:
      'تصفح شاليهات وفيلات الجونة للإيجار اليومي والشهري في مارينا أبو تيج والداون تاون وزيتونة بيتش مباشرة مع المعلنين الموثقين.',
    metaDescriptionEn:
      'Explore lagoon chalets, villas, and studios in El Gouna with direct advertiser WhatsApp contact.',
    highlightsAr: ['مارينا أبو تيج', 'الداون تاون وكفر الجونة', 'زيتونة بيتش واللاجون'],
    highlightsEn: ['Abu Tig Marina', 'Downtown & Kafr El Gouna', 'Zeytouna Beach & Lagoons'],
    filterPreset: {
      rentalSegment: 'vacation',
      governorate: 'البحر الأحمر',
      city: 'الجونة',
      areaOrVillage: 'الكل',
    },
  },
  {
    slug: 'sheikh-zayed',
    path: '/sheikh-zayed',
    labelAr: 'الشيخ زايد وأكتوبر',
    labelEn: 'Sheikh Zayed',
    headlineAr: 'شقق مفروشة وفاضية وفيلات للإيجار في الشيخ زايد',
    headlineEn: 'Furnished & Unfurnished Apartments & Villas in Sheikh Zayed',
    subtitleAr:
      'وحدات سكنية وإيجارات يومية وشهرية وسنوية في بيفرلي هيلز وأركان وزايد الجديدة بتواصل مباشر مع الملاك والوسطاء.',
    subtitleEn:
      'Daily, monthly, and residential furnished or unfurnished apartments and villas in Beverly Hills, Arkan, and New Zayed.',
    metaTitleAr: 'شقق وفيلات للإيجار في الشيخ زايد (مفروش وفاضي) — AgzStay',
    metaTitleEn: 'Sheikh Zayed Apartments & Villas for Rent — AgzStay',
    metaDescriptionAr:
      'ابحث عن شقق مفروشة، شقق فاضية للإيجار الشهري، وفيلات في الشيخ زايد وبيفرلي هيلز وزايد الجديدة مباشرة عبر AgzStay.',
    metaDescriptionEn:
      'Find furnished, unfurnished monthly apartments, and villas in Sheikh Zayed directly with owners and brokers.',
    highlightsAr: ['شقق مفروشة وفاضية', 'بيفرلي هيلز وأركان', 'زايد الجديدة والكمبوندات'],
    highlightsEn: ['Furnished & Monthly Unfurnished', 'Beverly Hills & Arkan', 'New Zayed Compounds'],
    filterPreset: {
      rentalSegment: 'all',
      governorate: 'الجيزة',
      city: 'الشيخ زايد',
      areaOrVillage: 'الكل',
    },
  },
  {
    slug: 'alexandria',
    path: '/alexandria',
    labelAr: 'الإسكندرية',
    labelEn: 'Alexandria',
    headlineAr: 'شقق ومصايف للإيجار في الإسكندرية',
    headlineEn: 'Apartments & Coastal Stays for Rent in Alexandria',
    subtitleAr:
      'شقق مطلة على البحر في ميامي وسان ستيفانو وجليم والمعمورة وسموحة والعجمي لإيجار المصيف أو الإيجار الشهري.',
    subtitleEn:
      'Sea-view apartments and coastal rentals in Miami, San Stefano, Gleem, Maamoura, Smouha, and Agami.',
    metaTitleAr: 'شقق ومصايف للإيجار في الإسكندرية | البحر وسموحة — AgzStay',
    metaTitleEn: 'Alexandria Sea-View Apartments & Rentals — AgzStay',
    metaDescriptionAr:
      'اكتشف شقق للإيجار اليومي والمصيف والشهري في شرق ووسط الإسكندرية والعجمي من المالك أو الوسيط مباشرة بدون وسطاء مجهولين.',
    metaDescriptionEn:
      'Browse daily and monthly sea-view rentals in Alexandria across San Stefano, Miami, Gleem, and Smouha.',
    highlightsAr: ['سان ستيفانو وجليم وميامي', 'المعمورة والمنتزه', 'سموحة وكفر عبده والعجمي'],
    highlightsEn: ['San Stefano, Gleem & Miami', 'Maamoura & Montaza', 'Smouha, Kafr Abdo & Agami'],
    filterPreset: {
      rentalSegment: 'all',
      governorate: 'الإسكندرية',
      city: 'الكل',
      areaOrVillage: 'الكل',
    },
  },
];

export const SEO_LANDING_BY_SLUG: Record<SeoLandingSlug, SeoLandingConfig> = SEO_LANDING_ROUTES.reduce(
  (acc, item) => {
    acc[item.slug] = item;
    return acc;
  },
  {} as Record<SeoLandingSlug, SeoLandingConfig>
);

export function isSeoLandingSection(section: RouteSection): section is SeoLandingSlug {
  return section in SEO_LANDING_BY_SLUG;
}

export function getSeoLandingByPath(pathname: string): SeoLandingConfig | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  return SEO_LANDING_ROUTES.find((route) => route.path === clean) ?? null;
}
