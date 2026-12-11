export type TimerSpec = {
  id: string;
  label: string;
  seconds: number;
};

/** What a step asks of the cook. Sets the Cooking Mode layout (Figma: Ingredient-, Technique-, Time-heavy). */
export type StepKind = 'measure' | 'watch' | 'wait';

/** An ingredient used in one step, with the amount used *in this step* (may be part of the total). */
export type StepUse = { ingredientId: string; quantity?: string };

export type Step = {
  id: string;
  /** Short imperative title shown large, e.g. "Add the spices". Falls back to the first words of `text`. */
  title?: string;
  /** The full instruction. */
  text: string;
  kind?: StepKind;
  uses?: StepUse[];
  /** Where this step starts/ends in the video (seconds). Undefined = no timing known. */
  startSec?: number;
  endSec?: number;
  timers: TimerSpec[];
  /** Set when the app changed this step because of a missing ingredient. */
  adapted?: { reason: string; originalText: string };
};

export type Ingredient = {
  id: string;
  name: string;
  quantity?: string;
  note?: string;
  /** An alternative the creator themselves mentions ("or use curd"). Shown as "From recipe". */
  alt?: string;
};

export type RecipeSource = 'description' | 'creator_comment' | 'video' | 'mixed' | 'sample';

export type Recipe = {
  id: string;
  videoId: string;
  url: string;
  title: string;
  channel?: string;
  servings?: string;
  source: RecipeSource;
  confidence: 'high' | 'medium' | 'low';
  ingredients: Ingredient[];
  steps: Step[];
  /** True when most steps know where they sit in the video. */
  hasTiming: boolean;
  /** The creator turned off embedding; the video must be opened in YouTube. */
  embedBlocked?: boolean;
  /** 'portrait' for Shorts / 9:16 videos. Sets the Reel layouts. */
  aspect?: 'landscape' | 'portrait';
  createdAt: number;
};

export type Substitution = {
  ingredientId: string;
  /** What to use instead. Empty string = no good swap (skip or buy it). */
  substitute: string;
  advice: string;
  caution?: string;
};

export type StepPatch = {
  stepId: string;
  newText?: string;
  /** Extra (or fewer, negative) seconds added to the step's timers. */
  timerDeltaSec?: number;
  reason: string;
};

export type Adaptation = {
  overview: string;
  substitutions: Substitution[];
  stepPatches: StepPatch[];
  source: 'ai' | 'builtin';
};

export type Settings = {
  geminiKey: string;
  geminiModel: string;
  youtubeKey: string;
  keepAwake: boolean;
  /** Read captions first and give Gemini text instead of the video (unofficial YouTube endpoint). */
  useTranscript: boolean;
  /** One-time prompts in Cooking Mode (P5 hands-free, R1 orientation). */
  askedHandsFree: boolean;
  seenOrientationHint: boolean;
  /** Remember the cook's hands-free choice between sessions. */
  handsFree: boolean;
};

/** Largest free daily quota (≈500 requests/day per Google project) and good at structured extraction. */
export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export const DEFAULT_SETTINGS: Settings = {
  geminiKey: '',
  geminiModel: DEFAULT_MODEL,
  youtubeKey: '',
  keepAwake: true,
  useTranscript: true,
  askedHandsFree: false,
  seenOrientationHint: false,
  handsFree: false,
};
