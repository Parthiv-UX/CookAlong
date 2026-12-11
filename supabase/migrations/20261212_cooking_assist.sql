-- Cooking Assist launch migration. Run once in Supabase → SQL Editor (safe to run on the live project:
-- it only adds things; the old consume_ai_quota stays until the new edge function is deployed).
--
-- 1. ai_cache: shared answers, so a video one person has cooked is free and instant for the next.
-- 2. ai_usage.model: which free model answered (for the launch dashboard).
-- 3. consume_ai_quota_v2: free users may now have Gemini watch a caption-less video (1 a day),
--    inside a global daily video budget that keeps the app within Google's free tier.
-- 4. launch_stats(): one query for "how close are we to the ceiling today".

-- 1 ---------------------------------------------------------------------------------------------
create table if not exists public.ai_cache (
  key text primary key,                 -- sha256 of the whole request (cannot be chosen by a user)
  kind text not null check (kind in ('extract', 'video')),
  model text,
  body text not null check (length(body) <= 200000),
  hits int not null default 0,
  created_at timestamptz not null default now(),
  last_hit_at timestamptz
);
alter table public.ai_cache enable row level security;   -- no policies, no grants: edge function only
revoke all on public.ai_cache from public, anon, authenticated;

create or replace function public.touch_ai_cache(p_key text) returns void
language sql security definer set search_path = '' as $$
  update public.ai_cache set hits = hits + 1, last_hit_at = now() where key = p_key;
$$;
revoke execute on function public.touch_ai_cache(text) from public, anon, authenticated;
grant execute on function public.touch_ai_cache(text) to service_role;

-- 2 ---------------------------------------------------------------------------------------------
alter table public.ai_usage add column if not exists model text;
create index if not exists ai_usage_created_at_idx on public.ai_usage (created_at);
create index if not exists ai_usage_user_created_idx on public.ai_usage (user_id, created_at);

-- 3 ---------------------------------------------------------------------------------------------
-- Limits per rolling 24 h:        free / guest   Plus
--   smart recipes (any kind)          3          40
--   of which Gemini watches video     1          10
-- Global caps protect the free Gemini quota (all users together).
create or replace function public.consume_ai_quota_v2(p_user uuid, p_kind text, p_global_cap int default 500, p_video_cap int default 40)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare paid boolean; used int; vused int; lim int; vlim int; total int; vtotal int; new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  select (plan = 'paid' and (plan_expires_at is null or plan_expires_at > now())) into paid from public.profiles where id = p_user;
  if paid is null then return jsonb_build_object('status', 'no_profile'); end if;
  if p_kind = 'adapt' and not paid then return jsonb_build_object('status', 'paid_only'); end if;
  lim := case when paid then 40 else 3 end;
  vlim := case when paid then 10 else 1 end;
  select count(*), count(*) filter (where kind = 'video') into used, vused
    from public.ai_usage where user_id = p_user and created_at > now() - interval '24 hours';
  if used >= lim then return jsonb_build_object('status', 'user_limit', 'used', used, 'limit', lim); end if;
  if p_kind = 'video' and vused >= vlim then return jsonb_build_object('status', 'video_limit', 'used', vused, 'limit', vlim); end if;
  select count(*), count(*) filter (where kind = 'video') into total, vtotal
    from public.ai_usage where created_at > now() - interval '24 hours';
  if total >= p_global_cap then return jsonb_build_object('status', 'global_limit'); end if;
  if p_kind = 'video' and vtotal >= p_video_cap then return jsonb_build_object('status', 'global_video_limit'); end if;
  insert into public.ai_usage (user_id, kind) values (p_user, p_kind) returning id into new_id;
  -- Privacy policy: the AI log is kept for at most 90 days (cheap thanks to ai_usage_created_at_idx).
  delete from public.ai_usage where created_at < now() - interval '90 days';
  return jsonb_build_object('status', 'ok', 'id', new_id);
end $$;
revoke execute on function public.consume_ai_quota_v2(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.consume_ai_quota_v2(uuid, text, int, int) to service_role;

-- get_my_status also reports the video allowance now.
create or replace function public.get_my_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); p public.profiles; paid boolean; used int; vused int; pend int;
begin
  select * into p from public.profiles where id = uid;
  if p.id is null then return jsonb_build_object('plan', 'free', 'used', 0, 'limit', 3, 'videoUsed', 0, 'videoLimit', 1); end if;
  paid := p.plan = 'paid' and (p.plan_expires_at is null or p.plan_expires_at > now());
  select count(*), count(*) filter (where kind = 'video') into used, vused
    from public.ai_usage where user_id = uid and created_at > now() - interval '24 hours';
  select count(*) into pend from public.payments where user_id = uid and status = 'pending';
  return jsonb_build_object('plan', case when paid then 'paid' else 'free' end, 'expiresAt', p.plan_expires_at,
                            'used', used, 'limit', case when paid then 40 else 3 end,
                            'videoUsed', vused, 'videoLimit', case when paid then 10 else 1 end, 'pending', pend);
end $$;
revoke execute on function public.get_my_status() from public, anon;
grant execute on function public.get_my_status() to authenticated;

-- 4 ---------------------------------------------------------------------------------------------
-- Owner dashboard:  select public.launch_stats();
create or replace function public.launch_stats() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ai_calls_24h', (select count(*) from public.ai_usage where created_at > now() - interval '24 hours'),
    'video_calls_24h', (select count(*) from public.ai_usage where kind = 'video' and created_at > now() - interval '24 hours'),
    'by_model_24h', (select coalesce(jsonb_object_agg(coalesce(model, 'unknown'), n), '{}'::jsonb)
                     from (select model, count(*) n from public.ai_usage where created_at > now() - interval '24 hours' group by model) m),
    'cache_entries', (select count(*) from public.ai_cache),
    'cache_hits_total', (select coalesce(sum(hits), 0) from public.ai_cache),
    'users_total', (select count(*) from public.profiles),
    'plus_users', (select count(*) from public.profiles where plan = 'paid' and (plan_expires_at is null or plan_expires_at > now())),
    'payments_pending', (select count(*) from public.payments where status = 'pending')
  );
$$;
revoke execute on function public.launch_stats() from public, anon, authenticated;
