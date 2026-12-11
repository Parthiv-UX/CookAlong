import type { Adaptation, Recipe, Step, StepPatch, Substitution } from '../types';
import { ADAPT_SCHEMA, buildAdaptPrompt } from './prompts';
import { callAi } from './ai';
import { parseModelJson } from './gemini';
import { AppError } from './errors';
import { z } from 'zod';

type Entry = {
  match: RegExp;
  /** Short name used when rewriting step text. */
  use: string;
  substitute: string;
  advice: string;
  caution?: string;
  /** Extra seconds for timers in steps that mention this ingredient. */
  timerDeltaSec?: number;
};

/** Common pantry swaps that work offline. These are conventional kitchen knowledge, not guarantees. */
export const BUILTIN: Entry[] = [
  { match: /\bbutter\b/i, use: 'olive oil', substitute: 'Neutral or olive oil, about ¾ of the butter amount', advice: 'Works for sautéing and most cooking. Add it at the same moment you would add the butter.', caution: 'In baking the texture will be softer and less rich.' },
  { match: /\bbuttermilk\b/i, use: 'soured milk', substitute: 'Milk + 1 tbsp lemon juice or vinegar per cup', advice: 'Stir the acid into the milk and let it sit 5 minutes before using.' },
  { match: /\beggs?\b/i, use: 'flax egg', substitute: 'Per egg: 1 tbsp ground flax + 3 tbsp water', advice: 'Mix and rest 5 minutes until gloopy. Fine in baked goods and batters.', caution: 'Not suitable where eggs are the main structure (omelettes, custard, meringue).' },
  { match: /\b(heavy|double|whipping) cream\b|\bcream\b/i, use: 'milk and butter', substitute: 'Per cup: ¾ cup milk + ¼ cup melted butter', advice: 'Good for sauces and soups.', caution: 'It will not whip.' },
  { match: /\bmilk\b/i, use: 'water or plant milk', substitute: 'Any plant milk, or water with a little extra butter or oil', advice: 'Use the same amount.', caution: 'Water makes it less creamy.' },
  { match: /\bsour cream\b/i, use: 'plain yogurt', substitute: 'Plain yogurt, same amount', advice: 'Add off the heat so it does not split.' },
  { match: /\byogh?urt\b/i, use: 'sour cream', substitute: 'Sour cream, same amount', advice: 'Slightly richer and less tangy.' },
  { match: /\bbaking powder\b/i, use: 'baking soda and lemon juice', substitute: 'Per 1 tsp: ¼ tsp baking soda + ½ tsp lemon juice or vinegar', advice: 'Mix into the wet ingredients and bake straight away.', caution: 'Can taste slightly sharp if over-measured.' },
  { match: /\bbaking soda\b|\bbicarbonate\b/i, use: 'baking powder', substitute: 'Baking powder, about 3× the amount', advice: 'Skip any acid the recipe adds only for the soda.', caution: 'May taste a little flatter.' },
  { match: /\bbrown sugar\b/i, use: 'white sugar and honey', substitute: 'White sugar + 1 tbsp honey or maple syrup per cup', advice: 'Mix it through before adding.' },
  { match: /\bhoney\b/i, use: 'maple syrup', substitute: 'Maple syrup or sugar dissolved in a little warm water', advice: 'Same amount.' },
  { match: /\bsoy sauce\b/i, use: 'tamari', substitute: 'Tamari or coconut aminos; or Worcestershire sauce, half the amount', advice: 'Taste before adding more salt.', caution: 'Worcestershire is sweeter and tangier.' },
  { match: /\blemon juice\b|\blime juice\b/i, use: 'vinegar', substitute: 'Half as much white vinegar or the other citrus', advice: 'Add a little at a time and taste.' },
  { match: /\bfresh (basil|parsley|oregano|thyme|rosemary|dill|mint|sage|herbs?)\b/i, use: 'dried herbs', substitute: 'Dried version, about ⅓ of the amount', advice: 'Add early so it softens in the cooking.', caution: 'Fresh herbs added at the end are brighter than dried.' },
  { match: /\bgarlic\b/i, use: 'garlic powder', substitute: '⅛ tsp garlic powder per clove', advice: 'Add with the other seasonings.' },
  { match: /\bonions?\b/i, use: 'shallots or leeks', substitute: 'Shallots, leeks, or 1 tsp onion powder per small onion', advice: 'Cook until soft, as the recipe says.' },
  { match: /\b(white|red) wine\b|\bwine\b/i, use: 'stock and vinegar', substitute: 'Stock + a splash of vinegar, same total amount', advice: 'Use it exactly where the wine goes.' },
  { match: /\b(chicken|beef|vegetable) (stock|broth)\b|\bstock\b|\bbroth\b/i, use: 'bouillon water', substitute: 'Water with a bouillon cube, or vegetable stock', advice: 'Same amount; taste before adding extra salt.' },
  { match: /\bcornstarch\b|\bcorn flour\b/i, use: 'plain flour', substitute: 'Plain flour, about double the amount', advice: 'Cook it a couple of minutes longer to lose the raw taste.', timerDeltaSec: 120 },
  { match: /\bparmesan\b|\bparmigiano\b/i, use: 'pecorino', substitute: 'Pecorino, or any hard aged cheese', advice: 'Pecorino is saltier — go easy on the salt.' },
  { match: /\bcilantro\b|\bcoriander leaves?\b/i, use: 'parsley', substitute: 'Flat-leaf parsley (add a squeeze of lime if you have it)', advice: 'Use the same amount.' },
  { match: /\bcream cheese\b/i, use: 'mascarpone', substitute: 'Mascarpone, ricotta, or thick strained yogurt', advice: 'Same amount.' },
  { match: /\bmayonnaise\b|\bmayo\b/i, use: 'plain yogurt', substitute: 'Plain thick yogurt, same amount', advice: 'Add a little mustard if you have it.' },
  { match: /\bvanilla\b/i, use: 'maple syrup', substitute: 'Maple syrup or a pinch of cinnamon, or simply leave it out', advice: 'It is a flavour note, not structure.' },
  { match: /\btomato paste\b/i, use: 'ketchup', substitute: 'Ketchup, double the amount (reduce the added sugar)', advice: 'Cook it down a little.' },
];

export function findEntry(ingredientName: string): Entry | undefined {
  return BUILTIN.find((e) => e.match.test(ingredientName));
}

export function builtinAdaptation(recipe: Recipe, missingIds: string[]): Adaptation {
  const substitutions: Substitution[] = [];
  const patchByStep = new Map<string, StepPatch>();

  for (const id of missingIds) {
    const ing = recipe.ingredients.find((i) => i.id === id);
    if (!ing) continue;
    const entry = findEntry(ing.name);
    if (!entry) {
      substitutions.push({
        ingredientId: id,
        substitute: '',
        advice: `I do not have a trusted swap for ${ing.name}. If it is a small flavour ingredient you can try leaving it out; if it is the main ingredient you will need to buy it.`,
      });
      continue;
    }
    substitutions.push({ ingredientId: id, substitute: entry.substitute, advice: entry.advice, caution: entry.caution });
    const word = new RegExp(`\\b${escapeRe(ing.name.split(/[ ,(]/).filter(Boolean).slice(-1)[0] ?? ing.name)}\\b`, 'i');
    for (const step of recipe.steps) {
      const mentions = word.test(step.text) || entry.match.test(step.text);
      if (!mentions) continue;
      const existing = patchByStep.get(step.id);
      const swapped = (existing?.newText ?? step.text).replace(entry.match, entry.use);
      patchByStep.set(step.id, {
        stepId: step.id,
        newText: swapped,
        timerDeltaSec: (existing?.timerDeltaSec ?? 0) + (step.timers.length ? entry.timerDeltaSec ?? 0 : 0),
        reason: `Using ${entry.use} instead of ${ing.name.toLowerCase()}.`,
      });
    }
  }
  const n = substitutions.filter((s) => s.substitute).length;
  return {
    overview: n
      ? `I found ${n} workaround${n > 1 ? 's' : ''}. These are common kitchen swaps, not tested for this exact dish.`
      : 'I could not find reliable swaps for what is missing.',
    substitutions,
    stepPatches: [...patchByStep.values()],
    source: 'builtin',
  };
}

const AiAdapt = z.object({
  overview: z.string().default(''),
  items: z.array(z.object({ ingredientId: z.string(), substitute: z.string().default(''), advice: z.string().default(''), caution: z.string().optional().default('') })).default([]),
  stepPatches: z.array(z.object({ stepId: z.string(), newText: z.string().optional().default(''), timerDeltaSec: z.number().optional().default(0), reason: z.string().default('') })).default([]),
});

export async function aiAdaptation(recipe: Recipe, missingIds: string[], apiKey: string, model: string, signal?: AbortSignal): Promise<Adaptation> {
  const missing = missingIds
    .map((id) => recipe.ingredients.find((i) => i.id === id))
    .filter(Boolean)
    .map((i) => ({ id: i!.id, name: i!.name }));
  const prompt = buildAdaptPrompt({
    title: recipe.title,
    ingredients: recipe.ingredients.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity })),
    steps: recipe.steps.map((s) => ({ id: s.id, text: s.text, timers: s.timers.map((t) => ({ label: t.label, seconds: t.seconds })) })),
    missing,
  });
  const text = await callAi({ apiKey, model, input: prompt, schema: ADAPT_SCHEMA, kind: 'adapt', signal });
  const parsed = AiAdapt.safeParse(parseModelJson(text));
  if (!parsed.success) throw new AppError('AI_BAD_REPLY', 'adaptation schema mismatch');
  const validIngredients = new Set(recipe.ingredients.map((i) => i.id));
  const validSteps = new Set(recipe.steps.map((s) => s.id));
  return {
    overview: parsed.data.overview,
    substitutions: parsed.data.items
      .filter((i) => validIngredients.has(i.ingredientId))
      .map((i) => ({ ingredientId: i.ingredientId, substitute: i.substitute, advice: i.advice, caution: i.caution || undefined })),
    stepPatches: parsed.data.stepPatches
      .filter((p) => validSteps.has(p.stepId))
      .map((p) => ({ stepId: p.stepId, newText: p.newText || undefined, timerDeltaSec: clampDelta(p.timerDeltaSec), reason: p.reason })),
    source: 'ai',
  };
}

/** Never let a suggested adjustment more than double or remove a timer. Suggestions, not surprises. */
export function clampDelta(d: number | undefined): number {
  if (!d || !isFinite(d)) return 0;
  return Math.max(-3600, Math.min(3600, Math.round(d)));
}

export async function adaptRecipe(recipe: Recipe, missingIds: string[], settings: { geminiKey: string; geminiModel: string; serverAi?: boolean }, signal?: AbortSignal): Promise<Adaptation> {
  if (settings.geminiKey || settings.serverAi) {
    try {
      return await aiAdaptation(recipe, missingIds, settings.geminiKey, settings.geminiModel, signal);
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw e;
      // Fall back to the offline table rather than leaving the cook stuck.
      const fallback = builtinAdaptation(recipe, missingIds);
      return { ...fallback, overview: `${fallback.overview} (The AI was unavailable, so these come from the built-in list.)` };
    }
  }
  return builtinAdaptation(recipe, missingIds);
}

/** Apply the accepted swaps to a copy of the recipe's steps. Original text is kept on each adapted step. */
export function applyAdaptation(recipe: Recipe, adaptation: Adaptation | null, acceptedIngredientIds: Set<string>): Step[] {
  if (!adaptation) return recipe.steps;
  const accepted = new Set(adaptation.substitutions.filter((s) => acceptedIngredientIds.has(s.ingredientId) && s.substitute).map((s) => s.ingredientId));
  if (accepted.size === 0) return recipe.steps;
  const patches = new Map(adaptation.stepPatches.map((p) => [p.stepId, p]));
  return recipe.steps.map((step) => {
    const p = patches.get(step.id);
    if (!p) return step;
    const delta = p.timerDeltaSec ?? 0;
    return {
      ...step,
      text: p.newText ?? step.text,
      timers: step.timers.map((t) => ({ ...t, seconds: Math.max(30, t.seconds + delta) })),
      adapted: { reason: p.reason, originalText: step.text },
    };
  });
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
