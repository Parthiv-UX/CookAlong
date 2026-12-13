# Cooking Assist — what makes it work, its floor and ceiling, and how it earns money

Written 12 Dec 2026. "Proven" means tested, and each one says how. Numbers from Google and Supabase can
change, so re-check them in AI Studio → Rate limit and on supabase.com/pricing before you plan around them.

## 1. What actually makes it work (the chain)

```
Share from YouTube → phone reads the video's captions (free, on the phone)
   → our AI function (Supabase) → shared cache? → yes: instant, free
                                              → no: Gemini free tier writes the recipe → saved to the cache
   → Cooking Mode on the phone (YouTube's own player, timers, voice on the phone)
```
Only one link costs anything per use: the Gemini call. Everything else runs on the phone or on free
infrastructure. So capacity is **Gemini free requests per day ÷ (1 − cache hit rate)**.

## 2. Floor and ceiling for each part

| Part | Status | How it was proven | Floor (worst case) | Ceiling (best case, free) |
| --- | --- | --- | --- | --- |
| Reading captions | **Works** | Live test from a home connection in India, 12 Dec: 9/9 recipe videos returned full captions, none blocked | YouTube blocks the unofficial route → every recipe needs Gemini to watch the video (see video row) | No server cost: each phone reads its own captions |
| Recipes in Hindi and other languages | **Fixed** (the old build rejected them) | Same test: 4 of 8 top "chicken curry" results had **Hindi captions only**. Tests now assert Hindi/German/Spanish give an English recipe | The AI mistranslates a rare ingredient (the recipe keeps names like "jeera (cumin)") | Any language YouTube captions |
| Shared AI (Gemini via our function) | **Was broken, fixed in code; needs SHIPPING steps 1–4** | Live test: function answered `GEMINI_API_KEY secret is not set`. New function: 11 behaviour tests in Deno (cache, model chain, limits, refunds, validation) | Google cuts the free tier again (it cut Flash from 250 to 20 requests/day in Dec 2025) | ≈ 540 new recipes/day: Flash-Lite ≈ 500 + 3.8 Flash ≈ 20 + Hydrogen ≈ 20, each with its own quota* |
| Model choice | **Changed** | His backend used `gemini-4-hydrogen`, reported at **20 requests/day per project***. That was the whole app's ceiling | — | Flash-Lite first: 25× the daily capacity |
| Shared recipe cache | **New** | Deno tests (2nd identical request = no Gemini call, no quota) + SQL tests in Postgres (PGlite) | 0 % hits (everyone cooks different videos) → 540 recipes/day | Popular videos are made once. At a 50 % hit rate ≈ 1,080 recipe opens/day. DB space for ~40,000 cached recipes on the free 500 MB |
| Videos without captions | **Now for everyone** (was Plus-only, so free users hit a wall) | SQL tests: 1/day free, 10/day Plus (new recipes: 3 free, 50 Plus), global cap 40/day | 0 left today → clear "used today's free video read" message, captioned videos still work | Google allows ~8 h of YouTube video per day on the free tier ≈ 40–48 ten-minute videos |
| One-time sign-in (Google / email) | **Needs SHIPPING step 3 (Google client, redirect URLs)** | Anonymous sign-in is off on the live project, which is now the intended state | Throwaway emails make extra accounts → global caps stop quota drain; keep Google as the main way in, add CAPTCHA and SMTP confirm before wide sharing | 50,000 monthly active users on Supabase free; Google sign-in costs nothing |
| Edge function invocations | Fine | Supabase free: 500,000/month | — | ≈ 16,000/day |
| Supabase pause | **Risk** | Supabase pauses free projects after 7 days with no activity | A quiet week → app offline until someone presses Restore | Never pauses while people use it |
| Cooking Mode, timers, step layouts | Works | 42 app tests, typecheck, full click-through in portrait and landscape | — | Runs on the phone; no server |
| Voice ("Hey Cook") | Built, **not provable without a phone** | Command parser and state machine: unit tests. Recogniser: Android's own | Phone without Google speech services → "Voice unavailable", touch works | On-device Indian English, no audio leaves the phone |
| YouTube player | Works (his, unchanged) | Kept from his build | Creator disabled embedding → "Video unavailable", steps and quantities still work | — |
| Getting it to people | **Ready, needs SHIPPING steps 5–7** | Workflow YAML validated; signing patch tested on the real generated `build.gradle` | Private repo → strangers can't download. "Install unknown apps" warning scares some people | GitHub Releases + Pages: free, unlimited downloads |
| Building the APK here | **Not possible from this sandbox** | Gradle, Maven and Google's Android servers refuse this sandbox (HTTP 403) | — | The GitHub Actions workflow builds it in the cloud for free |

\* Google publishes per-model free limits only inside AI Studio. The 500/20/20 figures come from several
independent reports from Nov–Dec 2026. Check your own project's numbers on AI Studio → Rate limit.

### What this means in people
A home cook makes about 2–4 new recipes a week. With no cache hits that's ≈ **1,000–1,800 weekly active
cooks** on the free tier. With a 50 % hit rate (likely, since cooks cluster on popular recipes and creators),
it's ≈ **2,000–3,500**. If YouTube blocks the caption route (the floor), every recipe needs a video read and
capacity drops to ≈ 40 new recipes/day (≈ 100–200 weekly cooks), plus whatever the cache serves.

## 3. Decisions I changed for viability (and why)
1. **Flash-Lite first, with a model chain.** 25× more daily recipes than Hydrogen alone, at zero cost.
2. **Shared recipe cache.** The single biggest free multiplier, and instant for the second cook.
3. **Any language in, English out.** Half the top Indian recipe results were Hindi-only.
4. **Free users get a video read a day.** Otherwise a caption-less video is a dead end on first use.
5. **Shelf limit: free keeps 5 recipes, Plus 100 (sold as "unlimited").** Owner's decision (13 Dec). Enforced in the app for the phone and by a database trigger for the cloud. Watch for uninstalls at the 5-recipe wall; 10 is the fallback if it hurts retention. The 100 cap is not advertised, so the cap error says plainly what happened.
6. **Captions always first on the shared key**, even if a setting says otherwise (≈ 30× cheaper than watching).
7. **New app icon** in your design system (skillet on green). The old one was a red play button, too close to YouTube's mark.

## 4. How it earns money while staying at zero cost

**What people will pay for** (Plus, ₹99/month, ₹799/year, ₹69 founding, already built with UPI):
- More new recipes a day (50 vs 3), more video reads (10 vs 1) and unlimited saved recipes (vs 5).
- Recipes synced across phones.
- Free stays a complete product (cook-along, voice, timers, 5 saved recipes, instant cached recipes). That's what gets it shared.

**Why it stays zero-cost until money arrives:** until the first payments, Plus users run on the same free
key and simply get a bigger share of it. Payments are manual UPI (no gateway fee). Distribution is GitHub (free).

**When you outgrow free (the plan for success):**
1. Make a second Google project **with billing** and use its key only for Plus users (add `GEMINI_PAID_API_KEY`
   in the function). Paid-tier data is not used to train Google's models, which is also a real privacy benefit to sell.
2. Paid Flash-Lite costs about $0.30 per million input and $2.50 per million output tokens. A caption
   recipe (~6k in, ~2.5k out) is ≈ **$0.008**, a 10-minute video read ≈ **$0.024**. A Plus member making 30 recipes a month
   costs well under $1, against ₹99 of revenue.
3. Pay Supabase Pro ($25/month) only when the 7-day pause or the 50k-user limit actually bites.
4. Google Play ($25 one-time) once a few yearly plans have sold. Play removes the "unknown apps" warning,
   which is the biggest install drop-off.

**Illustration, not a forecast:** at 3,000 weekly cooks and a 2 % paid conversion (a common freemium
assumption), that's ≈ 60 × ₹99 ≈ ₹6,000/month, against costs that are still ~₹0 to a few hundred rupees.

**Later, zero-cost extras:** an "add missing ingredients to cart" affiliate link (Amazon Associates India,
clearly labelled), and a "Cook along with this video" link creators can pin in their descriptions (free
growth, and a creator partnership later). **Not recommended:** ads in Cooking Mode. They break the
hands-busy design, and ad networks need a Play Store listing anyway.

**Before taking real money (not legal advice):** check with a CA how to declare UPI income received on a
personal account, and when GST registration applies. Keep the "No automatic renewal" wording the Paywall already shows.

## 5. Launch checklist
- [ ] SHIPPING steps 1–4 → `npm run smoke` all PASS
- [ ] Contact email in `docs/privacy.html` and `src/config.ts`
- [ ] Repo public (or a public releases repo), Pages on, signing secrets set, tag `v0.3.0`
- [ ] Two-phone test (SHIPPING step 8), especially voice in a noisy kitchen
- [ ] Replace the landing-page screenshots with real phone screenshots (video visible)
- [ ] CAPTCHA on sign-up, and email confirmation through a free SMTP sender, before posting publicly
- [ ] Weekly `select public.launch_stats();`
- [ ] Pick the final name (then update `app.json` name, `SITE_URL`, landing page, privacy page)

## Sources
- Gemini free-tier availability and paid prices: aistudio.google.com/docs/pricing (read 12 Dec 2026)
- Gemini YouTube input (8 h/day free, ~100 tokens/s): ai.google.dev/gemini-api/docs/video-understanding
- Free-tier per-model daily limits (reported): scriptbyai.com/gemini-api-free-tier-limits, freellmradar.com/providers, note.com/_gomadango
- Dec 2025 free-tier cut: blog.laozhang.ai/en/posts/gemini-api-rate-limits-guide
- Supabase free plan (50k MAU, 500k function calls, 7-day pause, 500 MB): supabase.com/pricing
- Caption route status in 2026: github.com/hxckya/youtube-transcript-ip-blocked-guide, plus this project's live test
