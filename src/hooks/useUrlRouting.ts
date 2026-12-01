import { useEffect, useState } from 'react';
import type { RouteSection } from '@/types/chalet';
import {
  parseBrokerShortlistFromLocation,
  sanitizeShortlistIds,
  type BrokerShortlistPayload,
} from '@/utils/brokerShortlist';
import { getSeoLandingByPath, isSeoLandingSection } from '@/utils/seoLandingRoutes';

function readSectionFromLocation(): RouteSection {
  try {
    const rawPath = window.location.pathname;
    const cleanPath = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '') || '/';
    const params = new URLSearchParams(window.location.search);

    if (
      cleanPath === '/shortlist' ||
      cleanPath.startsWith('/shortlist/') ||
      params.has('shortlist')
    ) {
      return 'shortlist';
    }
    if (cleanPath === '/bookings') return 'bookings';
    if (cleanPath === '/support') return 'support';
    if (cleanPath === '/pricing') return 'pricing';
    if (cleanPath === '/owner') return 'owner';
    if (cleanPath === '/admin') return 'admin';
    if (cleanPath === '/privacy') return 'privacy';
    if (cleanPath === '/terms') return 'terms';

    const seoMatch = getSeoLandingByPath(cleanPath);
    if (seoMatch) return seoMatch.slug;

    if (
      cleanPath === '/' ||
      cleanPath === '/index.html' ||
      /^\/(?:unit|chalet|b|host)\/[^/]+$/.test(cleanPath)
    ) {
      return 'home';
    }

    return 'not-found';
  } catch {
    return 'home';
  }
}

function readShortlistFromLocation(): BrokerShortlistPayload | null {
  try {
    return parseBrokerShortlistFromLocation(window.location.pathname, window.location.search);
  } catch {
    return null;
  }
}

function readChaletIdFromLocation(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('unit') || params.get('chalet');
    if (fromQuery) return fromQuery;
    const pathMatch = window.location.pathname.match(/\/(?:unit|chalet)\/([^/]+)/);
    return pathMatch?.[1] ? decodeURIComponent(pathMatch[1]) : null;
  } catch {
    return null;
  }
}

function readHostKeyFromLocation(): string | null {
  try {
    const pathMatch = window.location.pathname.match(/\/(?:b|host)\/([^/]+)/);
    return pathMatch?.[1] ? decodeURIComponent(pathMatch[1]) : null;
  } catch {
    return null;
  }
}

export function useUrlRouting() {
  const [activeSection, setActiveSection] = useState<RouteSection>(readSectionFromLocation);
  const [selectedChaletId, setSelectedChaletId] = useState<string | null>(readChaletIdFromLocation);
  const [selectedHostKey, setSelectedHostKey] = useState<string | null>(readHostKeyFromLocation);
  const [shortlistPayload, setShortlistPayload] = useState<BrokerShortlistPayload | null>(
    readShortlistFromLocation
  );

  useEffect(() => {
    const handlePopState = () => {
      setActiveSection(readSectionFromLocation());
      setSelectedChaletId(readChaletIdFromLocation());
      setSelectedHostKey(readHostKeyFromLocation());
      setShortlistPayload(readShortlistFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    try {
      // Preserve unknown path on 404 screen instead of overwriting URL back to '/'
      if (activeSection === 'not-found' && !selectedChaletId && !selectedHostKey) {
        return;
      }

      const url = new URL(window.location.href);
      url.searchParams.delete('unit');
      url.searchParams.delete('chalet');

      let targetPath = '/';
      if (selectedChaletId) {
        targetPath = `/chalet/${encodeURIComponent(selectedChaletId)}`;
      } else if (selectedHostKey) {
        targetPath = `/b/${encodeURIComponent(selectedHostKey)}`;
      } else if (activeSection === 'shortlist') {
        targetPath = '/shortlist';
        url.searchParams.delete('shortlist');
        if (shortlistPayload?.ids && shortlistPayload.ids.length > 0) {
          url.searchParams.set('ids', sanitizeShortlistIds(shortlistPayload.ids).join(','));
        } else {
          url.searchParams.delete('ids');
        }
        if (shortlistPayload?.title) {
          url.searchParams.set('title', shortlistPayload.title);
        } else {
          url.searchParams.delete('title');
        }
        if (shortlistPayload?.brokerName) {
          url.searchParams.set('by', shortlistPayload.brokerName);
        } else {
          url.searchParams.delete('by');
        }
      } else {
        url.searchParams.delete('ids');
        url.searchParams.delete('shortlist');
        url.searchParams.delete('title');
        url.searchParams.delete('by');
        if (activeSection === 'bookings') {
          targetPath = '/bookings';
        } else if (activeSection === 'support') {
          targetPath = '/support';
        } else if (activeSection === 'pricing') {
          targetPath = '/pricing';
        } else if (activeSection === 'owner') {
          targetPath = '/owner';
        } else if (activeSection === 'admin') {
          targetPath = '/admin';
        } else if (activeSection === 'privacy') {
          targetPath = '/privacy';
        } else if (activeSection === 'terms') {
          targetPath = '/terms';
        } else if (isSeoLandingSection(activeSection)) {
          targetPath = `/${activeSection}`;
        }
      }

      if (targetPath !== url.pathname || window.location.search !== url.search) {
        const nextUrl = `${targetPath}${url.search}`;
        if (selectedChaletId || selectedHostKey || activeSection !== 'home') {
          window.history.pushState(null, '', nextUrl);
        } else {
          window.history.replaceState(null, '', nextUrl);
        }
      }
    } catch {
      // Ignore history API restrictions in embedded contexts
    }
  }, [activeSection, selectedChaletId, selectedHostKey, shortlistPayload]);

  const navigateToSection = (section: RouteSection) => {
    setSelectedChaletId(null);
    setSelectedHostKey(null);
    if (section !== 'shortlist') {
      setShortlistPayload(null);
    }
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openShortlist = (payload: { ids: string[]; title?: string; brokerName?: string }) => {
    setSelectedChaletId(null);
    setSelectedHostKey(null);
    setShortlistPayload({
      ids: sanitizeShortlistIds(payload.ids),
      title: (payload.title ?? '').trim(),
      brokerName: (payload.brokerName ?? '').trim(),
    });
    setActiveSection('shortlist');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openChaletDetail = (chaletId: string) => {
    setSelectedHostKey(null);
    setSelectedChaletId(chaletId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeChaletDetail = () => {
    setSelectedChaletId(null);
  };

  const openHostProfile = (hostKey: string) => {
    setSelectedChaletId(null);
    setSelectedHostKey(hostKey);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeHostProfile = () => {
    setSelectedHostKey(null);
  };

  return {
    activeSection,
    selectedChaletId,
    selectedHostKey,
    shortlistPayload,
    navigateToSection,
    openShortlist,
    openChaletDetail,
    closeChaletDetail,
    openHostProfile,
    closeHostProfile,
  };
}
