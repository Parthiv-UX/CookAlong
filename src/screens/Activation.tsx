/**
 * Entry — Figma "01 · Entry + finish": 02 Activation sheet → 03a Preparing → 03b Ready.
 *
 * Cooking Assist is never a destination. It appears as a share target and opens as a half-height
 * sheet over the source app: no form, no account, nothing to fill in. The same sheet updates in
 * place while the recipe is prepared. No review gate: Start cooking goes straight into Cooking Mode;
 * Review steps is optional and opens the step overview.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, SheetFrame, T } from '../components/ds';
import { Icon } from '../components/icons';
import { color, radius } from '../theme';
import { ERROR_COPY, type AppError, type ErrorAction } from '../lib/errors';
import { minutesLeft } from '../lib/steps';
import { thumbnailUrl, watchUrl } from '../lib/youtube';
import type { Recipe } from '../types';
import type { Stage, StageStatus } from '../lib/pipeline';

export type StageMap = Record<Stage, StageStatus | 'pending'>;
export type SheetPhase = 'confirm' | 'preparing' | 'ready' | 'error';

type Props = {
  phase: SheetPhase;
  videoId?: string;
  title?: string;
  channel?: string;
  stages: StageMap;
  recipe?: Recipe;
  error?: AppError;
  /** Opened from the share sheet: the source app is visible behind (transparent backdrop). */
  overSource: boolean;
  onStart: () => void;
  onCancel: () => void;
  onStartCooking: () => void;
  onReview: () => void;
  onRetry: () => void;
  onSettings: () => void;
  onUpgrade: () => void;
  /** Shelf full: go to the saved-recipes list to remove one. */
  onManageRecipes: () => void;
};

export function ActivationSheet(p: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // Reveal the three "Preparing" rows one after another once the recipe is in (03a → 03b).
  const [revealed, setRevealed] = useState(0);
  useEffect(() => {
    if (!p.recipe || p.phase === 'confirm') return setRevealed(0);
    let n = 0;
    const iv = setInterval(() => {
      n += 1;
      setRevealed(n);
      if (n >= 3) clearInterval(iv);
    }, 380);
    return () => clearInterval(iv);
  }, [p.recipe, p.phase]);
  const showReady = p.phase === 'ready' && revealed >= 3;
  const title = p.recipe?.title ?? p.title;
  const channel = p.recipe?.channel ?? p.channel;

  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable
        accessibilityLabel="Cancel and go back"
        onPress={p.phase === 'preparing' ? undefined : p.onCancel}
        style={[StyleSheet.absoluteFill, { backgroundColor: p.overSource ? 'rgba(0,0,0,0.32)' : color.scrim }]}
      />
      <View style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
        <SheetFrame style={{ paddingBottom: insets.bottom + 20, maxHeight: height * 0.86, maxWidth: 600, width: '100%', alignSelf: 'center' }}>
          <ScrollView bounces={false} contentContainerStyle={{ gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={s.appIcon}>
                <Icon name="skillet" size={15} color="#FFFFFF" />
              </View>
              <T v="supporting" style={{ fontFamily: 'Inter_600SemiBold' }}>Cooking Assist</T>
            </View>

            {p.videoId ? <SourceCard videoId={p.videoId} title={title} channel={channel} /> : null}

            {p.phase === 'confirm' ? (
              <>
                <View style={{ gap: 6 }}>
                  <T v="display" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34 }}>Cook this recipe?</T>
                  <T v="body" style={{ color: color.textSecondary, fontSize: 15, lineHeight: 22 }}>Cooking Assist turns this recipe into steps you can follow at your pace.</T>
                </View>
                <Btn testID="start-assist" label="Start Cooking Assist" onPress={p.onStart} />
                <Btn type="tertiary" label="Cancel" onPress={p.onCancel} style={{ minHeight: 48 }} />
              </>
            ) : null}

            {p.phase === 'preparing' || (p.phase === 'ready' && !showReady) ? (
              <>
                <T v="section" accessibilityRole="header" style={{ fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 28 }} accessibilityLiveRegion="polite">
                  Getting your recipe ready…
                </T>
                <View style={{ gap: 2 }}>
                  <PrepRow label="Finding ingredients" done={revealed >= 1} note={p.recipe ? `${p.recipe.ingredients.length} found` : undefined} />
                  <PrepRow label="Organising steps" done={revealed >= 2} note={p.recipe ? `${p.recipe.steps.length} steps` : undefined} />
                  <PrepRow
                    label="Matching video moments"
                    done={revealed >= 3}
                    note={p.recipe ? (p.recipe.hasTiming ? `${p.recipe.steps.filter((x) => x.startSec !== undefined).length} matched` : 'Not linked') : undefined}
                  />
                </View>
                <Btn type="tertiary" label="Cancel" onPress={p.onCancel} style={{ minHeight: 48 }} />
              </>
            ) : null}

            {showReady && p.recipe ? (
              <>
                <View style={s.readyCheck}>
                  <Icon name="check" size={22} color={color.primary} />
                </View>
                <View style={{ gap: 6 }}>
                  <T v="display" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34 }} accessibilityLiveRegion="polite">
                    {p.recipe.steps.length} steps ready
                  </T>
                  <T v="body" style={{ color: color.textSecondary, fontSize: 15, lineHeight: 22 }}>
                    {readyLine(p.recipe)}
                  </T>
                </View>
                <Btn testID="start-cooking" label="Start cooking" iconAfter="chev" onPress={p.onStartCooking} />
                <Btn testID="review-steps" type="tertiary" icon="list" label="Review steps" onPress={p.onReview} style={{ minHeight: 48 }} />
              </>
            ) : null}

            {p.phase === 'error' && p.error ? <SheetError error={p.error} overSource={p.overSource} onRetry={p.onRetry} onCancel={p.onCancel} onSettings={p.onSettings} onUpgrade={p.onUpgrade} onManageRecipes={p.onManageRecipes} /> : null}
          </ScrollView>
        </SheetFrame>
      </View>
    </View>
  );
}

function readyLine(r: Recipe): string {
  const min = minutesLeft(r, 0);
  const prep = min ? `Prep takes about ${min} min. ` : '';
  if (r.embedBlocked) return `${prep}The creator doesn’t allow this video in other apps, so you’ll follow the written steps.`;
  if (!r.hasTiming) return `${prep}Steps aren’t linked to video moments, so the video plays freely.`;
  return `${prep}Each step links to its part of the video.`;
}

function SourceCard({ videoId, title, channel }: { videoId: string; title?: string; channel?: string }) {
  return (
    <View style={s.source} accessible accessibilityLabel={`${title ?? 'YouTube video'}${channel ? ', ' + channel : ''}`}>
      <View style={s.thumb}>
        <Image source={{ uri: thumbnailUrl(videoId) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <T v="label" numberOfLines={2} style={{ fontSize: 15, lineHeight: 19 }}>{title ?? 'YouTube video'}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Icon name="play" size={12} color="#E53935" />
          <T v="caption" style={{ fontFamily: 'Inter_400Regular' }}>YouTube</T>
        </View>
        {channel ? <T v="caption" numberOfLines={1} style={{ fontFamily: 'Inter_400Regular' }}>{channel}</T> : null}
      </View>
    </View>
  );
}

function PrepRow({ label, done, note }: { label: string; done: boolean; note?: string }) {
  return (
    <View style={s.prepRow} accessibilityLabel={`${label}, ${done ? 'done' : 'working'}`}>
      {done ? <Icon name="circle_check" size={22} color={color.primary} /> : <ActivityIndicator size="small" color={color.primary} style={{ width: 22 }} />}
      <T v="bodyMedium" style={{ flex: 1, fontSize: 15 }}>{label}</T>
      {done ? <T v="caption" style={{ fontFamily: 'Inter_500Medium' }}>{note}</T> : <T v="caption" style={{ color: color.saffronInk }}>Working</T>}
    </View>
  );
}

function SheetError({ error, overSource, onRetry, onCancel, onSettings, onUpgrade, onManageRecipes }: { error: AppError; overSource: boolean; onRetry: () => void; onCancel: () => void; onSettings: () => void; onUpgrade: () => void; onManageRecipes: () => void }) {
  const copy = ERROR_COPY[error.code];
  const act: Record<ErrorAction, { label: string; run: () => void }> = {
    'try-another': { label: overSource ? 'Back to YouTube' : 'Try another video', run: onCancel },
    retry: { label: 'Try again', run: onRetry },
    'open-settings': { label: 'Open Settings', run: onSettings },
    upgrade: { label: 'See Cooking Assist Plus', run: onUpgrade },
    'manage-recipes': { label: 'Choose one to remove', run: onManageRecipes },
    'open-youtube': { label: 'Open on YouTube', run: () => error.videoId && void Linking.openURL(watchUrl(error.videoId)) },
  };
  const actions = copy.actions.filter((a) => a !== 'open-youtube' || error.videoId);
  return (
    <View style={{ gap: 12 }} accessibilityLiveRegion="assertive">
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={[s.readyCheck, { backgroundColor: copy.tone === 'bad' ? '#F6E1DE' : color.saffronContainer }]}>
          <Icon name="hear" size={20} color={copy.tone === 'bad' ? color.error : color.saffronInk} />
        </View>
        <T v="section" accessibilityRole="header" style={{ flex: 1, fontFamily: 'Inter_700Bold' }}>{copy.title}</T>
      </View>
      <T v="body" style={{ color: color.textSecondary, fontSize: 15, lineHeight: 22 }}>{copy.message}</T>
      {copy.tips.slice(0, 2).map((t) => (
        <View key={t} style={{ flexDirection: 'row', gap: 8 }}>
          <Icon name="chev" size={18} color={color.primary} />
          <T v="supporting" style={{ flex: 1 }}>{t}</T>
        </View>
      ))}
      {actions.map((a, i) => (
        <Btn key={a} type={i === 0 ? 'primary' : 'secondary'} label={act[a].label} onPress={act[a].run} />
      ))}
      {!actions.includes('try-another') ? <Btn type="tertiary" label="Cancel" onPress={onCancel} /> : null}
      <T v="caption" selectable style={{ textAlign: 'center', fontFamily: 'Inter_400Regular' }}>Error code: {error.code}</T>
    </View>
  );
}

const s = StyleSheet.create({
  appIcon: { width: 24, height: 24, borderRadius: 7, backgroundColor: color.primary, alignItems: 'center', justifyContent: 'center' },
  source: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: radius.button, borderWidth: 1, borderColor: color.divider, backgroundColor: color.surface },
  thumb: { width: 84, height: 56, borderRadius: 8, backgroundColor: '#EDE6DA', overflow: 'hidden' },
  prepRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  readyCheck: { width: 40, height: 40, borderRadius: 20, backgroundColor: color.primaryContainer, alignItems: 'center', justifyContent: 'center' },
});
