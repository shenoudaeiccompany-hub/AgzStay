-- ============================================================================
-- AgzStay Migration 013: Marketplace Growth & Competitive Features
--  1. Verified Interaction Reviews (`is_verified_interaction`, `interaction_source`)
--  2. Video Tour Request lead source (`video_tour` in `ai_lead_inquiries`)
--  3. Reverse Request / Broadcast (`rental_requests` + `rental_request_offers`)
--  4. 1-Click Stale Listing Freshness Confirmation (`confirm_chalet_freshness`)
--  5. Resort Ambassador Public Eligibility (`get_resort_ambassador_owner_ids`)
-- Run AFTER 006_secure_v2.sql .. 012_marketplace_pro_suite.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Verified Interaction Reviews (`chalet_reviews`)
-- ----------------------------------------------------------------------------
alter table public.chalet_reviews
  add column if not exists is_verified_interaction boolean not null default false,
  add column if not exists interaction_source text not null default '';

revoke select on table public.chalet_reviews from public, anon, authenticated;
grant select (
  id,
  chalet_id,
  reviewer_name,
  rating,
  comment,
  is_approved,
  is_verified_interaction,
  interaction_source,
  created_at
) on public.chalet_reviews to anon, authenticated;

create or replace function public.get_my_chalet_interaction_status(p_chalet_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_peer_ip text := nullif(pg_catalog.host(pg_catalog.inet_client_addr()), '');
  v_reveal_actor text := coalesce(v_uid::text, 'anon:' || coalesce(v_peer_ip, 'local_peer'));
  v_has_booking boolean := false;
  v_has_contact boolean := false;
begin
  if nullif(trim(coalesce(p_chalet_id, '')), '') is null then
    return pg_catalog.jsonb_build_object(
      'is_verified_interaction', false,
      'interaction_source', ''
    );
  end if;

  if v_uid is not null then
    select exists (
      select 1
      from public.bookings b
      where b.chalet_id = p_chalet_id
        and b.renter_id = v_uid
        and b.status in ('pending', 'approved', 'payment_submitted', 'confirmed', 'modified', 'completed')
    ) into v_has_booking;
  end if;

  if v_has_booking then
    return pg_catalog.jsonb_build_object(
      'is_verified_interaction', true,
      'interaction_source', 'booking'
    );
  end if;

  select exists (
    select 1
    from public.contact_reveal_logs crl
    where crl.chalet_id = p_chalet_id
      and (
        (v_uid is not null and crl.viewer_id = v_uid)
        or crl.actor_key = v_reveal_actor
      )
  ) into v_has_contact;

  if v_has_contact then
    return pg_catalog.jsonb_build_object(
      'is_verified_interaction', true,
      'interaction_source', 'contact_reveal'
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'is_verified_interaction', false,
    'interaction_source', ''
  );
end;
$$;

revoke all on function public.get_my_chalet_interaction_status(text) from public;
grant execute on function public.get_my_chalet_interaction_status(text) to anon, authenticated, service_role;

create or replace function public.submit_chalet_review(
  p_chalet_id text,
  p_reviewer_name text,
  p_rating integer,
  p_comment text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_owner_id uuid;
  v_peer_ip text;
  v_actor_key text;
  v_reveal_actor text;
  v_clean_name text;
  v_clean_comment text;
  v_recent_count integer := 0;
  v_is_verified_interaction boolean := false;
  v_interaction_source text := '';
  v_created public.chalet_reviews%rowtype;
begin
  if nullif(trim(coalesce(p_chalet_id, '')), '') is null then
    raise exception 'chalet_not_found';
  end if;

  select c.owner_id
  into v_owner_id
  from public.chalets c
  where c.id = p_chalet_id
    and c.availability_status = 'active';

  if not found then
    raise exception 'chalet_not_found';
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'invalid_state';
  end if;

  v_clean_name := pg_catalog.left(trim(coalesce(p_reviewer_name, '')), 60);
  if pg_catalog.length(v_clean_name) < 2 then
    raise exception 'يرجى كتابة اسمك (حرفين على الأقل) لإضافة التقييم.';
  end if;

  v_clean_comment := pg_catalog.left(trim(coalesce(p_comment, '')), 600);

  v_uid := (select auth.uid());
  if v_uid is not null and v_owner_id = v_uid then
    raise exception 'لا يمكن للمعلن تقييم وحدته الخاصة.';
  end if;

  v_peer_ip := nullif(pg_catalog.host(pg_catalog.inet_client_addr()), '');
  if v_uid is not null then
    v_actor_key := 'user:' || v_uid::text;
    v_reveal_actor := v_uid::text;
  else
    v_actor_key := 'anon:' || coalesce(v_peer_ip, 'local_peer');
    v_reveal_actor := 'anon:' || coalesce(v_peer_ip, 'local_peer');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('chalet_review:' || v_actor_key)
  );

  if exists (
    select 1
    from public.chalet_reviews cr
    where cr.chalet_id = p_chalet_id
      and cr.actor_key = v_actor_key
      and cr.created_at >= pg_catalog.now() - interval '30 days'
  ) then
    raise exception 'لقد قمت بتقييم هذه الوحدة مسبقاً.';
  end if;

  select pg_catalog.count(*)::integer
  into v_recent_count
  from public.chalet_reviews cr
  where cr.actor_key = v_actor_key
    and cr.created_at >= pg_catalog.now() - interval '1 hour';

  if v_recent_count >= 5 then
    raise exception 'rate_limited';
  end if;

  -- Check prior verified interaction (booking first, then contact reveal / video tour lead)
  if v_uid is not null and exists (
    select 1
    from public.bookings b
    where b.chalet_id = p_chalet_id
      and b.renter_id = v_uid
      and b.status in ('pending', 'approved', 'payment_submitted', 'confirmed', 'modified', 'completed')
  ) then
    v_is_verified_interaction := true;
    v_interaction_source := 'booking';
  elsif exists (
    select 1
    from public.contact_reveal_logs crl
    where crl.chalet_id = p_chalet_id
      and (
        (v_uid is not null and crl.viewer_id = v_uid)
        or crl.actor_key = v_reveal_actor
      )
  ) then
    v_is_verified_interaction := true;
    v_interaction_source := 'contact_reveal';
  end if;

  insert into public.chalet_reviews (
    chalet_id,
    reviewer_id,
    actor_key,
    reviewer_name,
    rating,
    comment,
    is_approved,
    is_verified_interaction,
    interaction_source
  )
  values (
    p_chalet_id,
    v_uid,
    v_actor_key,
    v_clean_name,
    p_rating,
    v_clean_comment,
    true,
    v_is_verified_interaction,
    v_interaction_source
  )
  returning * into v_created;

  return pg_catalog.jsonb_build_object(
    'id', v_created.id,
    'chalet_id', v_created.chalet_id,
    'reviewer_name', v_created.reviewer_name,
    'rating', v_created.rating,
    'comment', v_created.comment,
    'is_approved', v_created.is_approved,
    'is_verified_interaction', v_created.is_verified_interaction,
    'interaction_source', v_created.interaction_source,
    'created_at', v_created.created_at
  );
end;
$$;

revoke all on function public.submit_chalet_review(text, text, integer, text) from public;
grant execute on function public.submit_chalet_review(text, text, integer, text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Extend `ai_lead_inquiries` source to include `'video_tour'`
-- ----------------------------------------------------------------------------
alter table public.ai_lead_inquiries
  drop constraint if exists ai_lead_inquiries_source_check;

alter table public.ai_lead_inquiries
  add constraint ai_lead_inquiries_source_check
  check (source in ('auto_responder', 'whatsapp_summary', 'hold_24h', 'video_tour'));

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
  v_notif_title text;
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
    when p_source in ('auto_responder', 'whatsapp_summary', 'hold_24h', 'video_tour') then p_source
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
    v_notif_title := case
      when v_safe_source = 'video_tour' then 'طلب معاينة فيديو مباشرة (٥ دقائق)'
      when v_safe_source = 'hold_24h' then 'طلب حجز مبدئي محمي ٢٤ ساعة'
      else 'استفسار عميل جاد جديد'
    end;

    perform public.notify_user_safe(
      v_chalet.owner_id,
      'inquiry',
      v_notif_title,
      pg_catalog.format(
        'طلب من %s على "%s" (%s ليالٍ • %s أفراد).',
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
-- 3. Reverse Request / Broadcast (`rental_requests` & `rental_request_offers`)
-- ----------------------------------------------------------------------------
create table if not exists public.rental_requests (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  requester_id uuid references public.profiles(id) on delete set null,
  actor_key text not null default '',
  requester_name text not null,
  requester_phone text not null,
  governorate text not null,
  area_or_village text not null default '',
  check_in date,
  check_out date,
  bedrooms integer not null default 2 check (bedrooms >= 1 and bedrooms <= 20),
  guests integer not null default 4 check (guests >= 1 and guests <= 40),
  max_budget numeric not null default 0 check (max_budget >= 0),
  notes text not null default '',
  status text not null default 'active' check (status in ('active', 'fulfilled', 'closed')),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_rental_requests_status_created
  on public.rental_requests (status, created_at desc);

alter table public.rental_requests enable row level security;

drop policy if exists "rental_requests_hosts_and_requester_select" on public.rental_requests;
drop policy if exists "rental_requests_requester_update" on public.rental_requests;

create policy "rental_requests_hosts_and_requester_select"
  on public.rental_requests for select
  using (
    requester_id = (select auth.uid())
    or public.is_admin()
    or (
      status = 'active'
      and exists (
        select 1
        from public.profiles p
        where p.id = (select auth.uid())
          and p.role in ('owner', 'admin')
      )
    )
  );

create policy "rental_requests_requester_update"
  on public.rental_requests for update
  using (requester_id = (select auth.uid()) or public.is_admin())
  with check (requester_id = (select auth.uid()) or public.is_admin());

revoke all on table public.rental_requests from public, anon, authenticated;
grant select, update on table public.rental_requests to authenticated;

create table if not exists public.rental_request_offers (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  request_id uuid not null references public.rental_requests(id) on delete cascade,
  host_id uuid not null references public.profiles(id) on delete cascade,
  host_name text not null,
  host_phone text not null default '',
  chalet_id text references public.chalets(id) on delete set null,
  chalet_title text not null,
  offered_price numeric not null default 0 check (offered_price >= 0),
  message text not null default '',
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_rental_request_offers_request_created
  on public.rental_request_offers (request_id, created_at desc);

alter table public.rental_request_offers enable row level security;

drop policy if exists "rental_request_offers_select" on public.rental_request_offers;

create policy "rental_request_offers_select"
  on public.rental_request_offers for select
  using (
    host_id = (select auth.uid())
    or public.is_admin()
    or exists (
      select 1
      from public.rental_requests rr
      where rr.id = request_id
        and rr.requester_id = (select auth.uid())
    )
  );

revoke all on table public.rental_request_offers from public, anon, authenticated;
grant select on table public.rental_request_offers to authenticated;

create or replace function public.submit_rental_request(
  p_requester_name text,
  p_requester_phone text,
  p_governorate text,
  p_area_or_village text default '',
  p_check_in date default null,
  p_check_out date default null,
  p_bedrooms integer default 2,
  p_guests integer default 4,
  p_max_budget numeric default 0,
  p_notes text default ''
)
returns public.rental_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_peer_ip text := nullif(pg_catalog.host(pg_catalog.inet_client_addr()), '');
  v_actor_key text;
  v_window timestamptz := pg_catalog.date_trunc('hour', pg_catalog.now());
  v_allowed integer := 0;
  v_clean_name text;
  v_clean_phone text;
  v_clean_gov text;
  v_inserted public.rental_requests;
begin
  v_clean_name := pg_catalog.left(pg_catalog.btrim(coalesce(p_requester_name, '')), 80);
  v_clean_phone := pg_catalog.regexp_replace(coalesce(p_requester_phone, ''), '[^0-9+]', '', 'g');
  v_clean_gov := pg_catalog.left(pg_catalog.btrim(coalesce(p_governorate, '')), 80);

  if pg_catalog.length(v_clean_name) < 2 then
    raise exception 'يرجى كتابة اسمك (حرفين على الأقل).';
  end if;
  if pg_catalog.length(v_clean_phone) < 10 then
    raise exception 'phone_invalid';
  end if;
  if v_clean_gov = '' then
    raise exception 'يرجى اختيار المحافظة أو الوجهة المطلوبة.';
  end if;

  v_actor_key := 'req:' || coalesce(v_uid::text, coalesce(v_peer_ip, 'local_peer'));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_actor_key));

  insert into public.contact_reveal_rate_limits (actor_key, window_start, request_count)
  values (v_actor_key, v_window, 1)
  on conflict (actor_key, window_start) do update
    set request_count = public.contact_reveal_rate_limits.request_count + 1
  where public.contact_reveal_rate_limits.request_count < 6
  returning request_count into v_allowed;

  if v_allowed is null then
    raise exception 'rate_limit_exceeded';
  end if;

  insert into public.rental_requests (
    requester_id,
    actor_key,
    requester_name,
    requester_phone,
    governorate,
    area_or_village,
    check_in,
    check_out,
    bedrooms,
    guests,
    max_budget,
    notes,
    status
  )
  values (
    v_uid,
    v_actor_key,
    v_clean_name,
    pg_catalog.left(v_clean_phone, 20),
    v_clean_gov,
    pg_catalog.left(pg_catalog.btrim(coalesce(p_area_or_village, '')), 120),
    p_check_in,
    p_check_out,
    greatest(1, least(20, coalesce(p_bedrooms, 2))),
    greatest(1, least(40, coalesce(p_guests, 4))),
    greatest(0, coalesce(p_max_budget, 0)),
    pg_catalog.left(pg_catalog.btrim(coalesce(p_notes, '')), 500),
    'active'
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

revoke all on function public.submit_rental_request(text, text, text, text, date, date, integer, integer, numeric, text) from public;
grant execute on function public.submit_rental_request(text, text, text, text, date, date, integer, integer, numeric, text) to anon, authenticated, service_role;

create or replace function public.submit_rental_request_offer(
  p_request_id uuid,
  p_chalet_id text,
  p_offered_price numeric default 0,
  p_message text default ''
)
returns public.rental_request_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
  v_chalet public.chalets;
  v_request public.rental_requests;
  v_inserted public.rental_request_offers;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_profile
  from public.profiles p
  where p.id = v_uid;

  if v_profile.id is null or v_profile.role not in ('owner', 'admin') then
    raise exception 'forbidden';
  end if;

  select * into v_request
  from public.rental_requests rr
  where rr.id = p_request_id
    and rr.status = 'active';

  if v_request.id is null then
    raise exception 'الطلب غير موجود أو تم إغلاقه.';
  end if;

  select * into v_chalet
  from public.chalets c
  where c.id = p_chalet_id
    and (c.owner_id = v_uid or v_profile.role = 'admin');

  if v_chalet.id is null then
    raise exception 'forbidden';
  end if;

  insert into public.rental_request_offers (
    request_id,
    host_id,
    host_name,
    host_phone,
    chalet_id,
    chalet_title,
    offered_price,
    message
  )
  values (
    v_request.id,
    v_uid,
    coalesce(nullif(v_profile.name, ''), 'معلن AgzStay'),
    coalesce(v_profile.phone, ''),
    v_chalet.id,
    v_chalet.title,
    case when p_offered_price > 0 then p_offered_price else v_chalet.price_per_night end,
    pg_catalog.left(pg_catalog.btrim(coalesce(p_message, '')), 500)
  )
  returning * into v_inserted;

  if v_request.requester_id is not null then
    perform public.notify_user_safe(
      v_request.requester_id,
      'inquiry',
      'ترشيح وحدة مناسب لطلبك المفتوح',
      pg_catalog.format(
        'رشّح المعلن %s وحدة "%s" لطلبك في %s.',
        v_inserted.host_name,
        v_chalet.title,
        v_request.governorate
      ),
      'home'
    );
  end if;

  return v_inserted;
end;
$$;

revoke all on function public.submit_rental_request_offer(uuid, text, numeric, text) from public;
grant execute on function public.submit_rental_request_offer(uuid, text, numeric, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. 1-Click Stale Listing Freshness Confirmation (`confirm_chalet_freshness`)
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

  select c.owner_id into v_owner_id
  from public.chalets c
  where c.id = p_chalet_id;

  if v_owner_id is null or (v_owner_id <> v_uid and not public.is_admin()) then
    raise exception 'forbidden';
  end if;

  update public.chalets
     set updated_at = v_now
   where id = p_chalet_id;

  return v_now;
end;
$$;

revoke all on function public.confirm_chalet_freshness(text) from public;
grant execute on function public.confirm_chalet_freshness(text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Resort Ambassador Public Eligibility (`get_resort_ambassador_owner_ids`)
-- ----------------------------------------------------------------------------
create or replace function public.get_resort_ambassador_owner_ids()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct s.user_id::text), '{}'::text[])
  from public.subscriptions s
  join public.profiles p on p.id = s.user_id
  where s.status = 'active'
    and (s.expires_at is null or s.expires_at > pg_catalog.now())
    and s.plan_id in ('pro', 'enterprise')
    and p.verification_status = 'verified';
$$;

revoke all on function public.get_resort_ambassador_owner_ids() from public;
grant execute on function public.get_resort_ambassador_owner_ids() to anon, authenticated, service_role;
