import { AMENITIES, isMonthlyOnlyProperty } from '@/data/chalets';
import type {
  AmenityId,
  BookingStatus,
  Chalet,
  SubscriptionPlan,
  SupportTicketCategory,
  SupportTicketStatus,
  VerificationDocumentType,
} from '@/types/chalet';
import type { GuestPolicyFilter, ProximityFilter } from '@/utils/chaletFilters';
import type { AppLanguage } from '@/utils/useLanguage';

const GOV_EN_MAP: Record<string, string> = {
  الكل: 'All',
  القاهرة: 'Cairo',
  الجيزة: 'Giza',
  الإسكندرية: 'Alexandria',
  مطروح: 'Matrouh',
  السويس: 'Suez',
  'البحر الأحمر': 'Red Sea',
  'جنوب سيناء': 'South Sinai',
  'شمال سيناء': 'North Sinai',
  بورسعيد: 'Port Said',
  الإسماعيلية: 'Ismailia',
  دمياط: 'Damietta',
  القليوبية: 'Qalyubia',
  الشرقية: 'Sharqia',
  الدقهلية: 'Dakahlia',
  الغربية: 'Gharbia',
  المنوفية: 'Monufia',
  'كفر الشيخ': 'Kafr El Sheikh',
  البحيرة: 'Beheira',
  الفيوم: 'Fayoum',
  'بني سويف': 'Beni Suef',
  المنيا: 'Minya',
  أسيوط: 'Asyut',
  سوهاج: 'Sohag',
  قنا: 'Qena',
  الأقصر: 'Luxor',
  أسوان: 'Aswan',
  'الوادي الجديد': 'New Valley',
};

const CITY_EN_MAP: Record<string, string> = {
  الكل: 'All',
  'الساحل الشمالي - العلمين وسيدي عبد الرحمن': 'North Coast - Alamein & Sidi Abdelrahman',
  'رأس الحكمة والضبعة': 'Ras El Hekma & El Dabaa',
  'مرسى مطروح': 'Marsa Matrouh',
  'سيوة والحمام': 'Siwa & El Hammam',
  'العين السخنة': 'Ain Sokhna',
  'مدينة السويس': 'Suez City',
  الغردقة: 'Hurghada',
  الجونة: 'El Gouna',
  'مرسى علم وسفاجا والقصير': 'Marsa Alam & Safaga',
  'شرم الشيخ': 'Sharm El Sheikh',
  دهب: 'Dahab',
  'رأس سدر': 'Ras Sudr',
  'نويبع وطابا وسانت كاترين': 'Nuweiba, Taba & St. Catherine',
  'القاهرة الجديدة': 'New Cairo',
  'مدينة نصر': 'Nasr City',
  'مصر الجديدة': 'Heliopolis',
  المعادي: 'Maadi',
  'الزمالك ووسط البلد': 'Zamalek & Downtown',
  'العاصمة الإدارية والشروق': 'New Capital & El Shorouk',
  'الشيخ زايد': 'Sheikh Zayed',
  '6 أكتوبر': '6th of October',
  'المهندسين والدقي': 'Mohandessin & Dokki',
  'الهرم وفيصل وحدائق الأهرام': 'Haram & Hadayek Al Ahram',
  'شرق الإسكندرية': 'East Alexandria',
  'وسط الإسكندرية': 'Central Alexandria',
  'العجمي وبرج العرب': 'Agami & Borg El Arab',
  'رأس البر': 'Ras El Bar',
  'دمياط الجديدة': 'New Damietta',
  'تونس وبحيرة قارون': 'Tunis Village & Lake Qarun',
};

const PROPERTY_TYPE_EN_MAP: Record<string, string> = {
  الكل: 'All',
  'شقة مفروشة': 'Furnished Apt',
  'شقة فاضية': 'Unfurnished Apt',
  شاليه: 'Chalet',
  فيلا: 'Villa',
  استوديو: 'Studio',
};

const ROLE_EN_MAP: Record<string, string> = {
  الكل: 'All',
  'مالك مباشر': 'Direct Owner',
  'مكتب / وسيط': 'Broker / Agency',
};

const AMENITY_EN_MAP: Record<AmenityId, string> = {
  ac: 'Air Conditioning',
  wifi: 'High-Speed Wi-Fi',
  'free-beach-access': 'Free Beach & Passes',
  'pets-allowed': 'Pets Allowed',
  beachfront: 'Beachfront (1st Row)',
  'sea-view': 'Sea View',
  pool: 'Compound Pools',
  family: 'Families Only',
  'youth-allowed': 'Youth Allowed',
  'mixed-guests': 'Families & Youth',
  elevator: 'Elevator',
  garden: 'Private Garden',
  parking: 'Parking Space',
  'generator-solar': 'Backup Generator / Solar',
  'fiber-work': 'Fiber Internet / Remote Work',
  'near-services': 'Near Supermarkets & Pharmacy',
};

const BOOKING_STATUS_EN_MAP: Record<BookingStatus, string> = {
  pending: 'Under Review',
  pending_verification: 'Awaiting Verification',
  approved: 'Preliminarily Approved',
  payment_submitted: 'Receipt Submitted',
  confirmed: 'Confirmed',
  modified: 'Modified',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
  expired: 'Expired',
};

const TICKET_CATEGORY_EN_MAP: Record<SupportTicketCategory, string> = {
  inquiry: 'General Inquiry',
  booking_modify: 'Modify Booking',
  booking_cancel: 'Cancel Booking',
  complaint: 'Complaint / Feedback',
  technical: 'Technical Issue',
};

const TICKET_STATUS_EN_MAP: Record<SupportTicketStatus, string> = {
  open: 'Under Review',
  replied: 'Replied',
  closed: 'Closed',
};

const VERIFICATION_DOC_EN_MAP: Record<VerificationDocumentType, string> = {
  'national-id': 'National ID Card',
  'resort-card': 'Resort / Owners Card',
  'ownership-contract': 'Ownership / Lease Contract',
  authorization: 'Owner Authorization Letter',
};

export function formatCurrency(amount: number, lang: AppLanguage): string {
  const rounded = Math.round(amount);
  return lang === 'en'
    ? `${rounded.toLocaleString('en-US')} EGP`
    : `${rounded.toLocaleString('ar-EG')} ج.م`;
}

export function formatNum(value: number, lang: AppLanguage): string {
  return value.toLocaleString(lang === 'en' ? 'en-US' : 'ar-EG');
}

export function formatDateLocale(isoDate: string, lang: AppLanguage): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return lang === 'en' ? `${y}-${m}-${d}` : `${d}/${m}/${y}`;
}

export function formatDateTimeLocale(isoString: string, lang: AppLanguage): string {
  try {
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) return isoString;
    return dt.toLocaleString(lang === 'en' ? 'en-US' : 'ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

export function localizeGovernorate(gov: string, lang: AppLanguage): string {
  if (lang !== 'en') return gov;
  return GOV_EN_MAP[gov] ?? gov;
}

export function localizeCity(city: string, lang: AppLanguage): string {
  if (lang !== 'en') return city;
  return CITY_EN_MAP[city] ?? city;
}

export function localizePropertyType(type: string, lang: AppLanguage): string {
  if (lang !== 'en') return type;
  return PROPERTY_TYPE_EN_MAP[type] ?? type;
}

export function localizeAdvertiserRole(role: string, lang: AppLanguage): string {
  if (lang !== 'en') return role;
  return ROLE_EN_MAP[role] ?? role;
}

export function localizeAmenity(id: AmenityId, lang: AppLanguage): string {
  if (lang === 'en') {
    return AMENITY_EN_MAP[id] ?? id;
  }
  return AMENITIES.find((a) => a.id === id)?.label ?? id;
}

export function localizePriceUnit(
  property: Pick<Chalet, 'propertyType'>,
  lang: AppLanguage,
  short = false
): string {
  const monthly = isMonthlyOnlyProperty(property);
  if (lang === 'en') {
    if (short) return monthly ? 'month' : 'night';
    return monthly ? 'Monthly Rent' : 'Per Night';
  }
  if (short) return monthly ? 'شهرياً' : 'لليلة';
  return monthly ? 'إيجار شهري' : 'سعر الليلة';
}

export function localizeGuestPolicy(policy: GuestPolicyFilter, lang: AppLanguage): string {
  if (lang === 'en') {
    if (policy === 'family') return 'Families Only';
    if (policy === 'youth') return 'Youth Allowed';
    if (policy === 'mixed') return 'Families & Youth';
    return 'All Guests';
  }
  if (policy === 'family') return 'عائلات فقط';
  if (policy === 'youth') return 'شباب مسموح';
  if (policy === 'mixed') return 'مختلط (عائلات وشباب)';
  return 'جميع الفئات';
}

export function localizeProximity(prox: ProximityFilter, lang: AppLanguage): string {
  if (lang === 'en') {
    if (prox === 'beachfront') return 'Beachfront (1st Row)';
    if (prox === 'sea-view') return 'Sea View';
    if (prox === 'compound-pool') return 'Compound with Pools';
    return 'Any Location';
  }
  if (prox === 'beachfront') return 'صف أول على البحر';
  if (prox === 'sea-view') return 'رؤية بحر';
  if (prox === 'compound-pool') return 'داخل كمبوند بحمامات سباحة';
  return 'أي موقع';
}

export function localizeBookingStatus(status: BookingStatus, lang: AppLanguage): string {
  if (lang === 'en') return BOOKING_STATUS_EN_MAP[status] ?? status;
  switch (status) {
    case 'pending':
      return 'قيد المراجعة';
    case 'pending_verification':
      return 'بانتظار المراجعة';
    case 'approved':
      return 'موافقة مبدئية';
    case 'payment_submitted':
      return 'تم رفع الإيصال';
    case 'confirmed':
      return 'مؤكد';
    case 'modified':
      return 'معدّل';
    case 'completed':
      return 'مكتمل';
    case 'cancelled':
      return 'ملغى';
    case 'rejected':
      return 'مرفوض';
    case 'expired':
      return 'منتهي الصلاحية';
    default:
      return status;
  }
}

export function localizeTicketCategory(cat: SupportTicketCategory, lang: AppLanguage): string {
  if (lang === 'en') return TICKET_CATEGORY_EN_MAP[cat] ?? cat;
  switch (cat) {
    case 'inquiry':
      return 'استفسار عام';
    case 'booking_modify':
      return 'طلب تعديل حجز';
    case 'booking_cancel':
      return 'طلب إلغاء حجز';
    case 'complaint':
      return 'شكوى أو ملاحظة';
    case 'technical':
      return 'مشكلة تقنية';
    default:
      return 'استفسار';
  }
}

export function localizeTicketStatus(status: SupportTicketStatus, lang: AppLanguage): string {
  if (lang === 'en') return TICKET_STATUS_EN_MAP[status] ?? status;
  switch (status) {
    case 'open':
      return 'قيد المراجعة';
    case 'replied':
      return 'تم الرد';
    case 'closed':
      return 'مغلق';
    default:
      return status;
  }
}

export function localizeVerificationDocType(
  docType: VerificationDocumentType,
  lang: AppLanguage
): string {
  if (lang === 'en') return VERIFICATION_DOC_EN_MAP[docType] ?? docType;
  switch (docType) {
    case 'national-id':
      return 'بطاقة رقم قومي';
    case 'resort-card':
      return 'كارنيه قرية / اتحاد ملاك';
    case 'ownership-contract':
      return 'عقد ملكية أو إيجار موثق';
    case 'authorization':
      return 'تفويض رسمي من المالك';
    default:
      return docType;
  }
}

export function localizeSubscriptionPlan(
  plan: SubscriptionPlan,
  lang: AppLanguage
): SubscriptionPlan {
  if (lang !== 'en') return plan;
  if (plan.id === 'free') {
    return {
      ...plan,
      name: 'Free Starter Plan',
      badge: 'Try & Start',
      priorityLabel: 'Standard Search Visibility',
      features: [
        'Publish 1 unit for free with zero subscription fees',
        'Monthly availability calendar with iCal (.ics) sync',
        'Automatic trip cost calculator & direct WhatsApp contact',
      ],
    };
  }
  if (plan.id === 'starter') {
    return {
      ...plan,
      name: 'Individual Owner Plan (Starter)',
      badge: 'For Individual Owners',
      priorityLabel: 'Featured + Verified Badge',
      features: [
        'Publish up to 5 active properties simultaneously',
        'Enable "Featured Listing" badge & priority account verification',
        'Monthly calendar & automatic iCal availability sync',
      ],
    };
  }
  if (plan.id === 'pro') {
    return {
      ...plan,
      name: 'Pro Broker Plan (Pro)',
      badge: 'Most Popular for Brokers',
      priorityLabel: 'Dedicated Catalog + Analytics',
      features: [
        'Publish up to 10 listings across resorts and coastal cities',
        'Dedicated catalog link (/b/:slug) with zero competitor ads',
        'Qualified AI leads board & 24h protected hold requests',
        'Verified Agency & Featured badges with search boost',
      ],
    };
  }
  if (plan.id === 'enterprise') {
    return {
      ...plan,
      name: 'Enterprise & Property Management',
      badge: 'For Agencies & Companies',
      priorityLabel: 'Top Priority + Co-Brokering',
      features: [
        'Publish up to 20 units (chalets, villas & apartments)',
        'Full private catalog + Broker Co-Brokering network',
        'Instant Webhook alerts + qualified lead CRM',
        'Verified & Featured badges with smart pricing & view insights',
      ],
    };
  }
  return plan;
}
