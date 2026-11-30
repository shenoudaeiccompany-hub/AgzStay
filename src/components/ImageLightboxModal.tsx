import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Home,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useModal } from '@/hooks/useModal';
import { buildResponsiveImageAttributes } from '@/utils/imageOptimization';
import {
  clampPanOffset,
  computeSwipeTargetIndex,
  normalizeSlideIndex,
  type PanOffset,
} from '@/utils/carouselSwipe';
import { useLanguage } from '@/utils/useLanguage';

interface ImageLightboxModalProps {
  images: string[];
  title: string;
  initialIndex: number;
  onClose: () => void;
  onIndexChange?: (index: number) => void;
}

const ZOOM_STEPS = [1, 2, 3] as const;
const MAX_ZOOM = 3.25;
const MIN_ZOOM = 1;

function getTouchDistance(
  t1: { clientX: number; clientY: number },
  t2: { clientX: number; clientY: number }
): number {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

export function ImageLightboxModal({
  images,
  title,
  initialIndex,
  onClose,
  onIndexChange,
}: ImageLightboxModalProps) {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const modalRef = useModal<HTMLDivElement>({ onClose });
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [currentIndex, setCurrentIndex] = useState(() =>
    normalizeSlideIndex(initialIndex, images.length)
  );
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<PanOffset>({ x: 0, y: 0 });
  const [swipeDragX, setSwipeDragX] = useState<number>(0);
  const [isDraggingPan, setIsDraggingPan] = useState(false);
  const [failedIndices, setFailedIndices] = useState<Record<number, boolean>>({});

  // Gesture refs
  const panStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    originPanX: number;
    originPanY: number;
    moved: boolean;
  } | null>(null);

  const touchGestureRef = useRef<{
    mode: 'swipe' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
    initialPinchDist: number;
    initialScale: number;
    moved: boolean;
  } | null>(null);

  const skipNextClickRef = useRef(false);

  const total = images.length;

  const getStageSize = useCallback(() => {
    const rect = stageRef.current?.getBoundingClientRect();
    return {
      width: rect?.width ?? 640,
      height: rect?.height ?? 480,
    };
  }, []);

  const applyZoom = useCallback(
    (nextScale: number, targetPan?: PanOffset) => {
      const clampedScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(nextScale.toFixed(2))));
      setZoomScale(clampedScale);
      if (clampedScale <= 1) {
        setPanOffset({ x: 0, y: 0 });
      } else {
        const size = getStageSize();
        setPanOffset(clampPanOffset(targetPan ?? panOffset, clampedScale, size));
      }
    },
    [getStageSize, panOffset]
  );

  const goTo = useCallback(
    (nextIndex: number) => {
      if (total === 0) return;
      const normalized = normalizeSlideIndex(nextIndex, total);
      setCurrentIndex(normalized);
      setZoomScale(1);
      setPanOffset({ x: 0, y: 0 });
      setSwipeDragX(0);
      onIndexChange?.(normalized);
    },
    [onIndexChange, total]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft' && total > 1 && zoomScale <= 1) {
        goTo(currentIndex + 1);
      } else if (e.key === 'ArrowRight' && total > 1 && zoomScale <= 1) {
        goTo(currentIndex - 1);
      } else if (e.key === '+' || e.key === '=') {
        applyZoom(zoomScale + 0.75);
      } else if (e.key === '-') {
        applyZoom(zoomScale - 0.75);
      } else if (e.key === '0') {
        applyZoom(1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [applyZoom, currentIndex, goTo, onClose, total, zoomScale]);

  const handleImageClickZoom = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (skipNextClickRef.current) {
      skipNextClickRef.current = false;
      return;
    }

    if (zoomScale > 1.05) {
      applyZoom(1, { x: 0, y: 0 });
      return;
    }

    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) {
      applyZoom(2, { x: 0, y: 0 });
      return;
    }
    const relX = e.clientX - (rect.left + rect.width / 2);
    const relY = e.clientY - (rect.top + rect.height / 2);
    const targetScale = 2;
    applyZoom(targetScale, {
      x: -relX * (targetScale - 1),
      y: -relY * (targetScale - 1),
    });
  };

  // Mouse pointer drag for panning zoomed details
  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || zoomScale <= 1) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    panStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      originPanX: panOffset.x,
      originPanY: panOffset.y,
      moved: false,
    };
    setIsDraggingPan(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || !panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.pointerX;
    const dy = e.clientY - panStartRef.current.pointerY;
    if (Math.hypot(dx, dy) > 4) {
      panStartRef.current.moved = true;
    }
    const size = getStageSize();
    setPanOffset(
      clampPanOffset(
        {
          x: panStartRef.current.originPanX + dx,
          y: panStartRef.current.originPanY + dy,
        },
        zoomScale,
        size
      )
    );
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || !panStartRef.current) return;
    if (panStartRef.current.moved) {
      skipNextClickRef.current = true;
    }
    panStartRef.current = null;
    setIsDraggingPan(false);
  };

  // Touch gestures: 2-finger pinch OR 1-finger pan (zoomed) OR 1-finger horizontal swipe (1x)
  const handleTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.touches.length === 2) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      touchGestureRef.current = {
        mode: 'pinch',
        startX: 0,
        startY: 0,
        originPanX: panOffset.x,
        originPanY: panOffset.y,
        initialPinchDist: Math.max(10, dist),
        initialScale: zoomScale,
        moved: true,
      };
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchGestureRef.current = {
        mode: zoomScale > 1.05 ? 'pan' : 'swipe',
        startX: t.clientX,
        startY: t.clientY,
        originPanX: panOffset.x,
        originPanY: panOffset.y,
        initialPinchDist: 0,
        initialScale: zoomScale,
        moved: false,
      };
    }
  };

  const handleTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    const gesture = touchGestureRef.current;
    if (!gesture) return;

    if (e.touches.length === 2 && gesture.mode === 'pinch') {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      const nextScale = gesture.initialScale * (dist / gesture.initialPinchDist);
      applyZoom(nextScale);
      return;
    }

    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - gesture.startX;
    const dy = t.clientY - gesture.startY;
    if (Math.hypot(dx, dy) > 6) {
      gesture.moved = true;
    }

    if (gesture.mode === 'pan') {
      const size = getStageSize();
      setPanOffset(
        clampPanOffset(
          {
            x: gesture.originPanX + dx,
            y: gesture.originPanY + dy,
          },
          zoomScale,
          size
        )
      );
    } else if (gesture.mode === 'swipe' && total > 1) {
      if (Math.abs(dx) > Math.abs(dy)) {
        setSwipeDragX(Math.max(-140, Math.min(140, dx)));
      }
    }
  };

  const handleTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    const gesture = touchGestureRef.current;
    if (!gesture) return;

    if (gesture.moved) {
      skipNextClickRef.current = true;
    }

    if (gesture.mode === 'swipe' && e.changedTouches.length > 0 && total > 1) {
      const t = e.changedTouches[0];
      const targetIndex = computeSwipeTargetIndex({
        deltaX: t.clientX - gesture.startX,
        deltaY: t.clientY - gesture.startY,
        currentIndex,
        total,
        thresholdPx: 40,
      });
      if (targetIndex !== null) {
        goTo(targetIndex);
      } else {
        setSwipeDragX(0);
      }
    } else {
      setSwipeDragX(0);
    }

    touchGestureRef.current = null;
  };

  const currentSrc = images[currentIndex];
  const hasError = Boolean(failedIndices[currentIndex]);
  const mainResponsive = buildResponsiveImageAttributes(currentSrc ?? '', '100vw');
  const isZoomed = zoomScale > 1.05;

  const modalContent = (
    <div
      ref={modalRef}
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[70] flex flex-col bg-slate-950/95 text-white backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? `${title} photo gallery` : `معرض صور ${title}`}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-white sm:text-base">{title}</h3>
          <p className="text-xs text-slate-300">
            {isEn
              ? `Photo ${currentIndex + 1} of ${Math.max(1, total)} • ${
                  isZoomed
                    ? `Zoom (${Math.round(zoomScale * 100)}%) — Drag to pan`
                    : 'Click or tap to zoom in on details'
                }`
              : `صورة ${currentIndex + 1} من ${Math.max(1, total)} • ${
                  isZoomed
                    ? `وضع التركيز (${Math.round(zoomScale * 100)}%) — اسحب لتحريك الصورة`
                    : 'اضغط على أي جزء لتكبير تفاصيل الأثاث أو الإطلالة'
                }`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Multi-level zoom preset pills (1x / 2x / 3x) */}
          <div className="hidden items-center gap-1 rounded-xl border border-white/15 bg-white/10 p-1 sm:flex">
            {ZOOM_STEPS.map((step) => {
              const active = Math.abs(zoomScale - step) < 0.25;
              return (
                <button
                  key={step}
                  type="button"
                  onClick={() => applyZoom(step, step === 1 ? { x: 0, y: 0 } : panOffset)}
                  aria-label={isEn ? `Zoom ${step}x` : `تكبير ${step}x`}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    active
                      ? 'bg-[#C5A880] text-[#1F2937]'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {step}x
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => applyZoom(zoomScale - 0.75)}
            disabled={zoomScale <= MIN_ZOOM}
            aria-label={isEn ? 'Zoom out' : 'تصغير الصورة'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomOut className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => applyZoom(isZoomed ? zoomScale + 0.75 : 2)}
            disabled={zoomScale >= MAX_ZOOM}
            aria-label={isEn ? 'Zoom in' : 'تكبير الصورة'}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-semibold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomIn className="h-4 w-4 text-[#C5A880]" />
            <span className="hidden sm:inline">
              {isZoomed ? `${Math.round(zoomScale * 100)}%` : isEn ? 'Zoom' : 'تكبير'}
            </span>
          </button>

          {isZoomed && (
            <button
              type="button"
              onClick={() => applyZoom(1, { x: 0, y: 0 })}
              aria-label={isEn ? 'Reset zoom' : 'إعادة ضبط التكبير'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#C5A880]/40 bg-[#C5A880]/20 text-[#C5A880] transition hover:bg-[#C5A880]/30"
              title={isEn ? 'Reset to 1x' : 'العودة للحجم الأصلي'}
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close gallery' : 'إغلاق معرض الصور'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Inspection Stage */}
      <div
        ref={stageRef}
        className="relative flex flex-1 touch-none select-none items-center justify-center overflow-hidden p-3 sm:p-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {total > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goTo(currentIndex - 1);
            }}
            aria-label={isEn ? 'Previous photo' : 'الصورة السابقة'}
            className="absolute right-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/80 text-white shadow-lg ring-1 ring-white/20 transition hover:bg-slate-800 sm:right-6"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}

        <div
          onClick={handleImageClickZoom}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            transform: `translate3d(${panOffset.x + swipeDragX}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
            transition: isDraggingPan || swipeDragX !== 0 ? 'none' : 'transform 220ms ease-out',
          }}
          className={`flex max-h-full max-w-full items-center justify-center ${
            isZoomed
              ? isDraggingPan
                ? 'cursor-grabbing'
                : 'cursor-grab'
              : 'cursor-zoom-in'
          }`}
        >
          {!hasError && currentSrc ? (
            <img
              src={mainResponsive.src}
              srcSet={mainResponsive.srcSet}
              sizes={mainResponsive.sizes}
              alt={isEn ? `${title} - photo ${currentIndex + 1}` : `${title} - صورة ${currentIndex + 1}`}
              width={1200}
              height={800}
              draggable={false}
              decoding="async"
              onError={() =>
                setFailedIndices((prev) => ({ ...prev, [currentIndex]: true }))
              }
              className="max-h-[72vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl"
            />
          ) : (
            <div className="flex h-72 w-96 max-w-full flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#1E3A5F] to-[#172E4D] p-6 text-white">
              <Home className="h-14 w-14 text-[#C5A880]" />
              <span className="mt-3 text-sm font-semibold">
                {isEn ? 'Unable to load image' : 'تعذر تحميل الصورة'}
              </span>
            </div>
          )}
        </div>

        {total > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goTo(currentIndex + 1);
            }}
            aria-label={isEn ? 'Next photo' : 'الصورة التالية'}
            className="absolute left-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/80 text-white shadow-lg ring-1 ring-white/20 transition hover:bg-slate-800 sm:left-6"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}
      </div>

      {/* Mobile Zoom Presets + Thumbnails Strip */}
      <div className="border-t border-white/10 px-4 py-3">
        <div className="mb-2 flex items-center justify-center gap-1.5 sm:hidden">
          {ZOOM_STEPS.map((step) => {
            const active = Math.abs(zoomScale - step) < 0.25;
            return (
              <button
                key={step}
                type="button"
                onClick={() => applyZoom(step, step === 1 ? { x: 0, y: 0 } : panOffset)}
                className={`min-h-[36px] rounded-xl px-3 py-1 text-xs font-bold transition ${
                  active
                    ? 'bg-[#C5A880] text-[#1F2937]'
                    : 'border border-white/15 bg-white/10 text-white'
                }`}
              >
                {step === 1 ? (isEn ? 'Normal 1x' : 'حجم عادي 1x') : isEn ? `Zoom ${step}x` : `تركيز ${step}x`}
              </button>
            );
          })}
        </div>

        {total > 1 && (
          <div className="no-scrollbar mx-auto flex max-w-3xl items-center justify-center gap-2.5 overflow-x-auto">
            {images.map((src, idx) => {
              const active = idx === currentIndex;
              return (
                <button
                  key={`${src}-${idx}`}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={isEn ? `View photo ${idx + 1}` : `عرض صورة ${idx + 1}`}
                  className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                    active
                      ? 'border-[#C5A880] opacity-100 ring-2 ring-[#C5A880]/40'
                      : 'border-transparent opacity-55 hover:opacity-90'
                  }`}
                >
                  <img
                    src={src}
                    alt={isEn ? `Thumbnail ${idx + 1}` : `مصغرة ${idx + 1}`}
                    width={80}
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
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
