/** UPI payment helpers. Pure, so they can be tested without a phone. */

export type PlanCode = 'month' | 'year' | 'founding';
export type PayOption = { plan: PlanCode; amount: number; label: string };
export type PayOptions = { enabled: boolean; upiId?: string; payeeName?: string; options: PayOption[] };

const PLAN_CODES: PlanCode[] = ['month', 'year', 'founding'];

/** Read the answer of the `get_pay_options` database function defensively. Anything odd means "payments off". */
export function parsePayOptions(raw: unknown): PayOptions {
  const r = (raw ?? {}) as Record<string, any>;
  const options: PayOption[] = Array.isArray(r.options)
    ? r.options
        .filter((o: any) => o && PLAN_CODES.includes(o.plan) && Number.isInteger(o.amount) && o.amount > 0)
        .map((o: any) => ({ plan: o.plan as PlanCode, amount: o.amount as number, label: String(o.label ?? '') }))
    : [];
  const upiId = typeof r.upiId === 'string' ? r.upiId.trim() : '';
  if (r.enabled !== true || !validUpiId(upiId) || options.length === 0) return { enabled: false, options: [] };
  return { enabled: true, upiId, payeeName: typeof r.payeeName === 'string' && r.payeeName ? r.payeeName : 'Cookalong', options };
}

export function validUpiId(s: string): boolean {
  return /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(s);
}

/** upi://pay deep link that opens the person's UPI app (GPay, PhonePe, Paytm, BHIM...) with everything filled in. */
export function buildUpiLink(p: { upiId: string; payeeName: string; amount: number; note: string }): string {
  const enc = (v: string) => encodeURIComponent(v);
  return `upi://pay?pa=${enc(p.upiId).replace(/%40/g, '@')}&pn=${enc(p.payeeName)}&am=${p.amount.toFixed(2)}&cu=INR&tn=${enc(p.note)}`;
}

const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L: easy to read out and to match
/** A short code that goes in the payment note so the owner can find the payment in the bank app. */
export function makeRef(random: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += REF_ALPHABET[Math.floor(random() * REF_ALPHABET.length)];
  return s;
}

/** People paste IDs with spaces or a label; keep only letters and digits. */
export function cleanUtr(input: string): string {
  return input.replace(/[^A-Za-z0-9]/g, '');
}
export function isValidUtr(s: string): boolean {
  return /^[A-Za-z0-9]{8,30}$/.test(s);
}

export function noteFor(ref: string): string {
  return `Cookalong Plus ${ref}`;
}

/** Plain-English text for every answer `submit_payment` can give. */
export function submitMessage(status: string): { ok: boolean; text: string } {
  switch (status) {
    case 'ok':
      return { ok: true, text: 'Thank you! We check each payment by hand, so Plus switches on once we have confirmed it. Tap "refresh my plan" in a little while.' };
    case 'utr_used':
      return { ok: false, text: 'That transaction ID has already been used. Check the ID in your UPI app and try again.' };
    case 'bad_utr':
      return { ok: false, text: 'That does not look like a UPI transaction ID. It is 12 or more letters and numbers, shown in your UPI app after paying.' };
    case 'too_many_pending':
      return { ok: false, text: 'You already have 3 payments waiting to be checked. Please wait until they are confirmed.' };
    case 'disabled':
      return { ok: false, text: 'Payments are not open yet. Please try again later.' };
    case 'bad_plan':
      return { ok: false, text: 'That plan is not available any more. Close this screen and open it again.' };
    default:
      return { ok: false, text: 'Could not send your payment details. Check your internet and try again.' };
  }
}

export const formatInr = (n: number) => `₹${n}`;

/** Percentage saved by the yearly plan against 12 monthly payments (undefined when there is no monthly option to compare). */
export function yearlySavings(options: PayOption[]): number | undefined {
  const m = options.find((o) => o.plan === 'month');
  const y = options.find((o) => o.plan === 'year');
  if (!m || !y) return undefined;
  const pct = Math.round((1 - y.amount / (12 * m.amount)) * 100);
  return pct > 0 ? pct : undefined;
}
