import type {
  AiLeadInquiryRecord,
  ListingReportRecord,
  OwnerVerificationRecord,
  SubscriptionRecord,
  SupportTicketRecord,
} from '@/types/chalet';

export function buildTelegramShareUrl(text: string, url?: string): string {
  const params = new URLSearchParams();
  if (url) {
    params.set('url', url);
  }
  params.set('text', text);
  return `https://t.me/share/url?${params.toString()}`;
}

export function buildLeadAlertSummary(inquiry: AiLeadInquiryRecord): string {
  const sourceLabel =
    inquiry.source === 'video_tour'
      ? 'طلب معاينة فيديو مباشرة (٥ دقائق)'
      : inquiry.source === 'hold_24h'
      ? 'طلب حجز مبدئي محمي ٢٤ ساعة'
      : inquiry.source === 'whatsapp_summary'
      ? 'ملخص استفسار واتساب'
      : 'استفسار عميل جديد';

  const dateStr = inquiry.createdAt ? inquiry.createdAt.slice(0, 10) : '';
  const lines = [
    `🔔 ${sourceLabel} — AgzStay`,
    `• الوحدة: ${inquiry.chaletTitle}`,
    `• العميل: ${inquiry.visitorName}${inquiry.visitorPhone ? ` (${inquiry.visitorPhone})` : ''}`,
    `• المدة والأفراد: ${inquiry.nights} ليالٍ • ${inquiry.guests} أفراد`,
  ];

  if (dateStr) {
    lines.push(`• تاريخ الطلب: ${dateStr}`);
  }
  if (inquiry.checkIn && inquiry.checkOut) {
    lines.push(`• التواريخ: ${inquiry.checkIn} إلى ${inquiry.checkOut}`);
  }
  if (inquiry.estimatedTotal > 0) {
    lines.push(`• الإجمالي التقديري: ${inquiry.estimatedTotal.toLocaleString('ar-EG')} ج.م`);
  }
  if (inquiry.summaryText) {
    lines.push(`• الملاحظات: ${inquiry.summaryText}`);
  }
  return lines.join('\n');
}

export function buildSubscriptionAlertSummary(sub: SubscriptionRecord): string {
  const lines = [
    '💳 طلب تفعيل اشتراك باقة جديدة — AgzStay',
    `• المعلن: ${sub.ownerName}`,
    `• الموبايل: ${sub.ownerPhone || 'غير مسجل'}`,
    `• الباقة: ${sub.planName} (${sub.price.toLocaleString('ar-EG')} ج.م • حتى ${sub.maxUnits} وحدات)`,
    `• الحالة: ${sub.status === 'pending' ? 'بانتظار مراجعة الإيصال' : sub.status}`,
    ...(sub.createdAt ? [`• التاريخ: ${sub.createdAt.slice(0, 10)}`] : []),
  ];
  return lines.join('\n');
}

export function buildVerificationAlertSummary(ver: OwnerVerificationRecord): string {
  return [
    '🛡️ طلب توثيق حساب معلن جديد — AgzStay',
    `• المعلن: ${ver.ownerName}`,
    `• الموبايل: ${ver.phone || 'غير مسجل'}`,
    `• نوع المستند: ${ver.documentType}`,
    `• رقم المستند: ${ver.documentNumber}`,
    ...(ver.submittedAt ? [`• التاريخ: ${ver.submittedAt.slice(0, 10)}`] : []),
  ].join('\n');
}

export function buildReportAlertSummary(
  report: ListingReportRecord,
  resolvedTitle?: string
): string {
  return [
    '🚩 بلاغ إعلان يحتاج مراجعة الإدارة — AgzStay',
    `• الوحدة: ${resolvedTitle || report.chaletTitle || report.chaletId}`,
    `• السبب: ${report.reason}`,
    ...(report.details ? [`• التفاصيل: ${report.details}`] : []),
    `• التاريخ: ${report.createdAt.slice(0, 10)}`,
  ].join('\n');
}

export function buildTicketAlertSummary(ticket: SupportTicketRecord): string {
  return [
    '🎧 تذكرة دعم عملاء — AgzStay',
    `• المرسل: ${ticket.contactName}${ticket.contactPhone ? ` (${ticket.contactPhone})` : ''}`,
    `• العنوان: ${ticket.subject}`,
    `• الرسالة: ${ticket.message}`,
    `• التاريخ: ${ticket.createdAt.slice(0, 10)}`,
  ].join('\n');
}
