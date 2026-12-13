/**
 * Video & strip — Figma "Step strip · Watch this step · Video unavailable".
 * The source video stays clean — step time and segment live in a strip below it.
 * Failures explain themselves and never block the step.
 */
import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Btn, T } from './ds';
import { Icon } from './icons';
import { color, radius } from '../theme';
import { clock2 } from '../lib/steps';
import { thumbnailUrl } from '../lib/youtube';

export function StepStrip({
  startSec,
  endSec,
  durationSec,
  currentSec,
  onReplay,
  label = 'This step in the video',
}: {
  startSec: number;
  endSec?: number;
  durationSec?: number;
  currentSec?: number;
  onReplay?: () => void;
  label?: string;
}) {
  const dur = durationSec && durationSec > 0 ? durationSec : Math.max(endSec ?? startSec, 1) * 1.15;
  const a = Math.min(1, startSec / dur);
  const b = Math.min(1, (endSec ?? startSec + 5) / dur);
  const cur = currentSec !== undefined ? Math.min(1, currentSec / dur) : a;
  return (
    <View style={{ gap: 8 }} accessibilityLabel={`${label}: ${clock2(startSec)} to ${endSec !== undefined ? clock2(endSec) : 'end'}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {onReplay ? (
          // Technique steps (P2): small label above the time, Replay this moment on the right.
          <View style={{ flex: 1 }}>
            <T v="caption" style={{ fontSize: 11, lineHeight: 14 }}>{label}</T>
            <T v="label" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 15, fontVariant: ["tabular-nums"] }}>{clock2(startSec)}{endSec !== undefined ? ` – ${clock2(endSec)}` : ''}</T>
          </View>
        ) : (
          <>
            <Icon name="play" size={16} color={color.textSecondary} />
            <T v="label" style={{ color: color.textSecondary }}>{label}</T>
            <T v="label">{clock2(startSec)}{endSec !== undefined ? ` – ${clock2(endSec)}` : ''}</T>
            <View style={{ flex: 1 }} />
          </>
        )}
        {onReplay ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Replay this moment" onPress={onReplay} style={({ pressed }) => [s.replay, pressed && { backgroundColor: color.primaryContainerActive }]}>
            <Icon name="replay" size={20} color={color.primaryInk} />
            <T v="label" style={{ color: color.primaryInk }}>Replay this moment</T>
          </Pressable>
        ) : null}
      </View>
      <View style={s.timeline}>
        <View style={s.rail} />
        <View style={[s.segment, { left: `${a * 100}%`, width: `${Math.max(1.5, (b - a) * 100)}%` }]} />
        <View style={[s.thumb, { left: `${cur * 100}%` }]} />
      </View>
    </View>
  );
}

/** Time-heavy steps: the video shrinks to this compact row. */
export function WatchThisStep({ videoId, startSec, endSec, onPress }: { videoId: string; startSec: number; endSec?: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Watch this step, YouTube ${clock2(startSec)} to ${endSec !== undefined ? clock2(endSec) : 'end'}`} onPress={onPress} style={({ pressed }) => [s.watch, pressed && { backgroundColor: color.surfaceMuted }]}>
      <View style={s.thumbBox}>
        <Image source={{ uri: thumbnailUrl(videoId) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <View style={s.playDot}>
          <Icon name="play" size={18} />
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <T v="button" style={{ fontFamily: 'Inter_600SemiBold' }}>Watch this step</T>
        <T v="caption">YouTube · {clock2(startSec)}{endSec !== undefined ? ` – ${clock2(endSec)}` : ''}</T>
      </View>
      <Icon name="chev" size={24} color={color.textSecondary} />
    </Pressable>
  );
}

export function VideoUnavailable({ reason, onRetry, onOpen }: { reason: string; onRetry?: () => void; onOpen?: () => void }) {
  return (
    <View style={s.unavailable} accessibilityLiveRegion="polite">
      <Icon name="off" size={28} color={color.error} />
      <T v="button" style={{ fontFamily: 'Inter_600SemiBold' }}>Video unavailable</T>
      <T v="caption" style={{ textAlign: 'center' }}>{reason}</T>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
        {onRetry ? <Btn type="secondary" size="small" label="Retry" onPress={onRetry} /> : null}
        {onOpen ? <Btn type="secondary" size="small" label="Open in YouTube" onPress={onOpen} /> : null}
      </View>
    </View>
  );
}

/** Small dark badge in the top-left of the video ("Recipe audio lowered", "Replaying Step 5"). */
export function VideoBadge({ icon, label }: { icon: 'volume' | 'replay' | 'pause'; label: string }) {
  return (
    <View style={s.badge} accessibilityLiveRegion="polite">
      <Icon name={icon} size={14} color="#FFFFFF" />
      <T v="caption" style={{ color: '#FFFFFF', fontSize: 11 }}>{label}</T>
    </View>
  );
}

const s = StyleSheet.create({
  replay: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingLeft: 10, paddingRight: 14, borderRadius: 12, backgroundColor: color.primaryContainer },
  timeline: { height: 12, justifyContent: 'center' },
  rail: { height: 3, borderRadius: 2, backgroundColor: color.progressUpcoming },
  segment: { position: 'absolute', height: 5, borderRadius: 3, backgroundColor: color.primary },
  thumb: { position: 'absolute', width: 4, height: 12, borderRadius: 2, backgroundColor: color.primary, marginLeft: -2 },
  watch: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, paddingRight: 12, backgroundColor: color.surface, borderRadius: radius.button, borderWidth: 1, borderColor: color.divider },
  thumbBox: { width: 96, height: 54, borderRadius: radius.thumb, backgroundColor: color.videoBg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  playDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  unavailable: { flex: 1, backgroundColor: color.surfaceMuted, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 24 },
  badge: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 24, borderRadius: radius.pill, backgroundColor: 'rgba(29,33,31,0.85)' },
});
