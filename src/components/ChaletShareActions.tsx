import { useEffect, useState } from 'react';
import { Check, Copy, Facebook, Link2, MessageCircle, Share2 } from 'lucide-react';
import type { Chalet } from '@/types/chalet';
import {
  buildChaletShareData,
  copyChaletLink,
  triggerWebShareOrWhatsApp,
} from '@/utils/shareChalet';
import { useLanguage } from '@/utils/useLanguage';

interface ChaletShareActionsProps {
  chalet: Chalet;
}

export function ChaletShareActions({ chalet }: ChaletShareActionsProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const shareData = buildChaletShareData(chalet);

  const handleCopyLink = async () => {
    await copyChaletLink(shareData.url);
    setCopied(true);
  };

  return (
    <div className="space-y-2 rounded-2xl border border-stone-200/70 bg-white px-4 py-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]">
          <Share2 className="h-4 w-4 text-[#1E3A5F]" />
          <span>{isEn ? 'Share Unit:' : 'مشاركة الوحدة:'}</span>
          <span
            dir="ltr"
            className="hidden items-center gap-1 rounded-lg border border-stone-200/70 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1E3A5F] sm:inline-flex"
          >
            <Link2 className="h-3 w-3 text-[#C5A880]" />
            {shareData.displayLink}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void triggerWebShareOrWhatsApp(chalet)}
            aria-label={isEn ? 'Share via Web Share or WhatsApp' : 'مشاركة الوحدة عبر Web Share API أو واتساب'}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E3A5F] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#172E4D]"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>{isEn ? 'Share' : 'مشاركة'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            aria-label={isEn ? 'Copy direct unit link' : 'نسخ رابط الوحدة المباشر'}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              copied
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'border-stone-200/70 bg-white text-[#1F2937] hover:bg-slate-50'
            }`}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span>{isEn ? 'Copied' : 'تم النسخ'}</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#1E3A5F]" />
                <span>{isEn ? 'Copy Link' : 'نسخ الرابط'}</span>
              </>
            )}
          </button>

          <a
            href={shareData.whatsappHref}
            target="_blank"
            rel="noreferrer"
            aria-label={isEn ? 'Share via WhatsApp' : 'مشاركة الوحدة عبر واتساب'}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>{isEn ? 'WhatsApp' : 'واتساب'}</span>
          </a>

          <a
            href={shareData.facebookHref}
            target="_blank"
            rel="noreferrer"
            aria-label={isEn ? 'Share via Facebook' : 'مشاركة الوحدة عبر فيسبوك'}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-200/70 bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#1E3A5F] transition hover:bg-stone-100"
          >
            <Facebook className="h-3.5 w-3.5" />
            <span>{isEn ? 'Facebook' : 'فيسبوك'}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
