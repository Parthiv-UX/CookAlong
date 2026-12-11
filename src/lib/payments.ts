import { supabase } from './supabase';
import { parsePayOptions, type PayOptions, type PlanCode } from './upi';

/** Prices and the UPI ID come from the server, so they can change without a new app. */
export async function fetchPayOptions(): Promise<PayOptions> {
  const { data, error } = await supabase.rpc('get_pay_options');
  if (error) return { enabled: false, options: [] };
  return parsePayOptions(data);
}

/** "I paid": the server records it as pending until the owner confirms it in the bank app. */
export async function submitPayment(plan: PlanCode, utr: string, ref: string): Promise<string> {
  const { data, error } = await supabase.rpc('submit_payment', { p_plan: plan, p_utr: utr, p_ref: ref });
  if (error || !data) return 'error';
  return String((data as { status?: string }).status ?? 'error');
}

export type MyPayment = { id: number; plan: PlanCode; amount_inr: number; status: 'pending' | 'approved' | 'rejected'; created_at: string };

export async function fetchMyPayments(): Promise<MyPayment[]> {
  const { data, error } = await supabase.from('payments').select('id, plan, amount_inr, status, created_at').order('created_at', { ascending: false }).limit(10);
  if (error || !data) return [];
  return data as MyPayment[];
}
