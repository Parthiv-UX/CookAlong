import React, { useState } from 'react';
import { Alert, Linking, ScrollView, Share, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, Button, Card, Icon, IconButton, Pill, Txt } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { testGeminiKey } from '../lib/gemini';
import { ERROR_COPY, toAppError } from '../lib/errors';
import { DEFAULT_MODEL, type Settings } from '../types';
import { smartLeft, type AccountStatus } from '../lib/plan';
import { PRIVACY_URL, SITE_URL } from '../config';

type Props = {
  settings: Settings;
  onSave: (s: Settings) => Promise<void>;
  onBack: () => void;
  onClearRecipes: () => Promise<void>;
  account: { label: string };
  /** True only for a leftover guest session; the app shows the sign-in screen before Settings in that case. */
  anonymous: boolean;
  onSignIn: () => void;
  status: AccountStatus;
  onUpgrade: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
};

export function SettingsScreen({ settings, onSave, onBack, onClearRecipes, account, anonymous, onSignIn, status, onUpgrade, onSignOut, onDeleteAccount }: Props) {
  const insets = useSafeAreaInsets();
  const [s, setS] = useState<Settings>(settings);
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<{ state: 'idle' | 'busy' | 'ok' | 'bad'; msg?: string }>({ state: 'idle' });
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify(settings);

  const runTest = async () => {
    setTest({ state: 'busy' });
    try {
      await testGeminiKey(s.geminiKey.trim(), s.geminiModel.trim() || DEFAULT_MODEL);
      setTest({ state: 'ok', msg: 'Google accepted the key.' });
    } catch (e) {
      const err = toAppError(e);
      setTest({ state: 'bad', msg: `${ERROR_COPY[err.code].title}${err.detail ? ` (${err.detail})` : ''}` });
    }
  };

  const save = async () => {
    await onSave({ ...s, geminiKey: s.geminiKey.trim(), youtubeKey: s.youtubeKey.trim(), geminiModel: s.geminiModel.trim() || DEFAULT_MODEL });
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 130, paddingHorizontal: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ marginLeft: -10 }}>
          <IconButton name="arrow-left" label="Back" onPress={onBack} testID="settings-back" />
        </View>
        <Txt variant="h1">Settings</Txt>

        <Card style={{ gap: 12 }}>
          <View style={styles.head}>
            <Icon name="user" size={18} color={colors.tomato} />
            <Txt variant="h2">Account & plan</Txt>
          </View>
          <Txt variant="body" numberOfLines={1} style={{ fontFamily: fonts.bold }}>{account.label}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {status.plan === 'paid' ? <Pill label="Cooking Assist Plus" tone="basil" icon="star" /> : <Pill label="Free plan" />}
            <Txt variant="caption">{smartLeft(status)} of {status.limit} smart recipes left today</Txt>
          </View>
          {status.plan === 'paid' ? (
            <Txt variant="caption">Your recipes are saved in the cloud and appear on every phone you sign in on.</Txt>
          ) : (
            <Button label="See Cooking Assist Plus" icon="star" small onPress={onUpgrade} testID="open-paywall" />
          )}
          {anonymous ? (
            <>
              <Txt variant="caption">Sign in to keep your daily recipes and Plus.</Txt>
              <Button label="Sign in" icon="log-in" variant="secondary" small onPress={onSignIn} testID="sign-in" />
            </>
          ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Button label="Sign out" icon="log-out" variant="secondary" small style={{ flexGrow: 1, flexBasis: 150 }} onPress={onSignOut} testID="sign-out" />
            <Button label="Delete account" icon="trash-2" variant="danger" small style={{ flexGrow: 1, flexBasis: 150 }} onPress={() => Alert.alert('Delete your account?', 'This permanently deletes your account and any recipes saved in the cloud. Recipes on this phone stay until you delete them. This cannot be undone.', [{ text: 'Keep my account', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: onDeleteAccount }])} />
          </View>
          )}
        </Card>

        <Card style={{ gap: 12 }}>
          <View style={styles.head}>
            <Icon name="cpu" size={18} color={colors.tomato} />
            <Txt variant="h2">Your own Gemini key (optional)</Txt>
          </View>
          <Txt variant="bodySoft">Cooking Assist already includes the AI. If you add your own free Gemini key, new recipes use your key instead, with no daily limit from us (Google gives each free key its own daily allowance). Most people never need this.</Txt>
          <View style={{ gap: 6 }}>
            <Txt variant="label">1. Get a key</Txt>
            <Button label="Open Google AI Studio" icon="external-link" variant="secondary" small onPress={() => void Linking.openURL('https://aistudio.google.com/apikey')} />
            <Txt variant="caption">Sign in, tap Create API key, copy it.</Txt>
          </View>
          <View style={{ gap: 6 }}>
            <Txt variant="label">2. Paste it here</Txt>
            <View style={styles.field}>
              <TextInput maxFontSizeMultiplier={1.4} testID="gemini-key" value={s.geminiKey} onChangeText={(v) => setS({ ...s, geminiKey: v })} placeholder="AIza…" placeholderTextColor={colors.inkFaint} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} style={styles.input} />
              <IconButton name={show ? 'eye-off' : 'eye'} label={show ? 'Hide key' : 'Show key'} onPress={() => setShow(!show)} size={18} />
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Txt variant="label">Model</Txt>
            <View style={styles.field}>
              <TextInput maxFontSizeMultiplier={1.4} value={s.geminiModel} onChangeText={(v) => setS({ ...s, geminiModel: v })} placeholder={DEFAULT_MODEL} placeholderTextColor={colors.inkFaint} autoCapitalize="none" autoCorrect={false} style={styles.input} />
            </View>
            <Txt variant="caption">Leave as is unless Google renames it. The free plan only includes some models.</Txt>
          </View>
          <Button testID="test-key" label="Test key" icon="check-circle" variant="secondary" small loading={test.state === 'busy'} disabled={!s.geminiKey.trim()} onPress={runTest} />
          {test.state === 'ok' ? <Banner tone="basil" icon="check-circle">{test.msg}</Banner> : null}
          {test.state === 'bad' ? <Banner tone="tomato" icon="alert-circle">{test.msg}</Banner> : null}
        </Card>

        <Card style={{ gap: 12 }}>
          <View style={styles.head}>
            <Icon name="youtube" size={18} color={colors.tomato} />
            <Txt variant="h2">YouTube key (optional, Plus)</Txt>
          </View>
          <Txt variant="bodySoft">Lets me read the video description and the creator's own comments, which often hold exact amounts. Free, but takes a few minutes to set up. Part of Plus, or free if you use your own Gemini key.</Txt>
          <Button label="How to get a YouTube Data API key" icon="external-link" variant="secondary" small onPress={() => void Linking.openURL('https://developers.google.com/youtube/v3/getting-started')} />
          <View style={styles.field}>
            <TextInput maxFontSizeMultiplier={1.4} testID="youtube-key" value={s.youtubeKey} onChangeText={(v) => setS({ ...s, youtubeKey: v })} placeholder="AIza…" placeholderTextColor={colors.inkFaint} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} style={styles.input} />
          </View>
        </Card>

        <Card style={{ gap: 12 }}>
          <View style={[styles.head, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>
              <Txt variant="body" style={{ fontFamily: fonts.bold }}>Keep screen on while cooking</Txt>
              <Txt variant="caption">So your hands stay free.</Txt>
            </View>
            <Switch value={s.keepAwake} onValueChange={(v) => setS({ ...s, keepAwake: v })} thumbColor={colors.white} trackColor={{ true: colors.basil, false: colors.line }} accessibilityLabel="Keep screen on while cooking" />
          </View>
        </Card>

        <Card style={{ gap: 12 }}>
          <View style={[styles.head, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>
              <Txt variant="body" style={{ fontFamily: fonts.bold }}>Read captions first (saves tokens)</Txt>
              <Txt variant="caption">Only matters with your own Gemini key (the shared AI always reads captions first). Sends Gemini the captions as text instead of the whole video, which uses far less of your quota. This reads YouTube's captions through an unofficial route, so it could stop working if YouTube changes it.</Txt>
            </View>
            <Switch testID="use-transcript" value={s.useTranscript} onValueChange={(v) => setS({ ...s, useTranscript: v })} thumbColor={colors.white} trackColor={{ true: colors.basil, false: colors.line }} accessibilityLabel="Read captions first" />
          </View>
        </Card>

        <Banner tone="basil" icon="lock" title="What is sent where">
          You sign in once with Google or email, so your daily allowance and Plus stay with you if you reinstall. When you add a video, its public captions (or its link) go through Cooking Assist's server to Google's Gemini AI, and the finished recipe is kept so the next cook of that video gets it instantly. On Google's free AI plan Google may use that text to improve its products. Your voice is understood by your phone's own speech service and never sent to us; the microphone is on only while Hands-free is on. Keys you add stay in this phone's secure storage.
        </Banner>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Privacy policy" icon="file-text" variant="secondary" small style={{ flex: 1 }} onPress={() => void Linking.openURL(PRIVACY_URL)} testID="open-privacy" />
          <Button
            label="Tell a friend"
            icon="share-2"
            variant="secondary"
            small
            style={{ flex: 1 }}
            testID="share-app"
            onPress={() => void Share.share({ message: `I cook along with YouTube recipes using Cooking Assist: steps that wait for you, big quantities, and "Hey Cook" voice. Get it free: ${SITE_URL}` })}
          />
        </View>

        <Button label="Delete all saved recipes" icon="trash-2" variant="danger" small onPress={onClearRecipes} />
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
        <Button testID="save-settings" label={saved ? 'Saved' : 'Save'} icon={saved ? 'check' : undefined} variant={saved ? 'basil' : 'primary'} disabled={!dirty && !saved} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  field: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg, borderRadius: radius.card, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 12, minHeight: 48 },
  input: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.ink, paddingVertical: 10, outlineStyle: 'none' } as never,
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.line },
});
