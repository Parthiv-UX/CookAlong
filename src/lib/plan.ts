/** Plans, limits and what each plan unlocks. Pure logic, no network. */
export type Plan = 'free' | 'paid';

/** Free users keep this many recipes on their phone at once. */
export const FREE_RECIPE_LIMIT = 5;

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

export const DEFAULT_STATUS: AccountStatus = { plan: 'free', used: 0, limit: 3 };


/** Read the answer of the `get_my_status` database function defensively. */
export function parseStatus(raw: unknown): AccountStatus {
  const r = (raw ?? {}) as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : d);
  const plan: Plan = r.plan === 'paid' ? 'paid' : 'free';
  return {
    plan,
    used: num(r.used, 0),
    limit: num(r.limit, plan === 'paid' ? 40 : 3),
    expiresAt: typeof r.expiresAt === 'string' ? r.expiresAt : null,
    pending: num(r.pending, 0),
  };
}

export type Features = {
  cloudSync: boolean;
  unlimitedRecipes: boolean;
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
 *  - Saved recipes live on the phone and cost nothing, so nobody gets a shelf limit.
 *  - Everyone may let the AI watch a caption-less video; the server budgets how often (1/day free, 10/day Plus),
 *    so a free user never hits a "Plus only" wall on their first video.
 *  - Plus pays for capacity (more recipes a day) and convenience (cloud sync), not for basic function.
 */
export function featuresFor(plan: Plan, hasOwnKey: boolean): Features {
  const paid = plan === 'paid';
  return {
    cloudSync: paid,
    unlimitedRecipes: true,
    videoFallback: true,
    adapt: paid || hasOwnKey,
    comments: paid || hasOwnKey,
  };
}

export const ALL_FEATURES: Features = { cloudSync: true, unlimitedRecipes: true, videoFallback: true, adapt: true, comments: true };

/** Sample recipes do not count toward the shelf. */
export function savedCount(recipes: { source: string }[]): number {
  return recipes.filter((r) => r.source !== 'sample').length;
}

export function atRecipeLimit(features: Features, recipes: { source: string }[]): boolean {
  return !features.unlimitedRecipes && savedCount(recipes) >= FREE_RECIPE_LIMIT;
}

export function smartLeft(status: AccountStatus): number {
  return Math.max(0, status.limit - status.used);
}
