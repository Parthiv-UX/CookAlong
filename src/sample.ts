import type { Recipe } from './types';

/**
 * Demo recipe so the cooking flow can be tried with no keys and no internet lookups.
 * Step timing is the real chapter list of this public video (0:00, 2:13, 3:08, 5:05, 7:23).
 * Ingredient amounts and the batter-rest timer are illustrative; they are NOT taken from the creator.
 */
export const SAMPLE: Recipe = {
  id: 'sample-pancakes',
  videoId: 'qE5ycgqswGY',
  url: 'https://www.youtube.com/watch?v=qE5ycgqswGY',
  title: 'Fluffy pancakes (demo)',
  channel: 'Preppy Kitchen',
  servings: 'Makes about 8 pancakes',
  source: 'sample',
  confidence: 'high',
  hasTiming: true,
  createdAt: 0,
  ingredients: [
    { id: 'i1', name: 'all-purpose flour', quantity: '1½ cups' },
    { id: 'i2', name: 'baking powder', quantity: '1 tbsp' },
    { id: 'i3', name: 'sugar', quantity: '2 tbsp' },
    { id: 'i4', name: 'salt', quantity: '¼ tsp' },
    { id: 'i5', name: 'milk', quantity: '1¼ cups' },
    { id: 'i6', name: 'egg', quantity: '1 large' },
    { id: 'i7', name: 'butter', quantity: '3 tbsp', note: 'melted, plus more for the pan' },
  ],
  steps: [
    { id: 's1', startSec: 0, endSec: 133, timers: [], text: 'Whisk the flour, baking powder, sugar and salt together in a large bowl.' },
    { id: 's2', startSec: 133, endSec: 188, timers: [], text: 'In a second bowl, whisk the milk, egg and melted butter until smooth.' },
    {
      id: 's3',
      startSec: 188,
      endSec: 305,
      timers: [{ id: 's3t1', label: 'Rest the batter', seconds: 300 }],
      text: 'Pour the wet mixture into the dry and stir until just combined. A few lumps are fine. Let the batter rest.',
    },
    { id: 's4', startSec: 305, endSec: 443, timers: [], text: 'Melt a little butter in a hot pan. Pour in the batter and cook until bubbles appear, then flip and cook until golden.' },
    { id: 's5', startSec: 443, endSec: 467, timers: [], text: 'Stack the pancakes and serve them warm with your favourite toppings.' },
  ],
};
