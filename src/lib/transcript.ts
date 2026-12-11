/**
 * Caption reader: fetches a video's captions so Gemini can read ~3k tokens of text
 * instead of watching the video (~100k+ tokens).
 *
 * UNOFFICIAL: this calls YouTube's internal `youtubei` player endpoint the way the
 * YouTube Android app does. It is not a documented API, may break without notice, and
 * is outside YouTube's terms. That is why it is a Settings toggle and why every failure
 * here returns null and the pipeline falls back to Gemini watching the video.
 */
const PLAYER_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';
const CLIENT_VERSION = '20.10.38';
const USER_AGENT = `com.google.android.youtube/${CLIENT_VERSION} (Linux; U; Android 14) gzip`;

/** Below this many characters the captions are too thin to build a recipe from. */
export const MIN_TRANSCRIPT_CHARS = 300;
/** Hard cap so a very long video cannot make the text prompt huge. */
export const MAX_TRANSCRIPT_CHARS = 60000;

export type TranscriptLine = { start: number; text: string };
export type TranscriptFn = (videoId: string, signal?: AbortSignal) => Promise<TranscriptLine[] | null>;

type CaptionTrack = { baseUrl?: string; languageCode?: string; kind?: string };

/** Never throws except AbortError. Returns null whenever captions cannot be read. */
export async function fetchTranscript(videoId: string, signal?: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<TranscriptLine[] | null> {
  try {
    const res = await fetchImpl(PLAYER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body: JSON.stringify({
        context: { client: { clientName: 'ANDROID', clientVersion: CLIENT_VERSION, androidSdkVersion: 34, hl: 'en' } },
        videoId,
      }),
      signal,
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    if (json?.playabilityStatus?.status !== 'OK') return null;
    const track = pickTrack(json?.captions?.playerCaptionsTracklistRenderer?.captionTracks);
    if (!track?.baseUrl) return null;
    const cap = await fetchImpl(track.baseUrl.replace(/&fmt=[^&]*/, ''), { headers: { 'User-Agent': USER_AGENT }, signal });
    if (!cap.ok) return null;
    const lines = parseTimedText(await cap.text());
    return lines.length ? lines : null;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    return null;
  }
}

/**
 * Pick the most faithful caption track: hand-written English, then hand-written in any language (the AI
 * translates), then auto-generated English, then anything. A hand-written Hindi track beats auto "English",
 * because YouTube's auto-English on a Hindi video is often its speech recogniser guessing in the wrong language.
 */
export function pickTrack(tracks: CaptionTrack[] | undefined): CaptionTrack | undefined {
  if (!Array.isArray(tracks) || !tracks.length) return undefined;
  const en = (t: CaptionTrack) => (t.languageCode ?? '').startsWith('en');
  const manual = (t: CaptionTrack) => t.kind !== 'asr';
  return tracks.find((t) => en(t) && manual(t)) ?? tracks.find(manual) ?? tracks.find(en) ?? tracks[0];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos|#39));/gi, (_, dec, hex, name) => {
    if (dec) return String.fromCodePoint(+dec);
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return name === '#39' ? "'" : ENTITIES[name.toLowerCase()] ?? '';
  });
}

/** Parses both YouTube caption XML flavours: `<p t="ms">` (srv3) and `<text start="sec">` (classic). */
export function parseTimedText(xml: string): TranscriptLine[] {
  // YouTube double-encodes ("&amp;#39;"), so decode twice.
  const clean = (raw: string) => decodeEntities(decodeEntities(raw.replace(/<[^>]+>/g, ''))).replace(/\s+/g, ' ').trim();
  const out: TranscriptLine[] = [];
  for (const m of xml.matchAll(/<p\b[^>]*?\bt="(\d+)"[^>]*>([\s\S]*?)<\/p>/g)) {
    const text = clean(m[2]);
    if (text) out.push({ start: Number(m[1]) / 1000, text });
  }
  if (out.length) return out;
  for (const m of xml.matchAll(/<text\b[^>]*?\bstart="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g)) {
    const text = clean(m[2]);
    if (text) out.push({ start: Number(m[1]), text });
  }
  return out;
}

const clock = (sec: number) => {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};

/** "[0:05] text" per line, cut at MAX_TRANSCRIPT_CHARS. */
export function formatTranscript(lines: TranscriptLine[]): string {
  let out = '';
  for (const l of lines) {
    const row = `[${clock(l.start)}] ${l.text}\n`;
    if (out.length + row.length > MAX_TRANSCRIPT_CHARS) return out + '[...transcript cut...]';
    out += row;
  }
  return out.trim();
}

/** True when the captions are long enough to build a recipe from. */
export function isUsableTranscript(lines: TranscriptLine[] | null): lines is TranscriptLine[] {
  return !!lines && lines.reduce((n, l) => n + l.text.length, 0) >= MIN_TRANSCRIPT_CHARS;
}
