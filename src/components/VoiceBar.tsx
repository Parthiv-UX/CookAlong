/**
 * Voice bar (portrait) and Voice pill (landscape top bar) — Figma "Voice bar" / "Voice pill".
 * The mic state is always on screen: icon + words + treatment + switch. No hidden listening.
 * Every state is readable without colour.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { HandsFreeSwitch, T } from './ds';
import { Icon, type IconName } from './icons';
import { color, radius } from '../theme';
import type { Voice, VoiceState } from '../lib/voice/machine';

type Look = { bg: string; border?: string; badge: string; icon: IconName; iconColor: string; label: string; sub: string };
const LOOK: Record<VoiceState, Look> = {
  off: { bg: color.surface, border: color.outline, badge: color.surfaceMuted, icon: 'mic_off', iconColor: color.text, label: color.text, sub: color.textSecondary },
  loading: { bg: color.surface, border: color.outline, badge: color.surfaceMuted, icon: 'mic', iconColor: color.text, label: color.text, sub: color.textSecondary },
  on: { bg: color.primaryContainer, border: color.primary, badge: color.primary, icon: 'mic', iconColor: '#FFFFFF', label: color.text, sub: color.textSecondary },
  listening: { bg: color.primary, badge: color.primaryPressed, icon: 'mic', iconColor: '#FFFFFF', label: '#FFFFFF', sub: color.primaryContainer },
  heard: { bg: color.primaryContainer, border: color.primary, badge: color.primary, icon: 'check', iconColor: '#FFFFFF', label: color.text, sub: color.textSecondary },
  answering: { bg: color.primaryContainer, border: color.primary, badge: color.surface, icon: 'volume', iconColor: color.text, label: color.text, sub: color.textSecondary },
  error: { bg: color.surface, border: color.error, badge: color.surfaceMuted, icon: 'hear', iconColor: color.text, label: color.error, sub: color.textSecondary },
  unavailable: { bg: color.surface, border: color.outline, badge: color.surfaceMuted, icon: 'mic_off', iconColor: color.text, label: color.text, sub: color.textSecondary },
};

export function VoiceBar({ voice, onToggle, onTapToSpeak, onRetry }: { voice: Voice; onToggle: () => void; onTapToSpeak: () => void; onRetry: () => void }) {
  const l = LOOK[voice.state];
  const tappable = voice.state === 'off' || voice.state === 'unavailable';
  return (
    <View style={s.row}>
      <Pressable
        testID="voice-bar"
        accessibilityRole={tappable ? 'button' : undefined}
        accessibilityLabel={`${voice.label}. ${voice.sub}`}
        accessibilityLiveRegion="polite"
        disabled={!tappable}
        onPress={voice.state === 'unavailable' ? onRetry : onTapToSpeak}
        style={[s.status, { backgroundColor: l.bg }, l.border ? { borderWidth: 1.5, borderColor: l.border } : null]}
      >
        <Badge look={l} live={voice.state === 'on'} />
        <View style={{ flex: 1 }}>
          <T v="label" numberOfLines={1} style={{ fontSize: 15, lineHeight: 18, color: l.label }}>{voice.label}</T>
          <T v="caption" numberOfLines={1} style={{ color: l.sub }}>{voice.sub}</T>
        </View>
        {voice.state === 'listening' ? <Waveform /> : null}
        {voice.state === 'error' ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Retry voice" onPress={onRetry} style={s.retry}>
            <T v="label" style={{ color: color.error }}>Retry</T>
          </Pressable>
        ) : null}
      </Pressable>
      <HandsFreeSwitch on={voice.handsFree} onToggle={onToggle} />
    </View>
  );
}

/** Landscape: the same states compacted into the top bar. */
export function VoicePill({ voice, onToggle, onTapToSpeak }: { voice: Voice; onToggle: () => void; onTapToSpeak: () => void }) {
  const l = LOOK[voice.state];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${voice.label}. ${voice.sub}. Double tap to ${voice.handsFree ? 'turn hands-free off' : 'speak'}`}
      accessibilityLiveRegion="polite"
      onPress={voice.handsFree ? onToggle : onTapToSpeak}
      style={[s.pill, { backgroundColor: l.bg }, l.border ? { borderWidth: 1.5, borderColor: l.border } : null]}
    >
      <Badge look={l} live={voice.state === 'on'} size={32} />
      <View style={{ maxWidth: 170 }}>
        <T v="caption" numberOfLines={1} style={{ color: l.label, fontSize: 12 }}>{voice.label}</T>
        <T v="caption" numberOfLines={1} style={{ color: l.sub, fontSize: 10, lineHeight: 13 }}>{voice.sub}</T>
      </View>
      <HandsFreeSwitch compact on={voice.handsFree} onToggle={onToggle} />
    </Pressable>
  );
}

function Badge({ look, live, size = 36 }: { look: Look; live: boolean; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: look.badge, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={look.icon} size={20} color={look.iconColor} />
      {live ? <View style={s.live} accessibilityLabel="Live" /> : null}
    </View>
  );
}

function Waveform() {
  const anims = useRef([0, 1, 2, 3, 4].map(() => new Animated.Value(0.4))).current;
  useEffect(() => {
    const loops = anims.map((a, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(a, { toValue: 1, duration: 260 + i * 40, useNativeDriver: true }),
          Animated.timing(a, { toValue: 0.35, duration: 260 + i * 40, useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [anims]);
  return (
    <View style={{ flexDirection: 'row', gap: 3, alignItems: 'center', height: 22 }} accessibilityElementsHidden>
      {[8, 16, 22, 12, 18].map((h, i) => (
        <Animated.View key={i} style={{ width: 4, height: h, borderRadius: 2, backgroundColor: '#FFFFFF', transform: [{ scaleY: anims[i] }] }} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, height: 56 },
  status: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderRadius: radius.card, minHeight: 56 },
  live: { position: 'absolute', top: -1, right: -1, width: 10, height: 10, borderRadius: 5, backgroundColor: color.liveIndicator, borderWidth: 2, borderColor: color.primaryContainer },
  retry: { height: 44, paddingHorizontal: 12, borderRadius: radius.thumb, borderWidth: 1.2, borderColor: color.error, justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingLeft: 6, paddingRight: 4, borderRadius: radius.card },
});
