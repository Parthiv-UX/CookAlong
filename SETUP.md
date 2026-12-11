# Backend setup (accounts, plans, AI)

Cookalong's backend is a free-tier **Supabase** project called **Sous Chef**
(`irasrtrxebkanyfcvevj`, region ap-northeast-1). Almost everything is already built and tested:

| Piece | Where | Status |
|---|---|---|
| Tables, security rules, limits | `supabase/schema.sql` (already applied) | done, tested |
| AI proxy (hides the Gemini key, enforces plans) | `supabase/functions/ai/index.ts` (already deployed) | done, needs the Gemini key (step 1) |
| App: sign-in, paywall, UPI payments, cloud sync | `src/` | done |

What is left are a few switches that **only the project owner can flip in a dashboard**. Nothing below needs code.

## 1. Give the AI function the Gemini key  (required)

1. Create a free key at https://aistudio.google.com/apikey.
2. Supabase dashboard -> project **Sous Chef** -> **Edge Functions** -> **Secrets** -> add `GEMINI_API_KEY` = your key.
3. Optional secrets: `GEMINI_MODEL` (default `gemini-4-hydrogen`) and `GLOBAL_DAILY_CAP` (default `200`: AI calls per 24 h for the
   *whole app*, so the shared free Gemini quota cannot be used up by a few people).

Never put this key in the app, in git, or in chat. Until it is set, recipes fail with "The AI service is having trouble".

## 2. Allow the app to receive sign-in links  (required)

Dashboard -> **Authentication** -> **URL Configuration** -> **Redirect URLs** -> add:

```
cookalong://auth-callback
cookalong://**
```

## 3. Turn on guest sessions  (required since the Cooking Assist redesign)

Cooking Assist has **no login** in the cooking flow. When someone opens the app it silently starts an
*anonymous* Supabase session, so the shared AI and its daily fair-use limit still work per person.

- Authentication -> Sign In / Providers -> **Allow anonymous sign-ins: ON**.
- Nothing else changes: anonymous users are real rows in `auth.users`, so the `on_auth_user_created` trigger gives them a
  free profile and `consume_ai_quota` limits them like any free user.
- Abuse note: anyone can create new guest sessions, so the per-user limit alone can be bypassed. `GLOBAL_DAILY_CAP`
  (section 1) still protects the Gemini quota. Before a public launch, add a CAPTCHA (Authentication -> Attack Protection,
  Cloudflare Turnstile is free) and pass the token to `signInAnonymously` in `App.tsx`.
- If this toggle is off, the app still opens and cooks saved recipes; new videos fail with "Please sign in again" until
  someone signs in from Settings.

## 3b. Choose the optional sign-in methods  (Authentication -> Sign In / Providers)

Signing in is optional and only reachable from Settings (for Plus and syncing recipes across phones).

- **Email + password:** on by default. Two things to know:
  - Supabase's built-in email sender is tightly rate-limited and is meant for testing. For real users, set up a custom SMTP
    sender (Authentication -> Emails -> SMTP Settings). Free options exist (for example Resend or Brevo).
  - "Confirm email" decides whether people must click a link before they can sign in. Keep it on once SMTP works.
- **Google:** create an OAuth client in Google Cloud Console (type *Web application*), add this **Authorized redirect URI**:
  `https://irasrtrxebkanyfcvevj.supabase.co/auth/v1/callback`, then paste the Client ID and Secret into
  Authentication -> Providers -> Google. Free.
- **Phone + OTP:** needs an SMS provider (Twilio, MessageBird, Vonage...) entered under Authentication -> Providers -> Phone.
  **SMS is not free** (roughly Rs 0.5 to 6 per message depending on provider and route), and India requires DLT registration
  for business SMS. Until this is configured the Phone tab shows "Phone sign-in is not switched on yet".

## 4. Make someone a Plus user (until payments are connected)

Run in Dashboard -> SQL Editor (or ask Claude with the Supabase connector):

```sql
-- Plus for 1 year
update public.profiles set plan = 'paid', plan_expires_at = now() + interval '1 year'
where id = (select id from auth.users where email = 'person@example.com');

-- Back to free
update public.profiles set plan = 'free', plan_expires_at = null
where id = (select id from auth.users where email = 'person@example.com');
```

The app shows the new plan after the user opens Settings -> "I already upgraded: refresh my plan" (or restarts the app).
Cloud sync starts automatically.

## 5. Payments (free UPI flow, approved by hand)

No payment gateway and no fees. How it works for a customer:
1. They tap **Pay with UPI** on the paywall. Their UPI app opens with your UPI ID, the amount and a short code (like `AB12CD`) already filled in.
2. They pay, then paste the **UPI transaction ID** from their UPI app and tap "I have paid".
3. The payment shows as **Checking**. You open your bank/UPI app, find a payment of that amount with that code or transaction ID, and approve it.
4. Plus switches on (and extends from whatever time they had left). They see it when they reopen the app or tap "Refresh my plan".

### Turn it on (do this once, with the UPI ID you chose)

Payments are **off** until you set a UPI ID. Run this in the Supabase SQL Editor (or ask Claude with the Supabase connector):

```sql
update public.payment_config
set upi_id = 'yourname@bank', payee_name = 'Cookalong', enabled = true;
```

Prices live in the same row and can be changed any time without a new app:
`update public.payment_config set month_inr = 99, year_inr = 799, founding_inr = 69, founding_limit = 50;`

### Every day: approve payments

```sql
-- Who is waiting? (match the amount and the ref/utr against your bank app)
select p.id, u.email, p.plan, p.amount_inr, p.ref, p.utr, p.created_at
from public.payments p join auth.users u on u.id = p.user_id
where p.status = 'pending' order by p.created_at;

select public.approve_payment(12);                       -- money arrived: switch Plus on
select public.reject_payment(12, 'no payment received'); -- it did not
```

Only you can run these (they are blocked for app users). A transaction ID can only be used once, and amounts come from the server price list, never from the phone, so a customer cannot underpay or reuse a receipt.

### Honest limits of this approach
- **You verify every payment by hand.** Fine for the first few dozen customers, too slow after that. Your bank/UPI app is the source of truth.
- **No automatic renewal.** Customers pay again when their time ends (the app says so).
- **Some UPI apps refuse payment links to personal UPI IDs** ("cannot process for security reasons"). The paywall also shows the UPI ID with a Copy button so people can pay manually from any UPI app.
- **Personal UPI IDs and business money:** banks can flag a personal account that receives many payments. A UPI ID on a current/business account or a payment gateway avoids this.
- **Google Play:** subscriptions sold inside an app published on Google Play must use Google Play Billing. This flow is for APKs you share directly.
- **Later upgrade:** when volume grows, replace the manual step with a gateway (for example Razorpay with UPI AutoPay): its webhook calls a small edge function that runs the same update that `approve_payment` does. The app and database stay the same.

## Plans and limits (change them in `supabase/schema.sql`, function `consume_ai_quota`)

| | Free | Plus |
|---|---|---|
| Recipes kept on the phone | 5 at a time (app) | unlimited |
| Recipes from videos with captions | yes | yes |
| Videos without captions (AI watches) | no | yes |
| Missing-ingredient workarounds | no | yes |
| Read description + creator comments (needs a YouTube key) | no | yes |
| Cloud sync across phones | no | yes |
| Smart recipes per rolling 24 h | 3 | 40 |

A person who adds **their own Gemini key** in Settings bypasses the server AI and its daily limit, and gets the AI extras
(video fallback, workarounds, comments) for free, since they pay for their own usage. Cloud sync and unlimited recipes stay Plus.

## Safety design (why it is built this way)

- The app only ever holds the **publishable key**, which is public by design. Real protection is Row Level Security in the
  database and the checks in the `ai` function. Never add a `service_role` key or the Gemini key to the app.
- Users can read their own profile but **cannot change their plan**: there is no write policy on `profiles`.
- Cloud recipes are readable by their owner always, and writable only while the owner is on an active Plus plan.
- `ai_usage` and `consume_ai_quota` are reachable only by the server.
- If Gemini itself fails, the user's daily call is given back.
- "Delete account" removes the account and all its cloud data (Google Play requires this).
