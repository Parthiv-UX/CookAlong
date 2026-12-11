import React from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Icon, Txt } from '../components/ui';
import { colors, radius } from '../theme';
import type { Stage, StageStatus } from '../lib/pipeline';
import { thumbUrl } from '../lib/youtube';

export type StageMap = Record<Stage, StageStatus | 'pending'>;

const LABELS: Record<Stage, { title: string; sub: string }> = {
  video: { title: 'Checking the video', sub: 'Making sure it is public and playable' },
  description: { title: 'Reading the description', sub: 'Looking for a written recipe' },
  comment: { title: "Checking the creator's comment", sub: 'Recipes are often pinned there' },
  captions: { title: 'Reading the captions', sub: 'Quicker and lighter than watching the whole video' },
  ai: { title: 'Watching and listening', sub: 'The AI follows the video and notes each step' },
  write: { title: 'Writing it down', sub: 'Ingredients, steps and timers' },
};
const ORDER: Stage[] = ['video', 'description', 'comment', 'captions', 'ai', 'write'];

export function ProcessingScreen({ stages, videoId, onCancel }: { stages: StageMap; videoId?: string; onCancel: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, gap: 20, flexGrow: 1 }}>
      {videoId ? <Image source={{ uri: thumbUrl(videoId) }} style={styles.thumb} /> : null}
      <View style={{ gap: 6 }}>
        <Txt variant="h1">Getting your recipe</Txt>
        <Txt variant="bodySoft">This usually takes 20 seconds to a minute. Long videos take longer.</Txt>
      </View>
      <Card style={{ gap: 4 }}>
        {ORDER.map((s) => {
          const st = stages[s];
          return (
            <View key={s} style={[styles.row, st === 'skipped' && { opacity: 0.5 }]} accessibilityLabel={`${LABELS[s].title}: ${st}`}>
              <View style={styles.statusIcon}>
                {st === 'active' ? <ActivityIndicator color={colors.tomato} /> : st === 'done' ? <Icon name="check-circle" size={22} color={colors.basil} /> : st === 'skipped' ? <Icon name="minus-circle" size={22} color={colors.inkFaint} /> : <Icon name="circle" size={22} color={colors.line} />}
              </View>
              <View style={{ flex: 1 }}>
                <Txt variant="body" style={{ fontFamily: st === 'active' ? 'DMSans_700Bold' : 'DMSans_500Medium' }}>{LABELS[s].title}{st === 'skipped' ? ' (skipped)' : ''}</Txt>
                {st === 'active' ? <Txt variant="caption">{LABELS[s].sub}</Txt> : null}
              </View>
            </View>
          );
        })}
      </Card>
      <View style={{ flex: 1 }} />
      <Button label="Cancel" variant="secondary" onPress={onCancel} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  thumb: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.lg, backgroundColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  statusIcon: { width: 26, alignItems: 'center' },
});
