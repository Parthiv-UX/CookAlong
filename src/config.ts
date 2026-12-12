/**
 * Public connection details for the Cooking Assist backend (Supabase project "CookAlong", owned by Parthiv).
 * The publishable key is MEANT to be public: it only identifies the project. What users can do is
 * enforced by Row Level Security in the database and by the `ai` edge function, never by this key.
 * Never put a service_role key or the Gemini key in this file.
 */
export const SUPABASE_URL = 'https://omuodaumxaemueskrqxo.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_R0wFhnBn5MdfUhi2XB2ddg_X0Zyl3Mu';

/** Shown on the paywall while the server price list is not available (the real prices and the UPI ID come from the server). */
export const PLUS_PRICE = { monthly: '₹99', yearly: '₹799', founding: '₹69' };

/**
 * Public website: the docs/ folder, published from the public repo Parthiv-UX/cookalong-site: landing page with the APK download, privacy policy.
 * Change this if the repository or the product name changes.
 */
export const SITE_URL = 'https://parthiv-ux.github.io/cookalong-site/';
export const PRIVACY_URL = `${SITE_URL}privacy.html`;
/** Set before launch (also in docs/privacy.html). Empty = hidden in the app. */
export const SUPPORT_EMAIL = '';
