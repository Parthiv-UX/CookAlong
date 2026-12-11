import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, Button, Card, Icon, Txt } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { checkPassword, friendlyAuthError, isEmail, normalizePhone } from '../lib/authHelpers';
import { sendPasswordReset, sendPhoneCode, setNewPassword, signInWithEmail, signInWithGoogle, signUpWithEmail, verifyPhoneCode } from '../lib/auth';

type Method = 'email' | 'phone';
type Note = { tone: 'tomato' | 'basil'; text: string } | null;

function Field(props: React.ComponentProps<typeof TextInput> & { icon: string; right?: React.ReactNode }) {
  const { icon, right, style, ...rest } = props;
  return (
    <View style={styles.field}>
      <Icon name={icon} size={18} color={colors.inkFaint} />
      <TextInput placeholderTextColor={colors.inkFaint} autoCapitalize="none" autoCorrect={false} {...rest} style={[styles.input, style]} />
      {right}
    </View>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 28, paddingBottom: insets.bottom + 32, paddingHorizontal: 22, alignItems: 'center' }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 440, gap: 18 }}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function AuthScreen() {
  const [method, setMethod] = useState<Method>('email');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);

  const fail = (e: unknown) => setNote({ tone: 'tomato', text: friendlyAuthError(e) });

  const google = async () => {
    setNote(null);
    setBusy('google');
    const r = await signInWithGoogle();
    setBusy(null);
    if (!r.ok && (r.error as Error)?.message !== 'cancelled') fail(r.error);
  };

  const submitEmail = async () => {
    setNote(null);
    if (!isEmail(email)) return setNote({ tone: 'tomato', text: 'Enter a valid email address.' });
    if (mode === 'up') {
      const c = checkPassword(password);
      if (!c.ok) return setNote({ tone: 'tomato', text: c.message! });
    } else if (!password) return setNote({ tone: 'tomato', text: 'Enter your password.' });
    setBusy('email');
    const r = mode === 'up' ? await signUpWithEmail(email, password) : await signInWithEmail(email, password);
    setBusy(null);
    if (!r.ok) return fail(r.error);
    if (mode === 'up' && r.needsEmailConfirm) {
      setNote({ tone: 'basil', text: 'Almost there. We sent a link to your email. Open it on this phone to finish, then sign in.' });
      setMode('in');
    }
  };

  const forgot = async () => {
    setNote(null);
    if (!isEmail(email)) return setNote({ tone: 'tomato', text: 'Type your email above first, then tap Forgot password.' });
    setBusy('reset');
    const r = await sendPasswordReset(email);
    setBusy(null);
    if (!r.ok) return fail(r.error);
    setNote({ tone: 'basil', text: 'We sent a reset link to your email. Open it on this phone.' });
  };

  const sendCode = async () => {
    setNote(null);
    const e164 = normalizePhone(phone);
    if (!e164) return setNote({ tone: 'tomato', text: 'Enter a valid mobile number, for example 98765 43210.' });
    setBusy('code');
    const r = await sendPhoneCode(e164);
    setBusy(null);
    if (!r.ok) return fail(r.error);
    setSentTo(e164);
    setCode('');
    setNote({ tone: 'basil', text: `We sent a 6-digit code to ${e164}.` });
  };

  const verify = async () => {
    setNote(null);
    if (!sentTo) return;
    if (code.trim().length < 4) return setNote({ tone: 'tomato', text: 'Enter the code from the text message.' });
    setBusy('verify');
    const r = await verifyPhoneCode(sentTo, code);
    setBusy(null);
    if (!r.ok) fail(r.error);
  };

  return (
    <Shell>
      <View style={{ alignItems: 'center', gap: 10, marginBottom: 4 }}>
        <View style={styles.logo}>
          <Icon name="play" size={26} color={colors.white} />
        </View>
        <Txt variant="hero" style={{ textAlign: 'center' }}>Cook along with{'\n'}any recipe video</Txt>
        <Txt variant="bodySoft" style={{ textAlign: 'center' }}>Sign in to get recipes from YouTube, and keep them safe.</Txt>
      </View>

      <Button testID="google" label="Continue with Google" icon="globe" variant="secondary" loading={busy === 'google'} onPress={google} />

      <View style={styles.divider}>
        <View style={styles.line} />
        <Txt variant="caption">or</Txt>
        <View style={styles.line} />
      </View>

      <View style={styles.segment}>
        {(['email', 'phone'] as Method[]).map((m) => (
          <Pressable key={m} onPress={() => { setMethod(m); setNote(null); }} accessibilityRole="tab" accessibilityState={{ selected: method === m }} style={[styles.segBtn, method === m && styles.segOn]}>
            <Icon name={m === 'email' ? 'mail' : 'smartphone'} size={16} color={method === m ? colors.white : colors.inkSoft} />
            <Txt variant="body" style={{ fontFamily: fonts.bold, fontSize: 14, color: method === m ? colors.white : colors.inkSoft }}>{m === 'email' ? 'Email' : 'Phone'}</Txt>
          </Pressable>
        ))}
      </View>

      <Card style={{ gap: 12 }}>
        {method === 'email' ? (
          <>
            <Field testID="email" icon="mail" placeholder="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" />
            <Field
              testID="password"
              icon="lock"
              placeholder={mode === 'up' ? 'Choose a password (8+ characters)' : 'Password'}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPw}
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
              right={
                <Pressable onPress={() => setShowPw(!showPw)} hitSlop={10} accessibilityLabel={showPw ? 'Hide password' : 'Show password'}>
                  <Icon name={showPw ? 'eye-off' : 'eye'} size={18} color={colors.inkFaint} />
                </Pressable>
              }
            />
            {note ? <Banner tone={note.tone} icon={note.tone === 'basil' ? 'check-circle' : 'alert-circle'}>{note.text}</Banner> : null}
            <Button testID="submit-email" label={mode === 'up' ? 'Create my account' : 'Sign in'} loading={busy === 'email'} onPress={submitEmail} />
            <View style={styles.rowBetween}>
              <Button label={mode === 'up' ? 'I already have an account' : 'New here? Create account'} variant="ghost" small onPress={() => { setMode(mode === 'up' ? 'in' : 'up'); setNote(null); }} />
              {mode === 'in' ? <Button label="Forgot password?" variant="ghost" small loading={busy === 'reset'} onPress={forgot} /> : null}
            </View>
          </>
        ) : !sentTo ? (
          <>
            <Field testID="phone" icon="smartphone" placeholder="Mobile number (+91 for India)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
            {note ? <Banner tone={note.tone} icon={note.tone === 'basil' ? 'check-circle' : 'alert-circle'}>{note.text}</Banner> : null}
            <Button testID="send-code" label="Text me a code" icon="send" loading={busy === 'code'} onPress={sendCode} />
            <Txt variant="caption">We will text you a one-time code. Message and data rates may apply.</Txt>
          </>
        ) : (
          <>
            <Field testID="otp" icon="key" placeholder="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={8} autoComplete="sms-otp" />
            {note ? <Banner tone={note.tone} icon={note.tone === 'basil' ? 'check-circle' : 'alert-circle'}>{note.text}</Banner> : null}
            <Button testID="verify-code" label="Verify and continue" loading={busy === 'verify'} onPress={verify} />
            <View style={styles.rowBetween}>
              <Button label="Change number" variant="ghost" small onPress={() => { setSentTo(null); setNote(null); }} />
              <Button label="Send a new code" variant="ghost" small loading={busy === 'code'} onPress={sendCode} />
            </View>
          </>
        )}
      </Card>

      <Txt variant="caption" style={{ textAlign: 'center', color: colors.inkFaint }}>
        Your recipes stay on your phone. Plus users can also keep them in the cloud.
      </Txt>
    </Shell>
  );
}

/** Shown after someone opens the password-reset link from their email. */
export function NewPasswordScreen({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const save = async () => {
    const c = checkPassword(pw);
    if (!c.ok) return setNote({ tone: 'tomato', text: c.message! });
    setBusy(true);
    const r = await setNewPassword(pw);
    setBusy(false);
    if (!r.ok) return setNote({ tone: 'tomato', text: friendlyAuthError(r.error) });
    onDone();
  };

  return (
    <Shell>
      <Txt variant="h1">Choose a new password</Txt>
      <Card style={{ gap: 12 }}>
        <Field testID="new-password" icon="lock" placeholder="New password (8+ characters)" value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" />
        {note ? <Banner tone={note.tone} icon="alert-circle">{note.text}</Banner> : null}
        <Button label="Save password" loading={busy} onPress={save} />
      </Card>
    </Shell>
  );
}

const styles = StyleSheet.create({
  logo: { width: 60, height: 60, borderRadius: 20, backgroundColor: colors.tomato, alignItems: 'center', justifyContent: 'center' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { flex: 1, height: 1, backgroundColor: colors.line },
  segment: { flexDirection: 'row', backgroundColor: colors.line, borderRadius: radius.pill, padding: 4, gap: 4 },
  segBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 42, borderRadius: radius.pill },
  segOn: { backgroundColor: colors.tomato },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bg, borderRadius: radius.card, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 14, minHeight: 52 },
  input: { flex: 1, fontFamily: fonts.body, fontSize: 16, color: colors.ink, paddingVertical: 10, outlineStyle: 'none' } as never,
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' },
});
