import { describe, expect, it } from 'vitest';
import { SUBSCRIPTION_PLANS } from '@/data/subscriptions';
import { CHALET_PUBLIC_SELECT_COLUMNS } from '@/services/agzstayRepository';
import migrationSql from '../../../supabase/migrations/006_secure_v2.sql?raw';
import migration007Sql from '../../../supabase/migrations/007_maintenance_and_legacy_triggers_fix.sql?raw';
import migration008Sql from '../../../supabase/migrations/008_verification_reports_and_stats.sql?raw';
import migration009Sql from '../../../supabase/migrations/009_marketplace_enhancements.sql?raw';
import migration010Sql from '../../../supabase/migrations/010_ux_support_audit_and_booking_hardening.sql?raw';
import migration011Sql from '../../../supabase/migrations/011_broker_suite_and_views.sql?raw';
import migration012Sql from '../../../supabase/migrations/012_marketplace_pro_suite.sql?raw';
import migration013Sql from '../../../supabase/migrations/013_marketplace_growth_and_features.sql?raw';
import pgTapSql from '../../../supabase/tests/006_secure_v2.test.sql?raw';
import repoSource from '@/services/agzstayRepository.ts?raw';

import adminDashboardSource from '@/components/AdminDashboard.tsx?raw';
import advertiserProfileSource from '@/components/AdvertiserProfilePage.tsx?raw';
import appSource from '@/App.tsx?raw';
import heroSearchSource from '@/components/HeroSearch.tsx?raw';
import myBookingsSource from '@/components/MyBookingsPage.tsx?raw';
import navbarSource from '@/components/Navbar.tsx?raw';
import ownerPortalSource from '@/components/OwnerPortal.tsx?raw';
import pricingPageSource from '@/components/PricingPage.tsx?raw';
import propertyCardSource from '@/components/PropertyCard.tsx?raw';
import propertyDetailSource from '@/components/PropertyDetailPage.tsx?raw';
import rentalRequestModalSource from '@/components/RentalRequestModal.tsx?raw';
import supportModalSource from '@/components/SupportContactModal.tsx?raw';
import aiAssistantSource from '../../../api/ai-assistant.ts?raw';
import chaletMetaSource from '../../../api/chalet-meta.ts?raw';
import mainActivitySource from '../../../app/src/main/java/com/masayef/app/MainActivity.kt?raw';

describe('006_secure_v2.sql security & concurrency invariants', () => {
  it('explicitly binds chalets_protect trigger, locks owner profile FOR UPDATE, and merges verification gate', () => {
    expect(migrationSql).toMatch(/create\s+trigger\s+trg_01_chalets_protect/i);
    expect(migrationSql).toMatch(/from\s+public\.profiles\s+p[\s\S]*for\s+update/i);
    expect(migrationSql).toContain("raise exception 'owner_not_verified'");
    expect(migrationSql).toContain("raise exception 'quota_exceeded'");
    // No orphaned unlinked enforce_chalet_verified_owner_publish trigger/function
    expect(migrationSql).toMatch(/drop\s+function\s+if\s+exists\s+public\.enforce_chalet_verified_owner_publish/i);
  });

  it('uses atomic lock + single upsert counter in reveal_listing_contact without X-Forwarded-For spoofing', () => {
    const fnMatch = migrationSql.match(
      /create\s+or\s+replace\s+function\s+public\.reveal_listing_contact[\s\S]*?\$\$;/i
    );
    expect(fnMatch).not.toBeNull();
    const fnBody = fnMatch![0];

    expect(fnBody).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(fnBody).toContain('on conflict (actor_key, window_start) do update');
    expect(fnBody).toContain('where rl.request_count < v_hourly_limit');
    expect(fnBody).toContain('pg_catalog.inet_client_addr()');
    const fnCodeOnly = fnBody.replace(/--.*$/gm, '').toLowerCase();
    expect(fnCodeOnly).not.toContain('x-forwarded-for');
    expect(fnCodeOnly).not.toContain('request.headers');
  });

  it('pins search_path = empty on all SECURITY DEFINER functions and removes role = none bypasses', () => {
    const secDefBlocks = migrationSql.match(
      /create\s+or\s+replace\s+function\s+[\s\S]*?as\s+\$\$/gi
    );
    expect(secDefBlocks && secDefBlocks.length).toBeGreaterThanOrEqual(7);

    for (const header of secDefBlocks ?? []) {
      if (/security\s+definer/i.test(header)) {
        expect(header).toMatch(/set\s+search_path\s*=\s*''/i);
      }
    }

    expect(migrationSql.toLowerCase()).not.toMatch(/current_setting\(\s*'role'[^)]*\)\s*=\s*'none'/);
  });

  it('purges legacy storage.objects policies dynamically and keeps receipts bucket private', () => {
    expect(migrationSql).toMatch(/insert\s+into\s+storage\.buckets[\s\S]*'receipts'[\s\S]*false/i);
    expect(migrationSql).toMatch(/from\s+pg_catalog\.pg_policies[\s\S]*storage[\s\S]*objects/i);
    expect(migrationSql).toMatch(/drop\s+policy\s+if\s+exists\s+%I\s+on\s+storage\.objects/i);
  });

  it('serializes admin_review_subscription per owner and enforces unique partial active subscription index', () => {
    const fnMatch = migrationSql.match(
      /create\s+or\s+replace\s+function\s+public\.admin_review_subscription[\s\S]*?\$\$;/i
    );
    expect(fnMatch).not.toBeNull();
    const fnBody = fnMatch![0];

    expect(fnBody).toMatch(/if\s+not\s+public\.is_admin\(\)/i);
    expect(fnBody).toMatch(/from\s+public\.profiles\s+p[\s\S]*for\s+update/i);
    expect(fnBody).toMatch(/from\s+public\.subscriptions\s+s[\s\S]*for\s+update/i);
    expect(migrationSql).toContain('idx_subscriptions_one_active_per_owner');
    expect(migrationSql).toContain('idx_subscriptions_one_pending_per_owner');
  });

  it('wraps auth.uid() in (select auth.uid()) across RLS policies and matches CHALET_PUBLIC_SELECT_COLUMNS', () => {
    const policyBlocks = migrationSql.match(/create\s+policy\s+[\s\S]*?;/gi) ?? [];
    expect(policyBlocks.length).toBeGreaterThan(10);
    for (const policy of policyBlocks) {
      if (policy.toLowerCase().includes('auth.uid()')) {
        expect(policy.toLowerCase()).toContain('(select auth.uid())');
      }
    }

    // Match explicit GRANT SELECT (...) ON public.chalets with repository allowlist
    const grantMatch = migrationSql.match(
      /grant\s+select\s*\(([^)]*)\)\s*on\s+public\.chalets\s+to\s+anon,\s*authenticated/i
    );
    expect(grantMatch).not.toBeNull();
    const sqlCols = grantMatch![1]
      .split(',')
      .map((c: string) => c.trim())
      .filter(Boolean);
    const tsCols = CHALET_PUBLIC_SELECT_COLUMNS.split(',').map((c: string) => c.trim());

    expect(tsCols).toEqual(sqlCols);
    expect(tsCols).not.toContain('owner_phone');

    // Ensure repository never executes broad .select('*') against chalets
    expect(repoSource).not.toMatch(/from\(\s*'chalets'\s*\)[\s\S]{0,120}\.select\(\s*'\*'\s*\)/);
  });

  it('includes matching pgTAP assertions count with plan(N)', () => {
    const planMatch = pgTapSql.match(/select\s+plan\((\d+)\)/i);
    expect(planMatch).not.toBeNull();
    expect(Number(planMatch![1])).toBe(35);
  });

  it('enforces real Supabase Auth & DB role check on /admin without hardcoded emails or PINs', () => {
    expect(adminDashboardSource).not.toContain('VITE_ADMIN_PIN');
    expect(adminDashboardSource).toContain('هذا الحساب لا يملك صلاحية الإدارة');
    expect(adminDashboardSource).toContain('العودة للرئيسية');
    expect(repoSource).toContain("supabase.rpc('is_admin')");
    expect(repoSource).toContain("supabase.from('profiles').select('role').eq('id', user.id).single()");
    expect(repoSource).not.toContain('loadOwnerSession');
    expect(repoSource).not.toContain('fetchOwnerChaletsByPhone');
    expect(repoSource).not.toMatch(/from\(\s*'receipts'\s*\)\.getPublicUrl/);
  });

  it('keeps frontend SUBSCRIPTION_PLANS in strict parity with SQL plans in 006_secure_v2.sql', () => {
    for (const plan of SUBSCRIPTION_PLANS) {
      const tuplePattern = new RegExp(
        `'${plan.id}'\\s*,\\s*'[^']*'\\s*,\\s*'[^']*'\\s*,\\s*${plan.price}\\s*,\\s*${plan.maxUnits}\\s*,\\s*${plan.isFeaturedEligible}`,
        'i'
      );
      expect(migrationSql).toMatch(tuplePattern);
    }
  });

  it('hardens legacy 002/003 triggers and provides maintenance & legacy-owner RPCs in 007', () => {
    const verificationFnMatch = migration007Sql.match(
      /create\s+or\s+replace\s+function\s+public\.handle_owner_verification_rules[\s\S]*?\$\$;/i
    );
    expect(verificationFnMatch).not.toBeNull();
    const verificationFnCodeOnly = verificationFnMatch![0].replace(/--.*$/gm, '').toLowerCase();
    expect(verificationFnCodeOnly).toContain("set search_path = ''");
    expect(verificationFnCodeOnly).not.toContain('current_user');

    expect(migration007Sql).toMatch(/create\s+or\s+replace\s+function\s+public\.enforce_booking_update_rules[\s\S]*security\s+invoker[\s\S]*set\s+search_path\s*=\s*''/i);
    expect(migration007Sql).toContain('public.expire_subscriptions()');
    expect(migration007Sql).toContain('public.purge_contact_reveals()');
    expect(migration007Sql).toContain('public.admin_link_legacy_owner(');

    const secDefHeaders = migration007Sql.match(
      /create\s+or\s+replace\s+function\s+[\s\S]*?as\s+\$\$/gi
    ) ?? [];
    for (const header of secDefHeaders) {
      if (/security\s+definer/i.test(header)) {
        expect(header).toMatch(/set\s+search_path\s*=\s*''/i);
      }
    }
  });

  it('hardens chalet-meta JSON-LD, Android WebView file picker, password reset, and admin legacy linking', () => {
    expect(chaletMetaSource).toContain('safeJsonLd(jsonLd)');
    expect(chaletMetaSource).toContain("replace(/</g, '\\\\u003c')");
    expect(mainActivitySource).toContain('onShowFileChooser');
    expect(mainActivitySource).toContain('ActivityResultContracts.StartActivityForResult');
    expect(adminDashboardSource).toContain('linkLegacyOwner');
    expect(ownerPortalSource).toContain('sendPasswordResetEmail');
    expect(ownerPortalSource).toContain('updateMyPassword');
    expect(pricingPageSource).toContain('sendPasswordResetEmail');
  });

  it('enforces verification, reveal analytics, and listing report security invariants in 008 and UI', () => {
    const secDefHeaders =
      migration008Sql.match(/create\s+or\s+replace\s+function\s+[\s\S]*?as\s+\$\$/gi) ?? [];
    expect(secDefHeaders.length).toBeGreaterThanOrEqual(5);
    for (const header of secDefHeaders) {
      if (/security\s+definer/i.test(header)) {
        expect(header).toMatch(/set\s+search_path\s*=\s*''/i);
      }
    }

    const codeOnly = migration008Sql.replace(/--.*$/gm, '').toLowerCase();
    expect(codeOnly).not.toContain('current_user');
    expect(codeOnly).not.toContain('pending_review');
    expect(codeOnly).not.toContain('x-forwarded-for');
    expect(codeOnly).not.toContain('request.headers');

    expect(migration008Sql).toContain('pg_catalog.inet_client_addr()');
    expect(migration008Sql).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(migration008Sql).toMatch(/insert\s+into\s+storage\.buckets[\s\S]*'verifications'[\s\S]*false/i);

    const policyBlocks = migration008Sql.match(/create\s+policy\s+[\s\S]*?;/gi) ?? [];
    expect(policyBlocks.length).toBeGreaterThanOrEqual(5);
    for (const policy of policyBlocks) {
      if (policy.toLowerCase().includes('auth.uid()')) {
        expect(policy.toLowerCase()).toContain('(select auth.uid())');
      }
    }

    expect(ownerPortalSource).toContain('submitOwnerVerificationRpc');
    expect(ownerPortalSource).toContain('fetchOwnerContactRevealStats');
    expect(adminDashboardSource).toContain('adminReviewOwnerVerificationRpc');
    expect(adminDashboardSource).toContain('adminReviewListingReportRpc');
    expect(propertyDetailSource).toContain('submitListingReportRpc');
    expect(heroSearchSource).toContain('rentalSegment');
    expect(heroSearchSource).toContain('onApplyFilters');
  });

  it('enforces flexible pricing, review rate limits, and notification RLS invariants in 009 and UI', () => {
    const secDefHeaders =
      migration009Sql.match(/create\s+or\s+replace\s+function\s+[\s\S]*?as\s+\$\$/gi) ?? [];
    expect(secDefHeaders.length).toBeGreaterThanOrEqual(5);
    for (const header of secDefHeaders) {
      if (/security\s+definer/i.test(header)) {
        expect(header).toMatch(/set\s+search_path\s*=\s*''/i);
      }
    }

    const codeOnly = migration009Sql.replace(/--.*$/gm, '').toLowerCase();
    expect(codeOnly).not.toContain('x-forwarded-for');
    expect(codeOnly).not.toContain('request.headers');
    expect(migration009Sql).toContain('pg_catalog.inet_client_addr()');
    expect(migration009Sql).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(migration009Sql).toContain('grant select (id, chalet_id, reviewer_name, rating, comment, is_approved, created_at)');

    const policyBlocks = migration009Sql.match(/create\s+policy\s+[\s\S]*?;/gi) ?? [];
    expect(policyBlocks.length).toBeGreaterThanOrEqual(8);
    for (const policy of policyBlocks) {
      if (policy.toLowerCase().includes('auth.uid()')) {
        expect(policy.toLowerCase()).toContain('(select auth.uid())');
      }
    }

    expect(heroSearchSource).toContain('verifiedOnly');
    expect(appSource).toContain('rating-desc');
    expect(propertyDetailSource).toContain('submitChaletReviewRpc');
    expect(propertyDetailSource).toContain('similarChalets');
    expect(ownerPortalSource).toContain('upsertChaletPricingRule');
    expect(ownerPortalSource).toContain('buildOwnerMarketingCopy');
    expect(navbarSource).toContain('fetchMyNotifications');
  });

  it('enforces server-side booking pricing, support_tickets RLS, audit_logs, and zero select(*) in 010 and UI', () => {
    const secDefHeaders =
      migration010Sql.match(/create\s+or\s+replace\s+function\s+[\s\S]*?as\s+\$\$/gi) ?? [];
    expect(secDefHeaders.length).toBeGreaterThanOrEqual(12);
    for (const header of secDefHeaders) {
      if (/security\s+(definer|invoker)/i.test(header)) {
        expect(header).toMatch(/set\s+search_path\s*=\s*''/i);
      }
    }

    const codeOnly = migration010Sql.replace(/--.*$/gm, '').toLowerCase();
    expect(codeOnly).not.toContain('x-forwarded-for');
    expect(codeOnly).not.toContain('request.headers');
    expect(migration010Sql).toContain('pg_catalog.inet_client_addr()');
    expect(migration010Sql).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(migration010Sql).toContain('bookings_no_overlap');
    expect(migration010Sql).toContain('public.calculate_booking_quote(');
    expect(migration010Sql).toContain('public.create_booking(');
    expect(migration010Sql).toContain('public.modify_my_booking(');
    expect(migration010Sql).toContain('public.cancel_booking(');
    expect(migration010Sql).toContain('public.submit_support_ticket(');
    expect(migration010Sql).toContain('public.admin_update_support_ticket(');
    expect(migration010Sql).toContain('create table if not exists public.support_tickets');
    expect(migration010Sql).toContain('create table if not exists public.audit_logs');
    expect(migration010Sql).toContain('trg_audit_bookings');
    expect(migration010Sql).toContain('trg_audit_profiles');
    expect(migration010Sql).toContain('trg_audit_support_tickets');

    const policyBlocks = migration010Sql.match(/create\s+policy\s+[\s\S]*?;/gi) ?? [];
    expect(policyBlocks.length).toBeGreaterThanOrEqual(3);
    for (const policy of policyBlocks) {
      if (policy.toLowerCase().includes('auth.uid()')) {
        expect(policy.toLowerCase()).toContain('(select auth.uid())');
      }
    }

    // No direct .select('*') anywhere in repository
    expect(repoSource).not.toMatch(/\.select\(\s*'\*'\s*\)/);

    // Guided 3-step booking, MyBookings, Support & Admin Audit UI wiring
    expect(propertyDetailSource).toContain('fetchServerBookingQuote');
    expect(propertyDetailSource).toContain('createBookingViaRpc');
    expect(propertyDetailSource).toContain('bookingStep');
    expect(myBookingsSource).toContain('fetchMyBookingsPage');
    expect(myBookingsSource).toContain('modifyBookingViaRpc');
    expect(myBookingsSource).toContain('cancelBookingViaRpc');
    expect(myBookingsSource).toContain('fetchBookingAuditTimeline');
    expect(supportModalSource).toContain('submitSupportTicketRpc');
    expect(supportModalSource).toContain('fetchMySupportTicketsPage');
    expect(adminDashboardSource).toContain('fetchAdminSupportTicketsPage');
    expect(adminDashboardSource).toContain('adminUpdateSupportTicketRpc');
    expect(adminDashboardSource).toContain('fetchAdminAuditLogsPage');
  });

  it('preserves signed receipt URLs, wires WebP upload compression, live availability calendars, advertiser profiles, and smart WhatsApp after contact reveal', () => {
    expect(repoSource).toContain("from('receipts').createSignedUrl");
    expect(repoSource).toContain('uploadPropertyImagesWithStats');
    expect(repoSource).toContain('compressImageWithStats');
    expect(adminDashboardSource).toContain('resolveReceiptPreviewUrl');

    expect(heroSearchSource).toContain('GUEST_POLICY_OPTIONS');
    expect(heroSearchSource).toContain('PROXIMITY_OPTIONS');
    expect(heroSearchSource).toContain('AMENITIES');

    expect(propertyDetailSource).toContain('InlineAvailabilityCalendar');
    expect(propertyDetailSource).toContain('buildSmartWhatsAppInquiryMessage');
    expect(propertyDetailSource).toContain('onOpenHostProfile');

    expect(ownerPortalSource).toContain('InlineAvailabilityCalendar');
    expect(ownerPortalSource).toContain('handleToggleSingleBlockedDate');
    expect(ownerPortalSource).toContain('uploadPropertyImagesWithStats');
  });

  it('enforces migration 011 security invariants and wires AI Concierge, Auto-Responder, Broker Suite (/b/:slug), and Compare UI', () => {
    const secDefHeaders =
      migration011Sql.match(/create\s+or\s+replace\s+function\s+[\s\S]*?as\s+\$\$/gi) ?? [];
    expect(secDefHeaders.length).toBeGreaterThanOrEqual(3);
    for (const header of secDefHeaders) {
      if (/security\s+definer/i.test(header)) {
        expect(header).toMatch(/set\s+search_path\s*=\s*''/i);
      }
    }

    const codeOnly = migration011Sql.replace(/--.*$/gm, '').toLowerCase();
    expect(codeOnly).not.toContain('x-forwarded-for');
    expect(codeOnly).not.toContain('request.headers');
    expect(migration011Sql).toContain('pg_catalog.inet_client_addr()');
    expect(migration011Sql).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(migration011Sql).toContain('public.record_chalet_view(');
    expect(migration011Sql).toContain('public.get_owner_chalet_analytics()');
    expect(migration011Sql).toContain('public.upsert_my_broker_profile(');

    const policyBlocks = migration011Sql.match(/create\s+policy\s+[\s\S]*?;/gi) ?? [];
    for (const policy of policyBlocks) {
      if (policy.toLowerCase().includes('auth.uid()')) {
        expect(policy.toLowerCase()).toContain('(select auth.uid())');
      }
    }

    // Repo remains free of .select('*')
    expect(repoSource).not.toMatch(/\.select\(\s*'\*'\s*\)/);

    // Feature wiring assertions
    expect(propertyDetailSource).toContain('recordChaletViewRpc');
    expect(ownerPortalSource).toContain('buildSocialMediaListingCopy');
    expect(ownerPortalSource).toContain('portfolioFilter');
    expect(ownerPortalSource).toContain('fetchOwnerViewAnalytics');
  });

  it('enforces migration 012 invariants, zero client Gemini key exposure, and Pro Marketplace wiring', () => {
    const secDefHeaders =
      migration012Sql.match(/create\s+or\s+replace\s+function\s+[\s\S]*?as\s+\$\$/gi) ?? [];
    expect(secDefHeaders.length).toBeGreaterThanOrEqual(7);
    for (const header of secDefHeaders) {
      if (/security\s+definer/i.test(header)) {
        expect(header).toMatch(/set\s+search_path\s*=\s*''/i);
      }
    }

    const codeOnly = migration012Sql.replace(/--.*$/gm, '').toLowerCase();
    expect(codeOnly).not.toContain('x-forwarded-for');
    expect(codeOnly).not.toContain('request.headers');
    expect(migration012Sql).toContain('pg_catalog.inet_client_addr()');
    expect(migration012Sql).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(migration012Sql).toContain('public.submit_ai_lead_inquiry(');
    expect(migration012Sql).toContain('public.sync_chalet_ical_blocked_dates(');
    expect(migration012Sql).toContain('public.upsert_chalet_cobrokering(');

    const policyBlocks = migration012Sql.match(/create\s+policy\s+[\s\S]*?;/gi) ?? [];
    expect(policyBlocks.length).toBeGreaterThanOrEqual(10);
    for (const policy of policyBlocks) {
      if (policy.toLowerCase().includes('auth.uid()')) {
        expect(policy.toLowerCase()).toContain('(select auth.uid())');
      }
    }

    // Zero Gemini API key exposure in frontend
    expect(heroSearchSource).not.toContain('VITE_GEMINI_API_KEY');
    expect(propertyDetailSource).not.toContain('VITE_GEMINI_API_KEY');

    // UI wiring assertions for Pro Marketplace Suite
    expect(heroSearchSource).toContain('instant-availability-toggle');
    expect(propertyDetailSource).toContain('verified-live-photos-badge');
    expect(propertyDetailSource).toContain('hold-24h-button');
    expect(propertyDetailSource).toContain('group-split-cost-box');
    expect(adminDashboardSource).toContain('admin-instant-alerts-banner');
    expect(ownerPortalSource).toContain('ical-sync-box');
    expect(ownerPortalSource).toContain('smart-pricing-insight');
  });

  it('enforces migration 013 SQL security invariants, server-only Gemini key, and marketplace growth wiring', () => {
    const secDefHeaders =
      migration013Sql.match(/create\s+or\s+replace\s+function\s+[\s\S]*?as\s+\$\$/gi) ?? [];
    expect(secDefHeaders.length).toBeGreaterThanOrEqual(6);
    for (const header of secDefHeaders) {
      if (/security\s+definer/i.test(header)) {
        expect(header).toMatch(/set\s+search_path\s*=\s*''/i);
      }
    }

    const codeOnly = migration013Sql.replace(/--.*$/gm, '').toLowerCase();
    expect(codeOnly).not.toContain('x-forwarded-for');
    expect(codeOnly).not.toContain('request.headers');
    expect(migration013Sql).toContain('pg_catalog.inet_client_addr()');
    expect(migration013Sql).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(migration013Sql).toContain('public.get_my_chalet_interaction_status(');
    expect(migration013Sql).toContain('public.submit_rental_request(');
    expect(migration013Sql).toContain('public.submit_rental_request_offer(');
    expect(migration013Sql).toContain('public.confirm_chalet_freshness(');
    expect(migration013Sql).toContain('public.get_resort_ambassador_owner_ids()');

    const policyBlocks = migration013Sql.match(/create\s+policy\s+[\s\S]*?;/gi) ?? [];
    expect(policyBlocks.length).toBeGreaterThanOrEqual(3);
    for (const policy of policyBlocks) {
      if (policy.toLowerCase().includes('auth.uid()')) {
        expect(policy.toLowerCase()).toContain('(select auth.uid())');
      }
    }

    // Server-side /api/ai-assistant endpoint invariants + zero client key exposure
    expect(aiAssistantSource).toContain('process.env.GEMINI_API_KEY');
    expect(aiAssistantSource).toContain('gemini-3.5-flash-lite');
    expect(ownerPortalSource).not.toContain('VITE_GEMINI_API_KEY');
    expect(adminDashboardSource).not.toContain('VITE_GEMINI_API_KEY');
    expect(rentalRequestModalSource).not.toContain('VITE_GEMINI_API_KEY');
    expect(repoSource).not.toMatch(/\.select\(\s*'\*'\s*\)/);

    // Growth & Marketplace UI wiring
    expect(ownerPortalSource).toContain('owner-google-oauth-btn');
    expect(ownerPortalSource).toContain('lead-instant-alert-actions');
    expect(ownerPortalSource).toContain('market-demand-insights-card');
    expect(ownerPortalSource).toContain('broadcast-requests-board');
    expect(ownerPortalSource).toContain('stale-listing-indicator');
    expect(adminDashboardSource).toContain('admin-alert-quick-actions');
    expect(myBookingsSource).toContain('bookings-google-oauth-btn');
    expect(pricingPageSource).toContain('pricing-google-oauth-btn');
    expect(propertyDetailSource).toContain('trip-cost-estimator');
    expect(propertyDetailSource).toContain('video-tour-request-button');
    expect(propertyDetailSource).toContain('verified-review-badge');
    expect(propertyDetailSource).toContain('detail-resort-ambassador-badge');
    expect(propertyCardSource).toContain('resort-ambassador-badge');
    expect(advertiserProfileSource).toContain('profile-resort-ambassador-badge');
    expect(heroSearchSource).toContain('open-rental-request-btn');
    expect(rentalRequestModalSource).toContain('rental-request-modal');
    expect(myBookingsSource).toContain('tab-my-rental-requests');
    expect(myBookingsSource).toContain('my-rental-requests-section');
    expect(myBookingsSource).toContain('rental-offer-card-');
    expect(myBookingsSource).toContain('fetchMyRentalRequests');
    expect(myBookingsSource).toContain('updateMyRentalRequestStatus');
    expect(repoSource).toContain('export async function fetchMyRentalRequests(');
    expect(repoSource).toContain('export async function updateMyRentalRequestStatus(');
  });
});

