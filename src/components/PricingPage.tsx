import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Sparkles,
  Upload,
  User,
  Wallet,
} from 'lucide-react';
import { SUBSCRIPTION_PLANS } from '@/data/subscriptions';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  fetchMyProfile,
  fetchPlansFromDb,
  getCurrentAuthUser,
  onAuthStateChange,
  sendPasswordResetEmail,
  signInWithEmailPassword,
  signInWithGoogleOAuth,
  signUpOwnerAccount,
  submitSubscriptionRequestRpc,
  uploadSubscriptionReceiptFile,
} from '@/services/agzstayRepository';
import type {
  AdvertiserTypeCode,
  AuthUserSummary,
  RouteSection,
  SubscriptionPlan,
  UserProfile,
} from '@/types/chalet';
import {
  formatCurrency,
  formatNum,
  localizeSubscriptionPlan,
} from '@/utils/i18nHelpers';
import { useLanguage } from '@/utils/useLanguage';

interface PricingPageProps {
  onNavigate: (section: RouteSection) => void;
  onSubscriptionSubmitted?: () => void;
}

const ADMIN_WALLET_INFO =
  (import.meta.env.VITE_SUBSCRIPTION_WALLET as string | undefined)?.trim() || '';

export function PricingPage({ onNavigate, onSubscriptionSubmitted }: PricingPageProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [plans, setPlans] = useState<SubscriptionPlan[]>(SUBSCRIPTION_PLANS);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);

  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  // Inline Supabase Auth state when user wants to subscribe while logged out
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authAdvType, setAuthAdvType] = useState<AdvertiserTypeCode>('owner');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState('');

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [walletCopied, setWalletCopied] = useState(false);

  const localizedPlans = useMemo(
    () => plans.map((p) => localizeSubscriptionPlan(p, lang)),
    [plans, lang]
  );

  const localizedSelectedPlan = useMemo(
    () => (selectedPlan ? localizeSubscriptionPlan(selectedPlan, lang) : null),
    [selectedPlan, lang]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [plansRes, user] = await Promise.all([fetchPlansFromDb(), getCurrentAuthUser()]);
        if (!active) return;
        if (plansRes.data && plansRes.data.length > 0) {
          setPlans(plansRes.data);
        }
        setAuthUser(user);
        if (user) {
          const profRes = await fetchMyProfile();
          if (active && profRes.data) setProfile(profRes.data);
        }
      } finally {
        if (active) setLoadingPlans(false);
      }
    };
    void init();

    const unsubscribe = onAuthStateChange((user) => {
      setAuthUser(user);
      if (user) {
        void fetchMyProfile().then((res) => {
          if (res.data) setProfile(res.data);
        });
      } else {
        setProfile(null);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleSelectPlan = (plan: SubscriptionPlan) => {
    setErrorMsg('');
    setSuccessMsg('');
    if (plan.id === 'free' || plan.price === 0) {
      onNavigate('owner');
      return;
    }
    setSelectedPlan(plan);
    window.setTimeout(() => {
      document.getElementById('subscription-checkout-box')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
  };

  const handleCopyWallet = async () => {
    if (!ADMIN_WALLET_INFO) return;
    try {
      await navigator.clipboard?.writeText(ADMIN_WALLET_INFO);
      setWalletCopied(true);
      window.setTimeout(() => setWalletCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleInlineAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setAuthMessage('');
    setAuthLoading(true);
    try {
      if (authMode === 'forgot') {
        const res = await sendPasswordResetEmail(authEmail, '/pricing');
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        setAuthMessage(
          isEn
            ? 'A password reset link has been sent to your email. Open it to set a new password, then sign in.'
            : 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني. افتح الرابط لإعادة تعيين كلمة المرور ثم سجّل الدخول.'
        );
        setAuthMode('login');
        return;
      }

      if (authMode === 'login') {
        const res = await signInWithEmailPassword(authEmail, authPassword);
        if (res.error || !res.data) {
          setErrorMsg(res.error ?? (isEn ? 'Could not sign in.' : 'تعذر تسجيل الدخول.'));
          return;
        }
        setAuthUser(res.data);
        const prof = await fetchMyProfile();
        if (prof.data) setProfile(prof.data);
      } else {
        if (authName.trim().length < 3) {
          setErrorMsg(
            isEn
              ? 'Please enter your full name (at least 3 characters).'
              : 'يرجى إدخال الاسم ثلاثياً على الأقل.'
          );
          return;
        }
        const res = await signUpOwnerAccount({
          email: authEmail,
          password: authPassword,
          name: authName,
          phone: authPhone,
          advertiserType: authAdvType,
        });
        if (res.error || !res.data) {
          setErrorMsg(res.error ?? (isEn ? 'Could not create account.' : 'تعذر إنشاء الحساب.'));
          return;
        }
        if (res.data.needsEmailConfirmation) {
          setAuthMessage(
            isEn
              ? 'Account created! Please confirm your email via the link sent to your inbox, then sign in to upload your receipt.'
              : 'تم إنشاء الحساب! يرجى تأكيد بريدك الإلكتروني عبر الرابط المرسل إليك ثم تسجيل الدخول لإرسال الإيصال.'
          );
          setAuthMode('login');
          return;
        }
        setAuthUser(res.data.user);
        const prof = await fetchMyProfile();
        if (prof.data) setProfile(prof.data);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;

    if (!authUser) {
      setErrorMsg(
        isEn
          ? 'Please sign in first to submit your subscription request.'
          : 'يجب تسجيل الدخول أولاً لإرسال طلب الاشتراك.'
      );
      return;
    }
    if (!receiptFile) {
      setErrorMsg(
        isEn
          ? 'Please attach the transfer receipt image to confirm your subscription request.'
          : 'يرجى إرفاق صورة إيصال التحويل لتأكيد طلب الاشتراك.'
      );
      return;
    }
    if (!isSupabaseConfigured) {
      setErrorMsg(
        isEn
          ? 'Database is not configured in this environment to upload the receipt.'
          : 'قاعدة البيانات غير مضبوطة في هذه البيئة لإتمام رفع الإيصال.'
      );
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      const uploadRes = await uploadSubscriptionReceiptFile(receiptFile);
      if (uploadRes.error || !uploadRes.data) {
        setErrorMsg(
          uploadRes.error ?? (isEn ? 'Could not upload receipt image.' : 'تعذر رفع صورة الإيصال.')
        );
        return;
      }

      const subRes = await submitSubscriptionRequestRpc(selectedPlan.id, uploadRes.data.path);
      if (subRes.error) {
        setErrorMsg(subRes.error);
        return;
      }

      const planLabel = localizedSelectedPlan?.name || selectedPlan.name;
      setSuccessMsg(
        isEn
          ? `Your subscription request for "${planLabel}" has been received! Our admin team will review your receipt and activate your plan & Featured badges shortly.`
          : `تم استلام طلب اشتراكك في "${selectedPlan.name}" بنجاح! سيقوم الأدمن بمراجعة الإيصال وتفعيل الباقة وظهور شارة "إعلان مميز" على وحداتك قريباً.`
      );
      setReceiptFile(null);
      onSubscriptionSubmitted?.();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto max-w-3xl text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-200/70 bg-white px-4 py-1 text-xs font-semibold text-[#1E3A5F] shadow-xs">
          <Crown className="h-3.5 w-3.5 text-[#C5A880]" />
          {isEn
            ? 'Professional Advertising Plans for Owners & Real Estate Brokers'
            : 'باقات الإعلان الاحترافية للمُلاك والمكاتب العقارية'}
        </span>
        <h1 className="mt-4 text-2xl font-bold text-[#1E3A5F] sm:text-4xl">
          {isEn
            ? 'Choose the Plan That Fits Your Portfolio'
            : 'اختر الباقة المناسبة لحجم محفظتك العقارية'}
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#6B7280] sm:text-base">
          {isEn ? (
            <>
              Start free with 1 unit, or upgrade to one of our three paid tiers (Individual Owner,
              Pro Broker, or Enterprise & Property Management) to unlock your dedicated catalog{' '}
              <span dir="ltr">/b/slug</span>, smart auto-responder, and iCal calendar sync with zero
              booking commissions.
            </>
          ) : (
            <>
              ابدأ مجاناً بوحدة واحدة، أو انتقل لإحدى الباقات المدفوعة الثلاث (المالك الفردي،
              البروكر المحترف، أو الشركات وإدارة الأملاك) لتحصل على كتالوج مستقل{' '}
              <span dir="ltr">/b/slug</span>، رد آلي ذكي، ومزامنة تقويم iCal بدون عمولات على
              حجوزاتك.
            </>
          )}
        </p>

        <div className="mt-6 grid grid-cols-1 gap-3 text-start sm:grid-cols-3">
          <div className="rounded-2xl border border-stone-200/70 bg-white p-3.5 shadow-2xs">
            <div className="text-xs font-extrabold text-[#1E3A5F]">
              {isEn ? '1. Individual Owner (5 Units)' : '١. باقة المالك الفردي (٥ وحدات)'}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#6B7280]">
              {isEn
                ? 'Ideal for chalet owners to highlight listings with a “Featured” badge and enable smart auto-replies for visitors.'
                : 'مثالية لمُلاك الشاليهات لإبراز الإعلانات بشارة «مُميز» وتفعيل الرد الآلي الذكي للزوار.'}
            </p>
          </div>
          <div className="rounded-2xl border border-[#C5A880] bg-[#FAF6F0]/70 p-3.5 shadow-2xs">
            <div className="text-xs font-extrabold text-[#1E3A5F]">
              {isEn ? '2. Pro Broker (10 Units)' : '٢. باقة البروكر المحترف (١٠ وحدات)'}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#6B7280]">
              {isEn
                ? 'Includes an ad-free dedicated catalog link, iCal sync, and access to the broker co-brokering network.'
                : 'تشمل رابط كتالوج مستقل بدون إعلانات منافسين، مزامنة iCal، وشبكة الترشيح المتبادل.'}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200/70 bg-white p-3.5 shadow-2xs">
            <div className="text-xs font-extrabold text-[#1E3A5F]">
              {isEn ? '3. Enterprise & Property Mgmt (20 Units)' : '٣. باقة الشركات وإدارة الأملاك (٢٠ وحدة)'}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#6B7280]">
              {isEn
                ? 'Top search & AI priority with instant Webhook alerts and qualified lead CRM tools.'
                : 'أعلى أولوية ظهور في البحث والذكاء الاصطناعي مع تنبيهات Webhook الفورية وإدارة العملاء.'}
            </p>
          </div>
        </div>
      </div>

      {/* 4 Minimalist Package Cards (Free Starter + 3 Paid Tiers) */}
      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        {localizedPlans.map((plan) => {
          const isPro = plan.id === 'pro';
          const isSelected = selectedPlan?.id === plan.id;
          return (
            <div
              key={plan.id}
              className={`flex flex-col rounded-2xl border bg-white p-6 shadow-xs transition hover:shadow-sm ${
                isSelected
                  ? 'border-[#1E3A5F] ring-2 ring-[#1E3A5F]/15'
                  : isPro
                  ? 'border-[#C5A880]'
                  : 'border-stone-200/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                    isPro
                      ? 'bg-[#C5A880] text-[#1F2937]'
                      : 'border border-stone-200/70 bg-[#FAF9F6] text-[#1E3A5F]'
                  }`}
                >
                  {plan.badge}
                </span>
                {plan.isFeaturedEligible && <Sparkles className="h-4 w-4 text-[#C5A880]" />}
              </div>

              <h2 className="mt-4 text-lg font-bold text-[#1F2937]">{plan.name}</h2>

              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="text-3xl font-bold text-[#1E3A5F]">
                  {formatCurrency(plan.price, lang)}
                </span>
                {plan.price > 0 && (
                  <span className="text-xs text-[#6B7280]">
                    {isEn ? '/ month' : '/ شهرياً'}
                  </span>
                )}
              </div>

              <div className="mt-4 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold text-[#1E3A5F]">
                {isEn
                  ? `Limit: ${formatNum(plan.maxUnits, lang)} ${plan.maxUnits === 1 ? 'listing' : 'listings'}`
                  : `الحد الأقصى: ${formatNum(plan.maxUnits, lang)} ${plan.maxUnits === 1 ? 'إعلان' : 'إعلانات'}`}
              </div>

              <ul className="mt-5 flex-1 space-y-3 text-xs text-[#6B7280]">
                {plan.features.map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span className="leading-relaxed">{feat}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                disabled={loadingPlans}
                onClick={() => handleSelectPlan(plan)}
                className={`mt-6 min-h-[44px] w-full rounded-xl px-4 py-2.5 text-xs font-bold shadow-xs transition disabled:opacity-60 ${
                  plan.price === 0
                    ? 'border border-[#1E3A5F] bg-white text-[#1E3A5F] hover:bg-[#FAF9F6]'
                    : isPro || isSelected
                    ? 'bg-[#1E3A5F] text-white hover:bg-[#172E4D]'
                    : 'bg-[#C5A880] text-[#1F2937] hover:bg-[#b5976d]'
                }`}
              >
                {plan.price === 0
                  ? isEn
                    ? 'Start Listing Free'
                    : 'ابدأ النشر مجاناً'
                  : isEn
                  ? 'Subscribe to This Plan'
                  : 'اشترك في هذه الباقة'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Clean Comparison Strip */}
      <section className="mt-10 overflow-hidden rounded-2xl border border-stone-200/70 bg-white shadow-xs">
        <div className="border-b border-stone-200/70 bg-[#FAF9F6] px-6 py-4">
          <h2 className="text-sm font-bold text-[#1E3A5F]">
            {isEn ? 'Quick Plan Comparison' : 'مقارنة سريعة بين الباقات'}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-start text-xs">
            <thead className="border-b border-stone-200/70 text-[#6B7280]">
              <tr>
                <th className="px-6 py-3.5 font-semibold">{isEn ? 'Feature' : 'الميزة'}</th>
                {localizedPlans.map((p) => (
                  <th key={p.id} className="px-4 py-3.5 font-bold text-[#1E3A5F]">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200/70 text-[#1F2937]">
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Monthly Fee' : 'قيمة الاشتراك'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5 font-bold text-[#1E3A5F]">
                    {p.price === 0
                      ? isEn
                        ? `Free (${formatCurrency(0, lang)})`
                        : `مجاناً (${formatCurrency(0, lang)})`
                      : formatCurrency(p.price, lang)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Ideal For' : 'الفئة المستهدفة'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5 text-[#4B5563]">
                    {isEn
                      ? p.id === 'free'
                        ? 'Individual Owner (1 unit)'
                        : p.id === 'starter'
                        ? 'Multi-unit Owner / Starter Broker'
                        : p.id === 'pro'
                        ? 'Pro Broker'
                        : 'Agencies & Property Management'
                      : p.id === 'free'
                      ? 'مالك فردي (وحدة واحدة)'
                      : p.id === 'starter'
                      ? 'مالك أكثر من وحدة / وسيط مبتدئ'
                      : p.id === 'pro'
                      ? 'بروكر محترف'
                      : 'شركات وإدارة أملاك'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Validity Period' : 'مدة صلاحية الباقة'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5 font-semibold text-[#1F2937]">
                    {p.price === 0
                      ? isEn
                        ? 'Unlimited for 1 unit'
                        : 'مفتوحة لوحدة واحدة'
                      : isEn
                      ? '30 days (monthly renewal)'
                      : '٣٠ يوماً (تُجدد شهرياً)'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Active Listings' : 'عدد الوحدات النشطة'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5 font-semibold">
                    {isEn
                      ? `${formatNum(p.maxUnits, lang)} ${p.maxUnits === 1 ? 'unit' : 'units'}`
                      : `${formatNum(p.maxUnits, lang)} ${p.maxUnits === 1 ? 'وحدة' : 'وحدات'}`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Promotional Perks & Priority' : 'المزايا الترويجية وأولوية الظهور'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5 text-[#6B7280]">
                    {p.isFeaturedEligible ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <Check className="h-4 w-4" />{' '}
                        {isEn ? `Featured • ${p.priorityLabel}` : `إعلان مميز • ${p.priorityLabel}`}
                      </span>
                    ) : (
                      <span>{p.priorityLabel}</span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Resort Ambassador Badge' : 'شارة خبير المنطقة المعتمد'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5">
                    {p.id === 'pro' || p.id === 'enterprise' ? (
                      <span className="inline-flex items-center gap-1 font-bold text-[#1E3A5F]">
                        <Check className="h-4 w-4 text-emerald-600" />{' '}
                        {isEn ? 'Eligible once verified' : 'مؤهّل بعد توثيق الحساب'}
                      </span>
                    ) : (
                      <span className="text-[#6B7280]">
                        {isEn ? 'Not included' : 'غير مشمولة'}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Open Renter Requests' : 'الطلبات المفتوحة من العملاء'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5">
                    {p.id === 'pro' || p.id === 'enterprise' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <Check className="h-4 w-4" />{' '}
                        {isEn ? 'Full access + Send offers' : 'متابعة كاملة + ترشيح وحدات'}
                      </span>
                    ) : (
                      <span className="text-[#6B7280]">
                        {isEn ? 'Basic view & offer' : 'مشاهدة أساسية وترشيح'}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Host Portal, Insights & Alerts' : 'لوحة المعلن، المؤشرات والتنبيهات'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5">
                    {p.id === 'enterprise' ? (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                        <Check className="h-4 w-4" />{' '}
                        {isEn
                          ? 'Catalog + Webhook + Co-Brokering + Market Insights'
                          : 'كتالوج + Webhook + Co-Brokering + مؤشرات السوق'}
                      </span>
                    ) : p.id === 'pro' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <Check className="h-4 w-4" />{' '}
                        {isEn
                          ? '/b/:slug Catalog + CRM + Instant Alerts'
                          : 'كتالوج /b/:slug + CRM + تنبيهات فورية'}
                      </span>
                    ) : (
                      <span className="text-[#6B7280]">
                        {isEn ? 'Portal alerts & availability stats' : 'تنبيهات البوابة ومؤشرات التوافر'}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Reviews & Verification' : 'التقييمات والتوثيق'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5 text-[#4B5563]">
                    {p.id === 'free'
                      ? isEn
                        ? 'Verified guest reviews'
                        : 'تقييمات الزوار الموثقة'
                      : isEn
                      ? 'Account verification + Verified reviews badge'
                      : 'توثيق حساب المعلن + شارة التقييمات الموثقة'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-[#6B7280]">
                  {isEn ? 'Support Level' : 'الدعم المتاح'}
                </td>
                {localizedPlans.map((p) => (
                  <td key={p.id} className="px-4 py-3.5 text-[#4B5563]">
                    {isEn
                      ? p.id === 'enterprise'
                        ? 'Direct priority enterprise support'
                        : p.id === 'pro'
                        ? 'Tech support & priority receipt review'
                        : 'Help center & support tickets'
                      : p.id === 'enterprise'
                      ? 'دعم مباشر وأولوية مراجعة للشركات'
                      : p.id === 'pro'
                      ? 'دعم فني وأولوية مراجعة الإيصالات'
                      : 'مركز الدعم وتذاكر المساعدة'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Paid Plan Checkout & Receipt Upload */}
      {localizedSelectedPlan && localizedSelectedPlan.price > 0 && (
        <section
          id="subscription-checkout-box"
          className="mx-auto mt-10 max-w-2xl rounded-2xl border border-[#C5A880] bg-white p-6 shadow-xs sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-4">
            <div>
              <h2 className="text-lg font-bold text-[#1E3A5F]">
                {isEn
                  ? `Activate ${localizedSelectedPlan.name} (${formatCurrency(localizedSelectedPlan.price, lang)})`
                  : `تفعيل ${localizedSelectedPlan.name} (${formatCurrency(localizedSelectedPlan.price, lang)})`}
              </h2>
              <p className="mt-1 text-xs text-[#6B7280]">
                {isEn
                  ? 'Transfer the plan amount and upload your receipt to activate your package and Featured badges.'
                  : 'حوّل قيمة الباقة ثم ارفع صورة الإيصال ليتم تفعيل باقتك وميزة الإعلان المميز.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPlan(null)}
              className="text-xs font-semibold text-[#6B7280] hover:text-[#1F2937]"
            >
              {isEn ? 'Change Plan' : 'تغيير الباقة'}
            </button>
          </div>

          <div className="mt-5 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#1E3A5F]">
              <Wallet className="h-4 w-4 text-[#C5A880]" />
              <span>
                {isEn
                  ? 'Official Transfer Details (InstaPay / E-Wallet)'
                  : 'بيانات التحويل الرسمية (إنستاباي / محفظة إلكترونية)'}
              </span>
            </div>

            {ADMIN_WALLET_INFO ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/70 bg-white px-3.5 py-2.5">
                <span className="font-mono text-sm font-bold text-[#1E3A5F]" dir="ltr">
                  {ADMIN_WALLET_INFO}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyWallet()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#FAF9F6] px-3 py-1 text-xs font-semibold text-[#1E3A5F] hover:bg-stone-100"
                >
                  {walletCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>{isEn ? 'Copied' : 'تم النسخ'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>{isEn ? 'Copy' : 'نسخ'}</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  {isEn
                    ? 'Wallet details are not set in environment config (VITE_SUBSCRIPTION_WALLET). Contact admin for the transfer account before uploading a receipt.'
                    : 'لم يتم ضبط بيانات المحفظة في إعدادات البيئة (VITE_SUBSCRIPTION_WALLET). تواصل مع الإدارة للحصول على رقم التحويل قبل إرسال الإيصال.'}
                </span>
              </div>
            )}
          </div>

          {successMsg ? (
            <div className="mt-6 space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <p className="text-sm font-bold text-emerald-900">{successMsg}</p>
              <button
                type="button"
                onClick={() => onNavigate('owner')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2 text-xs font-bold text-white hover:bg-[#172E4D]"
              >
                <Building2 className="h-4 w-4" />
                <span>{isEn ? 'Go to Host Portal' : 'الانتقال إلى بوابة المعلن'}</span>
              </button>
            </div>
          ) : !authUser ? (
            <div className="mt-6 rounded-2xl border border-stone-200/70 bg-[#FAF9F6] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1E3A5F]">
                  {authMode === 'forgot'
                    ? isEn
                      ? 'Reset Password'
                      : 'استعادة كلمة المرور'
                    : isEn
                    ? 'Sign in first to complete your subscription'
                    : 'سجّل دخولك أولاً لإتمام طلب الاشتراك'}
                </h3>
                <div className="flex rounded-xl border border-stone-200/70 bg-white p-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setErrorMsg('');
                      setAuthMessage('');
                    }}
                    className={`rounded-lg px-3 py-1 transition ${
                      authMode === 'login' ? 'bg-[#1E3A5F] text-white' : 'text-[#6B7280]'
                    }`}
                  >
                    {isEn ? 'Sign In' : 'تسجيل الدخول'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signup');
                      setErrorMsg('');
                      setAuthMessage('');
                    }}
                    className={`rounded-lg px-3 py-1 transition ${
                      authMode === 'signup' ? 'bg-[#1E3A5F] text-white' : 'text-[#6B7280]'
                    }`}
                  >
                    {isEn ? 'New Account' : 'حساب جديد'}
                  </button>
                </div>
              </div>

              {authMessage && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                  {authMessage}
                </div>
              )}

              <form onSubmit={handleInlineAuthSubmit} className="mt-4 space-y-3">
                {authMode === 'signup' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                        {isEn ? 'Name / Agency Name' : 'الاسم / اسم المكتب'}
                      </label>
                      <div className="relative">
                        <User className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={authName}
                          onChange={(e) => setAuthName(e.target.value)}
                          placeholder={isEn ? 'Karim Abdullah' : 'أ. كريم عبد الله'}
                          className="h-10 w-full rounded-xl border border-stone-200/70 bg-white pe-9 ps-3 text-xs text-[#1F2937]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                        {isEn ? 'Phone (WhatsApp)' : 'رقم الهاتف (واتساب)'}
                      </label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="tel"
                          required
                          dir="ltr"
                          value={authPhone}
                          onChange={(e) => setAuthPhone(e.target.value)}
                          placeholder="01012345678"
                          className="h-10 w-full rounded-xl border border-stone-200/70 bg-white pe-9 ps-3 text-start text-xs text-[#1F2937]"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                        {isEn ? 'Account Type' : 'صفة المعلن'}
                      </label>
                      <select
                        value={authAdvType}
                        onChange={(e) => setAuthAdvType(e.target.value as AdvertiserTypeCode)}
                        className="h-10 w-full rounded-xl border border-stone-200/70 bg-white px-3 text-xs font-semibold text-[#1F2937]"
                      >
                        <option value="owner">{isEn ? 'Direct Owner' : 'مالك مباشر'}</option>
                        <option value="broker">{isEn ? 'Broker / Agency' : 'مكتب / وسيط عقاري'}</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className={`grid grid-cols-1 gap-3 ${authMode === 'forgot' ? '' : 'sm:grid-cols-2'}`}>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                      {isEn ? 'Email Address' : 'البريد الإلكتروني'}
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        dir="ltr"
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="h-10 w-full rounded-xl border border-stone-200/70 bg-white pe-9 ps-3 text-left text-xs text-[#1F2937]"
                      />
                    </div>
                  </div>
                  {authMode !== 'forgot' && (
                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-[#6B7280]">
                          {isEn ? 'Password' : 'كلمة المرور'}
                        </label>
                        {authMode === 'login' && (
                          <button
                            type="button"
                            onClick={() => {
                              setAuthMode('forgot');
                              setErrorMsg('');
                              setAuthMessage('');
                            }}
                            className="text-[11px] font-semibold text-[#1E3A5F] hover:underline"
                          >
                            {isEn ? 'Forgot password?' : 'نسيت كلمة المرور؟'}
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="password"
                          required
                          minLength={6}
                          dir="ltr"
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          placeholder="••••••"
                          className="h-10 w-full rounded-xl border border-stone-200/70 bg-white pe-9 ps-3 text-left text-xs text-[#1F2937]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {errorMsg && (
                  <div
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                    role="alert"
                  >
                    {errorMsg}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
                  >
                    {authLoading && <RefreshCw className="h-4 w-4 animate-spin" />}
                    <span>
                      {authMode === 'forgot'
                        ? isEn
                          ? 'Send Reset Link'
                          : 'إرسال رابط الاستعادة'
                        : authMode === 'login'
                        ? isEn
                          ? 'Sign In to Upload Receipt'
                          : 'دخول لرفع الإيصال'
                        : isEn
                        ? 'Create Account & Continue'
                        : 'إنشاء الحساب والمتابعة'}
                    </span>
                  </button>
                  {authMode === 'forgot' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setErrorMsg('');
                      }}
                      className="min-h-[44px] rounded-xl border border-stone-200/70 bg-white px-4 py-2.5 text-xs font-semibold text-[#1E3A5F] hover:bg-stone-50"
                    >
                      {isEn ? 'Back to Sign In' : 'العودة للدخول'}
                    </button>
                  )}
                </div>

                {authMode !== 'forgot' && (
                  <button
                    type="button"
                    data-testid="pricing-google-oauth-btn"
                    disabled={authLoading}
                    onClick={async () => {
                      setErrorMsg('');
                      setAuthLoading(true);
                      const res = await signInWithGoogleOAuth('/pricing');
                      setAuthLoading(false);
                      if (res.error) setErrorMsg(res.error);
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-stone-200/80 bg-white px-4 py-2 text-xs font-bold text-[#1E3A5F] transition hover:border-[#C5A880] hover:bg-[#FAF9F6] disabled:opacity-60"
                  >
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#FAF6F0] text-xs font-extrabold text-[#1E3A5F]">
                      G
                    </span>
                    <span>
                      {isEn
                        ? 'Quick Sign In with Google to Attach Receipt'
                        : 'دخول سريع عبر Google لإرفاق الإيصال'}
                    </span>
                  </button>
                )}
                <p className="pt-2 text-center text-[11px] leading-relaxed text-[#6B7280]">
                  {isEn ? 'By creating an account or subscribing, you agree to the ' : 'بإنشاء الحساب أو الاشتراك، أنت توافق على '}
                  <button
                    type="button"
                    onClick={() => onNavigate('terms')}
                    className="font-bold text-[#1E3A5F] underline"
                  >
                    {isEn ? 'Terms & Disclaimer' : 'شروط الاستخدام وإخلاء المسؤولية'}
                  </button>{' '}
                  {isEn ? 'and ' : 'و'}
                  <button
                    type="button"
                    onClick={() => onNavigate('privacy')}
                    className="font-bold text-[#1E3A5F] underline"
                  >
                    {isEn ? 'Privacy Policy' : 'سياسة الخصوصية'}
                  </button>
                  .
                </p>
              </form>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3 text-xs text-[#1F2937]">
                <span className="font-bold text-[#1E3A5F]">
                  {isEn ? 'Signed-in account:' : 'الحساب المسجّل:'}
                </span>{' '}
                <span>{profile?.name || authUser.email}</span>
                {profile?.phone && (
                  <span className="ms-2 text-[#6B7280]" dir="ltr">
                    ({profile.phone})
                  </span>
                )}
              </div>

              <div>
                <label
                  htmlFor="sub-receipt"
                  className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
                >
                  {isEn
                    ? 'Transfer Receipt Image (uploaded securely in private storage)'
                    : 'صورة إيصال التحويل (تُرفع في مساحة خاصة وآمنة)'}
                </label>
                <label
                  htmlFor="sub-receipt"
                  className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-[#FAF9F6] p-6 text-center transition hover:border-[#1E3A5F]"
                >
                  <Upload className="h-6 w-6 text-[#1E3A5F]" />
                  <span className="text-xs font-semibold text-[#1F2937]">
                    {receiptFile
                      ? isEn
                        ? `Selected: ${receiptFile.name}`
                        : `تم اختيار: ${receiptFile.name}`
                      : isEn
                      ? 'Click to select your InstaPay or E-Wallet receipt (JPG / PNG / WebP / PDF)'
                      : 'اضغط لاختيار صورة إيصال إنستاباي أو المحفظة (JPG / PNG / WebP / PDF)'}
                  </span>
                  <input
                    id="sub-receipt"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="sr-only"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

              {errorMsg && (
                <div
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                  role="alert"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[48px] w-full rounded-xl bg-[#1E3A5F] px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#172E4D] disabled:opacity-60"
              >
                {submitting
                  ? isEn
                    ? 'Uploading receipt & submitting...'
                    : 'جاري رفع الإيصال وإرسال الطلب...'
                  : isEn
                  ? 'Submit Subscription for Review'
                  : 'إرسال طلب الاشتراك للمراجعة'}
              </button>
            </form>
          )}
        </section>
      )}

      <div className="mt-8 text-center text-xs text-[#6B7280]">
        <button
          type="button"
          onClick={() => onNavigate('terms')}
          className="font-semibold text-[#1E3A5F] hover:underline"
        >
          {isEn ? 'Terms & Marketplace Disclaimer' : 'شروط الاستخدام وإخلاء المسؤولية'}
        </button>
        <span className="mx-2 text-stone-300">•</span>
        <button
          type="button"
          onClick={() => onNavigate('privacy')}
          className="font-semibold text-[#1E3A5F] hover:underline"
        >
          {isEn ? 'Privacy Policy' : 'سياسة الخصوصية'}
        </button>
      </div>
    </main>
  );
}
