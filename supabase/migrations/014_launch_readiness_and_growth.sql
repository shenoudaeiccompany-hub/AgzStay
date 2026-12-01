-- ============================================================================
-- AgzStay Migration 014: Launch Readiness, Server Pagination Indexes,
-- Owner Suspension Controls, Freshness Confirmation & Conversion Funnel
-- Run AFTER 006_secure_v2.sql .. 013_marketplace_growth_and_features.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Profile & Chalet Suspension + Freshness + Conversion Funnel Columns
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_suspended boolean not null default false,
  add column if not exists suspended_reason text not null default '',
  add column if not exists suspended_at timestamptz;

grant select (is_suspended, suspended_reason, suspended_at)
  on public.profiles to authenticated;

alter table public.chalets
  add column if not exists last_confirmed_at timestamptz not null default pg_catalog.now(),
  add column if not exists is_suspended boolean not null default false,
  add column if not exists views_count integer not null default 0,
  add column if not exists reveals_count integer not null default 0,
  add column if not exists whatsapp_clicks integer not null default 0;

-- Backfill last_confirmed_at and existing historical counters idempotently
update public.chalets
   set last_confirmed_at = coalesce(updated_at, created_at, pg_catalog.now())
 where last_confirmed_at is null
    or last_confirmed_at > pg_catalog.now() - interval '5 seconds';

do $$
begin
  if pg_catalog.to_regclass('public.chalet_view_logs') is not null then
    update public.chalets c
       set views_count = greatest(
         coalesce(c.views_count, 0),
         (select pg_catalog.count(*)::integer from public.chalet_view_logs v where v.chalet_id = c.id)
       );
  end if;

  if pg_catalog.to_regclass('public.contact_reveal_logs') is not null then
    update public.chalets c
       set reveals_count = greatest(
         coalesce(c.reveals_count, 0),
         (select pg_catalog.count(*)::integer from public.contact_reveal_logs cr where cr.chalet_id = c.id)
       );
  end if;
end $$;

-- Additive safe public column grants (preserves 006_secure_v2.sql allowlist)
grant select (last_confirmed_at, is_suspended, views_count, reveals_count, whatsapp_clicks)
  on public.chalets to anon, authenticated;

-- Composite index for server-side filtered pagination queries
create index if not exists idx_chalets_active_search
  on public.chalets (availability_status, is_suspended, is_featured desc, created_at desc);

create index if not exists idx_chalets_price_filter
  on public.chalets (availability_status, is_suspended, price_per_night)
  where availability_status = 'active' and is_suspended = false;

-- Exclude suspended listings from public discovery while letting owner/admin view
drop policy if exists "chalets_public_read_active" on public.chalets;
create policy "chalets_public_read_active"
  on public.chalets for select
  using (
    (availability_status = 'active' and coalesce(is_suspended, false) = false)
    or owner_id = (select auth.uid())
    or public.is_admin()
  );

-- Guard trigger (runs alphabetically after trg_01_chalets_protect)
create or replace function public.chalets_suspension_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trusted_db_role boolean;
  v_is_admin boolean;
  v_profile_suspended boolean := false;
begin
  v_trusted_db_role := (current_user in ('postgres', 'supabase_admin', 'service_role'));
  v_is_admin := public.is_admin();

  if not v_trusted_db_role and not v_is_admin then
    select coalesce(p.is_suspended, false)
      into v_profile_suspended
    from public.profiles p
    where p.id = new.owner_id;

    if v_profile_suspended then
      raise exception 'account_suspended';
    end if;

    if tg_op = 'INSERT' then
      new.is_suspended := false;
      new.views_count := 0;
      new.reveals_count := 0;
      new.whatsapp_clicks := 0;
      new.last_confirmed_at := coalesce(new.last_confirmed_at, pg_catalog.now());
    elsif tg_op = 'UPDATE' then
      new.is_suspended := old.is_suspended;
      new.views_count := old.views_count;
      new.reveals_count := old.reveals_count;
      new.whatsapp_clicks := old.whatsapp_clicks;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_02_chalets_suspension_guard on public.chalets;
create trigger trg_02_chalets_suspension_guard
  before insert or update on public.chalets
  for each row execute function public.chalets_suspension_guard();

-- ----------------------------------------------------------------------------
-- 2. Freshness Confirmation + View Counter Sync
-- ----------------------------------------------------------------------------
create or replace function public.confirm_chalet_freshness(p_chalet_id text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner_id uuid;
  v_now timestamptz := pg_catalog.now();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select c.owner_id
    into v_owner_id
  from public.chalets c
  where c.id = p_chalet_id;

  if v_owner_id is null or (v_owner_id <> v_uid and not public.is_admin()) then
    raise exception 'forbidden';
  end if;

  update public.chalets
     set last_confirmed_at = v_now,
         updated_at = v_now
   where id = p_chalet_id;

  return v_now;
end;
$$;

revoke all on function public.confirm_chalet_freshness(text) from public;
grant execute on function public.confirm_chalet_freshness(text) to authenticated, service_role;

create or replace function public.record_chalet_view(p_chalet_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_ip text;
  v_actor text;
  v_bucket timestamptz;
  v_exists boolean;
begin
  if trim(coalesce(p_chalet_id, '')) = '' then
    return false;
  end if;

  select exists (
    select 1
    from public.chalets c
    where c.id = p_chalet_id
      and c.availability_status = 'active'
      and coalesce(c.is_suspended, false) = false
  ) into v_exists;

  if not v_exists then
    return false;
  end if;

  v_uid := (select auth.uid());
  if v_uid is not null then
    v_actor := 'u:' || v_uid::text;
  else
    v_ip := coalesce(pg_catalog.host(pg_catalog.inet_client_addr()), 'unknown');
    v_actor := 'ip:' || v_ip;
  end if;

  v_bucket := pg_catalog.date_trunc('hour', pg_catalog.now());

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('chalet_view:' || p_chalet_id || ':' || v_actor)
  );

  insert into public.chalet_view_logs (chalet_id, actor_key, viewed_bucket)
  values (p_chalet_id, v_actor, v_bucket)
  on conflict (chalet_id, actor_key, viewed_bucket) do nothing;

  if found then
    update public.chalets
       set views_count = coalesce(views_count, 0) + 1
     where id = p_chalet_id;
  end if;

  return true;
end;
$$;

revoke all on function public.record_chalet_view(text) from public;
grant execute on function public.record_chalet_view(text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Privacy-Safe Conversion Tracking (`track_chalet_conversion`)
-- ----------------------------------------------------------------------------
create table if not exists public.chalet_conversion_logs (
  id bigint generated always as identity primary key,
  chalet_id text not null references public.chalets(id) on delete cascade,
  event_type text not null check (event_type in ('reveal', 'whatsapp')),
  actor_key text not null,
  event_bucket timestamptz not null,
  created_at timestamptz not null default pg_catalog.now()
);

create unique index if not exists idx_chalet_conversion_logs_dedup
  on public.chalet_conversion_logs (chalet_id, event_type, actor_key, event_bucket);

create index if not exists idx_chalet_conversion_logs_chalet_created
  on public.chalet_conversion_logs (chalet_id, created_at desc);

alter table public.chalet_conversion_logs enable row level security;
revoke all on table public.chalet_conversion_logs from public, anon, authenticated;

create or replace function public.track_chalet_conversion(
  p_chalet_id text,
  p_event_type text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_ip text;
  v_actor text;
  v_event text;
  v_bucket timestamptz;
  v_exists boolean;
begin
  if trim(coalesce(p_chalet_id, '')) = '' then
    return false;
  end if;

  v_event := pg_catalog.lower(trim(coalesce(p_event_type, '')));
  if v_event not in ('reveal', 'whatsapp') then
    raise exception 'invalid_event_type';
  end if;

  select exists (
    select 1
    from public.chalets c
    where c.id = p_chalet_id
      and c.availability_status = 'active'
      and coalesce(c.is_suspended, false) = false
  ) into v_exists;

  if not v_exists then
    return false;
  end if;

  v_uid := (select auth.uid());
  if v_uid is not null then
    v_actor := 'u:' || v_uid::text;
  else
    v_ip := coalesce(pg_catalog.host(pg_catalog.inet_client_addr()), 'unknown');
    v_actor := 'ip:' || v_ip;
  end if;

  v_bucket := pg_catalog.date_trunc('hour', pg_catalog.now());

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('chalet_conv:' || p_chalet_id || ':' || v_event || ':' || v_actor)
  );

  insert into public.chalet_conversion_logs (chalet_id, event_type, actor_key, event_bucket)
  values (p_chalet_id, v_event, v_actor, v_bucket)
  on conflict (chalet_id, event_type, actor_key, event_bucket) do nothing;

  if found then
    if v_event = 'reveal' then
      update public.chalets
         set reveals_count = coalesce(reveals_count, 0) + 1
       where id = p_chalet_id;
    else
      update public.chalets
         set whatsapp_clicks = coalesce(whatsapp_clicks, 0) + 1
       where id = p_chalet_id;
    end if;
  end if;

  return true;
end;
$$;

revoke all on function public.track_chalet_conversion(text, text) from public;
grant execute on function public.track_chalet_conversion(text, text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Updated Owner Funnel Analytics RPC (`get_owner_chalet_analytics`)
-- ----------------------------------------------------------------------------
create or replace function public.get_owner_chalet_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_total_views bigint := 0;
  v_views_7 bigint := 0;
  v_total_reveals bigint := 0;
  v_total_whatsapp bigint := 0;
  v_per_chalet_views jsonb := '[]'::jsonb;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select
    coalesce(pg_catalog.sum(s.eff_views), 0)::bigint,
    coalesce(pg_catalog.sum(s.views_7), 0)::bigint,
    coalesce(pg_catalog.sum(s.eff_reveals), 0)::bigint,
    coalesce(pg_catalog.sum(s.eff_whatsapp), 0)::bigint,
    coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'chalet_id', s.chalet_id,
          'total_views', s.eff_views,
          'views_last_7_days', s.views_7,
          'reveals_count', s.eff_reveals,
          'whatsapp_clicks', s.eff_whatsapp
        )
        order by s.eff_views desc
      ),
      '[]'::jsonb
    )
  into v_total_views, v_views_7, v_total_reveals, v_total_whatsapp, v_per_chalet_views
  from (
    select
      c.id as chalet_id,
      greatest(coalesce(c.views_count, 0)::bigint, pg_catalog.count(v.id)::bigint) as eff_views,
      pg_catalog.count(v.id) filter (where v.created_at >= pg_catalog.now() - interval '7 days')::bigint as views_7,
      coalesce(c.reveals_count, 0)::bigint as eff_reveals,
      coalesce(c.whatsapp_clicks, 0)::bigint as eff_whatsapp
    from public.chalets c
    left join public.chalet_view_logs v on v.chalet_id = c.id
    where c.owner_id = v_uid
    group by c.id, c.views_count, c.reveals_count, c.whatsapp_clicks
  ) s;

  return pg_catalog.jsonb_build_object(
    'total_views', v_total_views,
    'views_last_7_days', v_views_7,
    'total_reveals', v_total_reveals,
    'total_whatsapp_clicks', v_total_whatsapp,
    'per_chalet_views', v_per_chalet_views
  );
end;
$$;

revoke all on function public.get_owner_chalet_analytics() from public;
grant execute on function public.get_owner_chalet_analytics() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Admin Owner Moderation & Suspension RPCs
-- ----------------------------------------------------------------------------
create or replace function public.admin_toggle_owner_suspension(
  p_owner_id uuid,
  p_suspend boolean default true,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_uid uuid := (select auth.uid());
  v_target public.profiles%rowtype;
  v_clean_reason text;
  v_affected_units integer := 0;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_owner_id is null then
    raise exception 'owner_not_found';
  end if;

  if p_owner_id = v_admin_uid then
    raise exception 'cannot_suspend_self';
  end if;

  select *
    into v_target
  from public.profiles p
  where p.id = p_owner_id
  for update;

  if not found then
    raise exception 'owner_not_found';
  end if;

  if v_target.role = 'admin' then
    raise exception 'cannot_suspend_admin';
  end if;

  v_clean_reason := pg_catalog.left(pg_catalog.btrim(coalesce(p_reason, '')), 300);

  update public.profiles
     set is_suspended = coalesce(p_suspend, true),
         suspended_reason = case
           when coalesce(p_suspend, true) then v_clean_reason
           else ''
         end,
         suspended_at = case
           when coalesce(p_suspend, true) then pg_catalog.now()
           else null
         end
   where id = p_owner_id;

  if coalesce(p_suspend, true) then
    update public.chalets
       set is_suspended = true,
           availability_status = 'hidden'
     where owner_id = p_owner_id;
  else
    update public.chalets
       set is_suspended = false
     where owner_id = p_owner_id;
  end if;
  get diagnostics v_affected_units = row_count;

  if pg_catalog.to_regclass('public.audit_logs') is not null then
    insert into public.audit_logs (
      actor_id,
      actor_role,
      action,
      entity_type,
      entity_id,
      summary_ar,
      old_data,
      new_data
    )
    values (
      v_admin_uid,
      'admin',
      case when coalesce(p_suspend, true) then 'owner_suspended' else 'owner_unsuspended' end,
      'profile',
      p_owner_id::text,
      case
        when coalesce(p_suspend, true) then
          pg_catalog.format('تجميد حساب المعلن (%s) وإخفاء %s وحدة', v_target.name, v_affected_units)
        else
          pg_catalog.format('رفع التجميد عن حساب المعلن (%s)', v_target.name)
      end,
      pg_catalog.jsonb_build_object('is_suspended', v_target.is_suspended),
      pg_catalog.jsonb_build_object(
        'is_suspended', coalesce(p_suspend, true),
        'reason', v_clean_reason,
        'affected_units', v_affected_units
      )
    );
  end if;

  if pg_catalog.to_regclass('public.user_notifications') is not null then
    perform public.notify_user_safe(
      p_owner_id,
      'system',
      case when coalesce(p_suspend, true) then 'تم تجميد الحساب مؤقتاً' else 'تم إعادة تفعيل حسابك' end,
      case
        when coalesce(p_suspend, true) then
          coalesce(nullif(v_clean_reason, ''), 'تم إخفاء وحداتك مؤقتاً للمراجعة من قبل إدارة المنصة.')
        else
          'تم رفع التجميد عن حسابك ويمكنك الآن إدارة وتفعيل وحداتك مجدداً.'
      end,
      'owner'
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'owner_id', p_owner_id,
    'is_suspended', coalesce(p_suspend, true),
    'affected_units', v_affected_units
  );
end;
$$;

revoke all on function public.admin_toggle_owner_suspension(uuid, boolean, text) from public;
grant execute on function public.admin_toggle_owner_suspension(uuid, boolean, text) to authenticated, service_role;

create or replace function public.admin_list_owner_summaries()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rows jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'owner_id', s.id,
        'name', s.name,
        'phone', coalesce(s.phone, ''),
        'advertiser_type', s.advertiser_type,
        'role', s.role,
        'verification_status', s.verification_status,
        'is_suspended', s.is_suspended,
        'suspended_reason', coalesce(s.suspended_reason, ''),
        'suspended_at', s.suspended_at,
        'total_units', s.total_units,
        'active_units', s.active_units,
        'created_at', s.created_at
      )
      order by s.is_suspended desc, s.total_units desc, s.created_at desc
    ),
    '[]'::jsonb
  )
  into v_rows
  from (
    select
      p.id,
      p.name,
      p.phone,
      p.advertiser_type,
      p.role,
      p.verification_status,
      coalesce(p.is_suspended, false) as is_suspended,
      p.suspended_reason,
      p.suspended_at,
      p.created_at,
      pg_catalog.count(c.id)::integer as total_units,
      pg_catalog.count(c.id) filter (
        where c.availability_status = 'active' and coalesce(c.is_suspended, false) = false
      )::integer as active_units
    from public.profiles p
    left join public.chalets c on c.owner_id = p.id
    where p.role in ('owner', 'admin')
       or exists (select 1 from public.chalets c2 where c2.owner_id = p.id)
    group by p.id, p.name, p.phone, p.advertiser_type, p.role, p.verification_status, p.is_suspended, p.suspended_reason, p.suspended_at, p.created_at
  ) s;

  return v_rows;
end;
$$;

revoke all on function public.admin_list_owner_summaries() from public;
grant execute on function public.admin_list_owner_summaries() to authenticated, service_role;
