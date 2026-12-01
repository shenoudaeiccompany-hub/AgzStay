import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Lock,
  Mail,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import type { RouteSection } from '@/types/chalet';
import { useLanguage } from '@/utils/useLanguage';

interface LegalPageProps {
  onNavigate: (section: RouteSection) => void;
}

const SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() ||
  'support@agzstay.com';
const SUPPORT_WHATSAPP =
  (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined)?.replace(/\D/g, '') || '';

export function PrivacyPolicyPage({ onNavigate }: LegalPageProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const BackArrow = isEn ? ArrowLeft : ArrowRight;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-200/80 bg-white px-4 py-2 text-xs font-bold text-[#0B3954] shadow-2xs transition hover:border-[#D4A373]"
      >
        <BackArrow className="h-4 w-4" />
        <span>{isEn ? 'Back to Home' : 'العودة للرئيسية'}</span>
      </button>

      <article className="mt-6 rounded-3xl border border-stone-200/80 bg-white p-6 shadow-xs sm:p-10">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0B3954] text-[#D4A373]">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <span className="text-xs font-bold text-[#D4A373]">
              {isEn ? 'AgzStay Legal & Data Protection' : 'الخصوصية وحماية البيانات — AgzStay'}
            </span>
            <h1 className="text-2xl font-bold text-[#0B3954] sm:text-3xl">
              {isEn ? 'Privacy Policy' : 'سياسة الخصوصية وحماية البيانات'}
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-[#4B5563]">
          {isEn
            ? 'AgzStay respects your privacy and limits personal data collection strictly to what is required to operate our Egyptian classified rental directory, protect users, and connect tenants with verified advertisers.'
            : 'تحترم منصة AgzStay (إجازة ستاي) خصوصيتك وتلتزم بحماية بياناتك الشخصية واستخدامها فقط في تشغيل دليل الإعلانات العقارية والتواصل المباشر وتأمين تجربة المستخدمين.'}
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-[#1F2937]">
          <section className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-5">
            <h2 className="text-base font-bold text-[#0B3954]">
              {isEn ? '1. Data We Collect' : '١. البيانات التي نجمعها'}
            </h2>
            <ul className="mt-2.5 list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-[#4B5563] sm:text-sm">
              <li>
                {isEn
                  ? 'Account details provided by advertisers or guests (name, phone/WhatsApp number, email, advertiser type).'
                  : 'بيانات الحساب التي يقدّمها المعلن أو المستأجر (الاسم، رقم الهاتف/واتساب، البريد الإلكتروني، صفة المعلن).'}
              </li>
              <li>
                {isEn
                  ? 'Listing details, photos, pricing, and availability calendars published voluntarily by owners and brokers.'
                  : 'بيانات الوحدات العقارية، الصور، الأسعار، وتقويم التوافر التي يضيفها الملاك والمكاتب بإرادتهم.'}
              </li>
              <li>
                {isEn
                  ? 'Verification documents and subscription transfer receipts stored strictly in private access-controlled buckets for admin review only.'
                  : 'مستندات التوثيق وإيصالات التحويل وتُحفظ في مساحات تخزين خاصة ومقيّدة الصلاحيات لمراجعة الإدارة فقط.'}
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-5">
            <h2 className="text-base font-bold text-[#0B3954]">
              {isEn ? '2. How Your Data Is Used & Protected' : '٢. كيف نستخدم بياناتك ونحميها'}
            </h2>
            <ul className="mt-2.5 list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-[#4B5563] sm:text-sm">
              <li>
                {isEn
                  ? 'Advertiser phone numbers are shielded against automated scraping and revealed only upon explicit user action and rate-limited server checks.'
                  : 'أرقام هواتف المعلنين محمية ضد السحب الآلي ولا تظهر للزوار إلا عبر زر «إظهار الرقم» أو «واتساب» وبضوابط حماية على الخادم.'}
              </li>
              <li>
                {isEn
                  ? 'We never sell personal contact lists to third-party telemarketers or ad networks.'
                  : 'لا نقوم ببيع أو مشاركة بياناتك الهاتفية أو البريدية مع أي جهات تسويقية خارجية.'}
              </li>
              <li>
                {isEn
                  ? 'Aggregated anonymous counters (listing views, phone reveals, WhatsApp clicks) help advertisers evaluate unit performance.'
                  : 'تُستخدم إحصائيات التفاعل المجمعة (مشاهدات، كشف الرقم، نقرات واتساب) لمساعدة المعلن على متابعة أداء وحداته فقط.'}
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-5">
            <h2 className="text-base font-bold text-[#0B3954]">
              {isEn ? '3. Analytics, Local Preferences & Your Rights' : '٣. التحليلات والتفضيلات وحقوقك'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#4B5563] sm:text-sm">
              {isEn
                ? 'We store local preferences (such as language, saved favorites, and active search filters) in browser storage for faster browsing. You can request profile updates, unit deletion, or account removal at any time via support.'
                : 'يتم حفظ التفضيلات الأساسية (مثل اللغة، المفضلة، وفلاتر البحث) في متصفحك لتسريع التصفح. يحق لك في أي وقت طلب تعديل بياناتك، إخفاء وحداتك، أو حذف حسابك بالتواصل مع الدعم الفني.'}
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200/70 pt-5 text-xs text-[#6B7280]">
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex items-center gap-1.5 font-bold text-[#0B3954] hover:underline"
            >
              <Mail className="h-4 w-4 text-[#D4A373]" />
              <span dir="ltr">{SUPPORT_EMAIL}</span>
            </a>
            {SUPPORT_WHATSAPP && (
              <a
                href={`https://wa.me/${SUPPORT_WHATSAPP}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:underline"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{isEn ? 'Support WhatsApp' : 'واتساب الدعم'}</span>
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('terms')}
            className="font-bold text-[#0B3954] hover:underline"
          >
            {isEn ? 'Read Terms & Disclaimer →' : 'اقرأ شروط الاستخدام وإخلاء المسؤولية ←'}
          </button>
        </div>
      </article>
    </main>
  );
}

export function TermsOfUsePage({ onNavigate }: LegalPageProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const BackArrow = isEn ? ArrowLeft : ArrowRight;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-200/80 bg-white px-4 py-2 text-xs font-bold text-[#0B3954] shadow-2xs transition hover:border-[#D4A373]"
      >
        <BackArrow className="h-4 w-4" />
        <span>{isEn ? 'Back to Home' : 'العودة للرئيسية'}</span>
      </button>

      <article className="mt-6 rounded-3xl border border-stone-200/80 bg-white p-6 shadow-xs sm:p-10">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0B3954] text-[#D4A373]">
            <FileText className="h-5 w-5" />
          </span>
          <div>
            <span className="text-xs font-bold text-[#D4A373]">
              {isEn ? 'AgzStay Classifieds Terms & Safety' : 'شروط الاستخدام وإخلاء المسؤولية — AgzStay'}
            </span>
            <h1 className="text-2xl font-bold text-[#0B3954] sm:text-3xl">
              {isEn ? 'Terms of Use & Disclaimer' : 'الشروط والأحكام وإخلاء المسؤولية'}
            </h1>
          </div>
        </div>

        {/* Highlighted Legal Disclaimer Box */}
        <div
          role="note"
          className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm leading-relaxed text-amber-950"
        >
          <div className="flex items-center gap-2 font-bold text-amber-900">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" />
            <span>
              {isEn
                ? 'Explicit Marketplace Classifieds Disclaimer'
                : 'إخلاء مسؤولية صريح — منصة إعلانات مبوبة وتواصل مباشر'}
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed sm:text-sm">
            {isEn
              ? 'AgzStay is strictly an online rental classifieds directory connecting property seekers directly with property owners and real estate brokers via WhatsApp/phone. AgzStay does NOT process rental deposits, does NOT hold escrow funds, is NOT a party to any rental contract, and assumes ZERO financial or legal liability for any cash, InstaPay, or bank transfers made outside the platform.'
              : 'منصة AgzStay (إجازة ستاي) هي منصة إعلانات عقارية مبوبة تُسهّل البحث والتواصل المباشر بين المستأجرين والمُلاك والمكاتب العقارية عبر واتساب والهاتف. المنصة لا تستلم مبالغ جدية حجز أو تأمينات بالنيابة عن المعلنين، وليست طرفاً في عقود الإيجار، ولا تتحمل أي مسؤولية قانونية أو مالية عن أي تحويلات نقدية أو بنكية أو إنستاباي تتم خارج المنصة بين الطرفين.'}
          </p>
        </div>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-[#1F2937]">
          <section className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#0B3954]">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>
                {isEn
                  ? '1. Golden Safety Rules Before Paying Any Deposit'
                  : '١. قواعد الأمان قبل دفع أي عربون أو مبلغ مالي'}
              </span>
            </h2>
            <ul className="mt-2.5 list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-[#4B5563] sm:text-sm">
              <li>
                {isEn
                  ? 'Inspect the unit physically or request a live video tour showing current unit details before transferring any deposit.'
                  : 'عاين الوحدة فعلياً أو اطلب معاينة فيديو مباشرة تُظهر تفاصيل الوحدة قبل تحويل أي مبلغ مالي.'}
              </li>
              <li>
                {isEn
                  ? 'Verify the advertiser identity (National ID, resort ownership card, or written owner authorization) and sign a clear rental receipt or contract.'
                  : 'تأكد من هوية المعلن (بطاقة الرقم القومي، كارنيه القرية أو تفويض المالك) واحصل على إيصال أو عقد إيجار واضح.'}
              </li>
              <li>
                {isEn
                  ? 'Prefer accounts carrying the "Verified" badge and report any suspicious behavior immediately using the "Report Unit" button.'
                  : 'فضّل الحسابات الحاملة لشارة «موثّق»، وأبلغ فوراً عبر زر «الإبلاغ عن مخالفة» إذا لاحظت أي بيانات غير مطابقة.'}
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-5">
            <h2 className="text-base font-bold text-[#0B3954]">
              {isEn ? '2. Advertiser Obligations & Anti-Spam Rules' : '٢. التزامات المعلنين وجودة الإعلانات'}
            </h2>
            <ul className="mt-2.5 list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-[#4B5563] sm:text-sm">
              <li>
                {isEn
                  ? 'Advertisers must publish accurate pricing, real unit photos, and up-to-date availability calendars.'
                  : 'يلتزم المالك أو الوسيط بنشر أسعار حقيقية وصور مطابقة للوحدة وتحديث تقويم التوافر بانتظام.'}
              </li>
              <li>
                {isEn
                  ? 'Duplicate listings for the same unit, misleading prices, or bait-and-switch behavior lead to listing removal and account suspension.'
                  : 'يُحظر تكرار نفس الإعلان أو وضع أسعار وهمية لجذب العملاء، ويترتب على ذلك إيقاف الإعلان أو تجميد حساب المعلن.'}
              </li>
              <li>
                {isEn
                  ? 'Paid subscription fees cover advertising placement, Featured badges, and broker catalog tools for 30 days and are separate from tenant-host rental agreements.'
                  : 'رسوم الباقات المدفوعة تخص خدمات النشر والتمييز وأدوات البروكر لمدة ٣٠ يوماً ولا تفرض أي عمولات على تعاملات الإيجار.'}
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#0B3954]">
              <CheckCircle2 className="h-4 w-4 text-[#D4A373]" />
              <span>{isEn ? '3. Moderation & Enforcement' : '٣. المراجعة والإيقاف الإداري'}</span>
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#4B5563] sm:text-sm">
              {isEn
                ? 'AgzStay administration reserves the right to hide inaccurate units, revoke verification badges, or suspend advertiser accounts that violate safety rules or receive confirmed fraud reports.'
                : 'تحتفظ إدارة منصة AgzStay بحق إخفاء أي إعلان مخالف، سحب شارة التوثيق، أو تجميد حساب المعلن في حال ورود بلاغات مؤكدة أو الإخلال بشروط المنصة.'}
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200/70 pt-5 text-xs text-[#6B7280]">
          <button
            type="button"
            onClick={() => onNavigate('support')}
            className="font-bold text-[#0B3954] hover:underline"
          >
            {isEn ? 'Need help? Open Support Center' : 'هل لديك استفسار؟ افتح مركز الدعم'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('privacy')}
            className="font-bold text-[#0B3954] hover:underline"
          >
            {isEn ? 'Read Privacy Policy →' : 'اقرأ سياسة الخصوصية ←'}
          </button>
        </div>
      </article>
    </main>
  );
}
