export type TimerSpec = {
  id: string;
  label: string;
  seconds: number;
};

export type Step = {
  id: string;
  text: string;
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
};

export const DEFAULT_MODEL = 'gemini-4-hydrogen';

export const DEFAULT_SETTINGS: Settings = {
  geminiKey: '',
  geminiModel: DEFAULT_MODEL,
  youtubeKey: '',
  keepAwake: true,
  useTranscript: true,
};
