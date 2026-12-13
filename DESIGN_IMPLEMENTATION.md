# Cooking Assist — design implementation notes

> **Update 12 Dec 2026:** the product was then made launchable. Read `LAUNCH.md` (what works, floor/ceiling,
> money) and `SHIPPING.md` (go-live steps). Some decisions below were changed there: no shelf limit,
> video fallback for free users, any spoken language accepted, Flash-Lite model chain + shared cache.

This is the record of how Parthiv's Cooking Assist design (Figma file **"Inclusive Design"** and the
[case study](https://parthiv-ux.github.io/cooking-assist.html)) was built on top of the Cookalong code base.

**Rule used throughout:** where the design and the existing code disagreed, the design won. The existing
code was kept only where it is invisible plumbing that already worked (recipe pipeline, YouTube player,
timer maths, AI proxy, payments backend).

---

## 1. What was kept from Cookalong, and why

| Kept | Why |
| --- | --- |
| `src/lib/pipeline.ts`, `transcript.ts`, `gemini.ts`, `ai.ts`, `heuristic.ts` | The "link → recipe" pipeline (captions first, Gemini, video fallback, honest errors) is solid and tested. The design needs exactly this behind the "Preparing" sheet. |
| `src/components/YtPlayer.tsx` + `playerHtml.ts` | A working official YouTube player that pauses itself at the end of a step. Two small additions: volume control (for "Recipe audio lowered") and the video length (for the step timeline). |
| `src/lib/cook.ts`, `timers.ts` | Correct, tested timer maths plus notifications that fire when the phone is locked. |
| `src/lib/substitutions.ts` | His offline swap table now powers your **Swap** button and the "Cooking suggestion" card. |
| `src/lib/errors.ts` | Plain-English error copy, now shown inside the share sheet instead of a separate screen. |
| Supabase backend, plans, UPI payments | Kept working but moved out of the experience: reachable only from Settings. |
| All 27 of his tests | Still pass, unchanged except one rename. |

## 2. What was replaced, and why

| Removed / replaced | Design reason |
| --- | --- |
| **Sign-in wall** before anything works | Case study: "no feed, login, or chatbot". Reinstated on your later decision as a **single** one-time screen (see §5); it is not a wall in front of cooking, only a first-run step. |
| **Checklist screen** (tick ingredients before cooking) | Your 03b frame: "No review gate. Start cooking expands straight into Cooking Mode." Swaps moved into the per-ingredient **Swap** button (v2 change from testing). |
| **Processing screen** + **Error screen** | Your 02 → 03a → 03b is *one sheet that updates in place*. Errors now appear in that same sheet. |
| **Home as a recipe library** with plan meter | "Cooking Assist is never a destination." Home is now a short explainer of the Share flow with a paste fallback; recent recipes are a small secondary list. |
| His palette (tomato red, Fraunces + DM Sans) | Your tokens: green `#245C45`, saffron `#E0912F` for timers only, Inter. |
| Feather icons | Your 34 icons, exported from Figma as SVG (`src/components/icons.tsx`). |
| Cook screen (watch → "Your turn" → done) | Fully rebuilt from Cooking Assist v2 sections 02–09 and 16. |

## 3. Figma → code map

| Figma | Code |
| --- | --- |
| Design System → 01 Foundations (colour, type, spacing, radius, elevation) | `src/theme.ts` (`color`, `text`, `space`, `radius`, `overlayShadow`) |
| 02 Icons | `src/components/icons.tsx` |
| 03 Components → Button, Cooking control, Chip, Step-type tag, Swap, Hands-free switch, Ingredient row, Progress, Timer chip, Step row | `src/components/ds.tsx` |
| Voice bar / Voice pill (8 states) | `src/components/VoiceBar.tsx` |
| Overlay cards (answer, not stated, swap from recipe, cooking suggestion, up next, didn't catch that, paused toast, orientation hint, timer done) | `src/components/overlays.tsx` |
| Timer card (idle, running, paused, done) | `src/components/TimerCard.tsx` |
| Step strip, Watch this step, Video unavailable | `src/components/video.tsx` |
| 04 Voice state flow | `src/lib/voice/machine.ts` (pure, tested) |
| v2 · 01 Entry + finish (02, 03a, 03b) | `src/screens/Activation.tsx` |
| v2 · 16 Completion | `Completion` in `src/screens/Cook.tsx` |
| v2 · 02 Start of Cooking Mode (P5 hands-free prompt, R1 orientation hint) | `HandsFreePrompt` + orientation overlay in `Cook.tsx` (each shown once, remembered in settings) |
| v2 · 03 Ingredient-heavy (P1, L1, P11, L6) | `kind === 'measure'` layouts in `Cook.tsx` |
| v2 · 04 Technique-heavy (P2, L2, P12, L7) | `kind === 'watch'` layouts |
| v2 · 05 Time-heavy (P3, P3b, L3, P3c) | `kind === 'wait'` layouts + timer chip on other steps |
| v2 · 06 Voice off / on / listening | `VoiceBar` + `useVoice` |
| v2 · 07 Answers + repeat (P8, L5, L8, P9) | answer overlay, "Asked" row, Repeat → "Repeating" + "Replaying Step N" badge |
| v2 · 08 Failure + supporting states (P10, P13, P14, P15, P16) | not-understood card, paused toast, up-next card, suggestion card, video unavailable |
| v2 · 09 Step overview (P17, L9) | `src/components/StepOverview.tsx` (bottom sheet / side sheet, inline jump confirm) |

## 4. The step model (why the AI prompt changed)

Your layouts depend on things his recipes didn't have:

- a **short title** readable at 1.5 m ("Add the spices"),
- a **step kind**, which picks the layout (Measure & add / Watch & do / Wait),
- **per-step quantities**, so "How much turmeric?" returns the ½ tsp used *in this step*, not the recipe total,
- an **alternative named by the creator** ("or use curd"), so a swap can say **From recipe** rather than suggestion.

`src/lib/prompts.ts` now asks Gemini for these, and `src/lib/recipe.ts` validates them. Older saved recipes
and the no-AI parser don't have them, so `src/lib/steps.ts` derives each one with a conservative fallback.
Nothing breaks if a field is missing.

## 5. Decisions you should know about

1. **One-time sign-in (overrides the "no login" wording).** You decided that a sign-in is needed so paying customers keep what they paid for and so clearing app data does not reset the free allowance. The sign-in is a single screen (Google or email), shown once; the session then stays on the phone. A share from YouTube waits until sign-in is done, then opens.
2. **"Hey Cook" wake phrase.** Your section 06 note says "No wake word", but your Design System voice flow and
   the case study say "Hey Cook" with an 8 s follow-up window. I followed the Design System, the newer source.
   Without hands-free, **Tap to speak** listens for one command with no wake word.
3. **Speech engine.** Your prototype used an offline in-browser model. A native app can't use that, so this uses
   Android's own recogniser (`expo-speech-recognition`): Indian English first (en-IN), **on-device whenever the
   phone supports it**, en-US fallback. Answers are spoken with the phone's text-to-speech (`expo-speech`).
4. **Answers come from the recipe, never a chatbot.** "How much X?" reads the step's quantities; swaps use the
   creator's alternative (**From recipe**) or the offline table (**Cooking suggestion — not from the original
   recipe**, slate, dashed). Unknown requests get "I didn't catch that".
5. **The sheet floating over YouTube is off by default.** It needs a translucent Android window
   (`plugins/withTranslucentShare.js`, enabled with `extra.translucentShare`). Behind a translucent window,
   YouTube is only *paused*, not stopped, so its audio might keep playing. That must be checked on a phone
   before it is switched on. Until then, the sheet opens over Cooking Assist's own page.
6. **Name.** The app is called **Cooking Assist** (launcher, share menu, all copy). The Android package ID
   `com.cookalong.app` and the `cookalong://` sign-in links are unchanged, so existing installs and
   Supabase redirects keep working. The UPI payment note still says "Cookalong", so payment records
   stay consistent with ones already made.
7. **Repeat without a video segment** reads the step aloud, so the button always does something useful.
8. **Soft chime** on "Hey Cook" is a light haptic tick for now (no sound asset yet).
9. **Instagram Reels** (your 01C frame) isn't supported: the pipeline is YouTube-only, and Instagram has no
   official way to read a Reel. **YouTube Shorts** get your 9:16 layouts (P11, P12, L6, L7).

## 6. Accessibility carried over from your audit

- Previous / Repeat / Next are 64 px tall; every other target is ≥ 44 px (Swap enlarged from 36 to 44, as the audit did).
- All colours are your audited tokens (lowest pair 5.59:1).
- Every state has an icon and a word; the voice bar and overlay cards are live regions for screen readers.
- Text scales with the system font size (capped at 1.3–1.6× in controls, so they don't break layout).
- The mic is never opened without an explicit tap: the hands-free switch, the P5 prompt, or Tap to speak.

## 7. How it was checked

- `npx tsc --noEmit`: clean.
- `npm test`: 42 tests pass. 27 are his originals. 15 are new and cover the wake phrase, every command in
  the design, the 8 s window, the voice state machine, step titles/kinds/quantities, AI-schema mapping,
  "How much turmeric?", spoken amounts, and swap source labelling.
- `npx expo prebuild --platform android`: plugins apply correctly (microphone permission, speech services,
  app name, translucent theme when enabled).
- The whole flow was clicked through in a browser build, in portrait (390×844) and landscape (844×390):
  launcher → Ready sheet → hands-free prompt → orientation hint → Measure step + both swap cards → Wait step
  idle/running → Watch step with timer chip → step overview + jump confirm → last step → Done.
  Screens were compared with the Figma frames, and layout bugs found this way were fixed.

**Not verified (needs a real Android phone):** speech recognition and the wake phrase in a noisy kitchen,
TTS voice quality, YouTube auto-play inside the WebView, the share menu entry from the real YouTube app,
and the translucent sheet option. The web preview can't run the YouTube player, so video areas there are
placeholders.

## 8. Suggested next steps

1. Build an APK (`npm run build:apk`) and run your usability script again on a phone, especially the voice hit rate.
2. Set up Google and email sign-in in Supabase (SHIPPING.md §3).
3. Decide on the translucent sheet after testing it (§5.5). The cleaner version is a separate translucent
   Activity used only for the share intent.
4. Add a real chime sound and a CAPTCHA on sign-up.

## 13 Dec 2026 · Plan limits and small-screen polish

- **Limits:** Free 3 new recipes/day and 5 saved; Plus 50/day and 100 saved (shown as "Unlimited").
  Phone shelf in `src/lib/plan.ts`; daily limits and the 100-recipe cloud cap in `supabase/migrations/20261213_plan_limits.sql`.
  A full shelf stops before any AI is spent, and the sheet offers "Choose one to remove", which scrolls Home to the list.
- **Responsive pass** (checked at 320×640, 360×740, 412×915, 740×360, and at 1.3× system font):
  short phones shrink the video and step text so Start timer stays visible; step content shows a "More" hint when it
  runs past the controls; cooking controls share the width instead of fixed sizes; Swap becomes icon-only in narrow
  columns; the Hands-free label never wraps; the Done screen scrolls in landscape; text growth from Android's font
  setting is capped per role (`src/components/AppText.tsx`).
