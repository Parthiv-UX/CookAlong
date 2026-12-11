/**
 * What the cook sees when they open the app from the launcher.
 *
 * The design says Cooking Assist is "never a destination": it lives in YouTube's Share menu. So this
 * page is deliberately not a feed or a library. It explains the share flow, offers a paste-a-link
 * fallback, and keeps recently cooked recipes as a small secondary list (they work offline).
 */
import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Btn, T } from '../components/ds';
import { Icon } from '../components/icons';
import { color, font, radius } from '../theme';
import { thumbnailUrl } from '../lib/youtube';
import type { Recipe } from '../types';

type Props = {
  recipes: Recipe[];
  onSubmit: (text: string) => void;
  onOpenRecipe: (r: Recipe) => void;
  onDeleteRecipe: (id: string) => void;
  onSettings: () => void;
  onSample: () => void;
};

export function HomeScreen({ recipes, onSubmit, onOpenRecipe, onDeleteRecipe, onSettings, onSample }: Props) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const canGo = text.trim().length > 3;
  const recent = recipes.filter((r) => r.source !== 'sample').slice(0, 5);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.background }}
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32, paddingHorizontal: 20, gap: 24, maxWidth: 640, width: '100%', alignSelf: 'center' }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={s.top}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={s.appIcon}>
            <Icon name="skillet" size={16} color="#FFFFFF" />
          </View>
          <T v="label" style={{ fontSize: 15 }}>Cooking Assist</T>
        </View>
        <Pressable testID="open-settings" accessibilityRole="button" accessibilityLabel="Settings" onPress={onSettings} style={s.settings}>
          <Icon name="dots" size={22} />
        </Pressable>
      </View>

      <View style={{ gap: 8 }}>
        <T v="display" accessibilityRole="header">Cook along with any recipe video.</T>
        <T v="body" style={{ color: color.textSecondary }}>Cooking Assist turns the video into steps that wait for you, with quantities you can read from across the kitchen and your voice for when your hands are messy.</T>
      </View>

      <View style={s.howTo} accessibilityLabel="How to start: in YouTube, tap Share, then Cooking Assist.">
        <T v="label" style={{ color: color.textSecondary }}>Start from YouTube</T>
        <Step n={1} icon="play" text="Open a recipe video in YouTube" />
        <Step n={2} icon="share" text="Tap Share" />
        <Step n={3} icon="skillet" text="Choose Cooking Assist" />
      </View>

      <View style={{ gap: 10 }}>
        <T v="label" style={{ color: color.textSecondary }}>Or paste a link</T>
        <View style={s.input}>
          <TextInput
            testID="link-input"
            value={text}
            onChangeText={setText}
            placeholder="youtube.com/watch?v=…"
            placeholderTextColor="#8A8F8B"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            accessibilityLabel="YouTube link"
            onSubmitEditing={() => canGo && onSubmit(text)}
            style={s.inputText}
          />
          {text ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear" onPress={() => setText('')} hitSlop={10} style={{ padding: 6 }}>
              <Icon name="close" size={18} color={color.textSecondary} />
            </Pressable>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn type="secondary" label="Paste" onPress={async () => setText((await Clipboard.getStringAsync()) || text)} style={{ flex: 1 }} />
          <Btn testID="get-recipe" label="Cook this" iconAfter="chev" disabled={!canGo} onPress={() => onSubmit(text)} style={{ flex: 1.6 }} />
        </View>
        <Btn testID="try-sample" type="tertiary" size="small" icon="play" label="Try a demo recipe" onPress={onSample} />
      </View>

      {recent.length ? (
        <View style={{ gap: 8 }}>
          <T v="label" style={{ color: color.textSecondary }}>Cooked recently · works offline</T>
          {recent.map((r) => (
            <View key={r.id} style={s.recent}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Cook ${r.title} again`} onPress={() => onOpenRecipe(r)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Image source={{ uri: thumbnailUrl(r.videoId) }} style={s.thumb} />
                <View style={{ flex: 1 }}>
                  <T v="label" numberOfLines={2} style={{ fontSize: 15, lineHeight: 20 }}>{r.title}</T>
                  <T v="caption">{r.steps.length} steps{r.channel ? ` · ${r.channel}` : ''}</T>
                </View>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${r.title}`} onPress={() => onDeleteRecipe(r.id)} hitSlop={6} style={s.remove}>
                <Icon name="close" size={18} color={color.textSecondary} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

function Step({ n, icon, text }: { n: number; icon: 'play' | 'share' | 'skillet'; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 }}>
      <View style={s.num}>
        <T v="label" style={{ color: color.primaryInk }}>{n}</T>
      </View>
      <Icon name={icon} size={20} color={color.textSecondary} />
      <T v="bodyMedium" style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48 },
  appIcon: { width: 28, height: 28, borderRadius: 8, backgroundColor: color.primary, alignItems: 'center', justifyContent: 'center' },
  settings: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  howTo: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.divider, padding: 16, gap: 4 },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: color.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  input: { flexDirection: 'row', alignItems: 'center', backgroundColor: color.surface, borderRadius: radius.button, borderWidth: 1.5, borderColor: color.outline, paddingHorizontal: 14, minHeight: 52 },
  inputText: { flex: 1, fontFamily: font.regular, fontSize: 16, color: color.text, paddingVertical: 12 },
  recent: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: color.surface, borderRadius: radius.button, borderWidth: 1, borderColor: color.divider, padding: 8 },
  thumb: { width: 72, height: 44, borderRadius: radius.thumb, backgroundColor: color.videoBg },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
