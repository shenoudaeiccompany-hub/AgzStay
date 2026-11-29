import { describe, expect, it } from 'vitest';
import {
  clampPanOffset,
  computeSwipeTargetIndex,
  getVisibleDotIndices,
  normalizeSlideIndex,
  shouldMountCarouselSlide,
} from '@/utils/carouselSwipe';
import propertyCardSource from '@/components/PropertyCard.tsx?raw';
import lightboxSource from '@/components/ImageLightboxModal.tsx?raw';
import chaletGallerySource from '@/components/ChaletGallery.tsx?raw';

describe('carouselSwipe utilities and card gallery integration', () => {
  it('wraps slide indices safely across forward and backward boundaries', () => {
    expect(normalizeSlideIndex(0, 5)).toBe(0);
    expect(normalizeSlideIndex(5, 5)).toBe(0);
    expect(normalizeSlideIndex(-1, 5)).toBe(4);
    expect(normalizeSlideIndex(-6, 5)).toBe(4);
    expect(normalizeSlideIndex(2, 0)).toBe(0);
  });

  it('distinguishes horizontal swipes from vertical scrolling and taps', () => {
    expect(
      computeSwipeTargetIndex({ deltaX: -60, deltaY: 12, currentIndex: 0, total: 4 })
    ).toBe(1);
    expect(
      computeSwipeTargetIndex({ deltaX: 60, deltaY: 10, currentIndex: 0, total: 4 })
    ).toBe(3);
    // Vertical scroll gesture should NOT trigger slide change
    expect(
      computeSwipeTargetIndex({ deltaX: -45, deltaY: 80, currentIndex: 1, total: 4 })
    ).toBeNull();
    // Tiny jitter below threshold should NOT trigger slide change
    expect(
      computeSwipeTargetIndex({ deltaX: -20, deltaY: 2, currentIndex: 1, total: 4 })
    ).toBeNull();
  });

  it('clamps pan offsets cleanly based on zoom scale and viewport size', () => {
    expect(clampPanOffset({ x: 150, y: -90 }, 1, { width: 800, height: 600 })).toEqual({
      x: 0,
      y: 0,
    });
    const zoomedPan = clampPanOffset({ x: 1200, y: -900 }, 2, { width: 800, height: 600 });
    expect(zoomedPan).toEqual({ x: 400, y: -300 });
  });

  it('windows visible pagination dots up to maxDots centered on the active slide', () => {
    expect(getVisibleDotIndices(3, 1, 5)).toEqual([0, 1, 2]);
    expect(getVisibleDotIndices(9, 4, 5)).toEqual([2, 3, 4, 5, 6]);
    expect(getVisibleDotIndices(9, 8, 5)).toEqual([4, 5, 6, 7, 8]);
  });

  it('mounts only active, immediate neighbor, and visited carousel slides to minimize data usage', () => {
    expect(shouldMountCarouselSlide(0, 0, 6)).toBe(true);
    expect(shouldMountCarouselSlide(1, 0, 6)).toBe(true);
    expect(shouldMountCarouselSlide(5, 0, 6)).toBe(true);
    expect(shouldMountCarouselSlide(2, 0, 6)).toBe(false);
    expect(shouldMountCarouselSlide(3, 0, 6)).toBe(false);
    expect(shouldMountCarouselSlide(3, 0, 6, { 3: true })).toBe(true);
  });

  it('wires touch-swipe carousel, lazy loading, zoom button, and portal lightbox into PropertyCard & ChaletGallery', () => {
    expect(propertyCardSource).toContain('onTouchStart');
    expect(propertyCardSource).toContain('onTouchMove');
    expect(propertyCardSource).toContain('onTouchEnd');
    expect(propertyCardSource).toContain('loading="lazy"');
    expect(propertyCardSource).toContain('shouldMountCarouselSlide');
    expect(propertyCardSource).toContain('ImageLightboxModal');
    expect(propertyCardSource).toContain('ZoomIn');
    expect(propertyCardSource).toContain('verified-unit-badge');
    expect(propertyCardSource).toContain('مُميز');
    expect(propertyCardSource).toContain('BadgeCheck');
    expect(chaletGallerySource).toContain('computeSwipeTargetIndex');
    expect(lightboxSource).toContain('createPortal');
    expect(lightboxSource).toContain('clampPanOffset');
  });
});
