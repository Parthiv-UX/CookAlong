/** Plans, limits and what each plan unlocks. Pure logic, no network. */
export type Plan = 'free' | 'paid';

/** Free users keep this many recipes on their phone at once. */
export const FREE_RECIPE_LIMIT = 5;
/** Plus keeps this many (phone and cloud). Sold as "unlimited"; nobody cooking normally reaches it. */
export const PLUS_RECIPE_LIMIT = 100;
/** New (AI) recipes per rolling 24 h. Must match consume_ai_quota_v2 / get_my_status in SQL. */
export const DAILY_LIMIT = { free: 3, paid: 50 } as const;

export type AccountStatus = {
  plan: Plan;
  /** Smart (AI) recipes used in the last 24 hours. */
  used: number;
  /** Daily smart-recipe allowance for this plan. */
  limit: number;
  expiresAt?: string | null;
  /** UPI payments the person has sent that the owner has not confirmed yet. */
  pending?: number;
};

export const DEFAULT_STATUS: AccountStatus = { plan: 'free', used: 0, limit: DAILY_LIMIT.free };


/** Read the answer of the `get_my_status` database function defensively. */
export function parseStatus(raw: unknown): AccountStatus {
  const r = (raw ?? {}) as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : d);
  const plan: Plan = r.plan === 'paid' ? 'paid' : 'free';
  return {
    plan,
    used: num(r.used, 0),
    limit: num(r.limit, DAILY_LIMIT[plan]),
    expiresAt: typeof r.expiresAt === 'string' ? r.expiresAt : null,
    pending: num(r.pending, 0),
  };
}

export type Features = {
  cloudSync: boolean;
  /** How many recipes may be saved at once (sample recipes do not count). */
  recipeLimit: number;
  /** Let the AI watch a video that has no captions. */
  videoFallback: boolean;
  /** Suggest workarounds for missing ingredients. */
  adapt: boolean;
  /** Read the description and the creator's comments (needs a YouTube key). */
  comments: boolean;
};

/**
 * What each plan unlocks.
 * Cooking Assist launch rules (see LAUNCH.md):
 *  - Free keeps 5 recipes at a time; Plus keeps 100 (shown as "unlimited") and syncs them to the cloud.
 *    The limit counts the account's recipes, and the daily AI limit is on the server, so clearing app data
 *    resets neither.
 *  - Everyone may let the AI watch a caption-less video; the server budgets how often (1/day free, 10/day Plus),
 *    so a free user never hits a "Plus only" wall on their first video.
 *  - Plus pays for capacity (50 new recipes a day, 100 kept) and convenience (cloud sync), not for basic function.
 */
export function featuresFor(plan: Plan, hasOwnKey: boolean): Features {
  const paid = plan === 'paid';
  return {
    cloudSync: paid,
    recipeLimit: paid ? PLUS_RECIPE_LIMIT : FREE_RECIPE_LIMIT,
    videoFallback: true,
    adapt: paid || hasOwnKey,
    comments: paid || hasOwnKey,
  };
}

export const ALL_FEATURES: Features = { cloudSync: true, recipeLimit: Infinity, videoFallback: true, adapt: true, comments: true };

/** Sample recipes do not count toward the shelf. */
export function savedCount(recipes: { source: string }[]): number {
  return recipes.filter((r) => r.source !== 'sample').length;
}

export function atRecipeLimit(features: Features, recipes: { source: string }[]): boolean {
  return savedCount(recipes) >= features.recipeLimit;
}

export function smartLeft(status: AccountStatus): number {
  return Math.max(0, status.limit - status.used);
}
