// Behaviour tests for the "ai" edge function. Run:  deno test --allow-env --import-map=import_map.json ai_test.ts
import { db } from './fake_supabase.ts';

function assertEq(a: unknown, b: unknown, msg = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}\n  got:  ${JSON.stringify(a)}\n  want: ${JSON.stringify(b)}`); }

Deno.env.set('GEMINI_API_KEY', 'test-key');
Deno.env.set('SUPABASE_URL', 'http://x');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'srv');
db.users.set('tok', { id: 'u1' });

// Capture the handler instead of starting a server.
let handler: (r: Request) => Promise<Response> = async () => new Response();
(Deno as any).serve = (h: typeof handler) => { handler = h; };

// Fake Gemini: a queue of answers per model.
const gemini: Record<string, { status: number; body: unknown }[]> = {};
const calls: string[] = [];
globalThis.fetch = (async (_url: string, init: RequestInit) => {
  const { model } = JSON.parse(String(init.body));
  calls.push(model);
  const next = gemini[model]?.shift() ?? { status: 200, body: { steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"ok":true}' }] }] } };
  return new Response(JSON.stringify(next.body), { status: next.status });
}) as typeof fetch;

await import('../index.ts');

const req = (body: unknown, token = 'tok') =>
  handler(new Request('http://x/ai', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const text = { kind: 'extract', input: [{ type: 'text', text: 'captions of video A' }], schema: { type: 'object' } };
const video = { kind: 'extract', input: [{ type: 'text', text: 'p' }, { type: 'video', uri: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }] };
const reset = () => { db.reset(); calls.length = 0; for (const k of Object.keys(gemini)) delete gemini[k]; };

Deno.test('rejects a request without a signed-in (or guest) user', async () => {
  reset();
  const r = await req(text, 'nobody');
  assertEq(r.status, 401);
  assertEq((await r.json()).error.code, 'AUTH_REQUIRED');
});

Deno.test('first request calls Flash-Lite, counts once, and is cached; the second is a free cache hit', async () => {
  reset();
  const a = await req(text);
  assertEq([a.status, a.headers.get('X-Cache'), a.headers.get('X-Model')], [200, 'miss', 'gemini-3.5-flash-lite']);
  assertEq(db.usage.length, 1);
  assertEq(db.usage[0].model, 'gemini-3.5-flash-lite');
  const b = await req(text);
  assertEq([b.status, b.headers.get('X-Cache')], [200, 'hit']);
  assertEq(calls.length, 1, 'cache hit must not call Gemini');
  assertEq(db.usage.length, 1, 'cache hit must not use anyone\'s quota');
  assertEq(await b.text(), await (await req(text)).text());
});

Deno.test('cache key covers the whole request: different captions are not served the cached answer', async () => {
  reset();
  await req(text);
  const other = await req({ ...text, input: [{ type: 'text', text: 'captions of video B' }] });
  assertEq(other.headers.get('X-Cache'), 'miss');
  assertEq(calls.length, 2);
});

Deno.test('model chain: Flash-Lite used up (429) → Flash answers; still counted once', async () => {
  reset();
  gemini['gemini-3.5-flash-lite'] = [{ status: 429, body: { error: { message: 'Resource has been exhausted (e.g. check quota).' } } }];
  const r = await req(text);
  assertEq([r.status, r.headers.get('X-Model')], [200, 'gemini-3.8-flash']);
  assertEq(calls, ['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  assertEq(db.usage.length, 1);
});

Deno.test('every model used up → BUSY and the call is refunded', async () => {
  reset();
  for (const m of ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen']) gemini[m] = [{ status: 429, body: { error: { message: 'quota' } } }];
  const r = await req(text);
  assertEq(r.status, 429);
  assertEq((await r.json()).error.code, 'BUSY');
  assertEq(db.usage.length, 0, 'refunded');
  assertEq(db.cache.size, 0, 'failures are never cached');
});

Deno.test('a bad video is not retried on other models', async () => {
  reset();
  gemini['gemini-3.5-flash-lite'] = [{ status: 400, body: { error: { message: 'The YouTube video is private or unavailable' } } }];
  const r = await req(video);
  assertEq(r.status, 422);
  assertEq((await r.json()).error.code, 'VIDEO_UNREADABLE');
  assertEq(calls.length, 1);
  assertEq(db.usage.length, 0);
});

Deno.test('video requests are counted as kind "video" for the daily video budget', async () => {
  reset();
  await req(video);
  assertEq(db.rpcCalls.find((c) => c.fn === 'consume_ai_quota_v2')?.args.p_kind, 'video');
  assertEq(db.rpcCalls.find((c) => c.fn === 'consume_ai_quota_v2')?.args.p_video_cap, 40);
});

Deno.test('limits map to clear codes: daily, video, global', async () => {
  for (const [status, http, code] of [['user_limit', 429, 'DAILY_LIMIT'], ['video_limit', 429, 'VIDEO_LIMIT'], ['global_limit', 429, 'BUSY'], ['global_video_limit', 429, 'BUSY'], ['paid_only', 403, 'PAID_ONLY']] as const) {
    reset();
    db.quota = { status, limit: 1 };
    const r = await req(video);
    assertEq([r.status, (await r.json()).error.code], [http, code], status);
    assertEq(calls.length, 0, 'no Gemini call when a limit says no');
  }
});

Deno.test('a cached answer is served even when the person is out of quota', async () => {
  reset();
  await req(text);
  db.quota = { status: 'user_limit', limit: 3 };
  const r = await req(text);
  assertEq([r.status, r.headers.get('X-Cache')], [200, 'hit']);
});

Deno.test('junk fields cannot vary the cache key or reach Gemini', async () => {
  reset();
  await req(text);
  const r = await req({ ...text, input: [{ type: 'text', text: 'captions of video A', extra: 'x' }] });
  assertEq(r.headers.get('X-Cache'), 'hit');
});

Deno.test('input validation', async () => {
  reset();
  for (const bad of [{ kind: 'x', input: [] }, { kind: 'extract', input: [{ type: 'video', uri: 'https://evil.example/watch?v=dQw4w9WgXcQ' }] }, { kind: 'extract', input: [{ type: 'text', text: 'a'.repeat(120_001) }] }]) {
    const r = await req(bad);
    assertEq(r.status, 400);
  }
});
