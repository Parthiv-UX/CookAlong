// Cookalong AI proxy (Supabase Edge Function "ai"). Deployed with verify_jwt = true.
// The phone never sees the Gemini key. It sends a recipe request here with the user's login token;
// this function checks who they are, their plan and their daily limit, then calls Gemini.
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets):
//   GEMINI_API_KEY   required
//   GEMINI_MODEL     optional, default gemini-4-hydrogen
//   GLOBAL_DAILY_CAP optional, default 200 AI calls per 24 h for the whole app (protects the free Gemini quota)
import { createClient } from 'jsr:@supabase/supabase-js@2';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const API_REVISION = '2026-05-20';
const MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-4-hydrogen';
const GLOBAL_DAILY_CAP = Number(Deno.env.get('GLOBAL_DAILY_CAP') ?? '200');
const MAX_TEXT_CHARS = 120_000;
const YT_URL = /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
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
  return { kind: hasVideo ? 'video' : body.kind, input: body.input, schema: body.schema };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'BAD_REQUEST', 'POST only');

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiKey) return fail(500, 'NOT_CONFIGURED', 'GEMINI_API_KEY secret is not set');

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  // Who is asking? (The publishable key alone is rejected here: it is not a signed-in user.)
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

  // Plan + daily limit check, atomically reserving one call.
  const { data: q, error: qErr } = await admin.rpc('consume_ai_quota', {
    p_user: user.id,
    p_kind: parsed.kind,
    p_global_cap: GLOBAL_DAILY_CAP,
  });
  if (qErr || !q) return fail(500, 'UNAVAILABLE', 'Could not check your plan.');
  if (q.status === 'paid_only') return fail(403, 'PAID_ONLY', 'This is a paid feature.');
  if (q.status === 'user_limit') return fail(429, 'DAILY_LIMIT', `Daily limit reached (${q.limit}).`);
  if (q.status === 'global_limit') return fail(429, 'BUSY', 'The AI is very busy right now. Try again later.');
  if (q.status !== 'ok') return fail(403, 'NO_PROFILE', 'Account not ready.');

  // Give the call back to the user if Gemini itself failed (not their fault).
  const refund = () => admin.from('ai_usage').delete().eq('id', q.id);

  const body: Record<string, unknown> = { model: MODEL, input: parsed.input };
  if (parsed.schema) body.response_format = { type: 'text', mime_type: 'application/json', schema: parsed.schema };

  let res: Response;
  try {
    res = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'x-goog-api-key': geminiKey, 'Content-Type': 'application/json', 'Api-Revision': API_REVISION },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    await refund();
    return fail(502, 'UNAVAILABLE', 'The AI did not answer in time.');
  }

  if (!res.ok) {
    await refund();
    let msg = '';
    try {
      const raw = await res.json();
      const j = Array.isArray(raw) ? raw[0] : raw;
      msg = String(j?.error?.message ?? '').slice(0, 300);
    } catch { /* ignore */ }
    console.error('Gemini error', res.status, msg);
    const low = msg.toLowerCase();
    if (res.status === 429 || low.includes('quota') || low.includes('exhausted')) return fail(429, 'BUSY', 'The AI is very busy right now. Try again later.');
    if (res.status === 400 && (low.includes('video') || low.includes('youtube') || low.includes('uri'))) return fail(422, 'VIDEO_UNREADABLE', msg);
    return fail(502, 'UNAVAILABLE', 'The AI is unavailable right now.');
  }

  // Success: hand Gemini's reply straight back; the app already knows how to read it.
  return new Response(await res.text(), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
});
