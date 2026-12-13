import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVideoId, extractUrl, parseIsoDuration, pickCreatorComments } from '../src/lib/youtube';
import { parseClock, formatClock, validateAiRecipe, assertUsable, aiToRecipe, cleanTimings, fillEnds, isEnglishCode } from '../src/lib/recipe';
import { parseWrittenRecipe, parseChapters, parseDuration, splitQuantity } from '../src/lib/heuristic';
import { builtinAdaptation, applyAdaptation, clampDelta } from '../src/lib/substitutions';
import { shouldAutoPause, newTimer, startTimer, stopTimer, restartTimer, addTime, tickTimer, timerRemainingSec, formatTimer, isVideoDriven, backTarget, stepProgress, rewindTarget } from '../src/lib/cook';
import { extractText, mapHttpError, parseModelJson } from '../src/lib/gemini';
import { processVideo, looksNonEnglish } from '../src/lib/pipeline';
import { buildPlayerHtml, mapPlayerError } from '../src/lib/playerHtml';
import { featuresFor, parseStatus, atRecipeLimit, savedCount, smartLeft, FREE_RECIPE_LIMIT, PLUS_RECIPE_LIMIT } from '../src/lib/plan';
import { callAi, mapProxyError, setAccessTokenProvider, toParts } from '../src/lib/ai';
import { planSync, isRecipe } from '../src/lib/sync';
import { buildUpiLink, cleanUtr, isValidUtr, makeRef, noteFor, parsePayOptions, submitMessage, validUpiId, yearlySavings } from '../src/lib/upi';
import { normalizePhone, isEmail, checkPassword, friendlyAuthError } from '../src/lib/authHelpers';
import { parseTimedText, pickTrack, formatTranscript, isUsableTranscript, fetchTranscript } from '../src/lib/transcript';
import { AppError } from '../src/lib/errors';
import type { Recipe } from '../src/types';

const ID = 'dQw4w9WgXcQ';

test('video id parsing covers share-sheet formats', () => {
  assert.equal(parseVideoId(`https://youtu.be/${ID}?si=abc`), ID);
  assert.equal(parseVideoId(`https://www.youtube.com/watch?v=${ID}&t=30s`), ID);
  assert.equal(parseVideoId(`https://m.youtube.com/watch?v=${ID}`), ID);
  assert.equal(parseVideoId(`https://www.youtube.com/shorts/${ID}`), ID);
  assert.equal(parseVideoId(`https://www.youtube.com/live/${ID}`), ID);
  assert.equal(parseVideoId(`Best pasta ever! https://youtu.be/${ID}.`), ID);
  assert.equal(parseVideoId(ID), ID);
  assert.equal(parseVideoId('https://example.com/watch?v=' + ID), null);
  assert.equal(parseVideoId('hello'), null);
  assert.equal(extractUrl('see (https://youtu.be/abc).'), 'https://youtu.be/abc');
});

test('iso duration and creator comment filter', () => {
  assert.equal(parseIsoDuration('PT1H2M3S'), 3723);
  assert.equal(parseIsoDuration('PT45S'), 45);
  const items = [
    { snippet: { topLevelComment: { snippet: { authorChannelId: { value: 'UC1' }, textOriginal: 'short' } } } },
    { snippet: { topLevelComment: { snippet: { authorChannelId: { value: 'UC2' }, textOriginal: 'not creator' } } } },
    { snippet: { topLevelComment: { snippet: { authorChannelId: { value: 'UC1' }, textOriginal: 'a much longer recipe comment' } } } },
  ];
  assert.deepEqual(pickCreatorComments(items, 'UC1'), ['a much longer recipe comment', 'short']);
});

test('clock parsing', () => {
  assert.equal(parseClock('1:05'), 65);
  assert.equal(parseClock('1:02:03'), 3723);
  assert.equal(parseClock('00:30'), 30);
  assert.equal(parseClock(''), undefined);
  assert.equal(parseClock('soon'), undefined);
  assert.equal(formatClock(3723), '1:02:03');
  assert.equal(formatClock(65), '1:05');
});

const GOOD_AI = {
  isRecipe: true, problem: '', recipeLanguage: 'en', confidence: 'high', title: 'Pancakes', servings: '4', sourceUsed: 'mixed',
  ingredients: [{ name: 'flour', quantity: '1 cup', note: '' }, { name: 'milk', quantity: '1 cup', note: '' }, { name: 'butter', quantity: '2 tbsp', note: 'melted' }],
  steps: [
    { text: 'Whisk the flour and milk.', start: '0:30', end: '1:00', timers: [] },
    { text: 'Rest the batter for 10 minutes.', start: '1:00', end: '1:20', timers: [{ label: 'Rest batter', seconds: 600 }] },
    { text: 'Fry in butter until golden.', start: '1:20', end: '2:10', timers: [] },
  ],
};

test('AI recipe validation + error mapping gives specific errors', () => {
  const ok = validateAiRecipe(GOOD_AI);
  assert.doesNotThrow(() => assertUsable(ok, ID));
  const code = (o: object) => { try { assertUsable(validateAiRecipe({ ...GOOD_AI, ...o }), ID); return 'ok'; } catch (e) { return (e as AppError).code; } };
  assert.equal(code({ recipeLanguage: 'es' }), 'ok', 'any spoken language is accepted; the recipe is written in English');
  assert.equal(code({ recipeLanguage: 'hi' }), 'ok');
  assert.equal(code({ recipeLanguage: 'en-GB' }), 'ok');
  assert.equal(code({ recipeLanguage: 'none' }), 'NO_ENGLISH_TRANSCRIPT');
  assert.equal(code({ isRecipe: false, problem: 'a vlog' }), 'NOT_A_RECIPE');
  assert.equal(code({ steps: [GOOD_AI.steps[0]] }), 'RECIPE_UNCLEAR');
  assert.equal(code({ ingredients: [] }), 'RECIPE_UNCLEAR');
  assert.throws(() => validateAiRecipe({ nonsense: 1 }), (e: AppError) => e.code === 'AI_BAD_REPLY');
  assert.ok(isEnglishCode('eng'));
});

test('recipe building: timings are cleaned and timers filtered', () => {
  const r = aiToRecipe(validateAiRecipe(GOOD_AI), { videoId: ID, url: 'u', durationSec: 300 });
  assert.equal(r.steps.length, 3);
  assert.equal(r.steps[1].startSec, 60);
  assert.equal(r.steps[1].endSec, 80);
  assert.equal(r.steps[1].timers[0].seconds, 600);
  assert.equal(r.hasTiming, true);
  assert.equal(r.ingredients[0].id, 'i1');
  const bad = cleanTimings([{ startSec: 10, endSec: 50 }, { startSec: 20, endSec: 30 }, { startSec: 500 }], 300);
  assert.equal(bad[1].startSec, undefined, 'overlapping step loses timing');
  assert.equal(bad[2].startSec, undefined, 'beyond video length loses timing');
  assert.equal(fillEnds<{ startSec?: number; endSec?: number }>([{ startSec: 1 }, { startSec: 9 }])[0].endSec, 9);
  const tiny = aiToRecipe(validateAiRecipe({ ...GOOD_AI, steps: GOOD_AI.steps.map((s) => ({ ...s, timers: [{ label: 'x', seconds: 5 }] })) }), { videoId: ID, url: 'u' });
  assert.equal(tiny.steps[0].timers.length, 0, 'tiny timers dropped');
});

const DESC = `Fluffy pancakes you can make in 15 minutes!

Ingredients:
- 1 1/2 cups all-purpose flour
- 2 tbsp sugar
- 1 cup milk
- 2 large eggs
- 3 tbsp butter, melted

Method:
1. Whisk the flour, sugar, milk and eggs until just combined.
2. Rest the batter for 10 minutes.
3. Fry spoonfuls in butter until golden on both sides.

Follow me on Instagram @someone
0:00 Intro
0:20 Mixing
1:10 Resting
1:40 Frying
`;

test('heuristic parser reads a written recipe and chapters', () => {
  const p = parseWrittenRecipe(DESC, { chapters: parseChapters(DESC) });
  assert.ok(p);
  assert.equal(p!.ingredients.length, 5);
  assert.deepEqual(splitQuantity('3 tbsp butter, melted'), { quantity: '3 tbsp', name: 'butter', note: 'melted' });
  assert.equal(p!.steps.length, 3);
  assert.equal(p!.steps[1].timers[0].seconds, 600);
  assert.equal(p!.steps[0].startSec, 20, 'chapters map one-to-one after dropping the intro');
  assert.equal(p!.steps[0].endSec, 70);
  assert.equal(parseChapters('no chapters here').length, 0);
  assert.equal(parseDuration('Simmer for 20-25 minutes')[0].seconds, 1500);
  assert.equal(parseDuration('stir for 30 seconds').length, 0);
  assert.equal(parseWrittenRecipe('Just a video about my day, thanks for watching'), null);
});

function sample(): Recipe {
  return aiToRecipe(validateAiRecipe(GOOD_AI), { videoId: ID, url: 'u' });
}

test('substitutions: built-in swaps rewrite steps and are flagged as adapted', () => {
  const r = sample();
  const butter = r.ingredients.find((i) => i.name === 'butter')!;
  const ad = builtinAdaptation(r, [butter.id]);
  assert.equal(ad.source, 'builtin');
  assert.ok(ad.substitutions[0].substitute.includes('oil'));
  const steps = applyAdaptation(r, ad, new Set([butter.id]));
  const fry = steps.find((s) => s.text.includes('olive oil'))!;
  assert.ok(fry.adapted, 'adapted step carries the reason');
  assert.ok(fry.adapted!.originalText.includes('butter'));
  assert.equal(applyAdaptation(r, ad, new Set()).filter((s) => s.adapted).length, 0, 'declined swaps change nothing');
  const unknown = builtinAdaptation({ ...r, ingredients: [{ id: 'x', name: 'saffron' }] }, ['x']);
  assert.equal(unknown.substitutions[0].substitute, '');
  assert.equal(clampDelta(99999), 3600);
});

test('cornstarch swap extends the timer', () => {
  const r: Recipe = { ...sample(), ingredients: [{ id: 'i1', name: 'cornstarch' }], steps: [{ id: 's1', text: 'Whisk the cornstarch in and simmer until thick.', timers: [{ id: 't', label: 'Simmer', seconds: 300 }] }, { id: 's2', text: 'Serve.', timers: [] }] };
  const steps = applyAdaptation(r, builtinAdaptation(r, ['i1']), new Set(['i1']));
  assert.equal(steps[0].timers[0].seconds, 420);
});

test('auto-pause logic', () => {
  const step = sample().steps[0]; // 30..60
  assert.equal(shouldAutoPause('playing', 59.9, step), true);
  assert.equal(shouldAutoPause('playing', 40, step), false);
  assert.equal(shouldAutoPause('waiting', 70, step), false);
  assert.equal(shouldAutoPause('playing', 70, { ...step, endSec: undefined }), false);
  assert.equal(isVideoDriven({ ...step, adapted: { reason: 'r', originalText: 'o' } }, true), false);
  assert.equal(isVideoDriven(step, false), false);
  assert.equal(backTarget(35, step), 30);
  assert.equal(backTarget(55, step), 45);
});

test('step progress bar and rewind target', () => {
  const step = { startSec: 100, endSec: 160 };
  const p = stepProgress(130, step)!;
  assert.equal(p.frac, 0.5);
  assert.equal(p.remainingSec, 30);
  assert.equal(stepProgress(90, step)!.frac, 0, 'before the window clamps to 0');
  assert.equal(stepProgress(999, step)!.frac, 1, 'after the window clamps to 1');
  assert.equal(stepProgress(5, { startSec: 100 }), undefined);
  assert.equal(rewindTarget(step, 0), 150, '10 s before the end');
  assert.equal(rewindTarget({ startSec: 100, endSec: 105 }, 0), 100, 'never before the step start');
  assert.equal(rewindTarget({ startSec: 10 }, 70), 60, 'no end: from where it stopped');
});

test('timer: start, add time, stop, restart, finish', () => {
  let t = newTimer(60);
  t = startTimer(t, 0);
  assert.equal(timerRemainingSec(t, 10_000), 50);
  t = addTime(t, 10_000, 60);
  assert.equal(timerRemainingSec(t, 10_000), 110);
  t = stopTimer(t, 20_000);
  assert.equal(t.status, 'stopped');
  assert.equal(timerRemainingSec(t, 99_000), 100, 'stopped timers hold their remaining time');
  t = startTimer(t, 30_000);
  assert.equal(timerRemainingSec(t, 30_000), 100, 'resume from where it stopped');
  t = restartTimer(t, 40_000, 60);
  assert.equal(timerRemainingSec(t, 40_000), 60, 'restart goes back to the original length');
  t = tickTimer(t, 100_001);
  assert.equal(t.status, 'done');
  t = addTime(t, 100_001, 60);
  assert.equal(t.status, 'running', 'adding time to a finished timer revives it');
  assert.equal(formatTimer(3725), '1:02:05');
  assert.equal(formatTimer(65), '1:05');
});

test('gemini: reply parsing and HTTP error mapping', async () => {
  const reply = { status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: '{"a":' }, { type: 'text', text: '1}' }] }] };
  assert.equal(extractText(reply), '{"a":1}');
  assert.deepEqual(parseModelJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => parseModelJson('nope'), (e: AppError) => e.code === 'AI_BAD_REPLY');
  const mk = (status: number, message: string) => new Response(JSON.stringify({ error: { message } }), { status });
  assert.equal((await mapHttpError(mk(429, 'Resource has been exhausted'))).code, 'AI_RATE_LIMIT');
  assert.equal((await mapHttpError(mk(400, 'API key not valid. Please pass a valid API key.'))).code, 'AI_KEY_INVALID');
  assert.equal((await mapHttpError(mk(403, 'denied'))).code, 'AI_KEY_INVALID');
  assert.equal((await mapHttpError(mk(400, 'Unable to process the video at uri'))).code, 'AI_VIDEO_UNREADABLE');
  assert.equal((await mapHttpError(mk(503, 'overloaded'))).code, 'AI_UNAVAILABLE');
  // The exact body Google returned for an invalid key: an ARRAY wrapping the error, with a reason code.
  const real = new Response(JSON.stringify([{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }] } }]), { status: 400 });
  const e = await mapHttpError(real);
  assert.equal(e.code, 'AI_KEY_INVALID');
  assert.ok(e.detail?.includes('API key not valid'));
});

const settingsNoKeys = { geminiKey: '', geminiModel: 'm', youtubeKey: '' };
const okOembed = async () => ({ title: 'T', author: 'A', embeddable: true });
const dataWith = (description: string, comments: string[] = []) => async () => ({ title: 'Pancakes', channel: 'Chef', channelId: 'UC1', description, durationSec: 200, creatorComments: comments, warnings: [] });

test('pipeline: bad link, no key + no written recipe, language, written recipe', async () => {
  const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as AppError).code; } };
  assert.equal(await code(processVideo('hello', settingsNoKeys)), 'INVALID_LINK');
  assert.equal(await code(processVideo(`https://youtu.be/${ID}`, settingsNoKeys, undefined, { deps: { oembed: okOembed } })), 'AI_KEY_MISSING');
  const nf = async () => { throw new AppError('VIDEO_UNAVAILABLE'); };
  assert.equal(await code(processVideo(`https://youtu.be/${ID}`, settingsNoKeys, undefined, { deps: { oembed: nf } })), 'VIDEO_UNAVAILABLE');

  const spanish = 'Hoy vamos a preparar una receta muy fácil de tortillas de harina para toda la familia. Necesitamos harina, agua tibia, sal y un poco de aceite. Mezclamos todo hasta formar una masa suave y la dejamos reposar durante media hora antes de cocinarla en la sartén caliente.';
  assert.equal(looksNonEnglish(spanish), true);
  assert.equal(looksNonEnglish(DESC), false);
  assert.equal(await code(processVideo(`https://youtu.be/${ID}`, { ...settingsNoKeys, youtubeKey: 'k' }, undefined, { deps: { oembed: okOembed, dataApi: dataWith(spanish) } })), 'NOT_ENGLISH');

  const { recipe, warnings } = await processVideo(`https://youtu.be/${ID}`, { ...settingsNoKeys, youtubeKey: 'k' }, undefined, { deps: { oembed: okOembed, dataApi: dataWith(DESC) } });
  assert.equal(recipe.source, 'description');
  assert.equal(recipe.steps.length, 3);
  assert.equal(recipe.hasTiming, true);
  assert.equal(warnings.length, 0);

  const fromComment = await processVideo(`https://youtu.be/${ID}`, { ...settingsNoKeys, youtubeKey: 'k' }, undefined, { deps: { oembed: okOembed, dataApi: dataWith('Subscribe!', ['Recipe below!\n' + DESC]) } });
  assert.equal(fromComment.recipe.source, 'creator_comment');
});

test('pipeline: AI path, language error, soft fallback and hard failures', async () => {
  const withKeys = { geminiKey: 'g', geminiModel: 'm', youtubeKey: '' };
  const gem = (obj: unknown) => (async () => JSON.stringify(obj)) as never;
  const r = await processVideo(`https://youtu.be/${ID}`, withKeys, undefined, { deps: { oembed: okOembed, gemini: gem(GOOD_AI) } });
  assert.equal(r.recipe.title, 'Pancakes');
  assert.equal(r.recipe.steps.length, 3);

  const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as AppError).code; } };
  assert.equal(await code(processVideo(`https://youtu.be/${ID}`, withKeys, undefined, { deps: { oembed: okOembed, gemini: gem({ ...GOOD_AI, recipeLanguage: 'de' }) } })), 'ok', 'a German video still gives an English recipe');
  assert.equal(await code(processVideo(`https://youtu.be/${ID}`, withKeys, undefined, { deps: { oembed: okOembed, gemini: gem({ ...GOOD_AI, isRecipe: false }) } })), 'NOT_A_RECIPE');
  const throws = (c: any) => (async () => { throw new AppError(c); }) as never;
  assert.equal(await code(processVideo(`https://youtu.be/${ID}`, withKeys, undefined, { deps: { oembed: okOembed, gemini: throws('AI_KEY_INVALID') } })), 'AI_KEY_INVALID');
  assert.equal(await code(processVideo(`https://youtu.be/${ID}`, withKeys, undefined, { deps: { oembed: okOembed, gemini: throws('AI_RATE_LIMIT') } })), 'AI_RATE_LIMIT', 'no written recipe to fall back to');
  const both = { ...withKeys, youtubeKey: 'k' };
  const fb = await processVideo(`https://youtu.be/${ID}`, both, undefined, { deps: { oembed: okOembed, dataApi: dataWith(DESC), gemini: throws('AI_RATE_LIMIT') } });
  assert.equal(fb.recipe.source, 'description');
  assert.ok(fb.warnings.some((w) => /written recipe/.test(w)));
  const emb = await processVideo(`https://youtu.be/${ID}`, withKeys, undefined, { deps: { oembed: async () => ({ embeddable: false }), gemini: gem(GOOD_AI) } });
  assert.equal(emb.recipe.embedBlocked, true);
});

test('transcript: parsing, track choice, formatting', () => {
  const srv3 = '<timedtext format="3"><body><p t="1200" d="2000">Add the <s>flour</s> &amp; sugar</p><p t="65000" d="1000">it&#39;s done</p></body></timedtext>';
  assert.deepEqual(parseTimedText(srv3), [{ start: 1.2, text: 'Add the flour & sugar' }, { start: 65, text: "it's done" }]);
  assert.deepEqual(parseTimedText('<transcript><text start="3.5" dur="2">Hi &quot;you&quot;</text></transcript>'), [{ start: 3.5, text: 'Hi "you"' }]);
  assert.equal(parseTimedText('<p t="0">We&amp;#39;re here &amp;amp; ready</p>')[0].text, "We're here & ready", 'double-encoded entities');
  assert.deepEqual(parseTimedText('nonsense'), []);
  const tracks = [{ languageCode: 'de' }, { languageCode: 'en', kind: 'asr' }, { languageCode: 'en' }];
  assert.equal(pickTrack(tracks), tracks[2]);
  assert.equal(pickTrack(tracks.slice(0, 2)), tracks[0], 'hand-written (de) beats auto-generated English');
  assert.equal(pickTrack([tracks[0]]), tracks[0]);
  assert.equal(pickTrack([]), undefined);
  // Live-test shapes (12 Dec 2026): Hindi-only auto captions, and hand-written Hindi beside auto English.
  assert.equal(pickTrack([{ languageCode: 'hi', kind: 'asr' }])?.languageCode, 'hi');
  assert.equal(pickTrack([{ languageCode: 'en', kind: 'asr' }, { languageCode: 'hi' }])?.languageCode, 'hi', 'hand-written Hindi beats auto English');
  assert.equal(pickTrack([{ languageCode: 'en-GB' }, { languageCode: 'hi', kind: 'asr' }])?.languageCode, 'en-GB');
  assert.equal(formatTranscript([{ start: 5, text: 'a' }, { start: 3725, text: 'b' }]), '[0:05] a\n[1:02:05] b');
  assert.equal(isUsableTranscript(null), false);
  assert.equal(isUsableTranscript([{ start: 0, text: 'too short' }]), false);
  assert.equal(isUsableTranscript([{ start: 0, text: 'x'.repeat(400) }]), true);
});

test('transcript: fetch never throws, returns null on any trouble', async () => {
  const player = { playabilityStatus: { status: 'OK' }, captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ languageCode: 'en', baseUrl: 'https://cap.test/x?a=1&fmt=srv3' }] } } };
  const calls: string[] = [];
  const good = (async (url: string) => {
    calls.push(String(url));
    return String(url).includes('youtubei') ? new Response(JSON.stringify(player)) : new Response('<p t="0">hello there</p>');
  }) as never;
  assert.deepEqual(await fetchTranscript('abcdefghijk', undefined, good), [{ start: 0, text: 'hello there' }]);
  assert.ok(!calls[1].includes('fmt='), 'format parameter is stripped');
  const nope = (async () => new Response('{}', { status: 500 })) as never;
  assert.equal(await fetchTranscript('abcdefghijk', undefined, nope), null);
  const boom = (async () => { throw new TypeError('network'); }) as never;
  assert.equal(await fetchTranscript('abcdefghijk', undefined, boom), null);
  const noCaps = (async () => new Response(JSON.stringify({ playabilityStatus: { status: 'OK' } }))) as never;
  assert.equal(await fetchTranscript('abcdefghijk', undefined, noCaps), null);
  const abort = (async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; }) as never;
  await assert.rejects(fetchTranscript('abcdefghijk', undefined, abort), { name: 'AbortError' });
});

test('pipeline: captions first, video only as fallback', async () => {
  const keys = { geminiKey: 'g', geminiModel: 'm', youtubeKey: '', useTranscript: true };
  const speech = Array.from({ length: 30 }, (_, i) => ({ start: i * 4, text: 'Now whisk the eggs with the sugar until pale.' }));
  let seen: any;
  const gem = ((o: any) => { seen = o.input; return Promise.resolve(JSON.stringify(GOOD_AI)); }) as never;
  const hasVideo = () => seen.some((p: any) => p.type === 'video');
  const stages: string[] = [];
  const track = (st: string, status: string) => stages.push(st + ':' + status);

  const r = await processVideo(`https://youtu.be/${ID}`, keys, track, { deps: { oembed: okOembed, gemini: gem, transcript: async () => speech } });
  assert.equal(r.recipe.title, 'Pancakes');
  assert.equal(hasVideo(), false, 'captions found: Gemini gets text only');
  assert.ok(seen[0].text.includes('[0:04] Now whisk'), 'prompt contains timestamped captions');
  assert.ok(stages.includes('captions:done'));

  await processVideo(`https://youtu.be/${ID}`, keys, undefined, { deps: { oembed: okOembed, gemini: gem, transcript: async () => null } });
  assert.equal(hasVideo(), true, 'no captions: Gemini watches the video');

  await processVideo(`https://youtu.be/${ID}`, keys, undefined, { deps: { oembed: okOembed, gemini: gem, transcript: async () => [{ start: 0, text: 'music' }] } });
  assert.equal(hasVideo(), true, 'captions too thin: Gemini watches the video');

  let asked = false;
  await processVideo(`https://youtu.be/${ID}`, { ...keys, useTranscript: false }, undefined, { deps: { oembed: okOembed, gemini: gem, transcript: async () => { asked = true; return speech; } } });
  assert.equal(asked, false, 'setting off: captions are not even fetched');
  assert.equal(hasVideo(), true);
});

test('player page: commands, self-stop, safe interpolation', () => {
  const html = buildPlayerHtml('jNQXAC9IVRw', false);
  assert.ok(html.includes("videoId: 'jNQXAC9IVRw'"));
  assert.ok(html.includes('controls: 0'));
  assert.ok(buildPlayerHtml('jNQXAC9IVRw', true).includes('controls: 1'));
  for (const fn of ['playFrom', 'seek', 'play', 'pause', 'clearStop']) assert.ok(html.includes(fn + ': function'), fn);
  assert.ok(html.includes('t >= stopAt - 0.2'), 'page pauses itself at the step end');
  assert.ok(html.includes('graceUntil'), 'ignores stale position right after a seek');
  assert.throws(() => buildPlayerHtml("x'); alert(1); ('", false), /Invalid video id/);
  assert.throws(() => buildPlayerHtml('short', false));
  assert.equal(mapPlayerError(100), 'video_not_found');
  assert.equal(mapPlayerError(101), 'embed_not_allowed');
  assert.equal(mapPlayerError(150), 'embed_not_allowed');
  assert.equal(mapPlayerError(5), 'player_error');
});

test('plans: features, shelf limit, status parsing', () => {
  const free = featuresFor('free', false);
  // Launch rules: free keeps 5 recipes, Plus 100; video fallback for everyone (server-budgeted); cloud/adapt/comments stay Plus.
  assert.deepEqual([free.cloudSync, free.recipeLimit, free.videoFallback, free.adapt, free.comments], [false, 5, true, false, false]);
  const plus = featuresFor('paid', false);
  assert.ok(Object.values(plus).every(Boolean));
  const own = featuresFor('free', true); // own Gemini key: AI extras open, cloud + shelf stay Plus
  assert.deepEqual([own.videoFallback, own.adapt, own.comments, own.cloudSync, own.recipeLimit], [true, true, true, false, 5]);
  const mk = (n: number, source = 'video') => Array.from({ length: n }, () => ({ source }));
  assert.equal(atRecipeLimit(free, mk(FREE_RECIPE_LIMIT - 1) as never), false);
  assert.equal(atRecipeLimit(free, mk(FREE_RECIPE_LIMIT) as never), true, 'free keeps 5 at a time');
  assert.equal(atRecipeLimit(free, [...mk(4), ...mk(3, 'sample')] as never), false, 'samples do not fill the shelf');
  assert.equal(atRecipeLimit(plus, mk(50) as never), false);
  assert.equal(atRecipeLimit(plus, mk(PLUS_RECIPE_LIMIT) as never), true, 'Plus keeps 100');
  assert.equal(savedCount([...mk(2), ...mk(3, 'sample')] as never), 2, 'sample recipes do not count');
  assert.deepEqual(parseStatus({ plan: 'paid', used: 4, limit: 40, expiresAt: '2027-01-01T00:00:00Z' }), { plan: 'paid', used: 4, limit: 40, expiresAt: '2027-01-01T00:00:00Z', pending: 0 });
  assert.equal(parseStatus({ plan: 'paid' }).limit, 50, 'Plus default is 50 a day');
  assert.deepEqual(parseStatus(null), { plan: 'free', used: 0, limit: 3, expiresAt: null, pending: 0 });
  assert.equal(parseStatus({ plan: 'admin', used: -5, limit: 'x' }).plan, 'free', 'unknown plan never means paid');
  assert.equal(smartLeft({ plan: 'free', used: 5, limit: 3 }), 0);
});

test('ai: own key goes direct, otherwise through the proxy with the login token', async () => {
  const geminiReply = { steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"ok":1}' }] }] };
  const calls: { url: string; headers: any; body: any }[] = [];
  const fakeFetch = (async (url: string, init: any) => { calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) }); return new Response(JSON.stringify(geminiReply)); }) as never;

  // own key: direct to Google, with the key header
  assert.equal(await callAi({ apiKey: 'mykey', model: 'm', input: 'hi', fetchImpl: fakeFetch }), '{"ok":1}');
  assert.ok(calls[0].url.includes('generativelanguage.googleapis.com'));
  assert.equal(calls[0].headers['x-goog-api-key'], 'mykey');

  // no key and not signed in
  setAccessTokenProvider(async () => null);
  await assert.rejects(callAi({ apiKey: '', model: 'm', input: 'hi', fetchImpl: fakeFetch }), (e: AppError) => e.code === 'AUTH_REQUIRED');

  // no key, signed in: to our proxy, user token, no Gemini key anywhere
  setAccessTokenProvider(async () => 'USER.JWT');
  const out = await callAi({ apiKey: '', model: 'm', input: [{ type: 'text', text: 'x' }, { type: 'video', uri: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' }], schema: { a: 1 }, kind: 'adapt', fetchImpl: fakeFetch });
  assert.equal(out, '{"ok":1}');
  const c = calls[calls.length - 1];
  assert.ok(c.url.endsWith('/functions/v1/ai'));
  assert.equal(c.headers.Authorization, 'Bearer USER.JWT');
  assert.equal(c.body.kind, 'adapt');
  assert.equal(c.body.input.length, 2);
  assert.ok(!JSON.stringify(c).includes('x-goog-api-key'));
  assert.deepEqual(toParts('plain'), [{ type: 'text', text: 'plain' }]);
});

test('ai: proxy errors become plain-English app errors', async () => {
  const mk = (status: number, code?: string) => new Response(JSON.stringify(code ? { error: { code, message: 'm' } } : {}), { status });
  const code = async (r: Response) => (await mapProxyError(r)).code;
  assert.equal(await code(mk(403, 'PAID_ONLY')), 'PAID_ONLY');
  assert.equal(await code(mk(429, 'DAILY_LIMIT')), 'DAILY_LIMIT');
  assert.equal(await code(mk(429, 'BUSY')), 'AI_RATE_LIMIT');
  assert.equal(await code(mk(422, 'VIDEO_UNREADABLE')), 'AI_VIDEO_UNREADABLE');
  assert.equal(await code(mk(401, 'AUTH_REQUIRED')), 'AUTH_REQUIRED');
  assert.equal(await code(mk(401)), 'AUTH_REQUIRED');
  assert.equal(await code(mk(502, 'UNAVAILABLE')), 'AI_UNAVAILABLE');
  assert.equal(await code(mk(500, 'NOT_CONFIGURED')), 'AI_UNAVAILABLE');
});

test('sync: two-way merge never duplicates a video', () => {
  const r = (id: string, videoId: string, source = 'video') => ({ id, videoId, title: 't', ingredients: [], steps: [], source }) as never;
  const local = [r('a', 'v1'), r('b', 'v2'), r('s', 'sample', 'sample')];
  const cloud = [r('b', 'v2'), r('c', 'v3'), r('d', 'v1')]; // d = same video as local a, made on another phone
  const { toSave, toPush } = planSync(local, cloud);
  assert.deepEqual(toSave.map((x: any) => x.id), ['c'], 'd is skipped: this phone already has video v1');
  assert.deepEqual(toPush.map((x: any) => x.id), [], 'a is skipped: the cloud already has video v1');
  const again = planSync([r('a', 'v1')], []);
  assert.deepEqual(again.toPush.map((x: any) => x.id), ['a']);
  assert.equal(isRecipe({ id: 'x', videoId: 'y', title: 't', ingredients: [], steps: [] }), true);
  assert.equal(isRecipe({ id: 'x' }), false);
  assert.equal(isRecipe(null), false);
});

test('auth helpers: phone, email, password, friendly errors', () => {
  assert.equal(normalizePhone('98765 43210'), '+919876543210');
  assert.equal(normalizePhone('09876543210'), '+919876543210');
  assert.equal(normalizePhone('+1 (415) 555-0132'), '+14155550132');
  assert.equal(normalizePhone('0044 7911 123456'), '+447911123456');
  assert.equal(normalizePhone('12345'), null);
  assert.equal(normalizePhone(''), null);
  assert.equal(isEmail('a@b.co'), true);
  assert.equal(isEmail('a@b'), false);
  assert.equal(checkPassword('short1').ok, false);
  assert.equal(checkPassword('longenough').ok, false, 'needs a number');
  assert.equal(checkPassword('longenough1').ok, true);
  assert.match(friendlyAuthError({ message: 'Invalid login credentials' }), /do not match/);
  assert.match(friendlyAuthError({ message: 'Unsupported phone provider' }), /not switched on/);
  assert.match(friendlyAuthError({ message: 'Token has expired or is invalid', status: 400 }) + friendlyAuthError({ message: 'otp expired' }), /wrong or has expired/);
  assert.match(friendlyAuthError({ message: 'email rate limit exceeded' }), /wait/);
  assert.doesNotMatch(friendlyAuthError(new Error('SELECT * FROM secret')), /SELECT/);
});

test('pipeline: free plan reads captions only; Plus may watch the video; own key unlocks it', async () => {
  const speech = Array.from({ length: 30 }, (_, i) => ({ start: i * 4, text: 'Now whisk the eggs with the sugar until pale.' }));
  let seen: any;
  const gem = ((o: any) => { seen = o; return Promise.resolve(JSON.stringify(GOOD_AI)); }) as never;
  const hasVideo = () => seen.input.some((p: any) => p.type === 'video');
  const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as AppError).code; } };
  const noKey = { geminiKey: '', geminiModel: 'm', youtubeKey: '' };
  const U = `https://youtu.be/${ID}`;
  const free = { signedIn: true, plan: 'free' as const };
  const plus = { signedIn: true, plan: 'paid' as const };

  // free + captions: AI via the server (no own key), text only, even though useTranscript is off
  await processVideo(U, noKey, undefined, { access: free, deps: { oembed: okOembed, gemini: gem, transcript: async () => speech } });
  assert.equal(seen.apiKey, '', 'no Gemini key leaves the server');
  assert.equal(seen.kind, 'extract');
  assert.equal(hasVideo(), false);

  // free + no captions: the server-side AI watches the video (budgeted to 1/day on the server)
  assert.equal(await code(processVideo(U, noKey, undefined, { access: free, deps: { oembed: okOembed, gemini: gem, transcript: async () => null } })), 'ok');
  assert.equal(hasVideo(), true);

  // free + no captions, even with a YouTube key: reading the description is Plus too, so there is no written recipe to fall back on
  const ownYt = { ...noKey, youtubeKey: 'k' };
  assert.equal(await code(processVideo(U, ownYt, undefined, { access: free, deps: { oembed: okOembed, dataApi: dataWith(DESC), gemini: gem, transcript: async () => null } })), 'ok');
  // ...and when today's free video read is used up, the server says so in plain words
  const vlimit = (async () => { throw new AppError('VIDEO_LIMIT'); }) as never;
  assert.equal(await code(processVideo(U, noKey, undefined, { access: free, deps: { oembed: okOembed, gemini: vlimit, transcript: async () => null } })), 'VIDEO_LIMIT');
});

test('pipeline: Plus watches captionless videos; own key unlocks extras; comments are Plus', async () => {
  let seen: any;
  const gem = ((o: any) => { seen = o; return Promise.resolve(JSON.stringify(GOOD_AI)); }) as never;
  const noKey = { geminiKey: '', geminiModel: 'm', youtubeKey: '' };
  const U = `https://youtu.be/${ID}`;
  const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as AppError).code; } };

  await processVideo(U, noKey, undefined, { access: { signedIn: true, plan: 'paid' }, deps: { oembed: okOembed, gemini: gem, transcript: async () => null } });
  assert.ok(seen.input.some((p: any) => p.type === 'video'), 'Plus: no captions -> Gemini watches');

  await processVideo(U, { ...noKey, geminiKey: 'mine' }, undefined, { access: { signedIn: true, plan: 'free' }, deps: { oembed: okOembed, gemini: gem, transcript: async () => null } });
  assert.equal(seen.apiKey, 'mine');
  assert.ok(seen.input.some((p: any) => p.type === 'video'), 'own key on the free plan can watch videos');

  // free user cannot use the YouTube key to read the description
  let dataApiCalled = false;
  const spyData = async () => { dataApiCalled = true; return dataWith(DESC)() as never; };
  await code(processVideo(U, { ...noKey, youtubeKey: 'k' }, undefined, { access: { signedIn: true, plan: 'free' }, deps: { oembed: okOembed, dataApi: spyData as never, gemini: gem, transcript: async () => Array.from({ length: 30 }, (_, i) => ({ start: i, text: 'Whisk the eggs with the sugar until pale.' })) } }));
  assert.equal(dataApiCalled, false, 'comments/description reading is a Plus feature');

  // signed out and no key: no AI path at all
  assert.equal(await code(processVideo(U, noKey, undefined, { access: { signedIn: false, plan: 'free' }, deps: { oembed: okOembed, gemini: gem } })), 'AI_KEY_MISSING');

  // a daily-limit answer from the server falls back to a written recipe when there is one
  const limited = (async () => { throw new AppError('DAILY_LIMIT'); }) as never;
  const fb = await processVideo(U, { ...noKey, youtubeKey: 'k' }, undefined, { access: { signedIn: true, plan: 'paid' }, deps: { oembed: okOembed, dataApi: dataWith(DESC), gemini: limited, transcript: async () => null } });
  assert.equal(fb.recipe.source, 'description');
});

test('upi: payment link, reference codes, transaction ids', () => {
  const link = buildUpiLink({ upiId: 'cook.along@okhdfcbank', payeeName: 'Cook Along', amount: 799, note: noteFor('AB12CD') });
  assert.equal(link, 'upi://pay?pa=cook.along@okhdfcbank&pn=Cook%20Along&am=799.00&cu=INR&tn=Cookalong%20Plus%20AB12CD');
  assert.ok(buildUpiLink({ upiId: 'a@b', payeeName: 'X&Y', amount: 99, note: 'n' }).includes('pn=X%26Y'), 'special characters are escaped');
  assert.equal(validUpiId('name@okaxis'), true);
  assert.equal(validUpiId('9876543210@ybl'), true);
  assert.equal(validUpiId('no-at-sign'), false);
  assert.equal(validUpiId('a b@bank'), false);
  assert.equal(validUpiId('x@y&am=1'), false, 'cannot smuggle extra parameters into the link');
  const ref = makeRef(() => 0.5);
  assert.match(ref, /^[A-Z2-9]{6}$/);
  assert.match(makeRef(), /^[A-HJKMNP-Z2-9]{6}$/, 'no look-alike characters');
  assert.equal(cleanUtr(' 4012 3456-7890 '), '401234567890');
  assert.equal(isValidUtr('401234567890'), true);
  assert.equal(isValidUtr('1234'), false);
  assert.equal(isValidUtr('has space 123456'), false);
});

test('upi: server price list is read defensively; savings; messages', () => {
  const good = { enabled: true, upiId: 'cook@okbank', payeeName: 'Cookalong', options: [{ plan: 'month', amount: 99, label: 'Monthly' }, { plan: 'year', amount: 799, label: 'Yearly' }] };
  const p = parsePayOptions(good);
  assert.equal(p.enabled, true);
  assert.equal(p.options.length, 2);
  assert.equal(yearlySavings(p.options), 33);
  assert.equal(yearlySavings(p.options.filter((o) => o.plan === 'year')), undefined);
  // anything odd means payments stay off, never a broken link
  assert.equal(parsePayOptions(null).enabled, false);
  assert.equal(parsePayOptions({ ...good, enabled: false }).enabled, false);
  assert.equal(parsePayOptions({ ...good, upiId: '' }).enabled, false);
  assert.equal(parsePayOptions({ ...good, upiId: 'not a upi id' }).enabled, false);
  assert.equal(parsePayOptions({ ...good, options: [] }).enabled, false);
  assert.deepEqual(parsePayOptions({ ...good, options: [{ plan: 'lifetime', amount: 1 }, { plan: 'month', amount: -5 }, { plan: 'month', amount: 99.5 }] }).options, []);
  assert.equal(submitMessage('ok').ok, true);
  for (const s of ['utr_used', 'bad_utr', 'too_many_pending', 'disabled', 'bad_plan', 'error']) assert.equal(submitMessage(s).ok, false, s);
  assert.match(submitMessage('utr_used').text, /already been used/);
  assert.equal(parseStatus({ plan: 'free', pending: 2 }).pending, 2);
});
