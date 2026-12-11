// Runs schema.sql + the launch migration in real Postgres (PGlite) with stand-ins for Supabase's auth schema and roles,
// then exercises consume_ai_quota_v2 / get_my_status / launch_stats.
import { PGlite } from '@electric-sql/pglite'; // npm i -D @electric-sql/pglite
import fs from 'node:fs';
const root = new URL('../..', import.meta.url).pathname;
const db = new PGlite();
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text, phone text, is_anonymous boolean default false, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.uid', true), '')::uuid $$;
`);
await db.exec(fs.readFileSync(`${root}/supabase/schema.sql`, 'utf8'));
console.log('ok  - schema.sql applies');
await db.exec(fs.readFileSync(`${root}/supabase/migrations/20261212_cooking_assist.sql`, 'utf8'));
console.log('ok  - launch migration applies');
await db.exec(fs.readFileSync(`${root}/supabase/migrations/20261212_cooking_assist.sql`, 'utf8'));
console.log('ok  - launch migration is re-runnable');

const G = '00000000-0000-0000-0000-000000000001', P = '00000000-0000-0000-0000-000000000002';
await db.exec(`insert into auth.users (id, is_anonymous) values ('${G}', true), ('${P}', false);`);
const prof = await db.query(`select count(*)::int n from public.profiles`);
ok(prof.rows[0].n === 2, 'new users (guest included) get a profile from the trigger');
await db.exec(`update public.profiles set plan = 'paid' where id = '${P}'`);

const q = async (u, kind, cap = 500, vcap = 40) => (await db.query(`select public.consume_ai_quota_v2($1, $2, $3, $4) r`, [u, kind, cap, vcap])).rows[0].r;
// guest: 1 video, then video_limit; 3 total, then user_limit
ok((await q(G, 'video')).status === 'ok', 'guest: first video read allowed');
ok((await q(G, 'video')).status === 'video_limit', 'guest: second video read in 24 h refused (video_limit)');
ok((await q(G, 'extract')).status === 'ok', 'guest: caption recipe 2 of 3');
ok((await q(G, 'extract')).status === 'ok', 'guest: caption recipe 3 of 3');
const four = await q(G, 'extract');
ok(four.status === 'user_limit' && four.limit === 3, 'guest: 4th recipe refused (user_limit, limit 3)');
ok((await q(G, 'adapt')).status === 'paid_only', 'guest: adapt is Plus only');
// paid: 10 videos
let v = 0; for (let i = 0; i < 11; i++) if ((await q(P, 'video')).status === 'ok') v++;
ok(v === 10, `Plus: 10 video reads a day (got ${v})`);
// global caps
const N = '00000000-0000-0000-0000-000000000003';
await db.exec(`insert into auth.users (id) values ('${N}')`);
ok((await q(N, 'video', 500, 11)).status === 'global_video_limit', 'global video cap protects the free Gemini video allowance');
ok((await q(N, 'extract', 13, 40)).status === 'global_limit', 'global daily cap protects the free Gemini quota');
ok((await q('00000000-0000-0000-0000-0000000000ff', 'extract')).status === 'no_profile', 'unknown user refused');
// 24h window and 90-day purge
await db.exec(`update public.ai_usage set created_at = now() - interval '25 hours' where user_id = '${G}'`);
ok((await q(G, 'video')).status === 'ok', 'guest: allowance comes back after 24 h');
await db.exec(`insert into public.ai_usage (user_id, kind, created_at) values ('${G}', 'extract', now() - interval '100 days')`);
await q(N, 'extract');
const old = await db.query(`select count(*)::int n from public.ai_usage where created_at < now() - interval '90 days'`);
ok(old.rows[0].n === 0, 'AI log older than 90 days is purged (privacy policy)');
// status for the app
await db.exec(`set request.jwt.uid = '${G}'`);
const st = (await db.query(`select public.get_my_status() s`)).rows[0].s;
ok(st.plan === 'free' && st.limit === 3 && st.videoLimit === 1 && st.videoUsed === 1 && typeof st.pending === 'number', `get_my_status for a guest: ${JSON.stringify(st)}`);
// cache table is service-only
const grants = await db.query(`select grantee, privilege_type from information_schema.role_table_grants where table_name = 'ai_cache' and grantee in ('anon','authenticated')`);
ok(grants.rows.length === 0, 'ai_cache has no grants for app users (only the edge function can read/write it)');
await db.exec(`insert into public.ai_cache (key, kind, model, body) values ('k1', 'extract', 'm', '{}')`);
await db.exec(`select public.touch_ai_cache('k1'); select public.touch_ai_cache('k1');`);
ok((await db.query(`select hits from public.ai_cache where key = 'k1'`)).rows[0].hits === 2, 'cache hit counter');
const stats = (await db.query(`select public.launch_stats() s`)).rows[0].s;
ok(stats.users_total === 3 && stats.plus_users === 1 && stats.cache_entries === 1, `launch_stats: ${JSON.stringify(stats)}`);
// account deletion cascades
await db.exec(`delete from auth.users where id = '${G}'`);
ok((await db.query(`select count(*)::int n from public.ai_usage where user_id = '${G}'`)).rows[0].n === 0, 'deleting the account deletes its AI log');
