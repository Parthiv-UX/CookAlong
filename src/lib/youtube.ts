import { AppError } from './errors';

const ID = /^[\w-]{11}$/;

/** Pull the first http(s) URL out of arbitrary shared text ("Title https://youtu.be/abc"). */
export function extractUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0].replace(/[).,;!?]+$/, '') : null;
}

/** Returns the 11-character video id from any common YouTube link, or null. */
export function parseVideoId(input: string): string | null {
  const raw = input.trim();
  if (ID.test(raw)) return raw;
  const urlText = extractUrl(raw);
  if (!urlText) return null;
  let u: URL;
  try {
    u = new URL(urlText);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
  if (host === 'youtu.be') {
    const id = u.pathname.split('/').filter(Boolean)[0];
    return id && ID.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = u.searchParams.get('v');
    if (v && ID.test(v)) return v;
    const parts = u.pathname.split('/').filter(Boolean);
    if (['shorts', 'embed', 'live', 'v'].includes(parts[0]) && parts[1] && ID.test(parts[1])) {
      return parts[1];
    }
  }
  return null;
}

export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const thumbUrl = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

export type OEmbedInfo = {
  title?: string;
  author?: string;
  /** false when the creator disabled embedding (oEmbed answers 401). */
  embeddable: boolean;
  width?: number;
  height?: number;
  thumbnail?: string;
};

/** Official thumbnail image for the activation sheet's source card. */
export const thumbnailUrl = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

/**
 * YouTube's public oEmbed endpoint. 404 = private/removed. 401 = embedding disabled.
 * Any network trouble returns null so we never block on this optional check.
 */
export async function fetchOEmbed(videoId: string, signal?: AbortSignal): Promise<OEmbedInfo | null> {
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(videoId))}`;
    const res = await fetch(url, { signal });
    if (res.status === 404 || res.status === 400) throw new AppError('VIDEO_UNAVAILABLE', `oEmbed ${res.status}`, videoId);
    if (res.status === 401 || res.status === 403) return { embeddable: false };
    if (!res.ok) return null;
    const j = (await res.json()) as { title?: string; author_name?: string; width?: number; height?: number; thumbnail_url?: string };
    return { title: j.title, author: j.author_name, embeddable: true, width: j.width, height: j.height, thumbnail: j.thumbnail_url };
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (e instanceof Error && e.name === 'AbortError') throw e;
    return null;
  }
}

export type DataApiInfo = {
  title: string;
  channel: string;
  channelId: string;
  description: string;
  durationSec?: number;
  /** Comment text written by the video's own channel, best match first. */
  creatorComments: string[];
  warnings: string[];
};

export function parseIsoDuration(d: string): number | undefined {
  const m = d.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return undefined;
  const [, dd, h, mm, s] = m.map((x) => (x ? parseInt(x, 10) : 0));
  return dd * 86400 + h * 3600 + mm * 60 + s;
}

/**
 * Official YouTube Data API v3 with the user's own key.
 * videos.list costs 1 quota unit, commentThreads.list 1 unit (default quota 10,000/day).
 * Comment problems never fail the whole run; they become warnings.
 */
export async function fetchDataApi(videoId: string, key: string, signal?: AbortSignal): Promise<DataApiInfo> {
  const base = 'https://www.googleapis.com/youtube/v3';
  const vRes = await fetch(`${base}/videos?part=snippet,contentDetails&id=${videoId}&key=${encodeURIComponent(key)}`, { signal });
  if (!vRes.ok) {
    const body = await safeJson(vRes);
    const reason = body?.error?.errors?.[0]?.reason as string | undefined;
    if (vRes.status === 403 && reason === 'quotaExceeded') {
      throw new AppError('AI_RATE_LIMIT', 'YouTube Data API daily quota used up');
    }
    // A bad YouTube key should not stop the whole run.
    return { title: '', channel: '', channelId: '', description: '', creatorComments: [], warnings: [`YouTube key problem (${vRes.status}${reason ? ' ' + reason : ''}); skipped description and comments.`] };
  }
  const vJson = await vRes.json();
  const item = vJson?.items?.[0];
  if (!item) throw new AppError('VIDEO_UNAVAILABLE', 'Data API returned no video', videoId);
  const info: DataApiInfo = {
    title: item.snippet?.title ?? '',
    channel: item.snippet?.channelTitle ?? '',
    channelId: item.snippet?.channelId ?? '',
    description: item.snippet?.description ?? '',
    durationSec: item.contentDetails?.duration ? parseIsoDuration(item.contentDetails.duration) : undefined,
    creatorComments: [],
    warnings: [],
  };
  try {
    const cRes = await fetch(
      `${base}/commentThreads?part=snippet&videoId=${videoId}&order=relevance&maxResults=100&textFormat=plainText&key=${encodeURIComponent(key)}`,
      { signal },
    );
    if (!cRes.ok) {
      const body = await safeJson(cRes);
      const reason = body?.error?.errors?.[0]?.reason as string | undefined;
      info.warnings.push(reason === 'commentsDisabled' ? 'Comments are turned off on this video.' : `Could not read comments (${cRes.status}).`);
    } else {
      const cJson = await cRes.json();
      info.creatorComments = pickCreatorComments(cJson?.items ?? [], info.channelId);
    }
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    info.warnings.push('Could not read comments.');
  }
  return info;
}

type CommentItem = { snippet?: { topLevelComment?: { snippet?: { authorChannelId?: { value?: string }; textDisplay?: string; textOriginal?: string } } } };

/** Keep only comments written by the video's own channel; longest (most recipe-like) first. */
export function pickCreatorComments(items: CommentItem[], channelId: string): string[] {
  return items
    .map((i) => i.snippet?.topLevelComment?.snippet)
    .filter((s) => s && s.authorChannelId?.value === channelId)
    .map((s) => (s!.textOriginal ?? s!.textDisplay ?? '').trim())
    .filter((t) => t.length > 0)
    .sort((a, b) => b.length - a.length);
}

async function safeJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}
