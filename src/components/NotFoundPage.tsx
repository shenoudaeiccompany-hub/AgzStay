import { Compass, Home, Search } from 'lucide-react';
import type { RouteSection } from '@/types/chalet';
import { useLanguage } from '@/utils/useLanguage';

interface NotFoundPageProps {
  onGoHome: () => void;
  onExploreUnits: () => void;
  onNavigate?: (section: RouteSection) => void;
}

export function NotFoundPage({ onGoHome, onExploreUnits }: NotFoundPageProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 items-center justify-center px-4 py-14 sm:px-6">
      <div
        data-testid="not-found-page"
        className="w-full rounded-3xl border border-stone-200/80 bg-white p-8 text-center shadow-xs sm:p-12"
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FAF6F0] text-[#0B3954]">
          <Compass className="h-8 w-8 text-[#D4A373]" />
        </div>

        <span className="mt-4 inline-block rounded-full border border-stone-200/80 bg-[#FAF9F6] px-3 py-1 font-mono text-xs font-bold text-[#0B3954]">
          404
        </span>

        <h1 className="mt-3 text-2xl font-bold text-[#0B3954] sm:text-3xl">
          {isEn ? 'Page Not Found' : 'عذراً، الصفحة غير موجودة'}
        </h1>
        <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-[#6B7280]">
          {isEn
            ? 'The link you followed may have moved or is no longer available. Head back home or explore active coastal and city rentals.'
            : 'الرابط الذي فتحته قد يكون تغيّر أو غير متاح حالياً. يمكنك العودة إلى الرئيسية أو استكشاف الشاليهات والشقق المتاحة الآن.'}
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            data-testid="not-found-home-btn"
            onClick={onGoHome}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#0B3954] px-6 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#082B40]"
          >
            <Home className="h-4 w-4 text-[#D4A373]" />
            <span>{isEn ? 'Back to Home' : 'العودة للرئيسية'}</span>
          </button>

          <button
            type="button"
            data-testid="not-found-explore-btn"
            onClick={onExploreUnits}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#D4A373] bg-[#FAF6F0] px-6 py-2.5 text-sm font-bold text-[#0B3954] transition hover:bg-[#F3E9D8]"
          >
            <Search className="h-4 w-4 text-[#D4A373]" />
            <span>{isEn ? 'Explore Units' : 'استكشاف الوحدات'}</span>
          </button>
        </div>
      </div>
    </main>
  );
}
