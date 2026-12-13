/**
 * Timer card — Figma "Timer card" (Idle / Running / Paused / Done).
 * The one saffron action on a Wait step. Keeps running across steps (see Timer chip).
 * Alerts with sound, voice and vibration when it reaches zero.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Btn, T } from './ds';
import { Icon } from './icons';
import { color, radius } from '../theme';
import { timerRemainingSec, type TimerState } from '../lib/cook';
import { clock2 } from '../lib/steps';

export function TimerCard({
  label,
  state,
  now,
  compact,
  tight,
  onStart,
  onPause,
  onAddMinute,
  onNextStep,
}: {
  label: string;
  state: TimerState;
  now: number;
  compact?: boolean;
  /** Short phone: smaller digits so Start timer stays on screen. */
  tight?: boolean;
  onStart: () => void;
  onPause: () => void;
  onAddMinute: () => void;
  onNextStep?: () => void;
}) {
  const rem = timerRemainingSec(state, now);
  const idle = state.status === 'idle';
  const running = state.status === 'running';
  const paused = state.status === 'stopped';
  const done = state.status === 'done';
  const frac = state.totalSec ? Math.min(1, Math.max(0, rem / state.totalSec)) : 0;
  const big = tight ? { fontSize: 52, lineHeight: 56 } : compact ? { fontSize: 64, lineHeight: 68 } : null;
  const statusWord = running ? 'Running' : paused ? 'Paused' : done ? 'Done' : null;

  return (
    <View
      testID="timer-card"
      accessibilityLabel={`${label} timer, ${clock2(rem)} ${done ? 'time is up' : 'remaining'}${statusWord ? ', ' + statusWord : ''}`}
      style={[s.card, compact && { padding: 12, gap: 6 }, (idle || done) && { backgroundColor: color.saffronContainer }, !idle && { borderWidth: 2, borderColor: color.saffron }]}
    >
      <View style={s.row}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="timer" size={18} color={color.saffronInk} />
          <T v="label" style={{ color: color.saffronInk }}>{idle ? 'Timer ready' : `${label} timer`}</T>
        </View>
        {statusWord ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color.saffron }} />
            <T v="caption" style={{ color: color.saffronInk }}>{statusWord}</T>
          </View>
        ) : null}
      </View>

      <T v="timer" style={big} accessibilityRole="timer" adjustsFontSizeToFit numberOfLines={1}>{clock2(rem)}</T>

      {running || paused ? <T v="supporting">remaining</T> : null}
      {done ? <T v="supporting">Time’s up — check the pot</T> : null}
      {running || paused ? (
        <View style={s.track}>
          <View style={[s.fill, { width: `${Math.round(frac * 100)}%` }]} />
        </View>
      ) : null}

      {idle ? (
        <>
          <Btn testID="timer-start" type="accent" icon="play" label="Start timer" onPress={onStart} style={{ minHeight: 52 }} />
          <T v="caption" style={{ color: color.saffronInk, textAlign: 'center' }}>or say “Hey Cook, start the timer”</T>
        </>
      ) : done ? (
        <View style={s.actions}>
          <Btn type="secondary" size="small" label="+ 1 min" onPress={onAddMinute} style={{ flex: 1 }} />
          {onNextStep ? <Btn type="secondary" size="small" label="Next step" onPress={onNextStep} style={{ flex: 1 }} /> : null}
        </View>
      ) : (
        <View style={s.actions}>
          <Btn testID="timer-pause" type="secondary" size="small" icon={running ? 'pause' : 'play'} label={running ? 'Pause timer' : 'Resume'} onPress={running ? onPause : onStart} style={{ flex: 1 }} />
          <Btn type="secondary" size="small" label="+ 1 min" onPress={onAddMinute} style={{ width: 88 }} />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: color.surface, borderRadius: radius.container, padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  track: { height: 6, borderRadius: 3, backgroundColor: color.saffronContainer, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: color.saffron },
  actions: { flexDirection: 'row', gap: 8 },
});
