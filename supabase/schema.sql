-- Cookalong backend schema (Supabase project "Sous Chef", ref irasrtrxebkanyfcvevj).
-- This file is a readable copy of the migrations already applied. Do not run it twice.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'paid')),
  plan_expires_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
-- Read only: no insert/update/delete policy, so nobody can upgrade themselves.
create policy "read own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);
grant select on public.profiles to authenticated;

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles (id) values (new.id); return new; end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.is_paid() returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.plan = 'paid'
                 and (p.plan_expires_at is null or p.plan_expires_at > now()));
$$;
revoke execute on function public.is_paid() from public, anon;
grant execute on function public.is_paid() to authenticated;

-- Cloud recipes (Plus): readable by the owner always, writable only while on an active paid plan.
create table public.recipes (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null check (pg_column_size(data) < 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.recipes enable row level security;
create policy "read own recipes" on public.recipes for select to authenticated using ((select auth.uid()) = user_id);
create policy "paid users add recipes" on public.recipes for insert to authenticated with check ((select auth.uid()) = user_id and public.is_paid());
create policy "paid users update recipes" on public.recipes for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and public.is_paid());
create policy "delete own recipes" on public.recipes for delete to authenticated using ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.recipes to authenticated;

-- AI usage log: server only (service role). No policies, no grants.
create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);
alter table public.ai_usage enable row level security;
create index ai_usage_user_time on public.ai_usage (user_id, created_at desc);
create index ai_usage_time on public.ai_usage (created_at desc);

-- Reserve one AI call for a user (server only). Rolling 24 h: free 3, paid 40; whole app capped by p_global_cap.
-- 'video' and 'adapt' calls are Plus-only. Change the numbers here to change the limits.
create function public.consume_ai_quota(p_user uuid, p_kind text, p_global_cap int default 200) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare paid boolean; used int; lim int; total int; new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  select (plan = 'paid' and (plan_expires_at is null or plan_expires_at > now())) into paid from public.profiles where id = p_user;
  if paid is null then return jsonb_build_object('status', 'no_profile'); end if;
  if p_kind in ('video', 'adapt') and not paid then return jsonb_build_object('status', 'paid_only'); end if;
  lim := case when paid then 40 else 3 end;
  select count(*) into used from public.ai_usage where user_id = p_user and created_at > now() - interval '24 hours';
  if used >= lim then return jsonb_build_object('status', 'user_limit', 'used', used, 'limit', lim); end if;
  select count(*) into total from public.ai_usage where created_at > now() - interval '24 hours';
  if total >= p_global_cap then return jsonb_build_object('status', 'global_limit'); end if;
  insert into public.ai_usage (user_id, kind) values (p_user, p_kind) returning id into new_id;
  return jsonb_build_object('status', 'ok', 'id', new_id);
end $$;
revoke execute on function public.consume_ai_quota(uuid, text, int) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, text, int) to service_role;

create function public.get_my_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); p public.profiles; paid boolean; used int;
begin
  select * into p from public.profiles where id = uid;
  if p.id is null then return jsonb_build_object('plan', 'free', 'used', 0, 'limit', 3); end if;
  paid := p.plan = 'paid' and (p.plan_expires_at is null or p.plan_expires_at > now());
  select count(*) into used from public.ai_usage where user_id = uid and created_at > now() - interval '24 hours';
  return jsonb_build_object('plan', case when paid then 'paid' else 'free' end, 'expiresAt', p.plan_expires_at,
                            'used', used, 'limit', case when paid then 40 else 3 end);
end $$;
revoke execute on function public.get_my_status() from public, anon;
grant execute on function public.get_my_status() to authenticated;

create function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = uid;
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ============================================================================================
-- UPI payments (free, approved by hand). Applied as migration "upi_payments".
-- Flow: app opens a UPI payment to payment_config.upi_id -> user enters the UPI transaction ID (UTR)
-- -> submit_payment() stores a 'pending' row -> the OWNER checks the bank app, then runs
--    select public.approve_payment(<id>);   (or reject_payment(<id>, 'reason'))
-- Payments stay OFF until the owner sets upi_id and enabled = true (see SETUP.md).
-- ============================================================================================
alter table public.profiles add column founding boolean not null default false;

create table public.payment_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  upi_id text,
  payee_name text not null default 'Cookalong',
  month_inr int not null default 99 check (month_inr > 0),
  year_inr int not null default 799 check (year_inr > 0),
  founding_inr int not null default 69 check (founding_inr > 0),
  founding_limit int not null default 50 check (founding_limit >= 0)
);
insert into public.payment_config (id) values (true);
alter table public.payment_config enable row level security;   -- no policies, no grants: owner/server only

create table public.payments (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('month', 'year', 'founding')),
  amount_inr int not null,
  utr text not null check (utr ~ '^[A-Za-z0-9]{8,30}$'),
  ref text not null check (ref ~ '^[A-Z0-9]{4,12}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.payments enable row level security;
create policy "read own payments" on public.payments for select to authenticated using ((select auth.uid()) = user_id);
grant select on public.payments to authenticated;
create unique index payments_utr_once on public.payments (upper(utr)) where status <> 'rejected';
create index payments_user on public.payments (user_id, created_at desc);
create index payments_pending on public.payments (status) where status = 'pending';

-- get_pay_options(), submit_payment(plan, utr, ref), approve_payment(id), reject_payment(id, note)
-- and the updated get_my_status() are defined in the migration; see the Supabase project's migration
-- history (list_migrations) for the exact bodies. Key rules they enforce:
--  * the amount always comes from payment_config, never from the phone
--  * a transaction ID (case-insensitive) can back only one non-rejected payment
--  * at most 3 pending payments per user
--  * approve_payment extends the plan from whichever is later: now or the current expiry (so renewals stack)
--  * founding price: offered while fewer than founding_limit people have it; those who bought it keep it
--  * approve/reject are executable only by the service role (owner), never by app users
