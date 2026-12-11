import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Button, Card, Icon, IconButton, Pill, Txt } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { thumbUrl } from '../lib/youtube';
import { FREE_RECIPE_LIMIT, savedCount, type AccountStatus } from '../lib/plan';
import type { Recipe } from '../types';

type Props = {
  recipes: Recipe[];
  status: AccountStatus;
  initialText?: string;
  onUpgrade: () => void;
  onSubmit: (text: string) => void;
  onOpenRecipe: (r: Recipe) => void;
  onDeleteRecipe: (id: string) => void;
  onSettings: () => void;
  onSample: () => void;
};

export function HomeScreen({ recipes, status, onUpgrade, initialText = '', onSubmit, onOpenRecipe, onDeleteRecipe, onSettings, onSample }: Props) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(initialText);
  const canGo = text.trim().length > 3;
  const isPlus = status.plan === 'paid';
  const saved = savedCount(recipes);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
      <View style={styles.topRow}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Icon name="play" size={14} color={colors.white} />
          </View>
          <Txt variant="h2" style={{ fontFamily: fonts.displayBold }}>Cookalong</Txt>
          {isPlus ? <Pill label="Plus" tone="basil" icon="star" /> : null}
        </View>
        <IconButton name="settings" label="Settings" onPress={onSettings} testID="open-settings" />
      </View>

      <View style={{ gap: 8, marginTop: 4 }}>
        <Txt variant="hero">Paste a cooking video.{'\n'}Cook it step by step.</Txt>
        <Txt variant="bodySoft">The video pauses when it is your turn, and starts again when you are ready.</Txt>
      </View>

      <Card style={{ gap: 12 }}>
        <View style={styles.inputWrap}>
          <Icon name="link-2" size={18} color={colors.inkFaint} />
          <TextInput
            testID="link-input"
            value={text}
            onChangeText={setText}
            placeholder="Paste a YouTube link"
            placeholderTextColor={colors.inkFaint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={() => canGo && onSubmit(text)}
            style={styles.input}
          />
          {text ? (
            <Pressable accessibilityLabel="Clear" onPress={() => setText('')} hitSlop={10}>
              <Icon name="x" size={18} color={colors.inkFaint} />
            </Pressable>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Paste" icon="clipboard" variant="secondary" style={{ flex: 0.8 }} onPress={async () => setText((await Clipboard.getStringAsync()) || text)} />
          <Button testID="get-recipe" label="Get the recipe" icon="arrow-right" style={{ flex: 1.6 }} disabled={!canGo} onPress={() => onSubmit(text)} />
        </View>
        <Txt variant="caption">Tip: in YouTube tap Share, then choose Cookalong.</Txt>
      </Card>

      {isPlus ? (
        <View style={styles.planRow}>
          <Icon name="cloud" size={16} color={colors.basil} />
          <Txt variant="caption" style={{ color: colors.basil, fontFamily: fonts.bold }}>Plus: your recipes are saved in the cloud</Txt>
        </View>
      ) : (
        <Pressable onPress={onUpgrade} accessibilityRole="button" accessibilityLabel="See Cookalong Plus" style={styles.shelf}>
          <View style={{ flex: 1, gap: 6 }}>
            <Txt variant="label">Free plan · {Math.min(saved, FREE_RECIPE_LIMIT)} of {FREE_RECIPE_LIMIT} recipes on this phone</Txt>
            <View style={styles.meter}>
              <View style={[styles.meterFill, { width: `${Math.min(100, (saved / FREE_RECIPE_LIMIT) * 100)}%`, backgroundColor: saved >= FREE_RECIPE_LIMIT ? colors.tomato : colors.basil }]} />
            </View>
          </View>
          <View style={styles.upgradeChip}>
            <Icon name="star" size={13} color={colors.white} />
            <Txt variant="caption" style={{ color: colors.white, fontFamily: fonts.bold }}>Plus</Txt>
          </View>
        </Pressable>
      )}

      <View style={{ gap: 10 }}>
        <View style={styles.sectionHead}>
          <Txt variant="label">Your recipes</Txt>
          <Button label="Try a sample" variant="ghost" small icon="zap" onPress={onSample} testID="try-sample" />
        </View>
        {recipes.length === 0 ? (
          <Card style={{ alignItems: 'center', gap: 6, paddingVertical: 28 }}>
            <Icon name="book-open" size={26} color={colors.inkFaint} />
            <Txt variant="bodySoft" style={{ textAlign: 'center' }}>Recipes you open are saved here so you can cook them again without internet.</Txt>
          </Card>
        ) : (
          recipes.map((r) => (
            <Pressable key={r.id} onPress={() => onOpenRecipe(r)} accessibilityRole="button" accessibilityLabel={`Open ${r.title}`} style={({ pressed }) => [styles.recipeRow, pressed && { opacity: 0.85 }]}>
              <Image source={{ uri: thumbUrl(r.videoId) }} style={styles.thumb} />
              <View style={{ flex: 1, gap: 4 }}>
                <Txt variant="body" numberOfLines={2} style={{ fontFamily: fonts.bold }}>{r.title}</Txt>
                <Txt variant="caption" numberOfLines={1}>{r.channel ?? 'YouTube'}</Txt>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pill label={`${r.steps.length} steps`} />
                  {r.hasTiming ? <Pill label="Synced video" tone="basil" icon="play-circle" /> : <Pill label="Manual steps" tone="saffron" />}
                </View>
              </View>
              <IconButton name="trash-2" label={`Delete ${r.title}`} color={colors.inkFaint} size={18} onPress={() => onDeleteRecipe(r.id)} />
            </Pressable>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 28, height: 28, borderRadius: 9, backgroundColor: colors.tomato, alignItems: 'center', justifyContent: 'center' },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bg, borderRadius: radius.md, paddingHorizontal: 14, minHeight: 52, borderWidth: 1.5, borderColor: colors.line },
  input: { flex: 1, fontFamily: fonts.body, fontSize: 16, color: colors.ink, paddingVertical: 12, outlineStyle: 'none' } as never,
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recipeRow: { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, padding: 10, borderWidth: 1, borderColor: colors.line },
  thumb: { width: 96, height: 72, borderRadius: radius.sm, backgroundColor: colors.line },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.basilTint, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  shelf: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14 },
  meter: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  meterFill: { height: 8, borderRadius: 4 },
  upgradeChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.tomato, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8 },
});
