# Cooking Assist

A hands-free way to cook along with a YouTube recipe video, one step at a time. Design: Parthiv Nair ([case study](https://parthiv-ux.github.io/cooking-assist.html)). Engineering base: Cookalong. See `DESIGN_IMPLEMENTATION.md`.

Paste a link (or tap **Share → Cookalong** in YouTube). Cookalong reads the recipe, then plays the video one step at a time and **pauses when it is your turn to cook**. Tap *Done* to move on. Waiting steps get timers you can start, extend, stop and restart. Before you begin, tick off the ingredients you have, and it suggests workarounds for what is missing.

Android only. Free and open source (MIT). Sign in once with Google or email. No ads.

## What it does

- **Share target:** appears in Android's share sheet for YouTube links.
- **Finds the recipe** in the video description, the creator's own comment, or by having Gemini read the video's captions (or, if there are none, watch and listen to the video).
- **Specific errors:** not English, no speech, not a recipe, unclear recipe, private video, bad key, free quota used up, no internet. Each says what happened and what to do.
- **Synced cooking mode:** video plays a step, auto-pauses, waits for you.
- **Timers** with +1/+5 min, stop, resume, restart, and a notification when time is up.
- **Ingredient checklist** with built-in swaps (works offline) or AI swaps, which adjust step text and timers. Changed steps are clearly marked and never auto-play the original video.
- Recipes are saved on the phone and work again offline.

## Install (APK)

1. Download `cookalong.apk` from the Releases page (or build it, below) onto your phone.
2. Open it. Android will ask you to allow installs from your browser or file manager. Allow it for that app.
3. Open Cookalong → **Settings** and add your free keys (below).

The APK is signed with a debug key, which is fine for sideloading but not for the Play Store.

## Free keys (you bring your own)

Everything runs on your phone, so the AI and YouTube lookups use *your* free quotas. Keys are stored in the phone's secure storage and are only sent to Google.

| Key | Needed? | What for | Where |
| --- | --- | --- | --- |
| Gemini API key | For videos where the recipe is only spoken | Watches the video, finds steps, language and timings | https://aistudio.google.com/apikey |
| YouTube Data API key | Optional | Reads the description and the creator's comments (often exact amounts) | https://developers.google.com/youtube/v3/getting-started |

Use **Settings → Test key** to check the Gemini key. The default model is `gemini-4-hydrogen`, which Google lists as free of charge; you can change the model name in Settings if Google renames it.

## How the recipe is found

1. `oEmbed` (public YouTube endpoint) confirms the video exists and whether embedding is allowed.
2. With a YouTube key: description + creator comments via the official Data API. If one contains a clear **Ingredients** and **Method**, it is used directly (no AI needed).
3. With a Gemini key, **captions first**: the app reads the video's captions and sends Gemini that text plus the texts above. This costs a few thousand tokens instead of the roughly 100,000+ it takes for Gemini to watch a video, so your free quota lasts far longer.
4. **Only if captions are missing or too thin**, the video link goes to Gemini, which watches and listens. This is Google's supported "YouTube URL" video input (public videos only; the free tier has a daily video-time cap).

Either way Gemini returns ingredients, steps, timestamps, timers and the language.

Cookalong does not scrape YouTube or download audio/video. The one unofficial piece is reading captions (step 3), which uses an undocumented YouTube endpoint and may stop working at any time; it is a switch in Settings ("Read captions first"), and when it fails the app quietly uses the official video route (step 4).

## Known limits (be honest)

- **Automated tests:** all pure logic (links, parsing, language rules, error mapping incl. Google's real error format, substitutions, timer maths, the whole pipeline with fakes).
- **Verified on an Android 15 emulator** (x86 build of the same code): installs and launches; the share handoff ("title + link" text) opens the app and runs the pipeline to the right specific error; the real YouTube embed loads and reports ready; seek + auto-pause works in the middle of a video; timers run and a real exact alarm is registered with Android; the notification permission prompt appears when a timer starts; Settings saves and the Gemini endpoint answers (an invalid key is rejected).
- **Not verified:** a successful Gemini recipe extraction with a real key (needs your key), delivery of the timer notification when it fires (only scheduling was checked), sharing from inside the real YouTube app, and behaviour on a physical phone (battery optimisation can delay alarms on some brands).
- **Step timing is approximate.** There is *Back 10s* and *Replay this part* for that reason.
- **Substitutions are suggestions,** not tested for your exact dish.
- Only English recipes for now. Some creators disable embedding; you can still read the steps and open the video in YouTube.
- Free Gemini limits (per minute and per day) can pause you; the app says when that happens.

## Build it yourself

Requires Node 20+, JDK 17, and the Android SDK (platform 37, build-tools 37, NDK 27.1, CMake 3.22).

```bash
npm install
npm test                 # logic tests
npx tsc --noEmit         # typecheck
npx expo prebuild --platform android --no-install
cd android && ./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

**Windows:** keep the project in a *short* folder (for example `C:\ck`). The React Native C++ build creates paths longer than Windows' 260-character limit and fails with `ninja: error: mkdir(...)`. The `plugins/withShortNativeBuildPath.js` config plugin moves CMake's build folder to `C:\cx\ck`, but a long project path can still break it.

Quick UI preview in a browser (the video player and notifications are limited there): `npx expo export --platform web`.

## Contributing

Read `CLAUDE.md` first: the principles (official sources only, honest errors, free to run) matter more than any feature. Add tests for logic changes.

## Privacy

No analytics. Accounts and plans live in a small free-tier Supabase backend (see `SETUP.md`). Your keys stay on your phone. When you open a video, the app fetches its captions from YouTube and sends them (or, if there are none, the video link) to Google's Gemini API, along with the description and the creator's comment if you set a YouTube key.
