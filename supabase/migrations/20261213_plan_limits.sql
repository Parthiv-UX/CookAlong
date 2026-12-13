-- Plan limits, 13 Dec 2026. Run AFTER 20261212_cooking_assist.sql. Safe to run more than once.
--
--                                   Free     Plus
--   new (AI) recipes per 24 h          3       50
--   of which Gemini watches video      1       10
--   recipes kept at once               5      100   (Plus is shown as "unlimited")
--
-- The "kept at once" limit for the phone is enforced in the app (src/lib/plan.ts). The cloud copy for
-- Plus is enforced here too, so a modified app cannot store more than 100 recipes per person.

-- 1. Daily AI allowance -------------------------------------------------------------------------
create or replace function public.consume_ai_quota_v2(p_user uuid, p_kind text, p_global_cap int default 500, p_video_cap int default 40)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare paid boolean; used int; vused int; lim int; vlim int; total int; vtotal int; new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  select (plan = 'paid' and (plan_expires_at is null or plan_expires_at > now())) into paid from public.profiles where id = p_user;
  if paid is null then return jsonb_build_object('status', 'no_profile'); end if;
  if p_kind = 'adapt' and not paid then return jsonb_build_object('status', 'paid_only'); end if;
  lim := case when paid then 50 else 3 end;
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
  delete from public.ai_usage where created_at < now() - interval '90 days';
  return jsonb_build_object('status', 'ok', 'id', new_id);
end $$;
revoke execute on function public.consume_ai_quota_v2(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.consume_ai_quota_v2(uuid, text, int, int) to service_role;

create or replace function public.get_my_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); p public.profiles; paid boolean; used int; vused int; pend int; kept int;
begin
  select * into p from public.profiles where id = uid;
  if p.id is null then return jsonb_build_object('plan', 'free', 'used', 0, 'limit', 3, 'videoUsed', 0, 'videoLimit', 1, 'recipeLimit', 5); end if;
  paid := p.plan = 'paid' and (p.plan_expires_at is null or p.plan_expires_at > now());
  select count(*), count(*) filter (where kind = 'video') into used, vused
    from public.ai_usage where user_id = uid and created_at > now() - interval '24 hours';
  select count(*) into pend from public.payments where user_id = uid and status = 'pending';
  select count(*) into kept from public.recipes where user_id = uid;
  return jsonb_build_object('plan', case when paid then 'paid' else 'free' end, 'expiresAt', p.plan_expires_at,
                            'used', used, 'limit', case when paid then 50 else 3 end,
                            'videoUsed', vused, 'videoLimit', case when paid then 10 else 1 end,
                            'recipeLimit', case when paid then 100 else 5 end, 'cloudRecipes', kept, 'pending', pend);
end $$;
revoke execute on function public.get_my_status() from public, anon;
grant execute on function public.get_my_status() to authenticated;

-- 2. At most 100 cloud recipes per person ----------------------------------------------------------
create or replace function public.recipes_cap() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('recipes:' || new.user_id::text));
  -- An upsert of a recipe that is already stored is an update, not a new one.
  if exists (select 1 from public.recipes where user_id = new.user_id and id = new.id) then return new; end if;
  if (select count(*) from public.recipes where user_id = new.user_id) >= 100 then
    raise exception 'RECIPE_LIMIT: at most 100 cloud recipes' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists recipes_cap on public.recipes;
create trigger recipes_cap before insert on public.recipes for each row execute function public.recipes_cap();
