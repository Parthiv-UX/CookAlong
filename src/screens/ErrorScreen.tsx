import React from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Icon, Txt } from '../components/ui';
import { colors } from '../theme';
import { ERROR_COPY, type AppError, type ErrorAction } from '../lib/errors';
import { watchUrl } from '../lib/youtube';

type Props = { error: AppError; onTryAnother: () => void; onRetry: () => void; onSettings: () => void; onUpgrade: () => void };

const TONES = {
  warn: { bg: colors.saffronTint, fg: '#8A5F08' },
  bad: { bg: colors.tomatoTint, fg: colors.tomatoDark },
  info: { bg: colors.basilTint, fg: colors.basil },
};

export function ErrorScreen({ error, onTryAnother, onRetry, onSettings, onUpgrade }: Props) {
  const insets = useSafeAreaInsets();
  const copy = ERROR_COPY[error.code];
  const tone = TONES[copy.tone];
  const label: Record<ErrorAction, { label: string; icon: string; run: () => void }> = {
    'try-another': { label: 'Try another video', icon: 'arrow-left', run: onTryAnother },
    retry: { label: 'Try again', icon: 'refresh-cw', run: onRetry },
    'open-settings': { label: 'Open Settings', icon: 'settings', run: onSettings },
    upgrade: { label: 'See Cookalong Plus', icon: 'star', run: onUpgrade },
    'open-youtube': { label: 'Open on YouTube', icon: 'external-link', run: () => error.videoId && void Linking.openURL(watchUrl(error.videoId)) },
  };
  const actions = copy.actions.filter((a) => a !== 'open-youtube' || error.videoId);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24, paddingHorizontal: 22, gap: 20, flexGrow: 1 }}>
      <View style={[styles.bubble, { backgroundColor: tone.bg }]}>
        <Icon name={copy.icon} size={32} color={tone.fg} />
      </View>
      <View style={{ gap: 10 }}>
        <Txt variant="h1" testID="error-title">{copy.title}</Txt>
        <Txt variant="body" style={{ color: colors.inkSoft }}>{copy.message}</Txt>
      </View>
      {copy.tips.length ? (
        <Card style={{ gap: 10 }}>
          <Txt variant="label">What you can do</Txt>
          {copy.tips.map((t) => (
            <View key={t} style={{ flexDirection: 'row', gap: 10 }}>
              <Icon name="chevron-right" size={18} color={colors.tomato} />
              <Txt variant="bodySoft" style={{ flex: 1 }}>{t}</Txt>
            </View>
          ))}
        </Card>
      ) : null}
      <View style={{ flex: 1 }} />
      <View style={{ gap: 10 }}>
        {actions.map((a, i) => (
          <Button key={a} label={label[a].label} icon={label[a].icon} variant={i === 0 ? 'primary' : 'secondary'} onPress={label[a].run} />
        ))}
      </View>
      <Txt variant="caption" style={{ textAlign: 'center', color: colors.inkFaint }} selectable>
        Error code: {error.code}
        {error.detail ? ` · ${error.detail}` : ''}
      </Txt>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bubble: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
});
