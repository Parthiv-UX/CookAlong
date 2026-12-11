import type { Recipe } from '../src/types';

/** The "Chicken Curry" from the Figma screens (P1, P3, P8, P17). Test data only — no real video behind it. */
export const CURRY: Recipe = {
  id: 'curry', videoId: 'AAAAAAAAAAA', url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', title: 'Chicken Curry', channel: 'Priya’s Kitchen',
  source: 'video', confidence: 'high', hasTiming: true, createdAt: 0,
  ingredients: [
    { id: 'i1', name: 'Onions', quantity: '2', note: 'sliced' },
    { id: 'i2', name: 'Chicken', quantity: '500 g', note: 'diced' },
    { id: 'i3', name: 'Ginger-garlic paste', quantity: '1 tbsp' },
    { id: 'i4', name: 'Turmeric', quantity: '1 tsp' },
    { id: 'i5', name: 'Chilli powder', quantity: '1 tsp' },
    { id: 'i6', name: 'Coriander powder', quantity: '1 tsp' },
    { id: 'i7', name: 'Tomatoes', quantity: '4 medium', note: 'diced', alt: '¾ cup curd' },
    { id: 'i8', name: 'Garam masala', quantity: '1 tsp' },
    { id: 'i9', name: 'Coriander', quantity: '2 tbsp', note: 'chopped' },
  ],
  steps: [
    { id: 's1', title: 'Prep ingredients', kind: 'measure', text: 'Slice the onions and dice the chicken before you start.', startSec: 60, endSec: 107, timers: [], uses: [{ ingredientId: 'i1' }, { ingredientId: 'i2' }, { ingredientId: 'i3' }] },
    { id: 's2', title: 'Heat the oil', kind: 'watch', text: 'Heat the oil in a heavy pan.', startSec: 107, endSec: 125, timers: [] },
    { id: 's3', title: 'Brown the onions', kind: 'watch', text: 'Cook until the onions are soft and golden.', startSec: 62, endSec: 100, timers: [] },
    { id: 's4', title: 'Add the spices', kind: 'measure', text: 'Add the spices and stir for about 30 seconds.', startSec: 102, endSec: 125, timers: [], uses: [{ ingredientId: 'i4', quantity: '½ tsp' }, { ingredientId: 'i5' }, { ingredientId: 'i6' }] },
    { id: 's5', title: 'Add the chicken', kind: 'measure', text: 'Add the chicken and cook until it’s no longer pink.', startSec: 126, endSec: 144, timers: [], uses: [{ ingredientId: 'i2' }] },
    { id: 's6', title: 'Add the tomatoes', kind: 'measure', text: 'Add the tomatoes and cook until soft.', startSec: 300, endSec: 360, timers: [], uses: [{ ingredientId: 'i7' }] },
    { id: 's7', title: 'Simmer the curry', kind: 'wait', text: 'Cover and simmer on low for 15 minutes.', startSec: 370, endSec: 400, timers: [{ id: 's7t1', label: 'Simmer', seconds: 900 }] },
    { id: 's8', title: 'Finish & serve', kind: 'measure', text: 'Stir in the garam masala and scatter over the coriander.', startSec: 660, endSec: 700, timers: [], uses: [{ ingredientId: 'i8' }, { ingredientId: 'i9' }] },
  ],
};
