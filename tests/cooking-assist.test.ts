/** Tests for the Cooking Assist layer: step model, voice commands, answers, voice state machine. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterWake, interpret, parseCommand, FOLLOW_UP_MS } from '../src/lib/voice/commands';
import { answerHowMuch, answerSwap, canSwap, speakAmount } from '../src/lib/voice/answers';
import { initialVoice, micShouldRun, voiceReducer, type Voice } from '../src/lib/voice/machine';
import { clock2, matchIngredient, minutesLeft, stepInstruction, stepKind, stepTitle, stepUses } from '../src/lib/steps';
import { aiToRecipe, validateAiRecipe } from '../src/lib/recipe';
import { CURRY } from './fixtures';
import type { Recipe } from '../src/types';

// ---------------------------------------------------------------- wake phrase + commands
test('wake phrase: "Hey Cook" and common mishearings, but not "hey look"', () => {
  assert.equal(afterWake('Hey Cook next'), 'next');
  assert.equal(afterWake('hey cook, how much turmeric?'), 'how much turmeric?');
  assert.equal(afterWake('Hey kook'), '');
  assert.equal(afterWake('okay cook repeat'), 'repeat');
  assert.equal(afterWake('hi cooke go back'), 'go back');
  assert.equal(afterWake('hey look at this'), null);
  assert.equal(afterWake('next'), null);
});

test('commands from the design: Next, Go back, Again, Pause, Play, Show steps, Start the timer, How much…?', () => {
  assert.deepEqual(parseCommand('Next'), { type: 'next' });
  assert.deepEqual(parseCommand('next step please'), { type: 'next' });
  assert.deepEqual(parseCommand('done'), { type: 'next' });
  assert.deepEqual(parseCommand('go back'), { type: 'previous' });
  assert.deepEqual(parseCommand('Again'), { type: 'repeat' });
  assert.deepEqual(parseCommand('repeat that'), { type: 'repeat' });
  assert.deepEqual(parseCommand('Pause'), { type: 'pause' });
  assert.deepEqual(parseCommand('play'), { type: 'play' });
  assert.deepEqual(parseCommand('Show steps'), { type: 'showSteps' });
  assert.deepEqual(parseCommand('close'), { type: 'closeSteps' });
  assert.deepEqual(parseCommand('Start the timer'), { type: 'startTimer' });
  assert.deepEqual(parseCommand('stop the timer'), { type: 'pauseTimer' });
  assert.deepEqual(parseCommand('add a minute'), { type: 'addTime', minutes: 1 });
  assert.deepEqual(parseCommand('two more minutes'), { type: 'addTime', minutes: 2 });
  assert.deepEqual(parseCommand('go to step five'), { type: 'goToStep', step: 5 });
  assert.deepEqual(parseCommand('step 7'), { type: 'goToStep', step: 7 });
  assert.deepEqual(parseCommand("What's next?"), { type: 'whatsNext' });
  assert.deepEqual(parseCommand('How much turmeric?'), { type: 'howMuch', query: 'turmeric' });
  assert.deepEqual(parseCommand('how much of the chilli powder do I add'), { type: 'howMuch', query: 'chilli powder' });
  assert.deepEqual(parseCommand('how many onions'), { type: 'howMuch', query: 'onions' });
  assert.deepEqual(parseCommand("I don't have coriander powder"), { type: 'substitute', query: 'coriander powder' });
  assert.deepEqual(parseCommand('what can I use instead of tomatoes'), { type: 'substitute', query: 'tomatoes' });
  assert.deepEqual(parseCommand('stop listening'), { type: 'handsFreeOff' });
  assert.equal(parseCommand('the weather is nice').type, 'unknown');
});

test('questions win over command words inside them ("how much ... next")', () => {
  assert.equal(parseCommand('how much salt goes in next').type, 'howMuch');
});

test('8 s follow-up window: bare "Next" works inside it and is ignored after it', () => {
  const now = 1_000_000;
  assert.deepEqual(interpret('next', { now, followUntil: now + FOLLOW_UP_MS, oneShot: false }), { woke: false, intent: { type: 'next' } });
  assert.deepEqual(interpret('next', { now: now + FOLLOW_UP_MS + 1, followUntil: now + FOLLOW_UP_MS, oneShot: false }), { woke: false, intent: null });
  assert.deepEqual(interpret('hey cook next', { now, followUntil: 0, oneShot: false }), { woke: true, intent: { type: 'next' } });
  assert.deepEqual(interpret('hey cook', { now, followUntil: 0, oneShot: false }), { woke: true, intent: null });
  // Tap to speak needs no wake word.
  assert.deepEqual(interpret('again', { now, followUntil: 0, oneShot: true }), { woke: false, intent: { type: 'repeat' } });
});

// ---------------------------------------------------------------- voice state machine
test('voice flow: Off → Loading → On → Listening → Heard → On, follow-up window set', () => {
  let v: Voice = initialVoice;
  assert.equal(micShouldRun(v), false);
  v = voiceReducer(v, { type: 'enable' });
  assert.equal(v.state, 'loading');
  assert.equal(micShouldRun(v), false);
  v = voiceReducer(v, { type: 'ready' });
  assert.equal(v.state, 'on');
  assert.equal(v.label, 'Hands-free on');
  assert.equal(micShouldRun(v), true);
  v = voiceReducer(v, { type: 'woke', now: 10 });
  assert.equal(v.state, 'listening');
  v = voiceReducer(v, { type: 'partial', text: 'how much tur' });
  assert.equal(v.sub, '“how much tur”');
  v = voiceReducer(v, { type: 'heard', label: 'Next', sub: 'Step 2 · Make the tomato paste', now: 20 });
  assert.equal(v.label, 'Heard “Next”');
  assert.equal(v.followUntil, 20 + FOLLOW_UP_MS);
  v = voiceReducer(v, { type: 'settle' });
  assert.equal(v.state, 'on');
  assert.equal(v.followUntil, 20 + FOLLOW_UP_MS, 'window survives the bar settling');
});

test('voice flow: errors, unavailable and tap to speak', () => {
  let v = voiceReducer(voiceReducer(initialVoice, { type: 'enable' }), { type: 'unavailable', reason: 'Microphone permission was declined' });
  assert.equal(v.state, 'unavailable');
  assert.equal(v.handsFree, false);
  assert.equal(micShouldRun(v), false);
  v = voiceReducer(initialVoice, { type: 'tapToSpeak' });
  assert.equal(v.state, 'listening');
  assert.equal(micShouldRun(v), true);
  v = voiceReducer(v, { type: 'notUnderstood' });
  assert.equal(v.label, 'Didn’t catch that');
  v = voiceReducer(v, { type: 'settle' });
  assert.equal(v.state, 'off');
  assert.equal(v.label, 'Tap to speak');
});

// ---------------------------------------------------------------- step model
const turmericStep = CURRY.steps.findIndex((s) => /spices/i.test(s.title ?? ''));

test('demo curry carries titles, kinds and per-step quantities', () => {
  assert.ok(turmericStep >= 0);
  const s = CURRY.steps[turmericStep];
  assert.equal(stepTitle(s), 'Add the spices');
  assert.equal(stepKind(s, CURRY), 'measure');
  const uses = stepUses(s, CURRY);
  assert.deepEqual(uses.map((u) => u.quantity), ['½ tsp', '1 tsp', '1 tsp']);
});

test('fallbacks for recipes without titles/kinds/uses', () => {
  const r: Recipe = {
    ...CURRY,
    steps: [
      { id: 'a', text: 'Add the turmeric and chilli powder and stir for 30 seconds.', timers: [] },
      { id: 'b', text: 'Cover and simmer on low for 15 minutes.', timers: [{ id: 't', label: 'Simmer', seconds: 900 }] },
      { id: 'c', text: 'Brown the onions until golden.', timers: [] },
    ],
  };
  assert.equal(stepTitle(r.steps[0]), 'Add the turmeric and chilli powder');
  assert.equal(stepKind(r.steps[0], r), 'measure');
  assert.equal(stepKind(r.steps[1], r), 'wait');
  assert.equal(stepKind(r.steps[2], r), 'watch');
  assert.equal(stepTitle(r.steps[2]), 'Brown the onions');
  assert.equal(stepInstruction({ text: 'Serve.' }), undefined);
});

test('ingredient matching', () => {
  const ings = [
    { id: '1', name: 'ground turmeric' },
    { id: '2', name: 'chilli powder' },
    { id: '3', name: 'chilli flakes' },
    { id: '4', name: 'tomatoes' },
  ];
  assert.equal(matchIngredient('turmeric', ings)?.id, '1');
  assert.equal(matchIngredient('chilli powder', ings)?.id, '2');
  assert.equal(matchIngredient('tomato', ings)?.id, '4');
  assert.equal(matchIngredient('saffron', ings), undefined);
});

test('AI output with titles, kinds and per-step ingredients maps onto ingredient ids', () => {
  const ai = validateAiRecipe({
    isRecipe: true, problem: '', recipeLanguage: 'en', confidence: 'high', title: 'Curry', servings: '', sourceUsed: 'video',
    ingredients: [
      { name: 'turmeric', quantity: '1 tsp', note: '', alternative: '' },
      { name: 'tomatoes', quantity: '4 medium', note: 'diced', alternative: '¾ cup curd' },
    ],
    steps: [
      { title: 'Add the spices', text: 'Add the turmeric.', kind: 'measure', ingredients: [{ name: 'Turmeric', quantity: '½ tsp' }], start: '1:42', end: '2:05', timers: [] },
      { title: 'Simmer', text: 'Simmer 15 minutes.', kind: 'wait', ingredients: [], start: '6:10', end: '6:40', timers: [{ label: 'Simmer', seconds: 900 }] },
    ],
  });
  const r = aiToRecipe(ai, { videoId: 'dQw4w9WgXcQ', url: 'u' });
  assert.equal(r.steps[0].title, 'Add the spices');
  assert.equal(r.steps[0].kind, 'measure');
  assert.deepEqual(r.steps[0].uses, [{ ingredientId: 'i1', quantity: '½ tsp' }]);
  assert.equal(r.ingredients[1].alt, '¾ cup curd');
  assert.equal(r.steps[1].kind, 'wait');
});

test('older AI replies without the new fields still validate', () => {
  const ai = validateAiRecipe({
    isRecipe: true, recipeLanguage: 'en', confidence: 'high', title: 'X', sourceUsed: 'video',
    ingredients: [{ name: 'salt', quantity: '' }],
    steps: [{ text: 'Do a.', start: '', end: '', timers: [] }, { text: 'Do b.', start: '', end: '', timers: [] }],
  });
  assert.equal(ai.steps[0].kind, undefined);
  assert.deepEqual(ai.steps[0].ingredients, []);
});

test('minutes left and clock formatting', () => {
  assert.ok((minutesLeft(CURRY, 0) ?? 0) >= 20);
  assert.ok((minutesLeft(CURRY, CURRY.steps.length - 1) ?? 0) >= 1);
  assert.equal(clock2(102), '01:42');
  assert.equal(clock2(3723), '1:02:03');
});

// ---------------------------------------------------------------- answers
test('"How much turmeric?" answers from this step first, and names its source', () => {
  const a = answerHowMuch('turmeric', CURRY, turmericStep);
  assert.equal(a.kind, 'amount');
  if (a.kind !== 'amount') return;
  assert.equal(a.quantity, '½ tsp');
  assert.equal(a.stepIndex, turmericStep);
  assert.equal(a.spoken, 'Half a teaspoon of turmeric.');
  assert.equal(answerHowMuch('saffron', CURRY, 0).kind, 'noMatch');
});

test('spoken amounts read naturally', () => {
  assert.equal(speakAmount('1 tsp', 'Chilli powder'), '1 teaspoon of chilli powder.');
  assert.equal(speakAmount('2 tbsp', 'Oil'), '2 tablespoons of oil.');
  assert.equal(speakAmount('1½ cups', 'Water'), '1 and a half cups of water.');
  assert.equal(speakAmount('500 g', 'Chicken'), '500 grams of chicken.');
  assert.equal(speakAmount('4 medium', 'Tomatoes'), '4 medium tomatoes.');
  assert.equal(speakAmount('a pinch', 'Salt'), 'A pinch of salt.');
});

test('swaps: recipe alternative first ("From recipe"), then a labelled suggestion', () => {
  const tomatoes = CURRY.ingredients.find((i) => /tomato/i.test(i.name))!;
  const a = answerSwap(tomatoes, CURRY);
  assert.equal(a.kind === 'swap' && a.source, 'recipe');
  const onion = CURRY.ingredients.find((i) => /onion/i.test(i.name))!;
  const b = answerSwap(onion, CURRY);
  assert.equal(b.kind === 'swap' && b.source, 'suggestion');
  assert.ok(b.kind === 'swap' && b.spoken.startsWith('A suggestion, not from the recipe'));
  assert.equal(canSwap({ id: 'x', name: 'unobtainium' }), false);
});
