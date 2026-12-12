// Live check of the real backend, after the SHIPPING.md steps. Run:  node scripts/smoke-test.mjs
// Signs in with ONE test account you create yourself (SMOKE_EMAIL / SMOKE_PASSWORD) and makes at most 1 AI call
// (the second call must come from the shared cache). Create the account in the app or in Supabase → Authentication → Users.
import { SUPABASE_PUBLISHABLE_KEY as K, SUPABASE_URL as U } from './smoke-config.mjs';

const say = (ok, what, extra = '') => console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${extra ? '  — ' + extra : ''}`);
let failed = 0;
const check = (ok, what, extra) => { say(ok, what, extra); if (!ok) failed++; };

// 1. Sign-in with the test account
const { SMOKE_EMAIL: em, SMOKE_PASSWORD: pw } = process.env;
if (!em || !pw) { console.log('Set SMOKE_EMAIL and SMOKE_PASSWORD to a test account first (PowerShell: $env:SMOKE_EMAIL="you@example.com"; $env:SMOKE_PASSWORD="..."; npm run smoke).'); process.exit(1); }
const a = await fetch(`${U}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: K, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: em, password: pw }) });
const aj = await a.json();
check(a.ok && aj.access_token, 'sign-in works', a.ok ? '' : aj.msg ?? aj.error_description ?? JSON.stringify(aj));
if (!aj.access_token) process.exit(1);
const auth = { apikey: K, Authorization: `Bearer ${aj.access_token}`, 'Content-Type': 'application/json' };

// 2. The account has a profile and limits (trigger + get_my_status)
const s = await fetch(`${U}/rest/v1/rpc/get_my_status`, { method: 'POST', headers: auth, body: '{}' });
const sj = await s.json();
check(s.ok && sj.plan === 'free' && sj.limit === 3, 'account gets the free plan (3 recipes/day)', JSON.stringify(sj));
check(sj.videoLimit === 1, 'launch migration is applied (video allowance reported)', sj.videoLimit === undefined ? 'run supabase/migrations/20261212_cooking_assist.sql' : '');

// 3. One tiny AI call through the edge function, then the same call again (must be a cache hit)
const body = JSON.stringify({ kind: 'extract', input: [{ type: 'text', text: 'Smoke test. Reply with JSON {"ok": true}.' }], schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] } });
const r1 = await fetch(`${U}/functions/v1/ai`, { method: 'POST', headers: auth, body });
const t1 = await r1.text();
check(r1.ok, 'AI call works (GEMINI_API_KEY set, new function deployed)', r1.ok ? `model ${r1.headers.get('X-Model') ?? '?'}, cache ${r1.headers.get('X-Cache') ?? 'header missing: old function still deployed'}` : t1.slice(0, 200));
if (r1.ok) {
  const r2 = await fetch(`${U}/functions/v1/ai`, { method: 'POST', headers: auth, body });
  check(r2.ok && r2.headers.get('X-Cache') === 'hit', 'second identical call is a free cache hit', r2.headers.get('X-Cache') ?? '');
}

console.log(failed ? `\n${failed} check(s) failed — see SHIPPING.md` : '\nBackend is live. Next: build the APK (SHIPPING.md step 6).');
process.exit(failed ? 1 : 0);
