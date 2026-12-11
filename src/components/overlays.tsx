/**
 * Overlay cards — Figma "Overlay card". Transient feedback that sits over the lower video, never over
 * the step or the controls. Answers name their source.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { Btn, Chip, T } from './ds';
import { Icon } from './icons';
import { color, overlayShadow, radius } from '../theme';

export type Overlay =
  | { kind: 'answer'; quantity?: string; name: string; stepLabel?: string; spoken: boolean }
  | { kind: 'swap'; source: 'recipe' | 'suggestion' | 'none'; text: string; spoken: boolean }
  | { kind: 'upNext'; stepIndex: number; title: string; text: string }
  | { kind: 'notUnderstood' }
  | { kind: 'paused' }
  | { kind: 'orientation' }
  | { kind: 'timerDone'; label: string; stepIndex: number };

/** How long each card stays before it settles away (ms). Cards with a choice wait for the cook. */
export const OVERLAY_MS: Partial<Record<Overlay['kind'], number>> = { answer: 6000, swap: 9000, notUnderstood: 6000, paused: 2500, orientation: 8000 };

export function OverlayCard({
  o,
  compact,
  onClose,
  onGoTo,
  onTryAgain,
}: {
  o: Overlay;
  compact?: boolean;
  onClose: () => void;
  onGoTo: (stepIndex: number) => void;
  onTryAgain: () => void;
}) {
  const ms = OVERLAY_MS[o.kind];
  if (o.kind === 'paused') {
    return (
      <View style={[s.toast, overlayShadow]} accessibilityLiveRegion="polite" accessibilityLabel="Video paused. Say Hey Cook, play to continue.">
        <View style={s.toastIcon}>
          <Icon name="pause" size={22} color="#FFFFFF" />
        </View>
        <View>
          <T v="button" style={{ color: '#FFFFFF' }}>Paused</T>
          <T v="caption" style={{ color: color.primaryContainer }}>Say “Hey Cook, play”</T>
        </View>
      </View>
    );
  }
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        s.card,
        overlayShadow,
        o.kind === 'swap' && o.source === 'suggestion' && s.suggestion,
        o.kind === 'notUnderstood' && { borderWidth: 1.5, borderColor: color.error },
        o.kind === 'timerDone' && { borderWidth: 2, borderColor: color.saffron },
        compact && { padding: 10, gap: 6 },
      ]}
    >
      {o.kind === 'answer' ? (
        <>
          <SourceRow spoken={o.spoken} onClose={onClose} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
            {o.quantity ? <T v="answer" style={compact && { fontSize: 30, lineHeight: 34 }}>{o.quantity}</T> : <T v="section" style={{ fontSize: 24, lineHeight: 30, fontFamily: 'Inter_700Bold' }}>Not stated</T>}
            <T v="supporting" style={{ paddingBottom: 6 }}>
              {o.quantity ? `${o.name}${o.stepLabel ? ' · ' + o.stepLabel : ''}` : 'the recipe gives no amount'}
            </T>
          </View>
        </>
      ) : null}

      {o.kind === 'swap' ? (
        o.source === 'suggestion' ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Chip kind="suggestion" />
              <T v="caption" style={{ color: color.slateInk, flex: 1 }}>Not from the original recipe</T>
              <CloseX onPress={onClose} tint={color.slateInk} />
            </View>
            <T v="bodyMedium" style={{ color: color.slateInk, fontFamily: 'Inter_600SemiBold' }}>{o.text}</T>
          </>
        ) : (
          <>
            {o.source === 'recipe' ? <SourceRow spoken={o.spoken} onClose={onClose} /> : <View style={{ alignItems: 'flex-end' }}><CloseX onPress={onClose} /></View>}
            <T v="bodyMedium" style={{ fontFamily: 'Inter_600SemiBold' }}>{o.text}</T>
          </>
        )
      ) : null}

      {o.kind === 'upNext' ? (
        <>
          <Chip kind="upNext" label={`Up next · Step ${o.stepIndex + 1}`} />
          <T v="bodyMedium" style={{ fontFamily: 'Inter_600SemiBold' }}>{o.title}{o.text && o.text !== o.title ? ` — ${o.text}` : ''}</T>
          <View style={s.actions}>
            <Btn type="secondary" size="small" label="Stay here" onPress={onClose} style={{ flex: 1 }} />
            <Btn type="primary" size="small" label={`Go to Step ${o.stepIndex + 1}`} onPress={() => onGoTo(o.stepIndex)} style={{ flex: 1 }} />
          </View>
        </>
      ) : null}

      {o.kind === 'notUnderstood' ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={s.iconCircle}>
              <Icon name="hear" size={20} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="label">I didn’t catch that.</T>
              <T v="caption">Try “Hey Cook, next” or “How much…?”</T>
            </View>
          </View>
          <Btn type="dark" size="small" icon="mic" label="Try again" onPress={onTryAgain} />
        </>
      ) : null}

      {o.kind === 'orientation' ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[s.iconCircle, { width: 40, height: 40, borderRadius: 20, backgroundColor: color.primaryContainer }]}>
              <Icon name="rotate" size={22} color={color.primaryInk} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="label">Want more room?</T>
              <T v="caption">Turn your phone for a bigger cooking view.</T>
            </View>
          </View>
          <View style={s.actions}>
            <Btn type="secondary" size="small" label="Keep portrait" onPress={onClose} style={{ flex: 1 }} />
            <Btn type="primary" size="small" label="Got it" onPress={onClose} style={{ flex: 1 }} />
          </View>
        </>
      ) : null}

      {o.kind === 'timerDone' ? (
        <>
          <Chip kind="timer" label={`${o.label} timer`} />
          <T v="bodyMedium" style={{ fontFamily: 'Inter_600SemiBold' }}>Time’s up for Step {o.stepIndex + 1}.</T>
          <View style={s.actions}>
            <Btn type="secondary" size="small" label="OK" onPress={onClose} style={{ flex: 1 }} />
            <Btn type="primary" size="small" label={`Go to Step ${o.stepIndex + 1}`} onPress={() => onGoTo(o.stepIndex)} style={{ flex: 1 }} />
          </View>
        </>
      ) : null}

      {ms && (o.kind === 'answer' || (o.kind === 'swap' && o.source !== 'suggestion')) ? <AutoDismissBar ms={ms} /> : null}
    </View>
  );
}

function SourceRow({ spoken, onClose }: { spoken: boolean; onClose: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Chip kind="fromRecipe" />
      <View style={{ flex: 1 }} />
      {spoken ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="volume" size={16} color={color.textSecondary} />
          <T v="caption">Spoken</T>
        </View>
      ) : null}
      <CloseX onPress={onClose} />
    </View>
  );
}

function CloseX({ onPress, tint = color.textSecondary }: { onPress: () => void; tint?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={onPress} hitSlop={10} style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="close" size={18} color={tint} />
    </Pressable>
  );
}

/** The thin green bar that shrinks while an answer is on screen. */
function AutoDismissBar({ ms }: { ms: number }) {
  const w = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const a = Animated.timing(w, { toValue: 0, duration: ms, easing: Easing.linear, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [ms, w]);
  return (
    <View style={s.bar}>
      <Animated.View style={{ height: 3, borderRadius: 2, backgroundColor: color.primary, width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: color.surface, borderRadius: radius.card, paddingVertical: 12, paddingHorizontal: 16, gap: 8 },
  suggestion: { backgroundColor: color.suggestionSlate, borderWidth: 1.2, borderColor: color.slateInk, borderStyle: 'dashed' },
  actions: { flexDirection: 'row', gap: 8 },
  iconCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: color.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'flex-start', backgroundColor: color.toastBg, borderRadius: radius.card, paddingVertical: 12, paddingLeft: 12, paddingRight: 24 },
  toastIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: color.textSecondary, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 3, borderRadius: 2, backgroundColor: color.divider, overflow: 'hidden' },
});
