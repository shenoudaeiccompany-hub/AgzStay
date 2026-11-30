-- ============================================================================
-- AgzStay Migration 012: Pro Marketplace Suite, AI Lead Alerts, iCal Sync,
-- Co-Brokering Network & Notification Webhooks
-- Run AFTER 006_secure_v2.sql .. 011_broker_suite_and_views.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend `user_notifications` allowed types (`inquiry`, `booking`)
-- ----------------------------------------------------------------------------
alter table public.user_notifications
  drop constraint if exists user_notifications_type_check;

alter table public.user_notifications
  add constraint user_notifications_type_check
  check (type in ('verification', 'subscription', 'report', 'inquiry', 'booking', 'system'));

create or replace function public.notify_user_safe(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_link_section text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    return;
  end if;

  if pg_catalog.to_regclass('public.user_notifications') is not null then
    insert into public.user_notifications (user_id, type, title, body, link_section)
    values (
      p_user_id,
      case
        when p_type in ('verification', 'subscription', 'report', 'inquiry', 'booking', 'system')
          then p_type
        else 'system'
      end,
      p_title,
      p_body,
      p_link_section
    );
  end if;
exception when others then
  null;
end;
$$;

revoke all on function public.notify_user_safe(uuid, text, text, text, text) from public;
grant execute on function public.notify_user_safe(uuid, text, text, text, text) to authenticated, service_role;

-- Notify unit owner automatically when a new protected hold / booking is created
create or replace function public.notify_on_booking_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
begin
  select c.owner_id
    into v_owner_id
  from public.chalets c
  where c.id = new.chalet_id;

  if v_owner_id is not null then
    perform public.notify_user_safe(
      v_owner_id,
      'booking',
      'طلب حجز مبدئي جديد على وحدتك',
      pg_catalog.format('طلب حجز من %s للوحدة "%s" (%s ← %s).', new.guest_name, new.chalet_title, new.check_in, new.check_out),
      'owner'
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_012_notify_booking_insert on public.bookings;
create trigger trg_012_notify_booking_insert
  after insert on public.bookings
  for each row execute function public.notify_on_booking_insert();

-- ----------------------------------------------------------------------------
-- 2. AI Lead Inquiries (`ai_lead_inquiries`) + Rate-Limited RPC
-- ----------------------------------------------------------------------------
create table if not exists public.ai_lead_inquiries (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  chalet_id text not null references public.chalets(id) on delete cascade,
  owner_id uuid references public.profiles(id) on delete set null,
  chalet_title text not null,
  visitor_name text not null default 'زائر مهتم',
  visitor_phone text not null default '',
  check_in date,
  check_out date,
  nights integer not null default 2 check (nights > 0 and nights <= 180),
  guests integer not null default 2 check (guests > 0 and guests <= 40),
  estimated_total numeric not null default 0 check (estimated_total >= 0),
  summary_text text not null default '',
  source text not null default 'auto_responder' check (source in ('auto_responder', 'whatsapp_summary', 'hold_24h')),
  status text not null default 'new' check (status in ('new', 'contacted', 'archived')),
  created_at timestamptz not null default pg_catalog.now()
);

alter table public.ai_lead_inquiries
  add column if not exists chalet_id text,
  add column if not exists owner_id uuid references public.profiles(id) on delete set null,
  add column if not exists chalet_title text not null default '',
  add column if not exists visitor_name text not null default 'زائر مهتم',
  add column if not exists visitor_phone text not null default '',
  add column if not exists check_in date,
  add column if not exists check_out date,
  add column if not exists nights integer not null default 2,
  add column if not exists guests integer not null default 2,
  add column if not exists estimated_total numeric not null default 0,
  add column if not exists summary_text text not null default '',
  add column if not exists source text not null default 'auto_responder',
  add column if not exists status text not null default 'new',
  add column if not exists created_at timestamptz not null default pg_catalog.now();

create index if not exists idx_ai_lead_inquiries_owner_created
  on public.ai_lead_inquiries (owner_id, status, created_at desc);

create index if not exists idx_ai_lead_inquiries_chalet_created
  on public.ai_lead_inquiries (chalet_id, created_at desc);

alter table public.ai_lead_inquiries enable row level security;

drop policy if exists "ai_lead_inquiries_owner_select" on public.ai_lead_inquiries;
drop policy if exists "ai_lead_inquiries_owner_update" on public.ai_lead_inquiries;

create policy "ai_lead_inquiries_owner_select"
  on public.ai_lead_inquiries for select
  using (owner_id = (select auth.uid()) or public.is_admin());

create policy "ai_lead_inquiries_owner_update"
  on public.ai_lead_inquiries for update
  using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()) or public.is_admin());

revoke all on table public.ai_lead_inquiries from public, anon, authenticated;
grant select, update on table public.ai_lead_inquiries to authenticated;

create or replace function public.submit_ai_lead_inquiry(
  p_chalet_id text,
  p_visitor_name text default 'زائر مهتم',
  p_visitor_phone text default '',
  p_check_in date default null,
  p_check_out date default null,
  p_nights integer default 2,
  p_guests integer default 2,
  p_estimated_total numeric default 0,
  p_summary_text text default '',
  p_source text default 'auto_responder'
)
returns public.ai_lead_inquiries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chalet record;
  v_actor_key text;
  v_window timestamptz := pg_catalog.date_trunc('hour', pg_catalog.now());
  v_allowed integer := 0;
  v_inserted public.ai_lead_inquiries;
  v_safe_name text;
  v_safe_phone text;
  v_safe_summary text;
  v_safe_source text;
begin
  if p_chalet_id is null or pg_catalog.btrim(p_chalet_id) = '' then
    raise exception 'invalid_chalet_id';
  end if;

  select c.id, c.owner_id, c.title
    into v_chalet
  from public.chalets c
  where c.id = p_chalet_id
    and c.availability_status = 'active';

  if v_chalet.id is null then
    raise exception 'chalet_not_found';
  end if;

  v_actor_key := 'lead:' || coalesce((select auth.uid())::text, pg_catalog.host(pg_catalog.inet_client_addr()), 'unknown') || ':' || p_chalet_id;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_actor_key));

  insert into public.contact_reveal_rate_limits (actor_key, window_start, request_count)
  values (v_actor_key, v_window, 1)
  on conflict (actor_key, window_start) do update
    set request_count = public.contact_reveal_rate_limits.request_count + 1
  where public.contact_reveal_rate_limits.request_count < 10
  returning request_count into v_allowed;

  if v_allowed is null then
    raise exception 'rate_limit_exceeded';
  end if;

  v_safe_name := coalesce(nullif(pg_catalog.left(pg_catalog.btrim(p_visitor_name), 80), ''), 'زائر مهتم');
  v_safe_phone := pg_catalog.left(pg_catalog.btrim(coalesce(p_visitor_phone, '')), 30);
  v_safe_summary := pg_catalog.left(pg_catalog.btrim(coalesce(p_summary_text, '')), 1000);
  v_safe_source := case
    when p_source in ('auto_responder', 'whatsapp_summary', 'hold_24h') then p_source
    else 'auto_responder'
  end;

  insert into public.ai_lead_inquiries (
    chalet_id,
    owner_id,
    chalet_title,
    visitor_name,
    visitor_phone,
    check_in,
    check_out,
    nights,
    guests,
    estimated_total,
    summary_text,
    source
  )
  values (
    v_chalet.id,
    v_chalet.owner_id,
    v_chalet.title,
    v_safe_name,
    v_safe_phone,
    p_check_in,
    p_check_out,
    greatest(1, least(180, coalesce(p_nights, 2))),
    greatest(1, least(40, coalesce(p_guests, 2))),
    greatest(0, coalesce(p_estimated_total, 0)),
    v_safe_summary,
    v_safe_source
  )
  returning * into v_inserted;

  if v_chalet.owner_id is not null then
    perform public.notify_user_safe(
      v_chalet.owner_id,
      'inquiry',
      'استفسار عميل جاد جديد',
      pg_catalog.format(
        'استفسار عبر المساعد الآلي من %s على "%s" (%s ليالٍ • %s أفراد).',
        v_safe_name,
        v_chalet.title,
        greatest(1, coalesce(p_nights, 2)),
        greatest(1, coalesce(p_guests, 2))
      ),
      'owner'
    );
  end if;

  return v_inserted;
end;
$$;

revoke all on function public.submit_ai_lead_inquiry(text, text, text, date, date, integer, integer, numeric, text, text) from public;
grant execute on function public.submit_ai_lead_inquiry(text, text, text, date, date, integer, integer, numeric, text, text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. iCal Calendar Sync Settings & Public Feed (`chalet_ical_links`)
-- ----------------------------------------------------------------------------
create table if not exists public.chalet_ical_links (
  chalet_id text primary key references public.chalets(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  import_url text not null default '',
  auto_sync_enabled boolean not null default true,
  last_synced_at timestamptz,
  last_sync_count integer not null default 0,
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.chalet_ical_links enable row level security;

drop policy if exists "chalet_ical_links_owner_select" on public.chalet_ical_links;
drop policy if exists "chalet_ical_links_owner_insert" on public.chalet_ical_links;
drop policy if exists "chalet_ical_links_owner_update" on public.chalet_ical_links;
drop policy if exists "chalet_ical_links_owner_delete" on public.chalet_ical_links;

create policy "chalet_ical_links_owner_select"
  on public.chalet_ical_links for select
  using (owner_id = (select auth.uid()) or public.is_admin());

create policy "chalet_ical_links_owner_insert"
  on public.chalet_ical_links for insert
  with check (owner_id = (select auth.uid()) or public.is_admin());

create policy "chalet_ical_links_owner_update"
  on public.chalet_ical_links for update
  using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()) or public.is_admin());

create policy "chalet_ical_links_owner_delete"
  on public.chalet_ical_links for delete
  using (owner_id = (select auth.uid()) or public.is_admin());

revoke all on table public.chalet_ical_links from public, anon, authenticated;
grant select, insert, update, delete on table public.chalet_ical_links to authenticated;

create or replace function public.upsert_chalet_ical_settings(
  p_chalet_id text,
  p_import_url text,
  p_auto_sync boolean default true
)
returns public.chalet_ical_links
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner_id uuid;
  v_clean_url text;
  v_row public.chalet_ical_links;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select c.owner_id into v_owner_id
  from public.chalets c
  where c.id = p_chalet_id;

  if v_owner_id is null or (v_owner_id <> v_uid and not public.is_admin()) then
    raise exception 'forbidden';
  end if;

  v_clean_url := pg_catalog.left(pg_catalog.btrim(coalesce(p_import_url, '')), 600);
  if v_clean_url <> '' and v_clean_url !~* '^https?://' then
    raise exception 'invalid_ical_url';
  end if;

  insert into public.chalet_ical_links (chalet_id, owner_id, import_url, auto_sync_enabled, updated_at)
  values (p_chalet_id, v_owner_id, v_clean_url, coalesce(p_auto_sync, true), pg_catalog.now())
  on conflict (chalet_id) do update
    set import_url = excluded.import_url,
        auto_sync_enabled = excluded.auto_sync_enabled,
        updated_at = pg_catalog.now()
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.upsert_chalet_ical_settings(text, text, boolean) from public;
grant execute on function public.upsert_chalet_ical_settings(text, text, boolean) to authenticated, service_role;

create or replace function public.sync_chalet_ical_blocked_dates(
  p_chalet_id text,
  p_dates text[],
  p_import_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_chalet public.chalets;
  v_valid_dates text[];
  v_merged_dates text[];
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_chalet
  from public.chalets c
  where c.id = p_chalet_id
  for update;

  if v_chalet.id is null or (v_chalet.owner_id <> v_uid and not public.is_admin()) then
    raise exception 'forbidden';
  end if;

  select coalesce(array_agg(distinct d order by d), '{}'::text[])
    into v_valid_dates
  from unnest(coalesce(p_dates, '{}'::text[])) as d
  where d ~ '^\d{4}-\d{2}-\d{2}$';

  select coalesce(array_agg(distinct d order by d), '{}'::text[])
    into v_merged_dates
  from (
    select unnest(coalesce(v_chalet.blocked_dates, '{}'::text[])) as d
    union all
    select unnest(v_valid_dates) as d
  ) combined;

  update public.chalets
     set blocked_dates = v_merged_dates
   where id = p_chalet_id;

  insert into public.chalet_ical_links (
    chalet_id,
    owner_id,
    import_url,
    last_synced_at,
    last_sync_count,
    updated_at
  )
  values (
    p_chalet_id,
    v_chalet.owner_id,
    coalesce(nullif(pg_catalog.btrim(p_import_url), ''), ''),
    pg_catalog.now(),
    coalesce(array_length(v_valid_dates, 1), 0),
    pg_catalog.now()
  )
  on conflict (chalet_id) do update
    set import_url = case
          when coalesce(nullif(pg_catalog.btrim(p_import_url), ''), '') <> ''
            then pg_catalog.btrim(p_import_url)
          else public.chalet_ical_links.import_url
        end,
        last_synced_at = pg_catalog.now(),
        last_sync_count = coalesce(array_length(v_valid_dates, 1), 0),
        updated_at = pg_catalog.now();

  return pg_catalog.jsonb_build_object(
    'chalet_id', p_chalet_id,
    'imported_count', coalesce(array_length(v_valid_dates, 1), 0),
    'blocked_dates', v_merged_dates
  );
end;
$$;

revoke all on function public.sync_chalet_ical_blocked_dates(text, text[], text) from public;
grant execute on function public.sync_chalet_ical_blocked_dates(text, text[], text) to authenticated, service_role;

create or replace function public.get_chalet_ical_feed(p_chalet_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_chalet record;
  v_booking_ranges jsonb;
begin
  select c.id, c.title, c.governorate, c.city, c.area_or_village, c.blocked_dates
    into v_chalet
  from public.chalets c
  where c.id = p_chalet_id
    and c.availability_status = 'active';

  if v_chalet.id is null then
    return null;
  end if;

  select coalesce(
    jsonb_agg(
      pg_catalog.jsonb_build_object(
        'check_in', b.check_in::text,
        'check_out', b.check_out::text,
        'status', b.status
      )
      order by b.check_in
    ),
    '[]'::jsonb
  )
    into v_booking_ranges
  from public.bookings b
  where b.chalet_id = p_chalet_id
    and b.status in ('pending', 'approved', 'payment_submitted', 'confirmed', 'modified', 'pending_verification');

  return pg_catalog.jsonb_build_object(
    'id', v_chalet.id,
    'title', v_chalet.title,
    'location', pg_catalog.concat_ws(' - ', nullif(v_chalet.governorate, ''), nullif(v_chalet.city, ''), nullif(v_chalet.area_or_village, '')),
    'blocked_dates', to_jsonb(coalesce(v_chalet.blocked_dates, '{}'::text[])),
    'booking_ranges', v_booking_ranges
  );
end;
$$;

revoke all on function public.get_chalet_ical_feed(text) from public;
grant execute on function public.get_chalet_ical_feed(text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Co-Brokering Network (`chalet_cobrokering`)
-- ----------------------------------------------------------------------------
create table if not exists public.chalet_cobrokering (
  chalet_id text primary key references public.chalets(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  is_enabled boolean not null default false,
  commission_percent numeric not null default 5 check (commission_percent >= 0 and commission_percent <= 50),
  broker_note text not null default '',
  contact_phone text not null default '',
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_chalet_cobrokering_enabled
  on public.chalet_cobrokering (is_enabled, updated_at desc);

alter table public.chalet_cobrokering enable row level security;

drop policy if exists "chalet_cobrokering_authenticated_select" on public.chalet_cobrokering;
drop policy if exists "chalet_cobrokering_owner_insert" on public.chalet_cobrokering;
drop policy if exists "chalet_cobrokering_owner_update" on public.chalet_cobrokering;
drop policy if exists "chalet_cobrokering_owner_delete" on public.chalet_cobrokering;

create policy "chalet_cobrokering_authenticated_select"
  on public.chalet_cobrokering for select
  using (
    (is_enabled = true and (select auth.uid()) is not null)
    or owner_id = (select auth.uid())
    or public.is_admin()
  );

create policy "chalet_cobrokering_owner_insert"
  on public.chalet_cobrokering for insert
  with check (owner_id = (select auth.uid()) or public.is_admin());

create policy "chalet_cobrokering_owner_update"
  on public.chalet_cobrokering for update
  using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()) or public.is_admin());

create policy "chalet_cobrokering_owner_delete"
  on public.chalet_cobrokering for delete
  using (owner_id = (select auth.uid()) or public.is_admin());

revoke all on table public.chalet_cobrokering from public, anon, authenticated;
grant select, insert, update, delete on table public.chalet_cobrokering to authenticated;

create or replace function public.upsert_chalet_cobrokering(
  p_chalet_id text,
  p_is_enabled boolean,
  p_commission_percent numeric default 5,
  p_broker_note text default ''
)
returns public.chalet_cobrokering
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner_id uuid;
  v_phone text := '';
  v_row public.chalet_cobrokering;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select c.owner_id into v_owner_id
  from public.chalets c
  where c.id = p_chalet_id;

  if v_owner_id is null or (v_owner_id <> v_uid and not public.is_admin()) then
    raise exception 'forbidden';
  end if;

  select coalesce(cc.owner_phone, p.phone, '')
    into v_phone
  from public.profiles p
  left join public.chalet_contacts cc on cc.chalet_id = p_chalet_id
  where p.id = v_owner_id;

  insert into public.chalet_cobrokering (
    chalet_id,
    owner_id,
    is_enabled,
    commission_percent,
    broker_note,
    contact_phone,
    updated_at
  )
  values (
    p_chalet_id,
    v_owner_id,
    coalesce(p_is_enabled, false),
    greatest(0, least(50, coalesce(p_commission_percent, 5))),
    pg_catalog.left(pg_catalog.btrim(coalesce(p_broker_note, '')), 250),
    coalesce(v_phone, ''),
    pg_catalog.now()
  )
  on conflict (chalet_id) do update
    set is_enabled = excluded.is_enabled,
        commission_percent = excluded.commission_percent,
        broker_note = excluded.broker_note,
        contact_phone = case when excluded.contact_phone <> '' then excluded.contact_phone else public.chalet_cobrokering.contact_phone end,
        updated_at = pg_catalog.now()
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.upsert_chalet_cobrokering(text, boolean, numeric, text) from public;
grant execute on function public.upsert_chalet_cobrokering(text, boolean, numeric, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Notification Webhooks (`notification_webhooks`) for Brokers & Admin
-- ----------------------------------------------------------------------------
create table if not exists public.notification_webhooks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  webhook_url text not null default '',
  is_enabled boolean not null default false,
  events text[] not null default array['inquiry', 'subscription']::text[],
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.notification_webhooks enable row level security;

drop policy if exists "notification_webhooks_owner_select" on public.notification_webhooks;
drop policy if exists "notification_webhooks_owner_insert" on public.notification_webhooks;
drop policy if exists "notification_webhooks_owner_update" on public.notification_webhooks;
drop policy if exists "notification_webhooks_owner_delete" on public.notification_webhooks;

create policy "notification_webhooks_owner_select"
  on public.notification_webhooks for select
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "notification_webhooks_owner_insert"
  on public.notification_webhooks for insert
  with check (user_id = (select auth.uid()) or public.is_admin());

create policy "notification_webhooks_owner_update"
  on public.notification_webhooks for update
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()) or public.is_admin());

create policy "notification_webhooks_owner_delete"
  on public.notification_webhooks for delete
  using (user_id = (select auth.uid()) or public.is_admin());

revoke all on table public.notification_webhooks from public, anon, authenticated;
grant select, insert, update, delete on table public.notification_webhooks to authenticated;
