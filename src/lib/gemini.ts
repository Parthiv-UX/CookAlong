import { AppError } from './errors';

/**
 * Minimal client for the Gemini Interactions API (docs: aistudio.google.com/docs/get-started).
 * The YouTube link is passed as a video input; Gemini itself reads the video (official feature,
 * public videos only, free-tier cap of 8 hours of YouTube video per day).
 */
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
export const API_REVISION = '2026-05-20';

export type GeminiInput = string | ({ type: 'text'; text: string } | { type: 'video'; uri: string })[];

export async function callGemini(opts: {
  apiKey: string;
  model: string;
  input: GeminiInput;
  schema?: object;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const f = opts.fetchImpl ?? fetch;
  const body: Record<string, unknown> = { model: opts.model, input: opts.input };
  if (opts.schema) body.response_format = { type: 'text', mime_type: 'application/json', schema: opts.schema };

  let res: Response;
  try {
    res = await f(ENDPOINT, {
      method: 'POST',
      headers: { 'x-goog-api-key': opts.apiKey, 'Content-Type': 'application/json', 'Api-Revision': API_REVISION },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw new AppError('NETWORK', e instanceof Error ? e.message : String(e));
  }

  if (!res.ok) throw await mapHttpError(res);

  let json: any;
  try {
    json = await res.json();
  } catch {
    throw new AppError('AI_BAD_REPLY', 'reply was not JSON');
  }
  const text = extractText(json);
  if (!text) throw new AppError('AI_BAD_REPLY', `no text in reply (status ${json?.status ?? '?'})`);
  return text;
}

/** Pull the model's text out of an Interaction resource (tolerates small shape differences). */
export function extractText(json: any): string {
  const steps: any[] = Array.isArray(json?.steps) ? json.steps : [];
  const fromSteps = steps
    .filter((s) => s?.type === 'model_output')
    .flatMap((s) => (Array.isArray(s.content) ? s.content : []))
    .filter((c: any) => c?.type === 'text' && typeof c.text === 'string')
    .map((c: any) => c.text)
    .join('');
  if (fromSteps) return fromSteps;
  // Legacy generateContent-style fallback.
  const parts = json?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) return parts.map((p: any) => p?.text ?? '').join('');
  if (typeof json?.output_text === 'string') return json.output_text;
  return '';
}

export async function mapHttpError(res: Response): Promise<AppError> {
  let msg = '';
  let reason = '';
  try {
    // Google sometimes wraps the error in an array: [{ "error": { ... } }]
    const raw: any = await res.json();
    const j: any = Array.isArray(raw) ? raw[0] : raw;
    msg = String(j?.error?.message ?? j?.message ?? '');
    reason = String((j?.error?.details ?? []).find((d: any) => d?.reason)?.reason ?? '');
  } catch {
    /* ignore */
  }
  const low = (msg + ' ' + reason).toLowerCase();
  const detail = `HTTP ${res.status}${msg ? ' – ' + msg.slice(0, 200) : ''}`;
  if (res.status === 429 || low.includes('quota') || low.includes('rate limit') || low.includes('resource_exhausted')) {
    return new AppError('AI_RATE_LIMIT', detail);
  }
  if (res.status === 401 || res.status === 403 || low.includes('api key not valid') || low.includes('api_key_invalid')) {
    return new AppError('AI_KEY_INVALID', detail);
  }
  if (res.status === 400 && (low.includes('video') || low.includes('youtube') || low.includes('uri') || low.includes('url'))) {
    return new AppError('AI_VIDEO_UNREADABLE', detail);
  }
  if (res.status === 400 && low.includes('key')) return new AppError('AI_KEY_INVALID', detail);
  if (res.status >= 500) return new AppError('AI_UNAVAILABLE', detail);
  return new AppError('UNKNOWN', detail);
}

/** Parse JSON the model returned, tolerating ```json fences. */
export function parseModelJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new AppError('AI_BAD_REPLY', 'invalid JSON');
  }
}

/** Cheap call used by Settings → "Test key". */
export async function testGeminiKey(apiKey: string, model: string, fetchImpl?: typeof fetch): Promise<void> {
  await callGemini({ apiKey, model, input: 'Reply with the single word: ready', fetchImpl });
}
