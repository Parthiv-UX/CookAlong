import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config';
import { AppError } from './errors';
import { callGemini, extractText, type GeminiInput } from './gemini';

/**
 * One entry point for every AI call.
 *  - Someone who typed their own Gemini key: the phone calls Google directly (no limits from us).
 *  - Everyone else: the call goes to the Cooking Assist `ai` function, which holds the shared key, checks
 *    the user's plan and daily allowance, and calls Gemini. The phone never sees that key.
 */
export type AiCall = Parameters<typeof callGemini>[0] & {
  /** 'adapt' is a Plus-only call; everything else is 'extract' (the server notices video input itself). */
  kind?: 'extract' | 'adapt';
};

let tokenProvider: () => Promise<string | null> = async () => null;
/** The app tells us how to get the signed-in user's access token. */
export function setAccessTokenProvider(fn: () => Promise<string | null>) {
  tokenProvider = fn;
}

export async function callAi(opts: AiCall): Promise<string> {
  if (opts.apiKey) return callGemini(opts);
  return callProxy(opts);
}

export function toParts(input: GeminiInput): { type: 'text' | 'video'; text?: string; uri?: string }[] {
  return typeof input === 'string' ? [{ type: 'text', text: input }] : input;
}

async function callProxy(opts: AiCall): Promise<string> {
  const token = await tokenProvider();
  if (!token) throw new AppError('AUTH_REQUIRED');
  const f = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(`${SUPABASE_URL}/functions/v1/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ kind: opts.kind ?? 'extract', input: toParts(opts.input), schema: opts.schema }),
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw new AppError('NETWORK', e instanceof Error ? e.message : String(e));
  }
  if (!res.ok) throw await mapProxyError(res);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new AppError('AI_BAD_REPLY', 'reply was not JSON');
  }
  const text = extractText(json);
  if (!text) throw new AppError('AI_BAD_REPLY', 'no text in reply');
  return text;
}

/** Turn an error answer from the `ai` function into one of our plain-English errors. */
export async function mapProxyError(res: Response): Promise<AppError> {
  let code = '';
  let message = '';
  try {
    const j: any = await res.json();
    code = String(j?.error?.code ?? j?.code ?? '');
    message = String(j?.error?.message ?? j?.message ?? '');
  } catch {
    /* no body */
  }
  const detail = `HTTP ${res.status}${message ? ' – ' + message.slice(0, 160) : ''}`;
  switch (code) {
    case 'AUTH_REQUIRED':
      return new AppError('AUTH_REQUIRED', detail);
    case 'PAID_ONLY':
      return new AppError('PAID_ONLY', detail);
    case 'DAILY_LIMIT':
      return new AppError('DAILY_LIMIT', detail);
    case 'VIDEO_LIMIT':
      return new AppError('VIDEO_LIMIT', detail);
    case 'NOT_CONFIGURED':
      return new AppError('AI_UNAVAILABLE', detail);
    case 'BUSY':
      return new AppError('AI_RATE_LIMIT', detail);
    case 'VIDEO_UNREADABLE':
      return new AppError('AI_VIDEO_UNREADABLE', detail);
  }
  if (res.status === 401 || res.status === 403) return new AppError('AUTH_REQUIRED', detail);
  if (res.status === 429) return new AppError('AI_RATE_LIMIT', detail);
  return new AppError('AI_UNAVAILABLE', detail);
}
