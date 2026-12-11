import { franc } from 'franc-min';
import type { Recipe, Settings } from '../types';
import { AppError } from './errors';
import { callAi } from './ai';
import { parseModelJson } from './gemini';
import { ALL_FEATURES, featuresFor, type Plan } from './plan';
import { parseChapters, parseWrittenRecipe, type ParsedRecipe } from './heuristic';
import { RECIPE_SCHEMA, buildExtractionPrompt } from './prompts';
import { fetchTranscript, formatTranscript, isUsableTranscript, type TranscriptFn } from './transcript';
import { aiToRecipe, assertUsable, buildRecipe, validateAiRecipe } from './recipe';
import { fetchDataApi, fetchOEmbed, parseVideoId, watchUrl, type DataApiInfo, type OEmbedInfo } from './youtube';


export type Stage = 'video' | 'description' | 'comment' | 'captions' | 'ai' | 'write';
export type StageStatus = 'active' | 'done' | 'skipped';
export type ProgressFn = (stage: Stage, status: StageStatus, note?: string) => void;

export type Deps = {
  oembed: (id: string, signal?: AbortSignal) => Promise<OEmbedInfo | null>;
  dataApi: (id: string, key: string, signal?: AbortSignal) => Promise<DataApiInfo>;
  gemini: typeof callAi;
  transcript: TranscriptFn;
};
const defaultDeps: Deps = { oembed: fetchOEmbed, dataApi: fetchDataApi, gemini: callAi, transcript: fetchTranscript };

export type PipelineResult = { recipe: Recipe; warnings: string[] };

/** Fall back to a written recipe when the AI is merely unavailable (never when it said "no"). */
const SOFT_AI_FAILURES = new Set(['DAILY_LIMIT', 'VIDEO_LIMIT', 'AI_RATE_LIMIT', 'AI_UNAVAILABLE', 'AI_VIDEO_UNREADABLE', 'NETWORK', 'AI_BAD_REPLY']);

export async function processVideo(
  input: string,
  settings: Pick<Settings, 'geminiKey' | 'geminiModel' | 'youtubeKey'> & { useTranscript?: boolean },
  onProgress: ProgressFn = () => {},
  opts: { signal?: AbortSignal; deps?: Partial<Deps>; access?: { signedIn: boolean; plan: Plan } } = {},
): Promise<PipelineResult> {
  const deps = { ...defaultDeps, ...opts.deps };
  const signal = opts.signal;
  const warnings: string[] = [];

  const videoId = parseVideoId(input);
  if (!videoId) throw new AppError('INVALID_LINK');
  const url = watchUrl(videoId);

  // What this person may use. With no account info (tests, older callers) everything is open.
  const hasOwnKey = !!settings.geminiKey;
  const aiAvailable = hasOwnKey || !!opts.access?.signedIn;
  const features = opts.access ? featuresFor(opts.access.plan, hasOwnKey) : ALL_FEATURES;

  // 1. Is the video there at all?
  onProgress('video', 'active');
  const oembed = await deps.oembed(videoId, signal);
  const embedBlocked = oembed ? !oembed.embeddable : false;
  onProgress('video', 'done');

  // 2. Written sources (optional, needs the user's free YouTube key)
  let data: DataApiInfo | null = null;
  if (settings.youtubeKey && features.comments) {
    onProgress('description', 'active');
    try {
      data = await deps.dataApi(videoId, settings.youtubeKey, signal);
      warnings.push(...data.warnings);
      onProgress('description', data.description ? 'done' : 'skipped');
      onProgress('comment', 'active');
      onProgress('comment', data.creatorComments.length ? 'done' : 'skipped');
    } catch (e) {
      if (e instanceof AppError && e.code === 'VIDEO_UNAVAILABLE') throw e;
      if (e instanceof Error && e.name === 'AbortError') throw e;
      warnings.push('Could not read the description (YouTube limit or network).');
      onProgress('description', 'skipped');
      onProgress('comment', 'skipped');
    }
  } else {
    onProgress('description', 'skipped');
    onProgress('comment', 'skipped');
  }

  // Shorts and other vertical videos get the 9:16 "Reel" layouts.
  const aspect: 'landscape' | 'portrait' = /\/shorts\//i.test(input) || (oembed?.width && oembed?.height && oembed.height > oembed.width) ? 'portrait' : 'landscape';
  const title = data?.title || oembed?.title || '';
  const channel = data?.channel || oembed?.author || undefined;
  const description = data?.description ?? '';
  const comments = data?.creatorComments ?? [];

  // 3. A recipe written down by the creator? (works without AI)
  const written = findWrittenRecipe(description, comments, data?.durationSec);

  // 4. Read the captions first (a few thousand text tokens). Only when they cannot be read,
  //    the AI watches the whole video (an order of magnitude more tokens).
  let transcript: string | undefined;
  // Captions are ~30x cheaper than watching, so on the shared key they are ALWAYS tried first. Only someone
  // with their own key may switch this off (Settings → "Read captions first").
  if (aiAvailable && (settings.useTranscript !== false || !settings.geminiKey)) {
    onProgress('captions', 'active');
    const lines = await deps.transcript(videoId, signal);
    if (isUsableTranscript(lines)) {
      transcript = formatTranscript(lines);
      onProgress('captions', 'done');
    } else {
      onProgress('captions', 'skipped');
    }
  } else {
    onProgress('captions', 'skipped');
  }

  // No captions and no right to watch the video: use the written recipe if there is one, else say it is a Plus feature.
  let runAi = aiAvailable;
  if (aiAvailable && !transcript && !features.videoFallback) {
    if (!written) throw new AppError('PAID_VIDEO', undefined, videoId);
    runAi = false;
    warnings.push('This video has no captions, so I used the written recipe instead.');
  }

  // 5. Let the AI turn it into a recipe.
  let recipe: Recipe | null = null;
  if (runAi) {
    onProgress('ai', 'active');
    try {
      const prompt = buildExtractionPrompt({ title, description, creatorComment: comments[0], transcript });
      const text = await deps.gemini({
        apiKey: settings.geminiKey,
        model: settings.geminiModel,
        input: transcript ? [{ type: 'text', text: prompt }] : [{ type: 'text', text: prompt }, { type: 'video', uri: url }],
        schema: RECIPE_SCHEMA,
        kind: 'extract',
        signal,
      });
      const ai = validateAiRecipe(parseModelJson(text));
      assertUsable(ai, videoId);
      recipe = aiToRecipe(ai, { videoId, url, title, channel, durationSec: data?.durationSec, embedBlocked, aspect });
      onProgress('ai', 'done');
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw e;
      if (e instanceof AppError && SOFT_AI_FAILURES.has(e.code) && written) {
        warnings.push('The AI could not read the video, so I used the written recipe instead.');
        onProgress('ai', 'skipped');
      } else {
        if (e instanceof AppError) e.videoId = e.videoId ?? videoId;
        throw e;
      }
    }
  } else {
    onProgress('ai', 'skipped');
  }

  // 6. Use the written recipe if the AI did not (or could not) run.
  if (!recipe) {
    if (written) {
      recipe = buildRecipe({
        videoId,
        url,
        title: title || 'Untitled recipe',
        channel,
        source: written.source,
        confidence: 'medium',
        ingredients: written.parsed.ingredients,
        steps: written.parsed.steps,
        durationSec: data?.durationSec,
        embedBlocked,
        aspect,
      });
      if (!recipe.hasTiming) warnings.push('This recipe has no video timestamps, so you will start each step yourself.');
    } else if (looksNonEnglish(description)) {
      throw new AppError('NOT_ENGLISH', 'description is not English', videoId);
    } else {
      throw new AppError('AI_KEY_MISSING', undefined, videoId);
    }
  }

  onProgress('write', 'active');
  onProgress('write', 'done');
  return { recipe, warnings };
}

export function findWrittenRecipe(
  description: string,
  comments: string[],
  durationSec?: number,
): { parsed: ParsedRecipe; source: 'description' | 'creator_comment' } | null {
  if (description) {
    const parsed = parseWrittenRecipe(description, { chapters: parseChapters(description), durationSec });
    if (parsed) return { parsed, source: 'description' };
  }
  for (const c of comments.slice(0, 5)) {
    const parsed = parseWrittenRecipe(c);
    if (parsed) return { parsed, source: 'creator_comment' };
  }
  return null;
}

/** Strip links, hashtags and timestamps, then check whether the remaining prose is clearly not English. */
export function looksNonEnglish(text: string): boolean {
  const prose = text.replace(/https?:\/\/\S+/g, ' ').replace(/#\w+/g, ' ').replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (prose.length < 120) return false;
  const lang = franc(prose, { minLength: 60 });
  return lang !== 'und' && lang !== 'eng' && lang !== 'sco';
}
