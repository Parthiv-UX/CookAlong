import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

/** Where the sign-in service sends people back to: cookalong://auth-callback (must be allowed in Supabase → Auth → URL configuration). */
export const redirectTo = () => Linking.createURL('auth-callback');

export type AuthResult = { ok: true; needsEmailConfirm?: boolean } | { ok: false; error: unknown };

const wrap = async (fn: () => Promise<AuthResult>): Promise<AuthResult> => {
  try {
    return await fn();
  } catch (error) {
    return { ok: false, error };
  }
};

export const signUpWithEmail = (email: string, password: string) =>
  wrap(async () => {
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirectTo() } });
    if (error) return { ok: false, error };
    // No session yet = the project asks people to confirm their email first.
    return { ok: true, needsEmailConfirm: !data.session };
  });

export const signInWithEmail = (email: string, password: string) =>
  wrap(async () => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return error ? { ok: false, error } : { ok: true };
  });

export const sendPasswordReset = (email: string) =>
  wrap(async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectTo() });
    return error ? { ok: false, error } : { ok: true };
  });

export const setNewPassword = (password: string) =>
  wrap(async () => {
    const { error } = await supabase.auth.updateUser({ password });
    return error ? { ok: false, error } : { ok: true };
  });

export const sendPhoneCode = (phoneE164: string) =>
  wrap(async () => {
    const { error } = await supabase.auth.signInWithOtp({ phone: phoneE164 });
    return error ? { ok: false, error } : { ok: true };
  });

export const verifyPhoneCode = (phoneE164: string, token: string) =>
  wrap(async () => {
    const { error } = await supabase.auth.verifyOtp({ phone: phoneE164, token: token.trim(), type: 'sms' });
    return error ? { ok: false, error } : { ok: true };
  });

/** Google sign-in through the browser and back (PKCE). */
export const signInWithGoogle = () =>
  wrap(async () => {
    const to = redirectTo();
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: to, skipBrowserRedirect: true } });
    if (error || !data?.url) return { ok: false, error: error ?? new Error('provider is not enabled') };
    const res = await WebBrowser.openAuthSessionAsync(data.url, to);
    if (res.type !== 'success') return { ok: false, error: new Error('cancelled') };
    return exchangeFromUrl(res.url);
  });

const seenCodes = new Set<string>();
/** Finish a sign-in / email-confirmation / password-reset link that brought the user back to the app. */
export const exchangeFromUrl = (url: string): Promise<AuthResult> =>
  wrap(async () => {
    const u = new URL(url);
    const code = u.searchParams.get('code');
    if (!code) {
      const err = u.searchParams.get('error_description') ?? u.hash.match(/error_description=([^&]+)/)?.[1];
      return { ok: false, error: new Error(err ? decodeURIComponent(err.replace(/\+/g, ' ')) : 'no code in link') };
    }
    if (seenCodes.has(code)) return { ok: true }; // the same link can arrive twice on Android
    seenCodes.add(code);
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    return error ? { ok: false, error } : { ok: true };
  });

export const signOut = () => supabase.auth.signOut();

/** Deletes the account and everything stored for it (recipes in the cloud, usage log). */
export const deleteAccount = () =>
  wrap(async () => {
    const { error } = await supabase.rpc('delete_my_account');
    if (error) return { ok: false, error };
    await supabase.auth.signOut();
    return { ok: true };
  });
