/** Pure helpers for the sign-in screens (kept free of any network or React Native code so they can be tested). */

/** Turn what a person typed into +<country><number>. Bare 10-digit numbers are treated as Indian (+91). */
export function normalizePhone(input: string, defaultCode = '91'): string | null {
  const raw = input.trim();
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return null;
  let e164: string;
  if (raw.startsWith('+')) e164 = digits;
  else if (raw.startsWith('00')) e164 = digits.slice(2);
  else if (digits.length === 10) e164 = defaultCode + digits;
  else if (digits.length === 11 && digits.startsWith('0')) e164 = defaultCode + digits.slice(1);
  else e164 = digits;
  return e164.length >= 11 && e164.length <= 15 ? '+' + e164 : null;
}

export function isEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
}

export type PasswordCheck = { ok: boolean; message?: string };
export function checkPassword(p: string): PasswordCheck {
  if (p.length < 8) return { ok: false, message: 'Use at least 8 characters.' };
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return { ok: false, message: 'Mix letters and at least one number.' };
  return { ok: true };
}

/** Plain-English text for the errors the sign-in service can return. Never shows raw technical text first. */
export function friendlyAuthError(e: unknown): string {
  const msg = String((e as { message?: string })?.message ?? e ?? '').toLowerCase();
  const status = (e as { status?: number })?.status;
  if (msg.includes('invalid login credentials')) return 'That email and password do not match. Check them, or use "Forgot password".';
  if (msg.includes('email not confirmed')) return 'Please confirm your email first. We sent you a link.';
  if (msg.includes('already registered') || msg.includes('already been registered')) return 'That email already has an account. Try signing in instead.';
  if (msg.includes('rate limit') || msg.includes('too many') || status === 429) return 'Too many tries for now. Please wait a few minutes and try again.';
  if (msg.includes('otp') && (msg.includes('expired') || msg.includes('invalid'))) return 'That code is wrong or has expired. Ask for a new one.';
  if (msg.includes('sms') || msg.includes('phone provider') || msg.includes('unsupported phone')) return 'Phone sign-in is not switched on yet. Please use email or Google for now.';
  if (msg.includes('provider is not enabled') || msg.includes('unsupported provider')) return 'Google sign-in is not switched on yet. Please use email for now.';
  if (msg.includes('password') && msg.includes('weak')) return 'That password is too easy to guess. Try a longer one.';
  if (msg.includes('network') || msg.includes('failed to fetch') || msg.includes('fetch failed')) return 'No internet connection. Check it and try again.';
  return 'Something went wrong signing in. Please try again.';
}
