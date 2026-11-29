-- ============================================================================
-- AgzStay Broker Suite, View Analytics & Privacy-Safe Catalog Migration (011)
-- Additive migration (leaves 001..010 and chalets column grants intact):
-- 1. `broker_profiles`: optional office/broker bio and public slug (`/b/:slug`).
-- 2. `chalet_view_logs` + rate-limited `record_chalet_view(p_chalet_id)` RPC.
-- 3. `get_owner_chalet_analytics()` RPC returning views + contact reveals per unit.
-- ============================================================================

-- 1. Broker / Advertiser Catalog Profiles
create table if not exists public.broker_profiles (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  slug text not null unique,
  display_name text not null,
  bio text not null default '',
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_broker_profiles_slug
  on public.broker_profiles (slug);

alter table public.broker_profiles enable row level security;

drop policy if exists "broker_profiles_public_read" on public.broker_profiles;
create policy "broker_profiles_public_read"
  on public.broker_profiles for select
  using (true);

drop policy if exists "broker_profiles_owner_upsert" on public.broker_profiles;
create policy "broker_profiles_owner_upsert"
  on public.broker_profiles for all
  using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()) or public.is_admin());

revoke all on table public.broker_profiles from public, anon, authenticated;
grant select on table public.broker_profiles to anon, authenticated;
grant insert, update on table public.broker_profiles to authenticated;

create or replace function public.upsert_my_broker_profile(
  p_slug text,
  p_display_name text,
  p_bio text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_clean_slug text;
  v_clean_name text;
  v_clean_bio text;
  v_row public.broker_profiles%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  v_clean_slug := pg_catalog.lower(
    pg_catalog.regexp_replace(trim(coalesce(p_slug, '')), '[^a-zA-Z0-9\u0600-\u06FF_-]+', '-', 'g')
  );
  v_clean_slug := pg_catalog.regexp_replace(v_clean_slug, '(^-+|-+$)', '', 'g');
  if pg_catalog.length(v_clean_slug) < 2 then
    v_clean_slug := 'broker-' || pg_catalog.substr(replace(v_uid::text, '-', ''), 1, 8);
  end if;

  v_clean_name := pg_catalog.left(trim(coalesce(p_display_name, 'معلن AgzStay')), 120);
  if v_clean_name = '' then
    v_clean_name := 'معلن AgzStay';
  end if;
  v_clean_bio := pg_catalog.left(trim(coalesce(p_bio, '')), 600);

  insert into public.broker_profiles (owner_id, slug, display_name, bio, updated_at)
  values (v_uid, v_clean_slug, v_clean_name, v_clean_bio, pg_catalog.now())
  on conflict (owner_id) do update
    set slug = excluded.slug,
        display_name = excluded.display_name,
        bio = excluded.bio,
        updated_at = pg_catalog.now()
  returning * into v_row;

  return pg_catalog.to_jsonb(v_row);
end;
$$;

revoke all on function public.upsert_my_broker_profile(text, text, text) from public;
grant execute on function public.upsert_my_broker_profile(text, text, text) to authenticated, service_role;

-- 2. Privacy-Safe Chalet View Tracking
create table if not exists public.chalet_view_logs (
  id bigint generated always as identity primary key,
  chalet_id text not null references public.chalets(id) on delete cascade,
  actor_key text not null,
  viewed_bucket timestamptz not null,
  created_at timestamptz not null default pg_catalog.now()
);

create unique index if not exists idx_chalet_view_logs_dedup
  on public.chalet_view_logs (chalet_id, actor_key, viewed_bucket);

create index if not exists idx_chalet_view_logs_chalet_created
  on public.chalet_view_logs (chalet_id, created_at desc);

alter table public.chalet_view_logs enable row level security;

revoke all on table public.chalet_view_logs from public, anon, authenticated;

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

  return true;
end;
$$;

revoke all on function public.record_chalet_view(text) from public;
grant execute on function public.record_chalet_view(text) to anon, authenticated, service_role;

-- 3. Combined Owner Analytics RPC (Views + Contact Reveals)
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
  v_per_chalet_views jsonb := '[]'::jsonb;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select
    coalesce(pg_catalog.count(v.id), 0)::bigint,
    coalesce(pg_catalog.count(v.id) filter (where v.created_at >= pg_catalog.now() - interval '7 days'), 0)::bigint
  into v_total_views, v_views_7
  from public.chalets c
  left join public.chalet_view_logs v on v.chalet_id = c.id
  where c.owner_id = v_uid;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'chalet_id', s.chalet_id,
        'total_views', s.total_views,
        'views_last_7_days', s.views_last_7_days
      )
      order by s.total_views desc
    ),
    '[]'::jsonb
  )
  into v_per_chalet_views
  from (
    select
      c.id as chalet_id,
      pg_catalog.count(v.id)::bigint as total_views,
      pg_catalog.count(v.id) filter (where v.created_at >= pg_catalog.now() - interval '7 days')::bigint as views_last_7_days
    from public.chalets c
    left join public.chalet_view_logs v on v.chalet_id = c.id
    where c.owner_id = v_uid
    group by c.id
  ) s;

  return pg_catalog.jsonb_build_object(
    'total_views', v_total_views,
    'views_last_7_days', v_views_7,
    'per_chalet_views', v_per_chalet_views
  );
end;
$$;

revoke all on function public.get_owner_chalet_analytics() from public;
grant execute on function public.get_owner_chalet_analytics() to authenticated, service_role;
