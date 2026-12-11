// Cooking Assist AI proxy (Supabase Edge Function "ai"). Deployed with verify_jwt = true.
// The phone never sees the Gemini key. It sends a recipe request here with its login token (a guest
// session is enough); this function checks the daily limits, then calls Gemini.
//
// Zero-cost design (see LAUNCH.md for the numbers):
//  1. SHARED CACHE. Identical requests (same video → same captions → same prompt) are answered from the
//     ai_cache table: instant, free, and they do not count against anyone's daily limit. The cache key
//     is a SHA-256 of the whole request, so nobody can plant an answer for a video they didn't send.
//  2. MODEL CHAIN. Each Gemini model has its own free daily quota, so on a 429 we move to the next model.
//     Default: Flash-Lite (largest free quota) first, then Flash, then Hydrogen.
//  3. BUDGETS. Per-person daily limits and global daily caps live in consume_ai_quota() (SQL).
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets):
//   GEMINI_API_KEY          required (free key from aistudio.google.com)
//   GEMINI_MODELS           optional, comma list, default "gemini-3.5-flash-lite,gemini-3.8-flash,gemini-4-hydrogen"
//   GEMINI_VIDEO_MODELS     optional, models to try when Gemini must watch the video (default = GEMINI_MODELS)
//   GLOBAL_DAILY_CAP        optional, default 500 AI calls per 24 h for the whole app
//   GLOBAL_VIDEO_DAILY_CAP  optional, default 40 video reads per 24 h (Google's free tier allows ~8 h of YouTube per day)
import { createClient } from 'jsr:@supabase/supabase-js@2';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const API_REVISION = '2026-05-20';
const list = (v: string | undefined, d: string) => (v ?? d).split(',').map((s) => s.trim()).filter(Boolean);
const MODELS = list(Deno.env.get('GEMINI_MODELS'), 'gemini-3.5-flash-lite,gemini-3.8-flash,gemini-4-hydrogen');
const VIDEO_MODELS = list(Deno.env.get('GEMINI_VIDEO_MODELS'), MODELS.join(','));
const GLOBAL_DAILY_CAP = Number(Deno.env.get('GLOBAL_DAILY_CAP') ?? '500');
const GLOBAL_VIDEO_DAILY_CAP = Number(Deno.env.get('GLOBAL_VIDEO_DAILY_CAP') ?? '40');
const MAX_TEXT_CHARS = 120_000;
const MAX_CACHE_BYTES = 200_000;
const CACHE_VERSION = 'v2';
const YT_URL = /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const reply = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...extra } });
const fail = (status: number, code: string, message = '') => reply(status, { error: { code, message } });

type Part = { type: 'text'; text: string } | { type: 'video'; uri: string };

function validate(body: any): { kind: 'extract' | 'video' | 'adapt'; input: Part[]; schema?: object } | string {
  if (!body || typeof body !== 'object') return 'bad body';
  if (body.kind !== 'extract' && body.kind !== 'adapt') return 'bad kind';
  if (!Array.isArray(body.input) || body.input.length < 1 || body.input.length > 3) return 'bad input';
  let chars = 0;
  let hasVideo = false;
  for (const p of body.input) {
    if (p?.type === 'text' && typeof p.text === 'string') chars += p.text.length;
    else if (p?.type === 'video' && typeof p.uri === 'string' && YT_URL.test(p.uri)) hasVideo = true;
    else return 'bad input part';
  }
  if (chars > MAX_TEXT_CHARS) return 'input too long';
  if (hasVideo && body.kind === 'adapt') return 'bad input part';
  if (body.schema !== undefined && (typeof body.schema !== 'object' || body.schema === null)) return 'bad schema';
  // Only keep the fields we understand, so the cache key cannot be varied with junk.
  const input = body.input.map((p: any) => (p.type === 'text' ? { type: 'text', text: p.text } : { type: 'video', uri: p.uri }));
  return { kind: hasVideo ? 'video' : body.kind, input, schema: body.schema };
}

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Call one model. Returns the body text on success, or why it failed. */
async function callModel(key: string, model: string, input: Part[], schema?: object): Promise<{ ok: true; text: string } | { ok: false; status: number; msg: string }> {
  const body: Record<string, unknown> = { model, input };
  if (schema) body.response_format = { type: 'text', mime_type: 'application/json', schema };
  try {
    const res = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': API_REVISION },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(110_000),
    });
    const text = await res.text();
    if (res.ok) return { ok: true, text };
    let msg = '';
    try {
      const raw = JSON.parse(text);
      const j = Array.isArray(raw) ? raw[0] : raw;
      msg = String(j?.error?.message ?? '').slice(0, 300);
    } catch { /* ignore */ }
    return { ok: false, status: res.status, msg };
  } catch {
    return { ok: false, status: 504, msg: 'timeout' };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'BAD_REQUEST', 'POST only');

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiKey) return fail(500, 'NOT_CONFIGURED', 'GEMINI_API_KEY secret is not set');

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  // Who is asking? A guest (anonymous) session counts; the bare publishable key does not.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !auth?.user) return fail(401, 'AUTH_REQUIRED', 'Please sign in.');
  const user = auth.user;

  let parsed;
  try {
    parsed = validate(await req.json());
  } catch {
    return fail(400, 'BAD_REQUEST', 'Invalid JSON');
  }
  if (typeof parsed === 'string') return fail(400, 'BAD_REQUEST', parsed);

  // 1. Shared cache — free and instant, not counted against anyone.
  const cacheKey = await sha256(JSON.stringify([CACHE_VERSION, parsed.kind, parsed.input, parsed.schema ?? null]));
  if (parsed.kind !== 'adapt') {
    const { data: hit } = await admin.from('ai_cache').select('body').eq('key', cacheKey).maybeSingle();
    if (hit?.body) {
      void admin.rpc('touch_ai_cache', { p_key: cacheKey });
      return reply(200, hit.body, { 'X-Cache': 'hit' });
    }
  }

  // 2. Daily limits, atomically reserving one call.
  const { data: q, error: qErr } = await admin.rpc('consume_ai_quota_v2', {
    p_user: user.id,
    p_kind: parsed.kind,
    p_global_cap: GLOBAL_DAILY_CAP,
    p_video_cap: GLOBAL_VIDEO_DAILY_CAP,
  });
  if (qErr || !q) return fail(500, 'UNAVAILABLE', 'Could not check your plan.');
  if (q.status === 'paid_only') return fail(403, 'PAID_ONLY', 'This is a paid feature.');
  if (q.status === 'user_limit') return fail(429, 'DAILY_LIMIT', `Daily limit reached (${q.limit}).`);
  if (q.status === 'video_limit') return fail(429, 'VIDEO_LIMIT', `Daily video limit reached (${q.limit}).`);
  if (q.status === 'global_limit' || q.status === 'global_video_limit') return fail(429, 'BUSY', 'The AI is very busy right now. Try again later.');
  if (q.status !== 'ok') return fail(403, 'NO_PROFILE', 'Account not ready.');
  const usageId = Number(q.id);
  const refund = () => admin.from('ai_usage').delete().eq('id', usageId);

  // 3. Model chain: each model has its own free daily quota.
  const chain = parsed.kind === 'video' ? VIDEO_MODELS : MODELS;
  let last: { status: number; msg: string } = { status: 502, msg: '' };
  for (const model of chain) {
    const r = await callModel(geminiKey, model, parsed.input, parsed.schema);
    if (r.ok) {
      if (parsed.kind !== 'adapt' && r.text.length <= MAX_CACHE_BYTES) {
        await admin.from('ai_cache').upsert({ key: cacheKey, kind: parsed.kind, model, body: r.text });
      }
      await admin.from('ai_usage').update({ model }).eq('id', usageId);
      return reply(200, r.text, { 'X-Cache': 'miss', 'X-Model': model });
    }
    last = r;
    const low = r.msg.toLowerCase();
    const quota = r.status === 429 || low.includes('quota') || low.includes('exhausted');
    const unknownModel = r.status === 404 || (r.status === 400 && low.includes('model'));
    console.error('Gemini error', model, r.status, r.msg);
    // Only move on for "this model is used up / unavailable". A bad video is bad on every model.
    if (!(quota || unknownModel || r.status >= 500)) break;
  }

  await refund();
  const low = last.msg.toLowerCase();
  if (last.status === 429 || low.includes('quota') || low.includes('exhausted')) return fail(429, 'BUSY', 'The AI is very busy right now. Try again later.');
  if (last.status === 400 && (low.includes('video') || low.includes('youtube') || low.includes('uri'))) return fail(422, 'VIDEO_UNREADABLE', last.msg);
  return fail(502, 'UNAVAILABLE', 'The AI is unavailable right now.');
});
