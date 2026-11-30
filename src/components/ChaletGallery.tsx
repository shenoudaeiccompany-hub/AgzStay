import { useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import { ChevronLeft, ChevronRight, Home, Maximize2 } from 'lucide-react';
import { computeSwipeTargetIndex } from '@/utils/carouselSwipe';
import { buildResponsiveImageAttributes } from '@/utils/imageOptimization';
import { useLanguage } from '@/utils/useLanguage';

interface ChaletGalleryProps {
  images: string[];
  title: string;
  resort: string;
  activeImageIndex: number;
  imageError: boolean;
  onImageError: () => void;
  onSelectImage: (index: number) => void;
  onOpenLightbox: () => void;
}

export function ChaletGallery({
  images,
  title,
  resort,
  activeImageIndex,
  imageError,
  onImageError,
  onSelectImage,
  onOpenLightbox,
}: ChaletGalleryProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number; horizontalLocked: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  const activeUrl = images[activeImageIndex] ?? '';
  const heroResponsive = buildResponsiveImageAttributes(
    activeUrl,
    '(max-width: 1024px) 100vw, 896px'
  );

  const handleTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (images.length <= 1 || e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      horizontalLocked: false,
    };
  };

  const handleTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || images.length <= 1 || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;

    if (!start.horizontalLocked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        start.horizontalLocked = true;
      } else if (Math.abs(dy) > 12) {
        touchStartRef.current = null;
        setDragOffsetX(0);
        return;
      }
    }

    if (start.horizontalLocked) {
      suppressClickRef.current = true;
      setDragOffsetX(Math.max(-120, Math.min(120, dx)));
    }
  };

  const handleTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || images.length <= 1 || e.changedTouches.length === 0) {
      setDragOffsetX(0);
      return;
    }

    const t = e.changedTouches[0];
    const target = computeSwipeTargetIndex({
      deltaX: t.clientX - start.x,
      deltaY: t.clientY - start.y,
      currentIndex: activeImageIndex,
      total: images.length,
      thresholdPx: 36,
    });
    if (target !== null) {
      onSelectImage(target);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 200);
    } else if (start.horizontalLocked) {
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 150);
    }
    setDragOffsetX(0);
  };

  return (
    <div className="bg-stone-100">
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          touchStartRef.current = null;
          setDragOffsetX(0);
        }}
        className="group relative h-64 w-full touch-pan-y select-none overflow-hidden bg-stone-100 sm:h-96"
      >
        <button
          type="button"
          onClick={() => {
            if (suppressClickRef.current) {
              suppressClickRef.current = false;
              return;
            }
            onOpenLightbox();
          }}
          aria-label={isEn ? 'View photos fullscreen' : 'عرض الصور بحجم الشاشة الكاملة'}
          style={{
            transform: dragOffsetX !== 0 ? `translate3d(${dragOffsetX}px, 0, 0)` : undefined,
            transition: dragOffsetX !== 0 ? 'none' : 'transform 220ms ease-out',
          }}
          className="block h-full w-full cursor-zoom-in focus:outline-none"
        >
          {!imageError && activeUrl ? (
            <img
              src={heroResponsive.src}
              srcSet={heroResponsive.srcSet}
              sizes={heroResponsive.sizes}
              alt={title}
              width={896}
              height={384}
              loading="eager"
              decoding="async"
              draggable={false}
              onError={onImageError}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[#1E3A5F] text-white">
              <Home className="h-12 w-12 text-[#C5A880]" />
              <span className="mt-2 text-sm font-semibold">{resort}</span>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenLightbox}
          aria-label={isEn ? 'Expand gallery' : 'تكبير معرض الصور'}
          className="absolute bottom-3 left-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1F2937]/80 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-[#1F2937]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span>
            {isEn
              ? `Expand (${activeImageIndex + 1}/${Math.max(1, images.length)})`
              : `تكبير المعرض (${activeImageIndex + 1}/${Math.max(1, images.length)})`}
          </span>
        </button>

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectImage(activeImageIndex - 1);
              }}
              aria-label={isEn ? 'Previous photo' : 'الصورة السابقة'}
              className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-[#1F2937] shadow-xs transition hover:bg-white"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectImage(activeImageIndex + 1);
              }}
              aria-label={isEn ? 'Next photo' : 'الصورة التالية'}
              className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-[#1F2937] shadow-xs transition hover:bg-white"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {images.length > 1 && (
        <div className="no-scrollbar flex items-center gap-2.5 overflow-x-auto border-t border-stone-200/70 bg-white px-4 py-3 sm:px-6">
          {images.map((src, idx) => {
            const isActive = idx === activeImageIndex;
            const thumbResponsive = buildResponsiveImageAttributes(src, '96px');
            return (
              <button
                key={`${src}-${idx}`}
                type="button"
                onClick={() => onSelectImage(idx)}
                onDoubleClick={() => {
                  onSelectImage(idx);
                  onOpenLightbox();
                }}
                aria-label={isEn ? `Select photo ${idx + 1}` : `اختيار صورة ${idx + 1}`}
                className={`relative h-14 w-24 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                  isActive
                    ? 'border-[#1E3A5F] ring-2 ring-[#1E3A5F]/20'
                    : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                <img
                  src={thumbResponsive.src}
                  srcSet={thumbResponsive.srcSet}
                  sizes={thumbResponsive.sizes}
                  alt={isEn ? `${title} - thumb ${idx + 1}` : `${title} - مصغرة ${idx + 1}`}
                  width={96}
                  height={56}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
