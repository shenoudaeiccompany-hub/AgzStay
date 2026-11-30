import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  BellRing,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Database,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  Headphones,
  History,
  Link2,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  CURATED_EGYPT_UNITS,
  EDITABLE_ADVERTISER_ROLES,
  EDITABLE_PROPERTY_TYPES,
  formatEGP,
  getPriceUnitLabel,
} from '@/data/chalets';
import {
  ALL_GOVERNORATE_NAMES,
  getAreasForCity,
  getCitiesForGovernorate,
} from '@/data/egyptLocations';
import {
  getSupabaseConfigStatus,
  isSupabaseConfigured,
  testSupabaseUnitsConnection,
  type SupabaseUnitsTestResult,
} from '@/lib/supabase';
import {
  adminReviewListingReportRpc,
  adminReviewOwnerVerificationRpc,
  adminReviewSubscriptionRpc,
  adminUpdateSupportTicketRpc,
  checkIsAdmin,
  deleteChaletRecord,
  dispatchWebhookAlert,
  fetchAdminAccessDiagnostic,
  fetchAdminAuditLogsPage,
  fetchAdminChaletContactsMap,
  fetchAdminSupportTicketsPage,
  fetchAllChaletsFromDb,
  fetchAllListingReportsAdmin,
  fetchAllOwnerVerificationsAdmin,
  fetchAllSubscriptionsAdmin,
  fetchMyWebhookConfig,
  insertChaletWithContact,
  isValidEgyptianMobile,
  linkLegacyOwner,
  onAuthStateChange,
  resolveReceiptPreviewUrl,
  resolveVerificationDocumentUrl,
  saveMyWebhookConfig,
  signInWithEmailPassword,
  signOutAuth,
  updateChaletWithContact,
  type AdminAccessDiagnostic,
} from '@/services/agzstayRepository';
import type {
  AdvertiserRoleLabel,
  AuditLogRecord,
  Chalet,
  ListingReportRecord,
  OwnerVerificationRecord,
  PropertyType,
  RouteSection,
  SubscriptionRecord,
  SupportTicketRecord,
  SupportTicketStatus,
  VerificationDocumentType,
} from '@/types/chalet';
import {
  buildWhatsAppPhoneUrl,
  formatArabicDate,
} from '@/utils/bookingPricing';
import {
  buildReportAlertSummary,
  buildSubscriptionAlertSummary,
  buildTelegramShareUrl,
  buildTicketAlertSummary,
  buildVerificationAlertSummary,
} from '@/utils/instantAlerts';

interface AdminDashboardProps {
  onNavigate?: (section: RouteSection) => void;
  onDataChanged?: () => void;
}

const VERIFICATION_DOC_LABELS: Record<VerificationDocumentType, string> = {
  'national-id': 'بطاقة رقم قومي',
  'resort-card': 'كارنيه قرية / اتحاد ملاك',
  'ownership-contract': 'عقد ملكية أو إيجار موثق',
  authorization: 'تفويض رسمي من المالك',
};

const QUICK_V2_SQL_HINT = `-- يرجى تنفيذ ملفات الترحيل الأمني بالترتيب في Supabase SQL Editor:
-- 1) 006_secure_v2.sql
-- 2) 007_maintenance_and_legacy_triggers_fix.sql
-- 3) 008_verification_reports_and_stats.sql
-- 4) 009_marketplace_enhancements.sql
-- 5) 010_ux_support_audit_and_booking_hardening.sql
-- وتعيين role = 'admin' لحساب المدير في جدول profiles.`;

export function AdminDashboard({ onNavigate, onDataChanged }: AdminDashboardProps) {
  const [authChecking, setAuthChecking] = useState(true);
  const [authState, setAuthState] = useState<{
    authenticated: boolean;
    isAdmin: boolean;
    email: string;
  }>({ authenticated: false, isAdmin: false, email: '' });
  const [accessDiagnostic, setAccessDiagnostic] = useState<AdminAccessDiagnostic | null>(null);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [activeTab, setActiveTab] = useState<
    'units' | 'subscriptions' | 'verifications' | 'reports' | 'tickets' | 'audit' | 'legacy'
  >('units');
  const [units, setUnits] = useState<Chalet[]>([]);
  const [visibleUnitsCount, setVisibleUnitsCount] = useState(20);
  const [legacyUserId, setLegacyUserId] = useState('');
  const [legacyPhone, setLegacyPhone] = useState('');
  const [linkingLegacy, setLinkingLegacy] = useState(false);
  const [unitContactsMap, setUnitContactsMap] = useState<Record<string, string>>({});
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [visibleSubsCount, setVisibleSubsCount] = useState(20);
  const [adminNotesBySubId, setAdminNotesBySubId] = useState<Record<string, string>>({});
  const [reviewingSubId, setReviewingSubId] = useState<string | null>(null);
  const [verifications, setVerifications] = useState<OwnerVerificationRecord[]>([]);
  const [verFilter, setVerFilter] = useState<'all' | 'pending' | 'verified' | 'unverified'>('all');
  const [rejectionReasonByVerId, setRejectionReasonByVerId] = useState<Record<string, string>>({});
  const [reviewingVerId, setReviewingVerId] = useState<string | null>(null);
  const [reports, setReports] = useState<ListingReportRecord[]>([]);
  const [reportFilter, setReportFilter] = useState<'all' | 'open' | 'resolved' | 'dismissed'>('all');
  const [reportNotesById, setReportNotesById] = useState<Record<string, string>>({});
  const [reviewingReportId, setReviewingReportId] = useState<string | null>(null);

  // Support tickets & Audit logs state
  const [supportTickets, setSupportTickets] = useState<SupportTicketRecord[]>([]);
  const [ticketsPage, setTicketsPage] = useState(0);
  const [hasMoreTickets, setHasMoreTickets] = useState(false);
  const [loadingMoreTickets, setLoadingMoreTickets] = useState(false);
  const [ticketFilter, setTicketFilter] = useState<'all' | SupportTicketStatus>('all');
  const [ticketReplyById, setTicketReplyById] = useState<Record<string, string>>({});
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditPage, setAuditPage] = useState(0);
  const [hasMoreAudit, setHasMoreAudit] = useState(false);
  const [loadingMoreAudit, setLoadingMoreAudit] = useState(false);
  const [auditEntityFilter, setAuditEntityFilter] = useState<
    'all' | 'booking' | 'support_ticket' | 'subscription' | 'profile'
  >('all');
  const [v010MissingWarning, setV010MissingWarning] = useState(false);

  const [v008MissingWarning, setV008MissingWarning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unitSearch, setUnitSearch] = useState('');
  const [subFilter, setSubFilter] = useState<'all' | 'pending' | 'active' | 'rejected'>('all');

  const [diagResult, setDiagResult] = useState<SupabaseUnitsTestResult | null>(null);
  const [testingDiag, setTestingDiag] = useState(false);
  const [seedingSamples, setSeedingSamples] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Quick Inline Unit Edit
  const [editingUnit, setEditingUnit] = useState<Chalet | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editPropertyType, setEditPropertyType] = useState<PropertyType>('شاليه');
  const [editAdvertiserRole, setEditAdvertiserRole] =
    useState<AdvertiserRoleLabel>('مالك مباشر');
  const [editGovernorate, setEditGovernorate] = useState('مطروح');
  const [editCity, setEditCity] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editManualCity, setEditManualCity] = useState(false);
  const [editManualArea, setEditManualArea] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  // Admin Webhook Instant Alerts config
  const [adminWebhookUrl, setAdminWebhookUrl] = useState('');
  const [adminWebhookEnabled, setAdminWebhookEnabled] = useState(false);
  const [savingAdminWebhook, setSavingAdminWebhook] = useState(false);
  const [testingAdminWebhook, setTestingAdminWebhook] = useState(false);
  const [showWebhookPanel, setShowWebhookPanel] = useState(false);

  // Receipt Preview Modal (Signed URL 3600s)
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [receiptPreviewTitle, setReceiptPreviewTitle] = useState('');
  const [copiedAlertKey, setCopiedAlertKey] = useState<string | null>(null);

  const handleCopyAlertSummary = async (key: string, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // ignore
    }
    setCopiedAlertKey(key);
    window.setTimeout(() => {
      setCopiedAlertKey((prev) => (prev === key ? null : prev));
    }, 2200);
  };

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setV008MissingWarning(false);
    setV010MissingWarning(false);
    try {
      const [
        unitsRes,
        subsRes,
        contactsMap,
        verRes,
        reportsRes,
        ticketsRes,
        auditRes,
        webhookRes,
      ] = await Promise.all([
        fetchAllChaletsFromDb(true),
        fetchAllSubscriptionsAdmin(),
        fetchAdminChaletContactsMap(),
        fetchAllOwnerVerificationsAdmin(),
        fetchAllListingReportsAdmin(),
        fetchAdminSupportTicketsPage(0, 20),
        fetchAdminAuditLogsPage(0, 25),
        fetchMyWebhookConfig(),
      ]);
      if (unitsRes.error) {
        setFeedback({ type: 'error', text: unitsRes.error });
      } else {
        setUnits(unitsRes.data ?? []);
      }
      setUnitContactsMap(contactsMap);
      if (!subsRes.error && subsRes.data) {
        setSubscriptions(subsRes.data);
      } else if (subsRes.error) {
        setFeedback({ type: 'error', text: subsRes.error });
      }

      if (!verRes.error && verRes.data) {
        setVerifications(verRes.data);
      }
      if (!reportsRes.error && reportsRes.data) {
        setReports(reportsRes.data);
      }
      if (verRes.error || reportsRes.error) {
        setV008MissingWarning(true);
      }

      if (!ticketsRes.error && ticketsRes.data) {
        setSupportTickets(ticketsRes.data.items);
        setHasMoreTickets(ticketsRes.data.hasMore);
        setTicketsPage(0);
      }
      if (!auditRes.error && auditRes.data) {
        setAuditLogs(auditRes.data.items);
        setHasMoreAudit(auditRes.data.hasMore);
        setAuditPage(0);
      }
      if (ticketsRes.error || auditRes.error) {
        setV010MissingWarning(true);
      }
      if (webhookRes.data) {
        setAdminWebhookUrl(webhookRes.data.webhookUrl);
        setAdminWebhookEnabled(webhookRes.data.isEnabled);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSaveAdminWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdminWebhook(true);
    try {
      const res = await saveMyWebhookConfig({
        webhookUrl: adminWebhookUrl,
        isEnabled: adminWebhookEnabled,
        events: ['subscription', 'inquiry', 'verification', 'report'],
      });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      if (res.data) {
        setAdminWebhookUrl(res.data.webhookUrl);
        setAdminWebhookEnabled(res.data.isEnabled);
      }
      setFeedback({ type: 'success', text: 'تم حفظ إعدادات Webhook للتنبيهات الفورية بنجاح.' });
    } finally {
      setSavingAdminWebhook(false);
    }
  };

  const handleTestAdminWebhook = async () => {
    setTestingAdminWebhook(true);
    try {
      const res = await dispatchWebhookAlert({
        eventType: 'subscription',
        title: 'اختبار تنبيه الإدارة الفوري — AgzStay',
        message: `إشعار تجريبي: لديك ${pendingSubsCount} اشتراكات معلقة و${pendingVerificationsCount} طلبات توثيق قيد المراجعة.`,
        webhookUrl: adminWebhookUrl || undefined,
      });
      if (!res.sent) {
        setFeedback({ type: 'error', text: res.error ?? 'تعذر إرسال التنبيه التجريبي.' });
        return;
      }
      setFeedback({ type: 'success', text: 'تم إرسال التنبيه التجريبي عبر Webhook بنجاح.' });
    } finally {
      setTestingAdminWebhook(false);
    }
  };

  const verifyAdminSession = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setAuthChecking(true);
      }
      try {
        const res = await checkIsAdmin();
        setAuthState(res);
        if (res.authenticated && res.isAdmin) {
          setAccessDiagnostic(null);
          await loadAdminData();
        } else if (res.authenticated && !res.isAdmin) {
          const diag = await fetchAdminAccessDiagnostic();
          setAccessDiagnostic(diag);
        } else {
          setAccessDiagnostic(null);
        }
      } finally {
        if (!options?.silent) {
          setAuthChecking(false);
        }
      }
    },
    [loadAdminData]
  );

  useEffect(() => {
    void verifyAdminSession();
    const unsubscribe = onAuthStateChange(() => {
      void verifyAdminSession({ silent: true });
    });
    return unsubscribe;
  }, [verifyAdminSession]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await signInWithEmailPassword(loginEmail, loginPassword);
      if (res.error || !res.data) {
        setLoginError(res.error ?? 'تعذر تسجيل الدخول.');
        return;
      }
      await verifyAdminSession({ silent: true });
    } finally {
      setLoginLoading(false);
    }
  };

  const handleAdminLogout = async () => {
    await signOutAuth();
    setAuthState({ authenticated: false, isAdmin: false, email: '' });
    setUnits([]);
    setSubscriptions([]);
    setLoginPassword('');
  };

  const handleRunDiagnostics = async () => {
    setTestingDiag(true);
    try {
      const res = await testSupabaseUnitsConnection();
      setDiagResult(res);
    } finally {
      setTestingDiag(false);
    }
  };

  const handleCopySqlHint = async () => {
    try {
      await navigator.clipboard?.writeText(QUICK_V2_SQL_HINT);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSeedSampleUnits = async () => {
    if (!isSupabaseConfigured) {
      setFeedback({ type: 'error', text: 'الاتصال بـ Supabase غير مضبوط في هذه البيئة.' });
      return;
    }
    setSeedingSamples(true);
    setFeedback(null);
    try {
      const existingTitles = new Set(units.map((u) => u.title.trim()));
      let insertedCount = 0;
      let skippedCount = 0;
      for (const sample of CURATED_EGYPT_UNITS) {
        if (existingTitles.has(sample.title.trim())) {
          skippedCount += 1;
          continue;
        }
        const res = await insertChaletWithContact(
          {
            title: sample.title,
            description: sample.description,
            governorate: sample.governorate,
            city: sample.city,
            areaOrVillage: sample.areaOrVillage,
            propertyType: sample.propertyType,
            advertiserRole: sample.advertiserRole,
            ownerName: sample.ownerName,
            ownerPhone: sample.ownerPhone ?? '01012345678',
            isFeatured: sample.isFeatured,
            depositType: sample.depositType,
            depositValue: sample.depositValue,
            pricePerNight: sample.pricePerNight,
            monthlyPrice: sample.monthlyPrice,
            bedrooms: sample.bedrooms,
            bathrooms: sample.bathrooms,
            areaSqm: sample.areaSqm,
            maxGuests: sample.maxGuests,
            images: sample.images,
            amenities: sample.amenities,
            blockedDates: sample.blockedDates,
            rules: sample.rules,
            availabilityStatus: 'active',
          },
          { allowAdminFeatured: true }
        );
        if (res.error) {
          setFeedback({ type: 'error', text: res.error });
          break;
        }
        insertedCount += 1;
      }
      if (insertedCount > 0) {
        setFeedback({
          type: 'success',
          text:
            skippedCount > 0
              ? `تم إدخال ${insertedCount} وحدة جديدة في جدول chalets (وتم تخطي ${skippedCount} موجودة مسبقاً).`
              : `تم إدخال ${insertedCount} وحدات مصرية متكاملة في جدول chalets وحفظ أرقامها في chalet_contacts.`,
        });
        await loadAdminData();
        onDataChanged?.();
      } else if (skippedCount > 0) {
        setFeedback({
          type: 'success',
          text: 'جميع الوحدات النموذجية (٩ وحدات) موجودة بالفعل في جدول chalets.',
        });
      }
    } finally {
      setSeedingSamples(false);
    }
  };

  const openEditUnitModal = (unit: Chalet) => {
    const gov = unit.governorate || ALL_GOVERNORATE_NAMES[0];
    const govCities = getCitiesForGovernorate(gov);
    const matchedCity = govCities.some((c) => c.name === unit.city);
    const cityAreas = matchedCity ? getAreasForCity(gov, unit.city) : [];
    const matchedArea = matchedCity && cityAreas.includes(unit.areaOrVillage);

    setEditingUnit(unit);
    setEditTitle(unit.title);
    setEditPrice(String(unit.pricePerNight));
    setEditPropertyType(unit.propertyType);
    setEditAdvertiserRole(unit.advertiserRole);
    setEditGovernorate(gov);
    setEditCity(unit.city);
    setEditArea(unit.areaOrVillage);
    setEditManualCity(!matchedCity && Boolean(unit.city));
    setEditManualArea(Boolean(unit.areaOrVillage) && (!matchedCity || !matchedArea));
  };

  const handleSaveAdminUnitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUnit) return;
    const numPrice = Number(editPrice);
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setFeedback({ type: 'error', text: 'يرجى إدخال سعر صحيح.' });
      return;
    }
    setSavingEdit(true);
    try {
      const res = await updateChaletWithContact(editingUnit.id, {
        title: editTitle.trim(),
        pricePerNight: numPrice,
        propertyType: editPropertyType,
        advertiserRole: editAdvertiserRole,
        governorate: editGovernorate,
        city: editCity.trim(),
        areaOrVillage: editArea.trim(),
      });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setEditingUnit(null);
      setFeedback({ type: 'success', text: 'تم تعديل الوحدة بنجاح.' });
      await loadAdminData();
      onDataChanged?.();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleFeatured = async (unit: Chalet) => {
    const res = await updateChaletWithContact(
      unit.id,
      { isFeatured: !unit.isFeatured },
      { allowAdminFeatured: true }
    );
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    await loadAdminData();
    onDataChanged?.();
  };

  const handleToggleUnitVisibility = async (unit: Chalet) => {
    const nextStatus = unit.availabilityStatus === 'active' ? 'hidden' : 'active';
    const res = await updateChaletWithContact(unit.id, { availabilityStatus: nextStatus });
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    await loadAdminData();
    onDataChanged?.();
  };

  const handleDeleteUnit = async (unit: Chalet) => {
    if (!window.confirm(`حذف "${unit.title}" نهائياً من جدول chalets؟`)) return;
    const res = await deleteChaletRecord(unit.id);
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setFeedback({ type: 'success', text: 'تم حذف الوحدة.' });
    await loadAdminData();
    onDataChanged?.();
  };

  const handlePreviewReceipt = async (sub: SubscriptionRecord) => {
    const res = await resolveReceiptPreviewUrl(sub.receiptPath, sub.receiptUrl);
    if (res.error || !res.data) {
      setFeedback({ type: 'error', text: res.error ?? 'تعذر فتح الإيصال.' });
      return;
    }
    setReceiptPreviewTitle(`${sub.ownerName} — ${sub.planName}`);
    setReceiptPreviewUrl(res.data);
  };

  const handleReviewSubscription = async (sub: SubscriptionRecord, approve: boolean) => {
    const note = adminNotesBySubId[sub.id]?.trim() || '';
    setReviewingSubId(sub.id);
    setFeedback(null);
    try {
      const res = await adminReviewSubscriptionRpc(sub.id, approve, note);
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        text: approve
          ? `تم اعتماد وتفعيل باقة "${sub.planName}" لـ ${sub.ownerName} وتمييز وحداته تلقائياً في قاعدة البيانات.`
          : `تم رفض طلب اشتراك ${sub.ownerName}.`,
      });
      await loadAdminData();
      onDataChanged?.();
    } finally {
      setReviewingSubId(null);
    }
  };

  const handleLinkLegacyOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = legacyUserId.trim();
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidPattern.test(trimmedId)) {
      setFeedback({
        type: 'error',
        text: 'يرجى إدخال معرّف UUID صحيح لحساب المستخدم في Supabase Auth.',
      });
      return;
    }
    if (!isValidEgyptianMobile(legacyPhone)) {
      setFeedback({
        type: 'error',
        text: 'يرجى إدخال رقم هاتف مصري صحيح يبدأ بـ 010 أو 011 أو 012 أو 015.',
      });
      return;
    }

    setLinkingLegacy(true);
    setFeedback(null);
    try {
      const res = await linkLegacyOwner(trimmedId, legacyPhone);
      if (res.error || !res.data) {
        setFeedback({ type: 'error', text: res.error ?? 'تعذر ربط الحساب بالوحدات القديمة.' });
        return;
      }
      setFeedback({
        type: 'success',
        text: `تم ربط الحساب بنجاح: ${res.data.linkedChalets} وحدة و ${res.data.linkedSubscriptions} اشتراك.`,
      });
      setLegacyUserId('');
      setLegacyPhone('');
      await loadAdminData();
      onDataChanged?.();
    } finally {
      setLinkingLegacy(false);
    }
  };

  const handlePreviewVerificationDoc = async (ver: OwnerVerificationRecord) => {
    const res = await resolveVerificationDocumentUrl(ver.documentPath);
    if (res.error || !res.data) {
      setFeedback({ type: 'error', text: res.error ?? 'تعذر فتح مستند التوثيق.' });
      return;
    }
    setReceiptPreviewTitle(`${ver.ownerName} — ${VERIFICATION_DOC_LABELS[ver.documentType]}`);
    setReceiptPreviewUrl(res.data);
  };

  const handleReviewVerification = async (
    ver: OwnerVerificationRecord,
    decision: 'verified' | 'unverified'
  ) => {
    const reason = rejectionReasonByVerId[ver.id]?.trim() || '';
    if (decision === 'unverified' && !reason) {
      setFeedback({
        type: 'error',
        text: 'يرجى كتابة سبب رفض طلب التوثيق ليظهر للمالك.',
      });
      return;
    }

    setReviewingVerId(ver.id);
    setFeedback(null);
    try {
      const res = await adminReviewOwnerVerificationRpc(ver.id, decision, reason);
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        text:
          decision === 'verified'
            ? `تم توثيق المعلن "${ver.ownerName}" وتفعيل شارة «معلن موثق» على جميع وحداته.`
            : `تم رفض طلب توثيق "${ver.ownerName}" وإبلاغه بالسبب.`,
      });
      await loadAdminData();
      onDataChanged?.();
    } finally {
      setReviewingVerId(null);
    }
  };

  const handleReviewReport = async (
    report: ListingReportRecord,
    action: 'dismiss' | 'resolve_keep' | 'hide_listing'
  ) => {
    const note = reportNotesById[report.id]?.trim() || '';
    setReviewingReportId(report.id);
    setFeedback(null);
    try {
      const res = await adminReviewListingReportRpc(report.id, action, note);
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        text:
          action === 'hide_listing'
            ? 'تم إخفاء الوحدة المخالفة من البحث وإغلاق البلاغ.'
            : action === 'resolve_keep'
            ? 'تمت مراجعة البلاغ وإبقاء الوحدة نشطة.'
            : 'تم تجاهل البلاغ وإغلاقه.',
      });
      await loadAdminData();
      onDataChanged?.();
    } finally {
      setReviewingReportId(null);
    }
  };

  const handleLoadMoreTickets = async () => {
    setLoadingMoreTickets(true);
    try {
      const nextPage = ticketsPage + 1;
      const res = await fetchAdminSupportTicketsPage(nextPage, 20);
      if (!res.error && res.data) {
        setSupportTickets((prev) => [...prev, ...res.data!.items]);
        setHasMoreTickets(res.data.hasMore);
        setTicketsPage(nextPage);
      }
    } finally {
      setLoadingMoreTickets(false);
    }
  };

  const handleUpdateTicketStatus = async (
    ticket: SupportTicketRecord,
    nextStatus: SupportTicketStatus
  ) => {
    const replyText = (ticketReplyById[ticket.id] ?? ticket.adminReply ?? '').trim();
    if (nextStatus === 'replied' && !replyText) {
      setFeedback({
        type: 'error',
        text: 'يرجى كتابة نص الرد أولاً قبل إرسال الرد للمستخدم.',
      });
      return;
    }

    setUpdatingTicketId(ticket.id);
    setFeedback(null);
    try {
      const res = await adminUpdateSupportTicketRpc(ticket.id, nextStatus, replyText);
      if (res.error || !res.data) {
        setFeedback({ type: 'error', text: res.error ?? 'تعذر تحديث تذكرة الدعم.' });
        return;
      }
      setSupportTickets((prev) => prev.map((t) => (t.id === res.data!.id ? res.data! : t)));
      setFeedback({
        type: 'success',
        text: `تم تحديث حالة التذكرة ${ticket.ticketCode || ''} بنجاح.`,
      });
    } finally {
      setUpdatingTicketId(null);
    }
  };

  const handleLoadMoreAuditLogs = async () => {
    setLoadingMoreAudit(true);
    try {
      const nextPage = auditPage + 1;
      const res = await fetchAdminAuditLogsPage(nextPage, 25);
      if (!res.error && res.data) {
        setAuditLogs((prev) => [...prev, ...res.data!.items]);
        setHasMoreAudit(res.data.hasMore);
        setAuditPage(nextPage);
      }
    } finally {
      setLoadingMoreAudit(false);
    }
  };

  const unitTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of units) {
      map.set(u.id, u.title);
    }
    return map;
  }, [units]);

  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    if (!q) return units;
    return units.filter((u) => {
      const phone = unitContactsMap[u.id] ?? '';
      return `${u.title} ${u.governorate} ${u.city} ${u.areaOrVillage} ${u.ownerName} ${phone}`
        .toLowerCase()
        .includes(q);
    });
  }, [unitContactsMap, unitSearch, units]);

  const filteredSubscriptions = useMemo(() => {
    if (subFilter === 'all') return subscriptions;
    return subscriptions.filter((s) => s.status === subFilter);
  }, [subFilter, subscriptions]);

  const filteredVerifications = useMemo(() => {
    if (verFilter === 'all') return verifications;
    return verifications.filter((v) => v.status === verFilter);
  }, [verFilter, verifications]);

  const filteredReports = useMemo(() => {
    if (reportFilter === 'all') return reports;
    return reports.filter((r) => r.status === reportFilter);
  }, [reportFilter, reports]);

  const filteredTickets = useMemo(() => {
    if (ticketFilter === 'all') return supportTickets;
    return supportTickets.filter((t) => t.status === ticketFilter);
  }, [supportTickets, ticketFilter]);

  const filteredAuditLogs = useMemo(() => {
    if (auditEntityFilter === 'all') return auditLogs;
    return auditLogs.filter((l) => l.entityType === auditEntityFilter);
  }, [auditEntityFilter, auditLogs]);

  const pendingSubsCount = subscriptions.filter((s) => s.status === 'pending').length;
  const pendingVerificationsCount = verifications.filter((v) => v.status === 'pending').length;
  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const openTicketsCount = supportTickets.filter((t) => t.status === 'open').length;

  if (authChecking) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 items-center justify-center px-4 py-16">
        <div className="inline-flex items-center gap-2 rounded-2xl border border-stone-200/70 bg-white px-6 py-4 text-sm font-bold text-[#1E3A5F] shadow-xs">
          <RefreshCw className="h-4 w-4 animate-spin text-[#C5A880]" />
          <span>جاري التحقق من صلاحية الإدارة...</span>
        </div>
      </main>
    );
  }

  // Real Supabase Auth Login Gate
  if (!authState.authenticated) {
    return (
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-stone-200/70 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E3A5F] text-white">
            <Lock className="h-6 w-6 text-[#C5A880]" />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-[#1E3A5F]">تسجيل دخول الإدارة</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280]">
            سجّل الدخول بحساب المدير المعتمد في Supabase Auth (`profiles.role = &apos;admin&apos;`).
          </p>

          <form onSubmit={handleAdminLogin} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                البريد الإلكتروني للمدير
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  dir="ltr"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="admin@agzstay.com"
                  className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] pl-3 pr-10 text-left text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                كلمة المرور
              </label>
              <input
                id="admin-password"
                type="password"
                required
                dir="ltr"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••"
                className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-left text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
              />
            </div>

            {loginError && (
              <div
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
                role="alert"
              >
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
            >
              {loginLoading && <RefreshCw className="h-4 w-4 animate-spin" />}
              <span>{loginLoading ? 'جاري التحقق...' : 'دخول إلى لوحة الإدارة'}</span>
            </button>
          </form>
        </div>
      </main>
    );
  }

  // Logged in, but NOT an admin
  if (!authState.isAdmin) {
    return (
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-red-200 bg-white p-7 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-[#1F2937]">هذا الحساب لا يملك صلاحية الإدارة</h1>
          <p className="mt-2 text-sm leading-relaxed text-[#6B7280]">
            الحساب المسجّل حالياً (<span dir="ltr">{authState.email}</span>) غير مصرح له بالدخول إلى لوحة الإدارة.
          </p>

          {accessDiagnostic && (
            <div className="mt-4 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-3 text-xs text-[#4B5563]">
              {accessDiagnostic.errorMessage ? (
                <p className="font-medium text-red-700">
                  تعذر التحقق من جدول الصلاحيات في قاعدة البيانات. يرجى التأكد من تطبيق الترحيل الأمني على Supabase.
                </p>
              ) : accessDiagnostic.profileExists ? (
                <p>
                  الدور الحالي لهذا الحساب في قاعدة البيانات:{' '}
                  <strong className="text-[#1E3A5F]">
                    {accessDiagnostic.currentRole ?? 'غير محدد'}
                  </strong>{' '}
                  (المطلوب: <strong className="text-[#1E3A5F]">admin</strong>).
                </p>
              ) : (
                <p>
                  هذا الحساب غير مضاف بعد كحساب مدير في جدول الصلاحيات.
                </p>
              )}
              <div className="mt-2 space-y-1 border-t border-stone-200/70 pt-2 text-[11px] text-[#6B7280]">
                {getSupabaseConfigStatus().urlHost && (
                  <p>
                    المشروع المتصل:{' '}
                    <span dir="ltr" className="font-mono text-[#1E3A5F]">
                      {getSupabaseConfigStatus().urlHost}
                    </span>
                  </p>
                )}
                {accessDiagnostic.userId && (
                  <p>
                    معرّف الصف في جدول profiles:{' '}
                    <span dir="ltr" className="font-mono text-[#1E3A5F]">
                      {accessDiagnostic.userId}
                    </span>
                  </p>
                )}
              </div>
              <p className="mt-1.5 text-[11px] text-[#6B7280]">
                يمكن لمالك المشروع ترقية الحساب إلى مدير من لوحة تحكم Supabase ثم الضغط على «إعادة التحقق».
              </p>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void verifyAdminSession()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#C5A880] px-5 py-2.5 text-xs font-bold text-[#1F2937] hover:bg-[#b5976d]"
            >
              <RefreshCw className="h-4 w-4" />
              <span>إعادة التحقق من الصلاحية</span>
            </button>
            <button
              type="button"
              onClick={() => void handleAdminLogout()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#172E4D]"
            >
              <LogOut className="h-4 w-4" />
              <span>تسجيل الخروج</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (onNavigate) {
                  onNavigate('home');
                } else {
                  window.location.assign('/');
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-5 py-2.5 text-xs font-bold text-[#1E3A5F] hover:bg-slate-100"
            >
              <span>العودة للرئيسية</span>
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200/70 bg-white p-5 shadow-xs">
        <div>
          <h1 className="text-2xl font-bold text-[#1E3A5F]">لوحة تحكم الأدمن — AgzStay</h1>
          <p className="mt-1 text-xs text-[#6B7280]">
            مسجّل كمدير (<span dir="ltr">{authState.email}</span>) • إدارة الوحدات ومراجعة إيصالات الباقات المحمية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={testingDiag}
            onClick={() => void handleRunDiagnostics()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3.5 py-2 text-xs font-semibold text-[#1E3A5F] hover:bg-slate-100"
          >
            <Database className="h-4 w-4 text-[#C5A880]" />
            <span>{testingDiag ? 'جاري الفحص...' : 'فحص الاتصال بـ Supabase'}</span>
          </button>

          <button
            type="button"
            disabled={seedingSamples}
            onClick={() => void handleSeedSampleUnits()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#C5A880] px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#b5976d] disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            <span>{seedingSamples ? 'جاري الإدخال...' : 'إدخال ٩ وحدات مصرية متكاملة'}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadAdminData()}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-white px-3.5 py-2 text-xs font-semibold text-[#1F2937] hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            onClick={() => void handleAdminLogout()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            <LogOut className="h-4 w-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>

      {/* Diagnostics Result */}
      {diagResult && (
        <div
          className={`mt-4 rounded-2xl border p-4 text-xs ${
            diagResult.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">
              {diagResult.ok
                ? `الاتصال ناجح: جدول chalets يحتوي على ${diagResult.count} وحدة، وجداول subscriptions و plans ${
                    diagResult.subscriptionsOk ? `متاحة (${diagResult.subscriptionsCount ?? 0})` : 'تحتاج مراجعة'
                  }.`
                : `تنبيه الاتصال: ${diagResult.error ?? 'تعذر الوصول للجدول'}`}
            </span>
            <button
              type="button"
              onClick={() => void handleCopySqlHint()}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F]"
            >
              {sqlCopied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{sqlCopied ? 'تم النسخ' : 'نسخ ملاحظة الترحيل SQL'}</span>
            </button>
          </div>
        </div>
      )}

      {v008MissingWarning && (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
          تنبيه: جداول ودوال التوثيق والبلاغات الجديدة تتطلب تشغيل ملف الترحيل{' '}
          <code className="font-mono">008_verification_reports_and_stats.sql</code> في Supabase SQL Editor لتفعيلها بالكامل.
        </div>
      )}

      {v010MissingWarning && (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
          تنبيه: جداول ودوال تذاكر الدعم وسجل التدقيق والحجز المحدث تتطلب تشغيل ملف الترحيل{' '}
          <code className="font-mono">010_ux_support_audit_and_booking_hardening.sql</code> في Supabase SQL Editor.
        </div>
      )}

      {feedback && (
        <div
          className={`mt-4 flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-bold ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Instant Operational Alerts & Webhook Trigger Bar */}
      {(pendingSubsCount > 0 ||
        pendingVerificationsCount > 0 ||
        openReportsCount > 0 ||
        openTicketsCount > 0) && (
        <div
          data-testid="admin-instant-alerts-banner"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C5A880] bg-[#FAF6F0] px-4 py-3.5 text-xs shadow-xs"
          role="status"
        >
          <div className="flex items-start gap-2.5">
            <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A5F]" />
            <div>
              <span className="font-bold text-[#1E3A5F]">
                تنبيهات فورية تحتاج لمراجعة الإدارة:
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {pendingSubsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('subscriptions')}
                    className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F] shadow-2xs hover:bg-stone-50"
                  >
                    {pendingSubsCount.toLocaleString('ar-EG')} إيصال اشتراك جديد ←
                  </button>
                )}
                {pendingVerificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('verifications')}
                    className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 shadow-2xs hover:bg-stone-50"
                  >
                    {pendingVerificationsCount.toLocaleString('ar-EG')} طلب توثيق معلق ←
                  </button>
                )}
                {openReportsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('reports')}
                    className="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 shadow-2xs hover:bg-red-100"
                  >
                    {openReportsCount.toLocaleString('ar-EG')} بلاغ مفتوح ←
                  </button>
                )}
                {openTicketsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('tickets')}
                    className="rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 shadow-2xs hover:bg-amber-100"
                  >
                    {openTicketsCount.toLocaleString('ar-EG')} تذكرة دعم ←
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const latestPendingSub = subscriptions.find((s) => s.status === 'pending');
              const latestPendingVer = verifications.find((v) => v.status === 'pending');
              const latestOpenReport = reports.find((r) => r.status === 'open');
              const latestOpenTicket = supportTickets.find((t) => t.status === 'open');
              const quickSummary = latestPendingSub
                ? buildSubscriptionAlertSummary(latestPendingSub)
                : latestPendingVer
                ? buildVerificationAlertSummary(latestPendingVer)
                : latestOpenReport
                ? buildReportAlertSummary(
                    latestOpenReport,
                    latestOpenReport.chaletTitle || unitTitleById.get(latestOpenReport.chaletId)
                  )
                : latestOpenTicket
                ? buildTicketAlertSummary(latestOpenTicket)
                : '';
              const quickLabel = latestPendingSub
                ? 'تليجرام أحدث إيصال'
                : latestPendingVer
                ? 'تليجرام أحدث توثيق'
                : latestOpenReport
                ? 'تليجرام أحدث بلاغ'
                : 'تليجرام أحدث تذكرة';
              if (!quickSummary) return null;
              return (
                <div
                  data-testid="admin-alert-quick-actions"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <a
                    href={buildTelegramShareUrl(quickSummary)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                  >
                    <Send className="h-3 w-3" />
                    <span>{quickLabel}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyAlertSummary('banner-quick', quickSummary)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F] hover:bg-stone-50"
                  >
                    {copiedAlertKey === 'banner-quick' ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-[#C5A880]" />
                    )}
                    <span>{copiedAlertKey === 'banner-quick' ? 'تم النسخ' : 'نسخ الملخص'}</span>
                  </button>
                </div>
              );
            })()}
            <button
              type="button"
              onClick={() => setShowWebhookPanel((prev) => !prev)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#1E3A5F] hover:bg-stone-50"
            >
              <Send className="h-3.5 w-3.5 text-[#C5A880]" />
              <span>{showWebhookPanel ? 'إخفاء إعداد Webhook' : 'تنبيهات Webhook الفورية'}</span>
            </button>
          </div>
        </div>
      )}

      {(showWebhookPanel ||
        (pendingSubsCount === 0 &&
          pendingVerificationsCount === 0 &&
          openReportsCount === 0 &&
          openTicketsCount === 0)) && (
        <div className="mt-4 rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-[#C5A880]" />
              <span className="text-xs font-bold text-[#1E3A5F]">
                ربط تنبيهات الإدارة الفورية (Webhook: سلاك / ديسكورد / تليجرام عبر الخادم)
              </span>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#1F2937]">
              <input
                type="checkbox"
                checked={adminWebhookEnabled}
                onChange={(e) => setAdminWebhookEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#1E3A5F]"
              />
              <span>تفعيل</span>
            </label>
          </div>
          <form onSubmit={handleSaveAdminWebhook} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              dir="ltr"
              value={adminWebhookUrl}
              onChange={(e) => setAdminWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="h-10 flex-1 rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-3 text-left text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingAdminWebhook}
              className="h-10 shrink-0 rounded-xl bg-[#1E3A5F] px-4 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
            >
              {savingAdminWebhook ? 'جاري الحفظ...' : 'حفظ رابط التنبيه'}
            </button>
            <button
              type="button"
              disabled={testingAdminWebhook}
              onClick={() => void handleTestAdminWebhook()}
              className="h-10 shrink-0 rounded-xl border border-[#C5A880] bg-[#FAF6F0] px-4 text-xs font-bold text-[#1E3A5F] hover:bg-[#C5A880]/15 disabled:opacity-60"
            >
              {testingAdminWebhook ? 'جاري الإرسال...' : 'إرسال تنبيه تجريبي'}
            </button>
          </form>
        </div>
      )}

      {/* Main Navigation Tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-stone-200/70 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('units')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
            activeTab === 'units'
              ? 'bg-[#1E3A5F] text-white shadow-xs'
              : 'bg-white text-[#1F2937] hover:bg-slate-100'
          }`}
        >
          <Building2 className="h-4 w-4" />
          <span>إدارة الوحدات ({units.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('subscriptions')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
            activeTab === 'subscriptions'
              ? 'bg-[#1E3A5F] text-white shadow-xs'
              : 'bg-white text-[#1F2937] hover:bg-slate-100'
          }`}
        >
          <Crown className="h-4 w-4 text-[#C5A880]" />
          <span>اشتراكات الباقات ({subscriptions.length})</span>
          {pendingSubsCount > 0 && (
            <span className="rounded-full bg-[#C5A880] px-2 py-0.5 text-[11px] font-bold text-[#1F2937]">
              {pendingSubsCount} جديد
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('verifications')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
            activeTab === 'verifications'
              ? 'bg-[#1E3A5F] text-white shadow-xs'
              : 'bg-white text-[#1F2937] hover:bg-slate-100'
          }`}
        >
          <BadgeCheck className="h-4 w-4 text-[#C5A880]" />
          <span>توثيق الملاك ({verifications.length})</span>
          {pendingVerificationsCount > 0 && (
            <span className="rounded-full bg-[#C5A880] px-2 py-0.5 text-[11px] font-bold text-[#1F2937]">
              {pendingVerificationsCount} معلق
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reports')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
            activeTab === 'reports'
              ? 'bg-[#1E3A5F] text-white shadow-xs'
              : 'bg-white text-[#1F2937] hover:bg-slate-100'
          }`}
        >
          <Flag className="h-4 w-4 text-[#C5A880]" />
          <span>البلاغات ({reports.length})</span>
          {openReportsCount > 0 && (
            <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
              {openReportsCount} مفتوح
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tickets')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
            activeTab === 'tickets'
              ? 'bg-[#1E3A5F] text-white shadow-xs'
              : 'bg-white text-[#1F2937] hover:bg-slate-100'
          }`}
        >
          <Headphones className="h-4 w-4 text-[#C5A880]" />
          <span>تذاكر الدعم ({supportTickets.length})</span>
          {openTicketsCount > 0 && (
            <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
              {openTicketsCount} بانتظار الرد
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
            activeTab === 'audit'
              ? 'bg-[#1E3A5F] text-white shadow-xs'
              : 'bg-white text-[#1F2937] hover:bg-slate-100'
          }`}
        >
          <History className="h-4 w-4 text-[#C5A880]" />
          <span>سجل التدقيق ({auditLogs.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('legacy')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
            activeTab === 'legacy'
              ? 'bg-[#1E3A5F] text-white shadow-xs'
              : 'bg-white text-[#1F2937] hover:bg-slate-100'
          }`}
        >
          <Link2 className="h-4 w-4 text-[#C5A880]" />
          <span>ربط الملاك القدامى</span>
        </button>
      </div>

      {/* Tab 1: Units Management */}
      {activeTab === 'units' && (
        <section className="mt-6 space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={unitSearch}
              onChange={(e) => {
                setUnitSearch(e.target.value);
                setVisibleUnitsCount(20);
              }}
              placeholder="ابحث بالعنوان، المحافظة، اسم المعلن أو الهاتف..."
              className="h-11 w-full rounded-xl border border-stone-200/70 bg-white pl-3 pr-10 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:outline-none sm:text-sm"
            />
          </div>

          {loading && units.length === 0 ? (
            <div className="space-y-3" aria-busy="true">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-24 animate-pulse rounded-2xl border border-stone-200/70 bg-white p-4"
                />
              ))}
            </div>
          ) : filteredUnits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-[#6B7280]">
              لا توجد وحدات مطابقة في جدول chalets حالياً.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredUnits.slice(0, visibleUnitsCount).map((unit) => {
                const isHidden = unit.availabilityStatus !== 'active';
                const contactPhone = unitContactsMap[unit.id];
                return (
                  <div
                    key={unit.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs lg:flex-row lg:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            isHidden
                              ? 'bg-slate-100 text-[#6B7280]'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {isHidden ? 'مخفية' : 'نشطة'}
                        </span>
                        <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E3A5F]">
                          {unit.propertyType}
                        </span>
                        <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                          {unit.advertiserRole}
                        </span>
                        {unit.isFeatured && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#C5A880] px-2.5 py-0.5 text-[11px] font-bold text-[#1F2937]">
                            <Sparkles className="h-3 w-3" />
                            إعلان مميز
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-[#1F2937]">{unit.title}</h3>
                      <p className="text-xs text-[#6B7280]">
                        {[unit.governorate, unit.city, unit.areaOrVillage].filter(Boolean).join(' • ')}{' '}
                        | {unit.ownerName}
                        {contactPhone ? ` (${contactPhone})` : ''} |{' '}
                        <strong className="text-[#1E3A5F]">
                          {formatEGP(unit.pricePerNight)} ({getPriceUnitLabel(unit)})
                        </strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleFeatured(unit)}
                        className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          unit.isFeatured
                            ? 'border-[#C5A880] bg-[#C5A880]/20 text-[#1E3A5F]'
                            : 'border-stone-200/70 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#C5A880]" />
                        <span>{unit.isFeatured ? 'إلغاء التمييز' : 'تمييز الإعلان'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditUnitModal(unit)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-slate-100"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>تعديل</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleUnitVisibility(unit)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {isHidden ? (
                          <>
                            <Eye className="h-3.5 w-3.5 text-emerald-600" />
                            <span>إظهار</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3.5 w-3.5 text-amber-600" />
                            <span>إخفاء</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteUnit(unit)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              {visibleUnitsCount < filteredUnits.length && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleUnitsCount((prev) => prev + 20)}
                    className="inline-flex min-h-[44px] items-center rounded-xl border border-stone-200/70 bg-white px-5 py-2 text-xs font-bold text-[#1E3A5F] hover:bg-stone-50"
                  >
                    عرض المزيد من الوحدات ({filteredUnits.length - visibleUnitsCount} متبقية)
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Subscriptions Review via `admin_review_subscription` RPC & Signed URLs */}
      {activeTab === 'subscriptions' && (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'pending', label: 'قيد المراجعة' },
                { id: 'active', label: 'مفعّلة' },
                { id: 'rejected', label: 'مرفوضة' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSubFilter(f.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  subFilter === f.id
                    ? 'bg-[#1E3A5F] text-white'
                    : 'border border-stone-200/70 bg-white text-[#1F2937] hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredSubscriptions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-[#6B7280]">
              لا توجد طلبات اشتراكات في هذا القسم.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSubscriptions.slice(0, visibleSubsCount).map((sub) => (
                <div
                  key={sub.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs sm:p-5"
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            sub.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : sub.status === 'rejected'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {sub.status === 'active'
                            ? 'مفعّلة'
                            : sub.status === 'rejected'
                            ? 'مرفوضة'
                            : sub.status === 'expired'
                            ? 'منتهية'
                            : 'قيد المراجعة'}
                        </span>
                        <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A5F]">
                          {sub.planName}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#1F2937]">
                        {sub.ownerName}
                        {sub.ownerPhone && (
                          <>
                            {' '}
                            — <span dir="ltr">{sub.ownerPhone}</span>
                          </>
                        )}
                      </h3>
                      <p className="text-xs text-[#6B7280]">
                        القيمة: <strong className="text-[#1E3A5F]">{formatEGP(sub.price)}</strong> • الحد
                        الأقصى: {sub.maxUnits} وحدات
                        {sub.expiresAt && ` • ينتهي في ${formatArabicDate(sub.expiresAt.slice(0, 10))}`}
                      </p>
                      {sub.adminNote && (
                        <p className="text-[11px] font-semibold text-[#1E3A5F]">
                          ملاحظة الإدارة: {sub.adminNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(sub.receiptPath || sub.receiptUrl) && (
                        <button
                          type="button"
                          onClick={() => void handlePreviewReceipt(sub)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-slate-100"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>معاينة الإيصال (رابط مؤقت)</span>
                        </button>
                      )}

                      {!sub.userId && (
                        <button
                          type="button"
                          onClick={() => {
                            setLegacyPhone(sub.ownerPhone || '');
                            setActiveTab('legacy');
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          <span>غير مربوط — اربط الحساب</span>
                        </button>
                      )}

                      {sub.status !== 'active' && (
                        <button
                          type="button"
                          disabled={reviewingSubId === sub.id}
                          onClick={() => void handleReviewSubscription(sub, true)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>اعتماد وتفعيل + تمييز الوحدات</span>
                        </button>
                      )}

                      <a
                        href={buildTelegramShareUrl(buildSubscriptionAlertSummary(sub))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>تليجرام</span>
                      </a>

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyAlertSummary(`sub-${sub.id}`, buildSubscriptionAlertSummary(sub))
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/80 bg-white px-3 py-1.5 text-xs font-bold text-[#1E3A5F] hover:bg-stone-50"
                      >
                        {copiedAlertKey === `sub-${sub.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-[#C5A880]" />
                        )}
                        <span>{copiedAlertKey === `sub-${sub.id}` ? 'تم النسخ' : 'نسخ الملخص'}</span>
                      </button>

                      {sub.ownerPhone && (
                        <a
                          href={buildWhatsAppPhoneUrl(
                            sub.ownerPhone,
                            `أهلاً بك يا ${sub.ownerName} بخصوص اشتراك باقة "${sub.planName}" على AgzStay.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>واتساب المعلن</span>
                        </a>
                      )}

                      {sub.status === 'pending' && (
                        <button
                          type="button"
                          disabled={reviewingSubId === sub.id}
                          onClick={() => void handleReviewSubscription(sub, false)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>رفض</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {sub.status === 'pending' && (
                    <div className="border-t border-stone-100 pt-3">
                      <input
                        type="text"
                        value={adminNotesBySubId[sub.id] ?? ''}
                        onChange={(e) =>
                          setAdminNotesBySubId((prev) => ({
                            ...prev,
                            [sub.id]: e.target.value,
                          }))
                        }
                        placeholder="ملاحظة اختيارية للمعلن عند القبول أو الرفض (p_note)..."
                        className="h-9 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              ))}

              {visibleSubsCount < filteredSubscriptions.length && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleSubsCount((prev) => prev + 20)}
                    className="inline-flex min-h-[44px] items-center rounded-xl border border-stone-200/70 bg-white px-5 py-2 text-xs font-bold text-[#1E3A5F] hover:bg-stone-50"
                  >
                    عرض المزيد من الاشتراكات ({filteredSubscriptions.length - visibleSubsCount} متبقي)
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Owner Verifications via `admin_review_owner_verification` & Signed URLs */}
      {activeTab === 'verifications' && (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'pending', label: 'قيد المراجعة' },
                { id: 'verified', label: 'موثقون' },
                { id: 'unverified', label: 'مرفوضون' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setVerFilter(f.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  verFilter === f.id
                    ? 'bg-[#1E3A5F] text-white'
                    : 'border border-stone-200/70 bg-white text-[#1F2937] hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredVerifications.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-[#6B7280]">
              لا توجد طلبات توثيق في هذا القسم حالياً.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredVerifications.map((ver) => (
                <div
                  key={ver.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs sm:p-5"
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            ver.status === 'verified'
                              ? 'bg-emerald-50 text-emerald-700'
                              : ver.status === 'unverified'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {ver.status === 'verified'
                            ? 'موثق'
                            : ver.status === 'unverified'
                            ? 'مرفوض'
                            : 'قيد المراجعة'}
                        </span>
                        <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A5F]">
                          {VERIFICATION_DOC_LABELS[ver.documentType]}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-[#1F2937]">
                        {ver.ownerName}
                        {ver.phone && (
                          <>
                            {' '}
                            — <span dir="ltr">{ver.phone}</span>
                          </>
                        )}
                      </h3>
                      <p className="text-xs text-[#6B7280]">
                        تاريخ التقديم: {formatArabicDate(ver.submittedAt.slice(0, 10))}
                        {ver.documentNumber && ` • رقم المستند: ${ver.documentNumber}`}
                      </p>
                      {ver.rejectionReason && (
                        <p className="text-[11px] font-semibold text-red-700">
                          سبب الرفض المسجل: {ver.rejectionReason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {ver.documentPath && (
                        <button
                          type="button"
                          onClick={() => void handlePreviewVerificationDoc(ver)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-slate-100"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>معاينة المستند (رابط مؤقت)</span>
                        </button>
                      )}

                      {ver.status !== 'verified' && (
                        <button
                          type="button"
                          disabled={reviewingVerId === ver.id}
                          onClick={() => void handleReviewVerification(ver, 'verified')}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>اعتماد وتفعيل «معلن موثق»</span>
                        </button>
                      )}

                      <a
                        href={buildTelegramShareUrl(buildVerificationAlertSummary(ver))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>تليجرام</span>
                      </a>

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyAlertSummary(`ver-${ver.id}`, buildVerificationAlertSummary(ver))
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/80 bg-white px-3 py-1.5 text-xs font-bold text-[#1E3A5F] hover:bg-stone-50"
                      >
                        {copiedAlertKey === `ver-${ver.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-[#C5A880]" />
                        )}
                        <span>{copiedAlertKey === `ver-${ver.id}` ? 'تم النسخ' : 'نسخ الملخص'}</span>
                      </button>

                      {ver.phone && (
                        <a
                          href={buildWhatsAppPhoneUrl(
                            ver.phone,
                            `أهلاً بك يا ${ver.ownerName} بخصوص طلب توثيق حسابك على AgzStay.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>واتساب</span>
                        </a>
                      )}

                      {ver.status !== 'unverified' && (
                        <button
                          type="button"
                          disabled={reviewingVerId === ver.id}
                          onClick={() => void handleReviewVerification(ver, 'unverified')}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>رفض التوثيق</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {ver.status !== 'unverified' && (
                    <div className="border-t border-stone-100 pt-3">
                      <input
                        type="text"
                        value={rejectionReasonByVerId[ver.id] ?? ''}
                        onChange={(e) =>
                          setRejectionReasonByVerId((prev) => ({
                            ...prev,
                            [ver.id]: e.target.value,
                          }))
                        }
                        placeholder="سبب الرفض (مطلوب فقط عند الضغط على رفض التوثيق)..."
                        className="h-9 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 4: Listing Violation Reports via `admin_review_listing_report` */}
      {activeTab === 'reports' && (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'open', label: 'مفتوحة للمراجعة' },
                { id: 'resolved', label: 'تمت المعالجة' },
                { id: 'dismissed', label: 'مرفوضة / متجاهلة' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setReportFilter(f.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  reportFilter === f.id
                    ? 'bg-[#1E3A5F] text-white'
                    : 'border border-stone-200/70 bg-white text-[#1F2937] hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredReports.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-[#6B7280]">
              لا توجد بلاغات في هذا القسم حالياً.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((report) => {
                const resolvedTitle =
                  report.chaletTitle || unitTitleById.get(report.chaletId) || report.chaletId;
                return (
                  <div
                    key={report.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs sm:p-5"
                  >
                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              report.status === 'open'
                                ? 'bg-red-50 text-red-700'
                                : report.status === 'resolved'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-stone-100 text-[#6B7280]'
                            }`}
                          >
                            {report.status === 'open'
                              ? 'بلاغ مفتوح'
                              : report.status === 'resolved'
                              ? 'تمت المعالجة'
                              : 'تم التجاهل'}
                          </span>
                          <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A5F]">
                            {report.reason}
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-[#1F2937]">{resolvedTitle}</h3>
                        <p className="text-xs text-[#6B7280]">
                          معرّف الوحدة: <span dir="ltr">{report.chaletId}</span> • تاريخ البلاغ:{' '}
                          {formatArabicDate(report.createdAt.slice(0, 10))}
                        </p>
                        {report.details && (
                          <p className="rounded-xl bg-[#FAF9F6] px-3 py-2 text-xs leading-relaxed text-[#374151]">
                            {report.details}
                          </p>
                        )}
                        {report.adminNote && (
                          <p className="text-[11px] font-semibold text-[#1E3A5F]">
                            ملاحظة الإدارة: {report.adminNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={buildTelegramShareUrl(buildReportAlertSummary(report, resolvedTitle))}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>تليجرام</span>
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyAlertSummary(
                              `rep-${report.id}`,
                              buildReportAlertSummary(report, resolvedTitle)
                            )
                          }
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/80 bg-white px-3 py-1.5 text-xs font-bold text-[#1E3A5F] hover:bg-stone-50"
                        >
                          {copiedAlertKey === `rep-${report.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-[#C5A880]" />
                          )}
                          <span>{copiedAlertKey === `rep-${report.id}` ? 'تم النسخ' : 'نسخ الملخص'}</span>
                        </button>

                        {report.status === 'open' && (
                          <>
                            <button
                              type="button"
                              disabled={reviewingReportId === report.id}
                              onClick={() => void handleReviewReport(report, 'hide_listing')}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                              <span>إخفاء الوحدة وإغلاق البلاغ</span>
                            </button>

                            <button
                              type="button"
                              disabled={reviewingReportId === report.id}
                              onClick={() => void handleReviewReport(report, 'resolve_keep')}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>تمت المراجعة (إبقاء الوحدة)</span>
                            </button>

                            <button
                              type="button"
                              disabled={reviewingReportId === report.id}
                              onClick={() => void handleReviewReport(report, 'dismiss')}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200/70 bg-white px-3 py-1.5 text-xs font-semibold text-[#6B7280] hover:bg-slate-50 disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>تجاهل البلاغ</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {report.status === 'open' && (
                      <div className="border-t border-stone-100 pt-3">
                        <input
                          type="text"
                          value={reportNotesById[report.id] ?? ''}
                          onChange={(e) =>
                            setReportNotesById((prev) => ({
                              ...prev,
                              [report.id]: e.target.value,
                            }))
                          }
                          placeholder="ملاحظة إدارية اختيارية لحفظها مع سجل البلاغ..."
                          className="h-9 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 5: Customer Support Tickets via `admin_update_support_ticket` RPC */}
      {activeTab === 'tickets' && (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'open', label: 'قيد المراجعة' },
                { id: 'replied', label: 'تم الرد' },
                { id: 'closed', label: 'مغلقة' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTicketFilter(f.id)}
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  ticketFilter === f.id
                    ? 'bg-[#1E3A5F] text-white'
                    : 'border border-stone-200/70 bg-white text-[#1F2937] hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading && supportTickets.length === 0 ? (
            <div className="space-y-3" aria-busy="true">
              <div className="h-32 animate-pulse rounded-2xl border border-stone-200/70 bg-white" />
              <div className="h-32 animate-pulse rounded-2xl border border-stone-200/70 bg-white" />
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-[#6B7280]">
              لا توجد تذاكر دعم في هذا القسم حالياً.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTickets.map((ticket) => (
                <div
                  key={ticket.id}
                  className="space-y-3 rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            ticket.status === 'replied'
                              ? 'bg-emerald-50 text-emerald-700'
                              : ticket.status === 'closed'
                              ? 'bg-stone-100 text-stone-600'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {ticket.status === 'replied'
                            ? 'تم الرد'
                            : ticket.status === 'closed'
                            ? 'مغلق'
                            : 'قيد المراجعة'}
                        </span>
                        <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A5F]">
                          {ticket.category === 'booking_modify'
                            ? 'تعديل حجز'
                            : ticket.category === 'booking_cancel'
                            ? 'إلغاء حجز'
                            : ticket.category === 'complaint'
                            ? 'شكوى'
                            : ticket.category === 'technical'
                            ? 'مشكلة تقنية'
                            : 'استفسار'}
                        </span>
                        {ticket.ticketCode && (
                          <span dir="ltr" className="font-mono text-[11px] font-bold text-[#6B7280]">
                            {ticket.ticketCode}
                          </span>
                        )}
                        {ticket.bookingId && (
                          <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
                            حجز: #{ticket.bookingId.slice(0, 8).toUpperCase()}
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-[#1F2937]">{ticket.subject}</h3>
                      <p className="text-xs text-[#6B7280]">
                        المرسل: <strong>{ticket.contactName}</strong>
                        {ticket.contactPhone && ` • هاتف: ${ticket.contactPhone}`}
                        {ticket.contactEmail && ` • ${ticket.contactEmail}`}
                      </p>
                      <p className="mt-1 rounded-xl bg-[#FAF9F6] px-3 py-2 text-xs leading-relaxed text-[#374151]">
                        {ticket.message}
                      </p>
                    </div>

                    <span className="text-[11px] text-[#6B7280]">
                      {formatArabicDate(ticket.createdAt.slice(0, 10))}
                    </span>
                  </div>

                  <div className="space-y-2 border-t border-stone-100 pt-3">
                    <textarea
                      rows={2}
                      value={ticketReplyById[ticket.id] ?? ticket.adminReply ?? ''}
                      onChange={(e) =>
                        setTicketReplyById((prev) => ({
                          ...prev,
                          [ticket.id]: e.target.value,
                        }))
                      }
                      placeholder="اكتب رد خدمة العملاء ليصل للمستخدم في صفحة الطلبات والإشعارات..."
                      className="w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-2.5 text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={updatingTicketId === ticket.id}
                        onClick={() => void handleUpdateTicketStatus(ticket, 'replied')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E3A5F] px-4 py-2 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>إرسال الرد (تم الرد)</span>
                      </button>

                      <a
                        href={buildTelegramShareUrl(buildTicketAlertSummary(ticket))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>تليجرام</span>
                      </a>

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyAlertSummary(
                            `ticket-${ticket.id}`,
                            buildTicketAlertSummary(ticket)
                          )
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-3.5 py-2 text-xs font-bold text-[#1E3A5F] hover:bg-stone-50"
                      >
                        {copiedAlertKey === `ticket-${ticket.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-[#C5A880]" />
                        )}
                        <span>{copiedAlertKey === `ticket-${ticket.id}` ? 'تم النسخ' : 'نسخ الملخص'}</span>
                      </button>

                      {ticket.status !== 'closed' ? (
                        <button
                          type="button"
                          disabled={updatingTicketId === ticket.id}
                          onClick={() => void handleUpdateTicketStatus(ticket, 'closed')}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-4 py-2 text-xs font-bold text-[#6B7280] hover:bg-stone-100 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>إغلاق التذكرة</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={updatingTicketId === ticket.id}
                          onClick={() => void handleUpdateTicketStatus(ticket, 'open')}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                        >
                          <span>إعادة فتح</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {hasMoreTickets && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    disabled={loadingMoreTickets}
                    onClick={() => void handleLoadMoreTickets()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-200/70 bg-white px-5 py-2 text-xs font-bold text-[#1E3A5F] hover:bg-stone-50"
                  >
                    {loadingMoreTickets && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                    <span>عرض تذاكر أقدم</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Tab 6: Security & Operations Audit Logs */}
      {activeTab === 'audit' && (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'جميع العمليات' },
                { id: 'booking', label: 'الحجوزات' },
                { id: 'support_ticket', label: 'تذاكر الدعم' },
                { id: 'subscription', label: 'الاشتراكات' },
                { id: 'profile', label: 'الصلاحيات والتوثيق' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAuditEntityFilter(f.id)}
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  auditEntityFilter === f.id
                    ? 'bg-[#1E3A5F] text-white'
                    : 'border border-stone-200/70 bg-white text-[#1F2937] hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading && auditLogs.length === 0 ? (
            <div className="space-y-2.5" aria-busy="true">
              <div className="h-20 animate-pulse rounded-2xl border border-stone-200/70 bg-white" />
              <div className="h-20 animate-pulse rounded-2xl border border-stone-200/70 bg-white" />
            </div>
          ) : filteredAuditLogs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-[#6B7280]">
              لا توجد سجلات تدقيق مسجلة في هذا التصنيف حتى الآن.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAuditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#1E3A5F] px-2.5 py-0.5 font-mono text-[10px] font-bold text-white" dir="ltr">
                        {log.action}
                      </span>
                      <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A5F]">
                        {log.entityType}
                      </span>
                      <span className="rounded-full border border-stone-200/70 px-2 py-0.5 text-[10px] font-semibold text-[#6B7280]">
                        بواسطة: {log.actorRole}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#6B7280]">
                      {new Date(log.createdAt).toLocaleString('ar-EG')}
                    </span>
                  </div>

                  <p className="mt-2 text-xs font-bold text-[#1F2937]">{log.summaryAr}</p>
                  <p className="mt-1 font-mono text-[10px] text-[#6B7280]" dir="ltr">
                    entity_id: {log.entityId}
                    {log.actorId ? ` • actor_id: ${log.actorId}` : ''}
                  </p>
                </div>
              ))}

              {hasMoreAudit && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    disabled={loadingMoreAudit}
                    onClick={() => void handleLoadMoreAuditLogs()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-200/70 bg-white px-5 py-2 text-xs font-bold text-[#1E3A5F] hover:bg-stone-50"
                  >
                    {loadingMoreAudit && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                    <span>عرض سجلات أقدم</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Tab 7: Legacy Owner Linking via `admin_link_legacy_owner` RPC */}
      {activeTab === 'legacy' && (
        <section className="mt-6 max-w-2xl rounded-2xl border border-stone-200/70 bg-white p-6 shadow-xs">
          <div className="flex items-start gap-3 border-b border-stone-100 pb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#1E3A5F]">
              <Link2 className="h-5 w-5 text-[#C5A880]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1E3A5F]">
                ربط حساب مستخدم بالوحدات والاشتراكات القديمة
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                يُستخدم هذا الإجراء لربط أي وحدات أو اشتراكات قديمة غير مرتبطة بـ{' '}
                <code className="font-mono text-[#1E3A5F]">user_id</code> عبر مطابقة رقم هاتف
                المعلن مع حسابه الجديد في Supabase Auth.
              </p>
            </div>
          </div>

          <form onSubmit={handleLinkLegacyOwner} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="legacy-user-id"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                معرّف المستخدم (UUID في Supabase Auth / جدول profiles)
              </label>
              <input
                id="legacy-user-id"
                type="text"
                required
                dir="ltr"
                value={legacyUserId}
                onChange={(e) => setLegacyUserId(e.target.value)}
                placeholder="16d5068c-0f96-452a-bbcf-2c3e7dce53c0"
                className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 font-mono text-left text-xs text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="legacy-phone"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                رقم هاتف المعلن المسجل على الوحدات القديمة
              </label>
              <input
                id="legacy-phone"
                type="tel"
                required
                dir="ltr"
                value={legacyPhone}
                onChange={(e) => setLegacyPhone(e.target.value)}
                placeholder="01012345678"
                className="h-11 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-right text-sm text-[#1F2937] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={linkingLegacy}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#172E4D] disabled:opacity-60"
            >
              {linkingLegacy ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Link2 className="h-4 w-4 text-[#C5A880]" />
              )}
              <span>{linkingLegacy ? 'جاري الربط...' : 'ربط الوحدات والاشتراكات بالحساب'}</span>
            </button>
          </form>
        </section>
      )}

      {/* Admin Edit Unit Modal */}
      {editingUnit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="text-base font-bold text-[#1E3A5F]">تعديل سريع للوحدة</h2>
              <button
                type="button"
                onClick={() => setEditingUnit(null)}
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdminUnitEdit} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">العنوان</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">نوع العقار</label>
                  <select
                    value={editPropertyType}
                    onChange={(e) => setEditPropertyType(e.target.value as PropertyType)}
                    className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-2.5 text-xs font-semibold"
                  >
                    {EDITABLE_PROPERTY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">صفة المعلن</label>
                  <select
                    value={editAdvertiserRole}
                    onChange={(e) => setEditAdvertiserRole(e.target.value as AdvertiserRoleLabel)}
                    className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-2.5 text-xs font-semibold"
                  >
                    {EDITABLE_ADVERTISER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">المحافظة</label>
                  <select
                    value={editGovernorate}
                    onChange={(e) => {
                      const nextGov = e.target.value;
                      const nextCities = getCitiesForGovernorate(nextGov);
                      const nextCity = nextCities[0]?.name ?? '';
                      const nextArea = getAreasForCity(nextGov, nextCity)[0] ?? '';
                      setEditGovernorate(nextGov);
                      setEditCity(nextCity);
                      setEditArea(nextArea);
                      setEditManualCity(false);
                      setEditManualArea(false);
                    }}
                    className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-2 text-xs"
                  >
                    {ALL_GOVERNORATE_NAMES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">المدينة</label>
                  {editManualCity ? (
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={editCity}
                        onChange={(e) => setEditCity(e.target.value)}
                        placeholder="اكتب المدينة..."
                        className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const firstCity = getCitiesForGovernorate(editGovernorate)[0]?.name ?? '';
                          setEditManualCity(false);
                          setEditCity(firstCity);
                          setEditArea(getAreasForCity(editGovernorate, firstCity)[0] ?? '');
                        }}
                        className="h-10 shrink-0 rounded-xl border border-stone-200/70 px-2 text-[11px] font-semibold text-[#1E3A5F]"
                      >
                        قائمة
                      </button>
                    </div>
                  ) : (
                    <select
                      value={editCity}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') {
                          setEditManualCity(true);
                          setEditManualArea(true);
                          setEditCity('');
                          setEditArea('');
                        } else {
                          setEditCity(val);
                          setEditManualArea(false);
                          setEditArea(getAreasForCity(editGovernorate, val)[0] ?? '');
                        }
                      }}
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-2 text-xs"
                    >
                      {getCitiesForGovernorate(editGovernorate).map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                      <option value="__custom__">+ أخرى (كتابة يدوياً)</option>
                    </select>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    القرية / المنطقة
                  </label>
                  {editManualCity || editManualArea ? (
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={editArea}
                        onChange={(e) => setEditArea(e.target.value)}
                        placeholder="اكتب القرية أو الكمبوند..."
                        className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-2.5 text-xs"
                      />
                      {!editManualCity && getAreasForCity(editGovernorate, editCity).length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditManualArea(false);
                            setEditArea(getAreasForCity(editGovernorate, editCity)[0] ?? '');
                          }}
                          className="h-10 shrink-0 rounded-xl border border-stone-200/70 px-2 text-[11px] font-semibold text-[#1E3A5F]"
                        >
                          قائمة
                        </button>
                      )}
                    </div>
                  ) : (
                    <select
                      value={editArea}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') {
                          setEditManualArea(true);
                          setEditArea('');
                        } else {
                          setEditArea(val);
                        }
                      }}
                      className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-2 text-xs"
                    >
                      <option value="">اختر المنطقة (اختياري)</option>
                      {getAreasForCity(editGovernorate, editCity).map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                      <option value="__custom__">+ أخرى (كتابة قرية أو كمبوند يدوياً)</option>
                    </select>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  السعر (ج.م)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="h-10 w-full rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 text-sm font-bold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingUnit(null)}
                  className="rounded-xl border border-stone-200/70 px-4 py-2 text-xs font-bold text-[#6B7280]"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-[#1E3A5F] px-5 py-2 text-xs font-bold text-white"
                >
                  {savingEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receipt Preview Modal (Signed URL) */}
      {receiptPreviewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="text-sm font-bold text-[#1E3A5F]">{receiptPreviewTitle}</h2>
              <button
                type="button"
                onClick={() => setReceiptPreviewUrl(null)}
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 max-h-[70vh] overflow-auto rounded-xl bg-[#FAF9F6] p-2 text-center">
              {receiptPreviewUrl.toLowerCase().includes('.pdf') ? (
                <a
                  href={receiptPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1E3A5F] px-5 py-3 text-xs font-bold text-white"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>فتح ملف الإيصال (PDF)</span>
                </a>
              ) : (
                <img
                  src={receiptPreviewUrl}
                  alt={receiptPreviewTitle}
                  className="mx-auto max-h-[64vh] rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
