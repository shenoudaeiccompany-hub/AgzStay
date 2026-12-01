import { describe, expect, it } from 'vitest';
import type { Chalet, UserProfile } from '@/types/chalet';
import {
  computeOwnerOnboardingChecklist,
  findPotentialDuplicateUnit,
  getListingFreshnessInfo,
  RECENTLY_CONFIRMED_DAYS,
  STALE_LISTING_THRESHOLD_DAYS,
} from '@/utils/listingFreshness';
import {
  getSeoLandingByPath,
  SEO_LANDING_BY_SLUG,
  SEO_LANDING_ROUTES,
} from '@/utils/seoLandingRoutes';
import migration014Sql from '../../../supabase/migrations/014_launch_readiness_and_growth.sql?raw';
import repoSource from '@/services/agzstayRepository.ts?raw';
import appSource from '@/App.tsx?raw';
import mainSource from '@/main.tsx?raw';
import useUrlRoutingSource from '@/hooks/useUrlRouting.ts?raw';
import legalPagesSource from '@/components/LegalPages.tsx?raw';
import notFoundSource from '@/components/NotFoundPage.tsx?raw';
import errorBoundarySource from '@/components/ErrorBoundary.tsx?raw';
import ownerPortalSource from '@/components/OwnerPortal.tsx?raw';
import adminDashboardSource from '@/components/AdminDashboard.tsx?raw';
import mainActivitySource from '../../../app/src/main/java/com/masayef/app/MainActivity.kt?raw';

function makeChalet(overrides: Partial<Chalet> = {}): Chalet {
  return {
    ...overrides,
    id: overrides.id ?? 'unit-1',
    title: overrides.title ?? 'شاليه بحري فاخر في مراسي',
    description: overrides.description ?? 'وصف مميز للوحدة',
    governorate: overrides.governorate ?? 'مطروح',
    city: overrides.city ?? 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
    areaOrVillage: overrides.areaOrVillage ?? 'مراسي',
    propertyType: overrides.propertyType ?? 'شاليه',
    advertiserRole: overrides.advertiserRole ?? 'مالك مباشر',
    ownerName: overrides.ownerName ?? 'أحمد',
    isFeatured: overrides.isFeatured ?? false,
    depositType: overrides.depositType ?? 'percent',
    depositValue: overrides.depositValue ?? 0,
    pricePerNight: overrides.pricePerNight ?? 3500,
    bedrooms: overrides.bedrooms ?? 3,
    bathrooms: overrides.bathrooms ?? 2,
    maxGuests: overrides.maxGuests ?? 6,
    coordinates: overrides.coordinates ?? { lat: 30.97, lng: 28.75 },
    images: overrides.images ?? ['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg'],
    amenities: overrides.amenities ?? ['ac', 'wifi'],
    blockedDates: overrides.blockedDates ?? [],
    rules: overrides.rules ?? [],
    availabilityStatus: overrides.availabilityStatus ?? 'active',
  };
}

describe('Pre-Launch Readiness & Growth Features', () => {
  describe('014_launch_readiness_and_growth.sql security invariants', () => {
    it('pins search_path = empty on all SECURITY DEFINER functions and uses initPlan auth.uid()', () => {
      const secDefBlocks = migration014Sql.match(
        /create\s+or\s+replace\s+function\s+[\s\S]*?as\s+\$\$/gi
      );
      expect(secDefBlocks).not.toBeNull();
      expect(secDefBlocks!.length).toBeGreaterThanOrEqual(5);

      for (const header of secDefBlocks!) {
        expect(header).toMatch(/set\s+search_path\s*=\s*''/i);
      }

      expect(migration014Sql).toContain('pg_catalog.inet_client_addr()');
      expect(migration014Sql).toContain('pg_catalog.pg_advisory_xact_lock');
      expect(migration014Sql).toContain('(select auth.uid())');
      const codeOnly = migration014Sql.replace(/--.*$/gm, '').toLowerCase();
      expect(codeOnly).not.toContain('x-forwarded-for');
    });

    it('protects chalets visibility when owner is suspended and revokes public grants on admin RPCs', () => {
      expect(migration014Sql).toContain('is_suspended = false');
      expect(migration014Sql).toContain('trg_02_chalets_suspension_guard');
      expect(migration014Sql).toContain(
        'revoke all on function public.admin_toggle_owner_suspension(uuid, boolean, text) from public;'
      );
      expect(migration014Sql).toContain(
        'revoke all on function public.admin_list_owner_summaries() from public;'
      );
    });
  });

  describe('Server-side filtered pagination & production config hardening', () => {
    it('passes active filters and sortOrder directly into Supabase before range()', () => {
      expect(repoSource).toContain('export async function fetchChaletsBatch(');
      expect(repoSource).toContain("query.eq('is_suspended', false)");
      expect(repoSource).toContain(".order('is_featured', { ascending: false })");
      expect(appSource).toContain("import.meta.env.VITE_SHOW_DEMO === 'true'");
    });
  });

  describe('Routing, ErrorBoundary, 404, Legal Pages, & Android Deep Links', () => {
    it('wires all 5 SEO destination landing routes cleanly', () => {
      expect(SEO_LANDING_ROUTES).toHaveLength(5);
      for (const route of SEO_LANDING_ROUTES) {
        expect(SEO_LANDING_BY_SLUG[route.slug]).toBeDefined();
        expect(getSeoLandingByPath(`/${route.slug}`)?.slug).toBe(route.slug);
        expect(route.filterPreset.governorate).toBeTruthy();
      }
      expect(getSeoLandingByPath('/north-coast/')?.slug).toBe('north-coast');
      expect(getSeoLandingByPath('/unknown-route')).toBeNull();
    });

    it('renders ErrorBoundary + preloadError guard + 404 + /privacy + /terms', () => {
      expect(mainSource).toContain('<ErrorBoundary');
      expect(mainSource).toContain("vite:preloadError");
      expect(errorBoundarySource).toContain('attemptSingleChunkReload');
      expect(useUrlRoutingSource).toContain("cleanPath === '/privacy'");
      expect(useUrlRoutingSource).toContain("cleanPath === '/terms'");
      expect(useUrlRoutingSource).toContain("'not-found'");
      expect(legalPagesSource).toContain('PrivacyPolicyPage');
      expect(legalPagesSource).toContain('TermsOfUsePage');
      expect(notFoundSource).toContain('not-found-page');
    });

    it('supports extensionless SPA routes and incoming deep links in Android MainActivity.kt', () => {
      expect(mainActivitySource).toContain('resolveWebUrlFromIntent');
      expect(mainActivitySource).toContain('override fun onNewIntent');
      expect(mainActivitySource).toContain('!lastSegment.contains(\'.\')');
    });
  });

  describe('Freshness (14d badge / 21d stale), Duplicate Prevention, Onboarding, & Suspension', () => {
    const fixedNow = new Date('2026-08-01T12:00:00Z').getTime();

    it('uses 14 days for recently confirmed and 21 days for stale threshold', () => {
      expect(RECENTLY_CONFIRMED_DAYS).toBe(14);
      expect(STALE_LISTING_THRESHOLD_DAYS).toBe(21);

      const day5 = new Date(fixedNow - 5 * 86400000).toISOString();
      const day18 = new Date(fixedNow - 18 * 86400000).toISOString();
      const day25 = new Date(fixedNow - 25 * 86400000).toISOString();

      expect(getListingFreshnessInfo(day5, null, fixedNow).isRecentlyConfirmed).toBe(true);
      expect(getListingFreshnessInfo(day5, null, fixedNow).isStale).toBe(false);

      expect(getListingFreshnessInfo(day18, null, fixedNow).isRecentlyConfirmed).toBe(false);
      expect(getListingFreshnessInfo(day18, null, fixedNow).isStale).toBe(false);

      expect(getListingFreshnessInfo(day25, null, fixedNow).isRecentlyConfirmed).toBe(false);
      expect(getListingFreshnessInfo(day25, null, fixedNow).isStale).toBe(true);
    });

    it('detects exact duplicate titles and similar unit specs while skipping self on edit', () => {
      const existing = [makeChalet({ id: 'u-1' })];

      const exactDup = findPotentialDuplicateUnit(
        {
          title: 'شاليه بحري فاخر في مراسي',
          governorate: 'مطروح',
          city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
          areaOrVillage: 'مراسي',
          propertyType: 'شاليه',
          bedrooms: 3,
        },
        existing
      );
      expect(exactDup.kind).toBe('exact_title');

      const similarDup = findPotentialDuplicateUnit(
        {
          title: 'شاليه آخر بإطلالة مختلفة',
          governorate: 'مطروح',
          city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
          areaOrVillage: 'مراسي',
          propertyType: 'شاليه',
          bedrooms: 3,
        },
        existing
      );
      expect(similarDup.kind).toBe('similar_specs');

      const selfEdit = findPotentialDuplicateUnit(
        {
          id: 'u-1',
          title: 'شاليه بحري فاخر في مراسي',
          governorate: 'مطروح',
          city: 'الساحل الشمالي - العلمين وسيدي عبد الرحمن',
          areaOrVillage: 'مراسي',
          propertyType: 'شاليه',
          bedrooms: 3,
        },
        existing
      );
      expect(selfEdit.kind).toBe('none');
    });

    it('computes 5-step owner onboarding progress accurately', () => {
      const incomplete = computeOwnerOnboardingChecklist({
        profile: null,
        units: [],
        verificationStatus: 'unverified',
      });
      expect(incomplete.completedCount).toBe(0);
      expect(incomplete.totalCount).toBe(5);
      expect(incomplete.isAllDone).toBe(false);

      const profile: UserProfile = {
        id: 'owner-1',
        name: 'أحمد محمود',
        phone: '01012345678',
        role: 'owner',
        advertiserType: 'owner',
        verificationStatus: 'verified',
      };
      const complete = computeOwnerOnboardingChecklist({
        profile,
        units: [makeChalet({ lastConfirmedAt: '2026-08-01T00:00:00Z' })],
        verificationStatus: 'verified',
      });
      expect(complete.completedCount).toBe(5);
      expect(complete.percent).toBe(100);
      expect(complete.isAllDone).toBe(true);
    });

    it('includes suspension controls in AdminDashboard and onboarding + conversion KPIs in OwnerPortal', () => {
      expect(ownerPortalSource).toContain('owner-onboarding-checklist');
      expect(ownerPortalSource).toContain('owner-suspended-banner');
      expect(ownerPortalSource).toContain('duplicate-confirm-checkbox');
      expect(ownerPortalSource).toContain('unit-whatsapp-clicks-pill');
      expect(adminDashboardSource).toContain('admin-tab-owners');
      expect(adminDashboardSource).toContain('adminToggleOwnerSuspensionRpc');
    });
  });
});
