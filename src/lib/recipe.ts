import { z } from 'zod';
import { AppError } from './errors';
import type { Recipe, Step, Ingredient, RecipeSource, StepKind } from '../types';
import { matchIngredient } from './steps';

/** "1:05" → 65, "1:02:03" → 3723, "75" → 75. Returns undefined for anything unusable. */
export function parseClock(s: unknown): number | undefined {
  if (typeof s === 'number' && isFinite(s) && s >= 0) return Math.round(s);
  if (typeof s !== 'string') return undefined;
  const t = s.trim().replace(/[()\[\]]/g, '');
  if (!t) return undefined;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(parseFloat(t));
  const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.\d+)?$/);
  if (!m) return undefined;
  return (m[1] ? parseInt(m[1], 10) * 3600 : 0) + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? h + ':' : ''}${mm}:${String(r).padStart(2, '0')}`;
}

const AiRecipe = z.object({
  isRecipe: z.boolean(),
  problem: z.string().optional().default(''),
  recipeLanguage: z.string().optional().default('en'),
  confidence: z.enum(['high', 'medium', 'low']).catch('medium'),
  title: z.string().optional().default(''),
  servings: z.string().optional().default(''),
  sourceUsed: z.enum(['description', 'creator_comment', 'video', 'mixed']).catch('video'),
  ingredients: z
    .array(z.object({ name: z.string(), quantity: z.string().optional().default(''), note: z.string().optional().default(''), alternative: z.string().optional().default('') }))
    .default([]),
  steps: z
    .array(
      z.object({
        title: z.string().optional().default(''),
        text: z.string(),
        kind: z.enum(['measure', 'watch', 'wait']).optional().catch(undefined),
        ingredients: z.array(z.object({ name: z.string(), quantity: z.string().optional().default('') })).optional().default([]),
        start: z.union([z.string(), z.number()]).optional(),
        end: z.union([z.string(), z.number()]).optional(),
        timers: z.array(z.object({ label: z.string(), seconds: z.number() })).optional().default([]),
      }),
    )
    .default([]),
});
export type AiRecipeRaw = z.infer<typeof AiRecipe>;

export function validateAiRecipe(raw: unknown): AiRecipeRaw {
  const r = AiRecipe.safeParse(raw);
  if (!r.success) throw new AppError('AI_BAD_REPLY', r.error.issues[0]?.message ?? 'schema mismatch');
  return r.data;
}

/** The recipe is "English enough" if the AI says so. Codes like "en", "en-US", "eng" all count. */
export function isEnglishCode(code: string): boolean {
  return /^(en|eng)([-_].*)?$/i.test(code.trim());
}

/**
 * Decide whether the AI result is usable, throwing the *specific* error if not.
 * Order matters: a non-recipe in another language is reported as a language problem only when we
 * could see it was a recipe.
 */
export function assertUsable(ai: AiRecipeRaw, videoId: string): void {
  if (!ai.isRecipe) {
    const lang = ai.recipeLanguage.toLowerCase();
    if (lang === 'none') throw new AppError('NO_ENGLISH_TRANSCRIPT', ai.problem || 'no speech or written recipe', videoId);
    throw new AppError('NOT_A_RECIPE', ai.problem, videoId);
  }
  const lang = ai.recipeLanguage.toLowerCase();
  if (lang === 'none') throw new AppError('NO_ENGLISH_TRANSCRIPT', 'no speech or written recipe', videoId);
  // Any spoken language is fine: the AI writes the recipe in English (Hindi, Tamil, Bengali… recipes are
  // half of what Indian cooks watch). Only "no speech and nothing written" is a dead end.
  if (ai.steps.length < 2 || ai.ingredients.length < 1) {
    throw new AppError('RECIPE_UNCLEAR', `steps=${ai.steps.length} ingredients=${ai.ingredients.length}`, videoId);
  }
}

let counter = 0;
const uid = (p: string) => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`;

export function buildRecipe(args: {
  videoId: string;
  url: string;
  title: string;
  channel?: string;
  servings?: string;
  source: RecipeSource;
  confidence: Recipe['confidence'];
  ingredients: { name: string; quantity?: string; note?: string; alternative?: string }[];
  steps: {
    text: string;
    title?: string;
    kind?: StepKind;
    ingredients?: { name: string; quantity?: string }[];
    startSec?: number;
    endSec?: number;
    timers?: { label: string; seconds: number }[];
  }[];
  durationSec?: number;
  embedBlocked?: boolean;
  aspect?: Recipe['aspect'];
}): Recipe {
  const ingredients: Ingredient[] = args.ingredients
    .filter((i) => i.name.trim())
    .map((i, idx) => ({
      id: `i${idx + 1}`,
      name: i.name.trim(),
      quantity: i.quantity?.trim() || undefined,
      note: i.note?.trim() || undefined,
      alt: i.alternative?.trim() || undefined,
    }));

  const steps: Step[] = cleanTimings(args.steps, args.durationSec).map((s, idx) => ({
    id: `s${idx + 1}`,
    title: s.title?.trim() || undefined,
    kind: s.kind,
    uses: s.ingredients?.length
      ? s.ingredients
          .map((u) => {
            const ing = matchIngredient(u.name, ingredients);
            return ing ? { ingredientId: ing.id, quantity: u.quantity?.trim() || undefined } : null;
          })
          .filter((u): u is NonNullable<typeof u> => !!u)
          .filter((u, i, all) => all.findIndex((o) => o.ingredientId === u.ingredientId) === i)
      : undefined,
    text: s.text.trim(),
    startSec: s.startSec,
    endSec: s.endSec,
    timers: (s.timers ?? [])
      .filter((t) => t.seconds >= 30 && t.seconds <= 24 * 3600)
      .map((t, ti) => ({ id: `s${idx + 1}t${ti + 1}`, label: t.label.trim() || 'Timer', seconds: Math.round(t.seconds) })),
  }));

  const timed = steps.filter((s) => s.startSec !== undefined).length;
  return {
    id: uid('r'),
    videoId: args.videoId,
    url: args.url,
    title: args.title || 'Untitled recipe',
    channel: args.channel,
    servings: args.servings || undefined,
    source: args.source,
    confidence: args.confidence,
    ingredients,
    steps,
    hasTiming: steps.length > 0 && timed >= Math.ceil(steps.length * 0.7),
    embedBlocked: args.embedBlocked,
    aspect: args.aspect,
    createdAt: Date.now(),
  };
}

/**
 * Make step timings safe to auto-pause on: ordered, non-overlapping, end > start, clamped to video length.
 * Steps whose timing is nonsense lose their timing rather than being guessed.
 */
export function cleanTimings<T extends { startSec?: number; endSec?: number }>(steps: T[], durationSec?: number): T[] {
  let prevEnd = -1;
  return steps.map((s) => {
    let { startSec, endSec } = s;
    if (startSec === undefined) return { ...s, startSec: undefined, endSec: undefined };
    if (durationSec && startSec >= durationSec) return { ...s, startSec: undefined, endSec: undefined };
    if (startSec < prevEnd - 2) return { ...s, startSec: undefined, endSec: undefined };
    if (endSec === undefined || endSec <= startSec) endSec = undefined;
    if (endSec !== undefined && durationSec) endSec = Math.min(endSec, durationSec);
    prevEnd = endSec ?? startSec;
    return { ...s, startSec, endSec };
  });
}

/** For steps that know their start but not their end, end = next step's start. */
export function fillEnds<T extends { startSec?: number; endSec?: number }>(steps: T[]): T[] {
  return steps.map((s, i) => {
    if (s.startSec === undefined || s.endSec !== undefined) return s;
    const next = steps.slice(i + 1).find((n) => n.startSec !== undefined);
    return next ? { ...s, endSec: next.startSec } : s;
  });
}

export function aiToRecipe(ai: AiRecipeRaw, ctx: { videoId: string; url: string; title?: string; channel?: string; durationSec?: number; embedBlocked?: boolean; aspect?: Recipe['aspect'] }): Recipe {
  const steps = fillEnds(
    ai.steps.map((s) => ({
      text: s.text,
      title: s.title,
      kind: s.kind,
      ingredients: s.ingredients,
      startSec: parseClock(s.start),
      endSec: parseClock(s.end),
      timers: s.timers,
    })),
  );
  return buildRecipe({
    videoId: ctx.videoId,
    url: ctx.url,
    title: ai.title || ctx.title || 'Untitled recipe',
    channel: ctx.channel,
    servings: ai.servings,
    source: ai.sourceUsed,
    confidence: ai.confidence,
    ingredients: ai.ingredients,
    steps,
    durationSec: ctx.durationSec,
    embedBlocked: ctx.embedBlocked,
    aspect: ctx.aspect,
  });
}
