import type { Recipe } from './types';

/**
 * Demo recipe so the cooking flow can be tried with no keys and no internet lookups.
 * Step timing is the real chapter list of this public video (0:00, 2:13, 3:08, 5:05, 7:23).
 * Ingredient amounts and the batter-rest timer are illustrative; they are NOT taken from the creator.
 * Step titles / kinds / per-step amounts show the Cooking Assist layouts (Measure & add, Watch & do, Wait).
 */
export const SAMPLE: Recipe = {
  id: 'sample-pancakes',
  videoId: 'qE5ycgqswGY',
  url: 'https://www.youtube.com/watch?v=qE5ycgqswGY',
  title: 'Fluffy pancakes',
  channel: 'Preppy Kitchen',
  servings: 'Makes about 8 pancakes',
  source: 'sample',
  confidence: 'high',
  hasTiming: true,
  createdAt: 0,
  ingredients: [
    { id: 'i1', name: 'all-purpose flour', quantity: '1½ cups' },
    { id: 'i2', name: 'baking powder', quantity: '1 tbsp' },
    { id: 'i3', name: 'sugar', quantity: '2 tbsp', alt: '2 tbsp honey, added with the milk' },
    { id: 'i4', name: 'salt', quantity: '¼ tsp' },
    { id: 'i5', name: 'milk', quantity: '1¼ cups' },
    { id: 'i6', name: 'egg', quantity: '1 large' },
    { id: 'i7', name: 'butter', quantity: '3 tbsp', note: 'melted, plus more for the pan' },
  ],
  steps: [
    {
      id: 's1', startSec: 0, endSec: 133, timers: [], kind: 'measure', title: 'Mix the dry ingredients',
      text: 'Whisk the flour, baking powder, sugar and salt together in a large bowl.',
      uses: [{ ingredientId: 'i1' }, { ingredientId: 'i2' }, { ingredientId: 'i3' }, { ingredientId: 'i4' }],
    },
    {
      id: 's2', startSec: 133, endSec: 188, timers: [], kind: 'measure', title: 'Whisk the wet ingredients',
      text: 'In a second bowl, whisk the milk, egg and melted butter until smooth.',
      uses: [{ ingredientId: 'i5' }, { ingredientId: 'i6' }, { ingredientId: 'i7', quantity: '3 tbsp' }],
    },
    {
      id: 's3', startSec: 188, endSec: 305, kind: 'wait', title: 'Rest the batter',
      timers: [{ id: 's3t1', label: 'Rest the batter', seconds: 300 }],
      text: 'Stir the wet mixture into the dry until just combined. A few lumps are fine. Let it rest.',
    },
    {
      id: 's4', startSec: 305, endSec: 443, timers: [], kind: 'watch', title: 'Cook the pancakes',
      text: 'Pour batter into a hot buttered pan. Flip when bubbles appear; cook until golden.',
      uses: [{ ingredientId: 'i7', quantity: 'a little' }],
    },
    { id: 's5', startSec: 443, endSec: 467, timers: [], kind: 'watch', title: 'Stack and serve', text: 'Stack the pancakes and serve them warm with your favourite toppings.' },
  ],
};
