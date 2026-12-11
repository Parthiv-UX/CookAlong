/**
 * Answers come from the recipe, never from a chatbot. Every answer names its source, as the design
 * system asks: "From recipe" vs "Cooking suggestion — not from the original recipe".
 */
import type { Ingredient, Recipe } from '../../types';
import { findEntry } from '../substitutions';
import { capitalise, matchIngredient, stepUses } from '../steps';

export type AmountAnswer = {
  kind: 'amount';
  ingredient: Ingredient;
  /** Undefined = the recipe never states an amount ("Not stated"). */
  quantity?: string;
  /** 0-based step the amount belongs to. */
  stepIndex?: number;
  spoken: string;
};
export type SwapAnswer = { kind: 'swap'; ingredient: Ingredient; source: 'recipe' | 'suggestion' | 'none'; text: string; spoken: string };
export type NoMatch = { kind: 'noMatch'; query: string; spoken: string };

/** Look in this step first, then the step that uses it, then the recipe total. */
export function answerHowMuch(query: string, recipe: Recipe, stepIndex: number): AmountAnswer | NoMatch {
  const ing = matchIngredient(query, recipe.ingredients);
  if (!ing) return { kind: 'noMatch', query, spoken: `I couldn't find ${query} in this recipe.` };
  const order = [stepIndex, ...recipe.steps.map((_, i) => i).filter((i) => i !== stepIndex)];
  for (const i of order) {
    const use = stepUses(recipe.steps[i], recipe).find((u) => u.id === ing.id);
    if (use?.quantity) return { kind: 'amount', ingredient: ing, quantity: use.quantity, stepIndex: i, spoken: speakAmount(use.quantity, ing.name) };
  }
  if (ing.quantity) return { kind: 'amount', ingredient: ing, quantity: ing.quantity, spoken: speakAmount(ing.quantity, ing.name) };
  return { kind: 'amount', ingredient: ing, spoken: `The recipe doesn't give an amount for ${ing.name.toLowerCase()}.` };
}

export function canSwap(ing: Ingredient): boolean {
  return !!ing.alt || !!findEntry(ing.name);
}

export function answerSwap(ingOrQuery: Ingredient | string, recipe: Recipe): SwapAnswer | NoMatch {
  const ing = typeof ingOrQuery === 'string' ? matchIngredient(ingOrQuery, recipe.ingredients) : ingOrQuery;
  if (!ing) return { kind: 'noMatch', query: String(ingOrQuery), spoken: `I couldn't find ${ingOrQuery} in this recipe.` };
  const name = ing.name.toLowerCase();
  if (ing.alt) {
    const t = `Use ${ing.alt} instead of the ${name}.`;
    return { kind: 'swap', ingredient: ing, source: 'recipe', text: t, spoken: t };
  }
  const e = findEntry(ing.name);
  if (e) {
    const t = `${capitalise(e.substitute)}. ${e.advice}${e.caution ? ' ' + e.caution : ''}`;
    return { kind: 'swap', ingredient: ing, source: 'suggestion', text: t, spoken: `A suggestion, not from the recipe: ${t}` };
  }
  const t = `There's no swap I trust for ${name}. If it's a small flavour, you can leave it out.`;
  return { kind: 'swap', ingredient: ing, source: 'none', text: t, spoken: t };
}

const FRACTION: Record<string, string> = { '½': 'half', '¼': 'a quarter', '¾': 'three quarters', '⅓': 'a third', '⅔': 'two thirds', '⅛': 'an eighth' };
const UNIT: [RegExp, string, string][] = [
  [/^tsps?\.?$|^teaspoons?$/i, 'teaspoon', 'teaspoons'],
  [/^tbsps?\.?$|^tablespoons?$/i, 'tablespoon', 'tablespoons'],
  [/^g$|^gms?$|^grams?$/i, 'gram', 'grams'],
  [/^kg$|^kgs$/i, 'kilo', 'kilos'],
  [/^ml$/i, 'millilitre', 'millilitres'],
  [/^l$/i, 'litre', 'litres'],
  [/^cups?$/i, 'cup', 'cups'],
  [/^oz$/i, 'ounce', 'ounces'],
  [/^lbs?$/i, 'pound', 'pounds'],
];

/** "½ tsp" + "Turmeric" → "Half a teaspoon of turmeric." so the TTS voice reads it naturally. */
export function speakAmount(qty: string, name: string): string {
  const m = qty.trim().match(/^(\d+)?\s*([½¼¾⅓⅔⅛])?\s*([a-zA-Z.]+)?(.*)$/);
  const n = name.toLowerCase();
  if (!m || (!m[1] && !m[2])) return `${capitalise(qty.trim())} of ${n}.`;
  const whole = m[1] ? parseInt(m[1], 10) : 0;
  const frac = m[2] ? FRACTION[m[2]] : '';
  const u = m[3] ? UNIT.find(([re]) => re.test(m[3]!)) : undefined;
  const rest = (u ? '' : m[3] ? ' ' + m[3] : '') + (m[4] ?? '');
  if (!u) return `${capitalise(`${whole || ''}${whole && frac ? ' and ' : ''}${frac}`.trim())}${rest} ${n}.`.replace(/\s+/g, ' ');
  let amount: string;
  if (!whole && frac) amount = frac === 'half' ? `half a ${u[1]}` : `${frac} of a ${u[1]}`;
  else if (whole && frac) amount = `${whole} and ${frac === 'half' ? 'a half' : frac} ${u[2]}`;
  else amount = `${whole} ${whole === 1 ? u[1] : u[2]}`;
  return `${capitalise(amount)}${rest} of ${n}.`.replace(/\s+/g, ' ');
}
