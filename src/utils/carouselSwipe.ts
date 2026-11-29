export interface PanOffset {
  x: number;
  y: number;
}

export function normalizeSlideIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return ((index % total) + total) % total;
}

/**
 * Resolves whether a touch/pointer gesture is an intentional horizontal swipe
 * rather than vertical scrolling or a tap.
 * Note: slide track uses LTR horizontal progression (index 0 -> N from left to right),
 * so dragging finger left (deltaX < 0) advances to the next slide (+1) and dragging
 * finger right (deltaX > 0) returns to the previous slide (-1).
 */
export function computeSwipeTargetIndex(params: {
  deltaX: number;
  deltaY: number;
  currentIndex: number;
  total: number;
  thresholdPx?: number;
}): number | null {
  const { deltaX, deltaY, currentIndex, total, thresholdPx = 36 } = params;
  if (total <= 1) return null;

  const absX = Math.abs(deltaX);
  const absY = Math.abs(deltaY);
  if (absX < thresholdPx || absX <= absY * 1.1) {
    return null;
  }

  return deltaX < 0
    ? normalizeSlideIndex(currentIndex + 1, total)
    : normalizeSlideIndex(currentIndex - 1, total);
}

/**
 * Clamps pan coordinates when zoomed so the user can inspect furniture or sea views
 * without dragging the image completely outside the viewport.
 */
export function clampPanOffset(
  pan: PanOffset,
  scale: number,
  viewport: { width: number; height: number }
): PanOffset {
  if (scale <= 1) return { x: 0, y: 0 };
  const maxX = Math.max(0, ((scale - 1) * viewport.width) / 2);
  const maxY = Math.max(0, ((scale - 1) * viewport.height) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, pan.x)),
    y: Math.max(-maxY, Math.min(maxY, pan.y)),
  };
}

/**
 * Returns up to `maxDots` visible dot indices centered around `activeIndex`
 * so cards with many photos stay visually clean.
 */
export function getVisibleDotIndices(
  total: number,
  activeIndex: number,
  maxDots = 5
): number[] {
  if (total <= 0) return [];
  if (total <= maxDots) {
    return Array.from({ length: total }, (_, idx) => idx);
  }
  const normalized = normalizeSlideIndex(activeIndex, total);
  const half = Math.floor(maxDots / 2);
  let start = Math.max(0, normalized - half);
  if (start + maxDots > total) {
    start = total - maxDots;
  }
  return Array.from({ length: maxDots }, (_, idx) => start + idx);
}

/**
 * Limits mounted carousel <img> elements to the active slide, its immediate
 * wrap-around neighbors, and previously visited slides so off-screen slides do not
 * consume extra mobile data before the user swipes toward them.
 */
export function shouldMountCarouselSlide(
  index: number,
  activeIndex: number,
  total: number,
  visitedIndices?: Readonly<Record<number, boolean>>
): boolean {
  if (total <= 1) return true;
  if (visitedIndices?.[index]) return true;
  const safeActive = normalizeSlideIndex(activeIndex, total);
  const prevIdx = normalizeSlideIndex(safeActive - 1, total);
  const nextIdx = normalizeSlideIndex(safeActive + 1, total);
  return index === safeActive || index === prevIdx || index === nextIdx;
}

