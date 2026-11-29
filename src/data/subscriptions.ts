import type { SubscriptionPlan, SubscriptionPlanId, SubscriptionRecord } from '@/types/chalet';

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'free',
    name: 'الباقة المجانية',
    badge: 'للتجربة والبداية',
    price: 0,
    maxUnits: 1,
    isFeaturedEligible: false,
    priorityLabel: 'ظهور عادي في نتائج البحث',
    features: [
      'إضافة وحدة واحدة مجاناً بدون رسوم اشتراك',
      'تقويم توافر شهري مع مزامنة iCal (.ics)',
      'حاسبة تكلفة تلقائية وتواصل مباشر عبر واتساب',
    ],
  },
  {
    id: 'starter',
    name: 'باقة المالك الفردي (Starter)',
    badge: 'للملاك الأفراد',
    price: 500,
    maxUnits: 5,
    isFeaturedEligible: true,
    priorityLabel: 'شارة مميز + موثوق',
    features: [
      'نشر حتى ٥ وحدات عقارية في نفس الوقت',
      'تفعيل شارة «إعلان مميز» وأولوية توثيق حساب المالك',
      'تقويم توافر شهري ومزامنة تقويم iCal التلقائية',
    ],
  },
  {
    id: 'pro',
    name: 'باقة البروكر المحترف (Pro)',
    badge: 'الأكثر طلباً للوسطاء',
    price: 800,
    maxUnits: 10,
    isFeaturedEligible: true,
    priorityLabel: 'كتالوج خاص + إحصائيات',
    features: [
      'نشر حتى ١٠ وحدات بمختلف المدن والقرى السياحية',
      'رابط كتالوج خاص (/b/:slug) بدون إعلانات منافسين',
      'لوحة استفسارات العملاء الجادين والحجز المبدئي ٢٤ ساعة',
      'شارة «مكتب موثّق» و«إعلان مميز» وأولوية ظهور بالبحث',
    ],
  },
  {
    id: 'enterprise',
    name: 'باقة الشركات وإدارة الأملاك (Enterprise)',
    badge: 'للشركات والكيانات الكبرى',
    price: 1500,
    maxUnits: 20,
    isFeaturedEligible: true,
    priorityLabel: 'أولوية قصوى + شبكة الترشيح',
    features: [
      'نشر حتى ٢٠ وحدة (شاليهات، فيلات، شقق مفروشة وفاضية)',
      'كتالوج خاص متكامل + شبكة الترشيح المتبادل بين البروكرز',
      'تنبيهات Webhook الفورية + إدارة استفسارات العملاء الجادين',
      'شارة «موثّق ومُميز» وتقارير تسعير ومشاهدات متقدمة',
    ],
  },
];

export function getSubscriptionPlanById(planId: SubscriptionPlanId | string): SubscriptionPlan {
  return SUBSCRIPTION_PLANS.find((p) => p.id === planId) ?? SUBSCRIPTION_PLANS[0];
}

export function normalizeEgyptianPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length === 12) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export function resolveOwnerQuota(
  ownerPhone: string,
  subscriptions: SubscriptionRecord[]
): {
  maxUnits: number;
  activePlan: SubscriptionPlan;
  activeSubscription: SubscriptionRecord | null;
  pendingSubscription: SubscriptionRecord | null;
  latestRejectedSubscription: SubscriptionRecord | null;
  subscriptionStatus: 'active' | 'pending' | 'rejected' | 'free';
} {
  const normalizedTarget = normalizeEgyptianPhone(ownerPhone);
  const matching = subscriptions
    .filter((s) => normalizeEgyptianPhone(s.ownerPhone) === normalizedTarget)
    .sort((a, b) => (b.createdAt > a.createdAt ? 1 : b.createdAt < a.createdAt ? -1 : 0));

  const activeSubs = matching
    .filter((s) => s.status === 'active')
    .sort((a, b) => b.maxUnits - a.maxUnits);

  const activeSubscription = activeSubs[0] ?? null;
  const pendingSubscription = matching.find((s) => s.status === 'pending') ?? null;
  const latestRejectedSubscription = matching.find((s) => s.status === 'rejected') ?? null;

  if (activeSubscription) {
    const plan = getSubscriptionPlanById(activeSubscription.planId);
    return {
      maxUnits: Math.max(plan.maxUnits, activeSubscription.maxUnits),
      activePlan: plan,
      activeSubscription,
      pendingSubscription,
      latestRejectedSubscription,
      subscriptionStatus: 'active',
    };
  }

  const freePlan = SUBSCRIPTION_PLANS[0];
  const subscriptionStatus = pendingSubscription
    ? 'pending'
    : latestRejectedSubscription
    ? 'rejected'
    : 'free';

  return {
    maxUnits: freePlan.maxUnits,
    activePlan: freePlan,
    activeSubscription: null,
    pendingSubscription,
    latestRejectedSubscription,
    subscriptionStatus,
  };
}
