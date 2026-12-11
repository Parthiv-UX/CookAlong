/**
 * Pure helpers that turn a stored Step into what Cooking Mode shows: a short title, the step type
 * (which picks the layout) and the quantities used in this step.
 *
 * New recipes get title / kind / uses straight from the AI. Older saved recipes, the no-AI
 * written-recipe parser and the demo do not, so every helper has a conservative fallback.
 */
import type { Ingredient, Recipe, Step, StepKind } from '../types';

const STOP = new Set(['the', 'a', 'an', 'of', 'fresh', 'chopped', 'diced', 'sliced', 'minced', 'ground', 'powder', 'large', 'small', 'medium', 'finely', 'some', 'and', 'or', 'to', 'taste']);

export function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function words(s: string): string[] {
  return normName(s)
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => w.replace(/(oes|es|s)$/, (m) => (m === 'oes' ? 'o' : '')));
}

/** Find the recipe ingredient a name refers to ("turmeric" → "ground turmeric"). Exact first, then by shared words. */
export function matchIngredient(name: string, ingredients: Ingredient[]): Ingredient | undefined {
  const n = normName(name);
  if (!n) return undefined;
  const exact = ingredients.find((i) => normName(i.name) === n);
  if (exact) return exact;
  const want = words(name);
  if (!want.length) return undefined;
  let best: { ing: Ingredient; score: number } | undefined;
  for (const ing of ingredients) {
    const have = words(ing.name);
    if (!have.length) continue;
    const shared = want.filter((w) => have.includes(w)).length;
    if (!shared) continue;
    // Prefer matches that cover most of the ingredient's own name ("chilli powder" vs "chilli flakes").
    const score = shared / Math.max(have.length, want.length) + shared * 0.01;
    if (!best || score > best.score) best = { ing, score };
  }
  return best && best.score >= 0.5 ? best.ing : undefined;
}

/** Does the step text mention this ingredient? (Used only as a fallback.) */
function mentions(textLower: string, ing: Ingredient): boolean {
  const w = words(ing.name);
  if (!w.length) return false;
  // The most specific word (the last one: "chilli powder" → "chilli") must appear.
  const key = w.find((x) => x.length > 3) ?? w[0];
  return new RegExp(`\\b${key.replace(/[^a-z-]/g, '')}`, 'i').test(textLower);
}

export type UseRow = { id: string; name: string; quantity?: string; canSwap: boolean; ingredient: Ingredient };

/** The ingredients this step uses, quantity first, as shown in the ingredient rows. */
export function stepUses(step: Step, recipe: Pick<Recipe, 'ingredients'>, canSwap: (ing: Ingredient) => boolean = () => false): UseRow[] {
  const byId = new Map(recipe.ingredients.map((i) => [i.id, i]));
  const list = step.uses?.length
    ? step.uses.map((u) => ({ ing: byId.get(u.ingredientId), qty: u.quantity })).filter((x): x is { ing: Ingredient; qty: string | undefined } => !!x.ing)
    : recipe.ingredients.filter((i) => mentions(step.text.toLowerCase(), i)).map((ing) => ({ ing, qty: undefined }));
  return list.map(({ ing, qty }) => ({
    id: ing.id,
    name: capitalise(ing.note ? `${ing.name}, ${ing.note}` : ing.name),
    quantity: qty || ing.quantity,
    canSwap: canSwap(ing),
    ingredient: ing,
  }));
}

/** Short title. "Add the spices and stir for 30 seconds." → "Add the spices". */
export function stepTitle(step: Pick<Step, 'title' | 'text'>): string {
  if (step.title?.trim()) return step.title.trim();
  const first = step.text.split(/(?<=[.!?])\s|;\s|,\s(?:then|and)\s|\sand then\s|\s(?:until|for about|for|while)\s/i)[0] ?? step.text;
  const w = first.replace(/[.!?,;:]+$/, '').trim().split(/\s+/);
  const t = w.slice(0, 6).join(' ');
  return w.length > 6 ? t.replace(/\s+(the|a|an|of|in|with|to|and)$/i, '') : t;
}

/** The instruction line under the title (hidden when it would just repeat the title). */
export function stepInstruction(step: Pick<Step, 'title' | 'text'>): string | undefined {
  const t = step.text.trim();
  const title = stepTitle(step);
  return normName(t) === normName(title) ? undefined : t;
}

export function stepKind(step: Step, recipe: Pick<Recipe, 'ingredients'>): StepKind {
  if (step.kind) return step.kind;
  if (step.timers.length && step.timers.some((t) => t.seconds >= 120)) return 'wait';
  const uses = stepUses(step, recipe);
  if (uses.length >= 2 || (uses.length === 1 && /\b(add|measure|pour|mix|whisk|combine|season|sprinkle|stir in)\b/i.test(step.text))) return 'measure';
  return 'watch';
}

/** Rough minutes left at the stove: waiting time from timers, plus about twice the video time for hands-on steps. */
export function minutesLeft(recipe: Pick<Recipe, 'steps'>, fromIndex: number): number | undefined {
  let sec = 0;
  let known = false;
  for (const s of recipe.steps.slice(fromIndex)) {
    const wait = s.timers.reduce((a, t) => a + t.seconds, 0);
    const seg = s.startSec !== undefined && s.endSec !== undefined ? s.endSec - s.startSec : undefined;
    if (wait) known = true;
    if (seg !== undefined) known = true;
    sec += wait + (seg !== undefined ? seg * 2 : 90);
  }
  if (!known) return undefined;
  return Math.max(1, Math.round(sec / 60 / 5) * 5 || Math.ceil(sec / 60));
}

/** "Step 6: Add the tomatoes" style label for the "Up next" card. */
export function upNext(recipe: Pick<Recipe, 'steps'>, index: number): { index: number; title: string; text: string } | undefined {
  const s = recipe.steps[index + 1];
  return s ? { index: index + 1, title: stepTitle(s), text: s.text } : undefined;
}

export function capitalise(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** mm:ss with two-digit minutes, as the designs write video times ("01:42 – 02:05"). */
export function clock2(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h ? h + ':' : ''}${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
