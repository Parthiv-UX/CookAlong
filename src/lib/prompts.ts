/** JSON schemas + prompts for Gemini. Timestamps are asked for as clock strings because models are better at "mm:ss". */

export const RECIPE_SCHEMA = {
  type: 'object',
  properties: {
    isRecipe: { type: 'boolean', description: 'true only if the video teaches how to cook or prepare a specific food or drink.' },
    problem: { type: 'string', description: 'If isRecipe is false or the recipe is unclear, say why in one sentence. Otherwise empty.' },
    recipeLanguage: { type: 'string', description: 'ISO 639-1 code of the language the recipe is spoken or written in, e.g. "en". Use "none" if there is no speech and no written recipe.' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    title: { type: 'string' },
    servings: { type: 'string', description: 'e.g. "4 servings", or empty if unknown.' },
    sourceUsed: { type: 'string', enum: ['description', 'creator_comment', 'video', 'mixed'] },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Ingredient name only, e.g. "unsalted butter".' },
          quantity: { type: 'string', description: 'Amount with unit, e.g. "2 tbsp". Empty if not given.' },
          note: { type: 'string', description: 'e.g. "softened", "finely chopped". Empty if none.' },
          alternative: { type: 'string', description: 'An alternative the creator themselves names for this ingredient, with amount, e.g. "¾ cup curd". Empty if the creator names none. Never invent one.' },
        },
        required: ['name', 'quantity', 'note', 'alternative'],
      },
    },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'A 2-5 word imperative title readable from across a kitchen, e.g. "Add the spices", "Brown the onions", "Simmer the curry".' },
          text: { type: 'string', description: 'One clear instruction (1-2 short sentences) in imperative voice.' },
          kind: { type: 'string', enum: ['measure', 'watch', 'wait'], description: '"measure" if the step is mainly adding measured ingredients, "wait" if it is mainly waiting for a timed period (simmer, rest, bake), otherwise "watch" (a technique the cook should see: chopping, browning, folding).' },
          ingredients: {
            type: 'array',
            description: 'The ingredients used in THIS step, with the amount used in this step. Names must match the ingredients list exactly.',
            items: {
              type: 'object',
              properties: { name: { type: 'string' }, quantity: { type: 'string', description: 'Amount used in this step. Empty if not given.' } },
              required: ['name', 'quantity'],
            },
          },
          start: { type: 'string', description: 'Where this step starts in the video, "mm:ss" or "h:mm:ss". Empty if unknown.' },
          end: { type: 'string', description: 'Where the cook finishes demonstrating this step, "mm:ss" or "h:mm:ss". Empty if unknown.' },
          timers: {
            type: 'array',
            description: 'Only real waiting periods the cook must time (simmer 20 minutes, rest 1 hour, bake 25 minutes).',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', description: 'e.g. "Simmer the sauce".' },
                seconds: { type: 'integer' },
              },
              required: ['label', 'seconds'],
            },
          },
        },
        required: ['title', 'text', 'kind', 'ingredients', 'start', 'end', 'timers'],
      },
    },
  },
  required: ['isRecipe', 'problem', 'recipeLanguage', 'confidence', 'title', 'servings', 'sourceUsed', 'ingredients', 'steps'],
} as const;

export function buildExtractionPrompt(ctx: { title?: string; description?: string; creatorComment?: string; transcript?: string }): string {
  const parts: string[] = [];
  parts.push(
    `You turn a YouTube cooking video into a precise, step-by-step recipe for someone cooking along in their kitchen.`,
    ``,
    `Rules:`,
    `- If the video is not a how-to-cook video for a specific dish or drink, set isRecipe=false and explain in "problem".`,
    `- Written sources below (description, creator comment) are the most reliable for exact quantities. Prefer them when they contain the recipe. Use what is said and shown in the video for the steps, anything missing, and the timestamps. Set sourceUsed accordingly.`,
    `- Never invent ingredients, quantities or times. If an amount is not given anywhere, leave quantity empty.`,
    `- Write steps in the order they are cooked, as short imperative instructions. Split long actions so each step is one thing the cook does before pausing. Aim for 4-15 steps.`,
    `- The cook reads the screen from about 1.5 m away with busy hands: give every step a 2-5 word title and keep "text" to one or two short sentences.`,
    `- For each step list the ingredients used in that step with the amount for that step (so a cook can ask "how much turmeric?" and get the right number).`,
    `- Only fill an ingredient's "alternative" when the creator says it (in the video, description or comment). Do not suggest your own.`,
    `- For every step give start and end as clock strings of where in the video that action is shown. Steps must be in increasing time order and must not overlap. Use "" only if you really cannot tell.`,
    `- Add a timer only when the recipe tells the cook to wait or cook for a measurable duration (e.g. "simmer 20 minutes", "rest for an hour", "bake 25 minutes"). Convert to seconds. Ignore tiny moments like "stir for a few seconds".`,
    `- recipeLanguage is the language the recipe is actually spoken or written in (Hindi, Tamil, Hinglish… are all fine). ALWAYS write every output text in clear, simple English, translating if needed, and keep Indian ingredient names cooks know (e.g. "jeera (cumin)", "hing (asafoetida)").`,
    `- confidence is "low" if you had to guess a lot, "medium" if some parts are vague, "high" if the recipe is clear.`,
  );
  if (ctx.title) parts.push(``, `VIDEO TITLE: ${ctx.title}`);
  if (ctx.description) parts.push(``, `VIDEO DESCRIPTION:`, clip(ctx.description, 6000));
  if (ctx.creatorComment) parts.push(``, `COMMENT WRITTEN BY THE CREATOR:`, clip(ctx.creatorComment, 4000));
  if (ctx.transcript) {
    parts.push(
      ``,
      `You cannot see the video; you are given its captions instead. Each line starts with the time it is spoken, as [m:ss] or [h:mm:ss]. Use those times for every step's start and end. The captions only contain speech, so some actions may be shown but never said: do not invent steps, amounts or times that the captions and written sources do not support, and lower confidence if the captions look incomplete or garbled (they are often auto-generated).`,
      ``,
      `VIDEO CAPTIONS:`,
      ctx.transcript,
    );
  } else {
    parts.push(``, `The video itself is attached. Watch and listen to it.`);
  }
  return parts.join('\n');
}

export const ADAPT_SCHEMA = {
  type: 'object',
  properties: {
    overview: { type: 'string', description: 'One or two plain sentences telling the cook how the recipe changes overall.' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ingredientId: { type: 'string' },
          substitute: { type: 'string', description: 'What to use instead, with amount. Empty string if there is no good swap.' },
          advice: { type: 'string', description: 'How to use it, in one or two sentences. If no swap, say whether to skip it or whether the dish will not work.' },
          caution: { type: 'string', description: 'A short honest warning if the swap changes texture, flavour, or food safety. Empty if none.' },
        },
        required: ['ingredientId', 'substitute', 'advice', 'caution'],
      },
    },
    stepPatches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stepId: { type: 'string' },
          newText: { type: 'string', description: 'The step rewritten for the swap. Empty if the step text does not need to change.' },
          timerDeltaSec: { type: 'integer', description: 'Seconds to add (positive) or remove (negative) from this step\'s timers because of the swap. 0 if no change.' },
          reason: { type: 'string', description: 'Why, in one short sentence.' },
        },
        required: ['stepId', 'newText', 'timerDeltaSec', 'reason'],
      },
    },
  },
  required: ['overview', 'items', 'stepPatches'],
} as const;

export function buildAdaptPrompt(payload: {
  title: string;
  ingredients: { id: string; name: string; quantity?: string }[];
  steps: { id: string; text: string; timers: { label: string; seconds: number }[] }[];
  missing: { id: string; name: string }[];
}): string {
  return [
    `A home cook is making "${payload.title}" but does not have some ingredients. Suggest practical, common-sense workarounds.`,
    ``,
    `Rules:`,
    `- Suggest swaps using ordinary pantry items. Give amounts relative to the original.`,
    `- Only patch a step (stepPatches) if the swap changes how that step is done or how long it takes. Keep unaffected steps out of stepPatches.`,
    `- Adjust timers via timerDeltaSec only when you have a real reason. Do not guess wildly.`,
    `- Be honest. If the missing ingredient is essential (the main protein, the flour in bread, etc.) and cannot be replaced, return an empty substitute and say so in advice.`,
    `- Add a caution for anything that changes baking chemistry, texture, or food safety (raw meat, canning, eggs).`,
    `- Do not invent new ingredients the cook did not mention unless they are the substitute.`,
    ``,
    `RECIPE JSON:`,
    JSON.stringify({ ingredients: payload.ingredients, steps: payload.steps }),
    ``,
    `MISSING INGREDIENTS (use these ids): ${JSON.stringify(payload.missing)}`,
  ].join('\n');
}

function clip(s: string, n: number) {
  return s.length > n ? s.slice(0, n) + '\n[...cut...]' : s;
}
