# Shipping Cooking Assist — the exact steps, in order

Everything here is free. About 45 minutes the first time. Each step says how to check it worked.
Why each step matters is in `LAUNCH.md`.

> Status found on 12 Dec 2026 (tested live): anonymous sign-in **off** (stays off), AI function deployed but
> **`GEMINI_API_KEY` not set** → today no new user can make a recipe. Steps 1–4 fix that.

## 1. Get a free Gemini API key (5 min)
1. Open https://aistudio.google.com/apikey with the Google account that should own the AI quota.
2. **Create API key** → in a new project. Do **not** add billing (it would end the free tier).
3. Copy the key. Treat it like a password: never put it in the app, git or chat.
4. Optional: AI Studio → **Rate limit** shows this project's real daily numbers for each model.

## 2. Give the key to the AI function (2 min)
Supabase dashboard → project **Sous Chef** → **Edge Functions → Secrets** → add:

| Name | Value |
| --- | --- |
| `GEMINI_API_KEY` | the key from step 1 |
| `GEMINI_MODELS` | *(optional)* `gemini-3.5-flash-lite,gemini-3.8-flash,gemini-4-hydrogen` |

## 3. Set up sign-in (about 20 min, once)
The app asks everyone to sign in once, with Google or email. Leave **Allow anonymous sign-ins OFF**.

**a) Redirect addresses.** Authentication → URL Configuration → Redirect URLs → add `cookalong://auth-callback`
and `cookalong://**`.

**b) Google sign-in (free, recommended as the main way in).**
1. Google Cloud Console (console.cloud.google.com) → create a project → **APIs & Services → OAuth consent screen**:
   External, app name, your email. Under **Audience / Publishing status** press **Publish app** (if you leave it in
   "Testing", only 100 hand-picked people can sign in). The basic sign-in scopes need no Google review.
2. **Credentials → Create credentials → OAuth client ID → Web application.** Under *Authorised redirect URIs* add
   `https://irasrtrxebkanyfcvevj.supabase.co/auth/v1/callback`. Copy the Client ID and Client secret.
3. Supabase → Authentication → Sign In / Providers → **Google** → turn on, paste both → Save.

**c) Email sign-in.** Same page → **Email** is on by default. Supabase's built-in mailer only sends a handful of emails
an hour, so for now turn **Confirm email OFF** (otherwise sign-up stalls after a few people). Later, add a free SMTP
sender (for example Resend or Brevo) under Project Settings → Auth → SMTP and turn it back ON.

**d) Phone sign-in stays OFF** (text messages cost money).

Recommended before you share widely: **Authentication → Attack Protection → CAPTCHA** (Cloudflare Turnstile is free).

## 4. Update the database and the AI function (10 min)
1. **SQL Editor → New query** → paste all of `supabase/migrations/20261212_cooking_assist.sql` → **Run**.
   It only adds things and is safe to run twice.
2. Deploy the new function. Either:
   - Dashboard: **Edge Functions → ai → Code** → replace everything with `supabase/functions/ai/index.ts` → **Deploy**; or
   - Terminal: `npx supabase login` then `npx supabase functions deploy ai --project-ref irasrtrxebkanyfcvevj`
3. **Check:** create a test account in the app (or Supabase → Authentication → Users), set `SMOKE_EMAIL` and `SMOKE_PASSWORD`, then `npm run smoke` → four PASS lines (sign-in, free plan, migration, AI call + cache hit).

## 5. Publish the website (5 min)
GitHub repo → **Settings → Pages** → *Deploy from a branch* → `master` / `/docs` → Save.
After a minute https://synical117.github.io/Cookalong-collab/ shows the landing page and `privacy.html`.
- Put a real contact email in `docs/privacy.html` (search for "add contact email") and `src/config.ts` → `SUPPORT_EMAIL`.
- If the repo or name changes, update `SITE_URL` in `src/config.ts` and the download link in `docs/index.html`.

**The repository must be public** for strangers to download the APK and see Pages (private repos need
a paid GitHub plan for Pages, and private release files need a GitHub login). Nothing secret is in the code:
the Supabase key in `src/config.ts` is the *publishable* one, and the real secrets live in Supabase/GitHub settings.
If you'd rather keep the code private, create a second, public repo just for releases and the website.

## 6. Make a signing key once (10 min) — so updates install over old versions
On any computer with Java (Android Studio includes it):
```
keytool -genkeypair -v -keystore cooking-assist.keystore -alias cookingassist -keyalg RSA -keysize 2048 -validity 10000
```
Then put it in GitHub → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("cooking-assist.keystore")) \| Set-Clipboard` (macOS/Linux: `base64 -w0 cooking-assist.keystore`) |
| `ANDROID_KEYSTORE_PASSWORD` | the store password you chose |
| `ANDROID_KEY_ALIAS` | `cookingassist` |
| `ANDROID_KEY_PASSWORD` | the key password you chose |

**Back the keystore file up in two places.** If it's lost, existing users can never update; they would have
to uninstall. (APKs built before this were signed with the shared debug key, so testers uninstall once.)

## 7. Build and release the APK (20 min, mostly waiting)
```
git tag v0.3.0
git push origin v0.3.0
```
GitHub → **Actions → Android APK** builds it in the cloud (typecheck and tests first), then creates a
**Release** with `cooking-assist-0.3.0.apk`. The landing page's download button points at the latest release.
You can also press **Run workflow** for a test build (the APK appears under the run's *Artifacts*).

## 8. Test on two real phones before sharing
- Share 5 recipe videos from the YouTube app → Cooking Assist: one English, one Hindi, one without captions, one Short, one long (>20 min).
- Cooking Mode in portrait and landscape; turn Hands-free on; say "Hey Cook, next", "Hey Cook, how much salt?", "Hey Cook, start the timer".
- Lock the phone during a timer; it should ring.
- Settings → Delete account works.

## 9. Turn on payments when you're ready (owner only)
In the SQL editor: `update public.payment_config set upi_id = '<your UPI ID>', payee_name = '<name on the account>', enabled = true;`
Approve each payment after checking your bank app: `select public.approve_payment(<id>);` (see the payments section of the old SETUP.md).

## Every week: look at the ceiling
`select public.launch_stats();` in the SQL editor shows today's AI calls, video reads, which free models
answered, cache size and hits, users, and Plus users. When `ai_calls_24h` regularly passes ~400, read
"When you outgrow free" in `LAUNCH.md`.
