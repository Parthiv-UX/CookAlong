import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { formatTimer } from '../lib/cook';

export function TimerRing({ remainingSec, totalSec, size = 132, done, running }: { remainingSec: number; totalSec: number; size?: number; done?: boolean; running?: boolean }) {
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const frac = totalSec > 0 ? Math.min(1, Math.max(0, remainingSec / totalSec)) : 0;
  const color = done ? colors.basil : running ? colors.tomato : colors.inkFaint;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.line} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - frac)} />
      </Svg>
      <Text style={{ fontFamily: fonts.bold, fontSize: size > 110 ? 28 : 20, color: done ? colors.basil : colors.ink, fontVariant: ['tabular-nums'] }}>{done ? 'Done!' : formatTimer(remainingSec)}</Text>
    </View>
  );
}
