# Cooking Assist (repo: Cookalong) — project guide for Claude

Cookalong is an open-source Android app (Expo / React Native, TypeScript). You paste or **share** a YouTube cooking video; the app extracts the recipe and then walks you through it: the video plays one step at a time, pauses when it is your turn to cook, offers timers for waiting steps, and has an ingredient checklist with smart substitutions.

The owner is a **product designer, not a developer**. Explain things in plain language, keep commits small, and never ask them to run commands unless unavoidable. They judge the result by using the app on a phone.

## Launch docs
`LAUNCH.md` (floor/ceiling, money), `SHIPPING.md` (go-live steps). Tests: `npm test` (app), `npm run test:sql`
(schema + migration in Postgres via PGlite), `npm run test:server` (edge function, needs Deno), `npm run smoke` (live backend).

## Design source of truth (read first)

The product design is Parthiv's **Cooking Assist** (Figma file "Inclusive Design": pages *Design System* and *Cooking Assist v2*;
case study: https://parthiv-ux.github.io/cooking-assist.html). Where this guide or older code disagrees with the design, **the design wins**.
See `DESIGN_IMPLEMENTATION.md` for how each Figma section maps to code.

- Never a destination: share target → half-height sheet → Cooking Mode → "Done." → back to the source. No feed, no chatbot. One one-time sign-in screen on first run, then never again.
- Tokens live in `src/theme.ts` (copied from Figma variables); components in `src/components/ds.tsx` mirror Figma component sets.
- Every step has a kind (measure / watch / wait) that picks its layout; quantities 20 px bold; controls 64 px; targets ≥ 44 px.
- Never colour alone: every state is icon + word. Voice ≈ touch: every voice command has a button. Mic state always visible.
- Name the source: "From recipe" vs "Cooking suggestion — not from the original recipe".
- Voice acts only after "Hey Cook"; 8 s follow-up window; pure logic in `src/lib/voice/` (tested).

## Principles

1. **Free to run, small backend.** Everything runs on free tiers. The backend is one Supabase project ("Sous Chef": accounts, plans, cloud recipes, and the `ai` edge function that holds the shared Gemini key). See `SETUP.md`. The app holds only the public publishable key (`src/config.ts`). **Never** put a `service_role` key or the Gemini key in the app, in git or in chat. Optional: a user may type their own Gemini/YouTube key in Settings; those are stored on-device only (expo-secure-store).
2. **Official, supported data sources, with one deliberate exception.** Do **not** scrape YouTube, download audio/video, or add any other unofficial YouTube access. The single exception is **caption reading** (`src/lib/transcript.ts`): it calls YouTube's internal `youtubei` player endpoint as the Android client to fetch captions, so Gemini reads a few thousand text tokens instead of watching the whole video. It is unofficial and outside YouTube's terms, so: it sits behind the `useTranscript` Settings toggle (on by default), every failure returns `null`, and the pipeline then falls back to the official Gemini video path. Never make a feature depend on it. Allowed:
   - YouTube **oEmbed** (public, official) for title/author/availability.
   - YouTube **Data API v3** with the user's own key for description + creator comments.
   - **Gemini API** with the video URL (official YouTube-URL video understanding) for transcript-level understanding, language and step timestamps.
   - The official **YouTube IFrame player** for playback.
3. **Honest errors.** Every failure maps to a specific `ErrorCode` in `src/lib/errors.ts` with plain-English text. Language problems must say "language". Never show a generic "something went wrong" when we know the cause.
4. **Suggestions, not guarantees.** Substitutions and adjusted times are labelled as suggestions; modified steps are visibly marked, and the video is not auto-played for them.
5. **Keep it simple.** No new dependency unless it clearly earns its place. Follow the Cooking Assist design system (`src/theme.ts`, Figma). Do not copy another app's look.

## Stack

- Expo SDK 58, React Native 0.88, TypeScript (strict). **Expo APIs change every SDK** — read https://docs.expo.dev/versions/v58.0.0/ before touching an Expo API. Add native packages with `npx expo install`.
- No router: `App.tsx` holds a tiny screen state machine (`Route`) and handles the Android hardware back button.
- Share-to-app via `expo-share-intent` (Android only, `text/*`).
- Player: our own `src/components/YtPlayer.tsx` (WebView + official YouTube IFrame API; page in `src/lib/playerHtml.ts`). Do not swap back to `react-native-youtube-iframe`: on Android its play/pause messages never reach the page (react-native-webview dispatches on `document`, the library listens on `window`), so the video could not be paused. Commands go through `injectJavaScript`, and the page pauses itself at each step's end. Screen rotates (portrait + landscape). Notifications: `expo-notifications` (timers). Storage: AsyncStorage (recipes/settings), SecureStore (keys).
- AI: Gemini **Interactions API** (`/v1beta/interactions`, `Api-Revision` header). Default model `gemini-4-hydrogen` (free tier). Model name is user-editable in Settings because model names change.

## Layout

```
App.tsx                 screen state machine, share-intent handling, fonts
src/types.ts            Recipe, Step, Timer, Adaptation, Settings
src/theme.ts            colours, type, spacing
src/lib/errors.ts       ErrorCode + AppError + user-facing copy
src/lib/youtube.ts      URL parsing, oEmbed, Data API
src/lib/gemini.ts       Gemini client (video extraction, adaptation, key test)
src/lib/transcript.ts   unofficial caption reader (captions-first, saves Gemini tokens)
src/lib/prompts.ts      prompts + JSON schemas
src/lib/recipe.ts       validate/normalise AI output, clock parsing, language rules
src/lib/heuristic.ts    no-AI parser for recipes written in description/comment
src/lib/pipeline.ts     link → Recipe orchestration with progress callbacks (captions first, video fallback)
src/lib/substitutions.ts built-in swap table + applying adaptations
src/lib/cook.ts         pure cooking-flow logic (auto-pause, timer maths)
src/lib/timers.ts       timer hook + notifications
src/lib/storage.ts      persistence
src/components/         shared UI (YtPlayer = YouTube player)
src/lib/steps.ts        step title / kind / per-step quantities (with fallbacks)
src/lib/voice/          commands (Hey Cook parser), machine (voice bar states), answers, useVoice (recogniser + TTS)
src/components/ds.tsx   Cooking Assist component library (Button, CookingControls, Chip, IngredientList, ...)
src/components/         icons (Figma SVGs), VoiceBar, overlays, TimerCard, video strip, StepOverview, YtPlayer
src/screens/            Home (launcher explainer), Activation (share sheet), Cook (Cooking Mode + Completion),
                        Settings, Auth, Paywall (account/payment screens are reachable only from Settings)
tests/                  node:test unit tests (run with `npm test`)
scripts/                icon generation, helpers
```

## Commands

```
npm test                 # unit tests (pure logic)
npx tsc --noEmit         # typecheck — must pass before every commit
npx expo export --platform web   # quick UI check in a browser (player/notifications limited)
npm run build:apk        # release APK (needs JDK 17 + Android SDK; see README)
```

## Testing reality

Pure logic is unit-tested. The Gemini calls, YouTube embed behaviour, share-sheet and notifications can only be verified on a real device — see README "Known limits".

## Don'ts

- Don't commit `android/` (generated by prebuild), keys, `.env`, keystores.
- Payments: a free UPI flow approved by hand (`SETUP.md` section 5). The UPI ID, prices and on/off switch live in the `payment_config` table, never in the app or git. Only the server price list decides amounts. Do not add a payment SDK or secret to the app.
- Don't add trackers/analytics. Only send what a feature needs to the Cookalong backend (account, plan, cloud recipes for Plus users, AI requests).
- Don't promise perfect step timing — the UI has "back 10 s" and "replay" for that reason.
