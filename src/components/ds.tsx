/**
 * Cooking Assist component library — each component here mirrors a component set in
 * Figma → Design System → "03 · Components". Names, sizes, colours and copy match the Figma variants.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { AppText } from './AppText';
import { Icon, type IconName } from './icons';
import { color, CONTROL_HEIGHT, font, radius, text } from '../theme';
import type { StepKind } from '../types';

// ---------------------------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------------------------
/** How far each text style may grow with the phone's font setting (body text grows most; labels inside controls least). */
const FONT_CAP: Partial<Record<keyof typeof text, number>> = { label: 1.3, caption: 1.3, quantity: 1.3, stepTitle: 1.2, display: 1.25, answer: 1.2, timer: 1, button: 1.3, buttonNext: 1.2 };

export function T({ v = 'body', style, children, ...rest }: { v?: keyof typeof text; style?: StyleProp<TextStyle>; children: React.ReactNode } & React.ComponentProps<typeof Text>) {
  return (
    <AppText maxFontSizeMultiplier={FONT_CAP[v] ?? 1.6} {...rest} style={[text[v], style]}>
      {children}
    </AppText>
  );
}

// ---------------------------------------------------------------------------------------------
// Button · Type × Size × State. Labels are verbs. Min height 44, large 56.
// Pressed = darker container; disabled = 38 % opacity.
// ---------------------------------------------------------------------------------------------
export type ButtonType = 'primary' | 'secondary' | 'tonal' | 'tertiary' | 'dark' | 'accent';
const BTN: Record<ButtonType, { bg: string; pressed: string; fg: string; border?: string }> = {
  primary: { bg: color.primary, pressed: color.primaryPressed, fg: color.onPrimary },
  secondary: { bg: color.surface, pressed: color.surfaceMuted, fg: color.text, border: color.outline },
  tonal: { bg: color.primaryContainer, pressed: color.primaryContainerActive, fg: color.primaryInk },
  tertiary: { bg: 'transparent', pressed: color.primaryContainer, fg: color.primary },
  dark: { bg: color.toastBg, pressed: color.textSecondary, fg: color.onPrimary },
  accent: { bg: color.saffron, pressed: '#C97C1E', fg: color.text },
};

export function Btn({
  label,
  onPress,
  type = 'primary',
  size = 'large',
  icon,
  iconAfter,
  disabled,
  style,
  testID,
  a11yHint,
}: {
  label: string;
  onPress?: () => void;
  type?: ButtonType;
  size?: 'large' | 'small';
  icon?: IconName;
  iconAfter?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  a11yHint?: string;
}) {
  const v = BTN[type];
  const large = size === 'large';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={a11yHint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        { minHeight: large ? 56 : 44, borderRadius: large ? radius.card : radius.button, backgroundColor: pressed ? v.pressed : v.bg },
        v.border ? { borderWidth: 1.5, borderColor: v.border } : null,
        disabled && { opacity: 0.38 },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={large ? 22 : 18} color={v.fg} /> : null}
      <AppText maxFontSizeMultiplier={1.4} style={[large ? text.button : text.label, { color: v.fg }]}>{label}</AppText>
      {iconAfter ? <Icon name={iconAfter} size={large ? 22 : 18} color={v.fg} /> : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------------------------
// Cooking control · Previous / Repeat / Next — 64 px tall, icon + label, usable with a pinky.
// Next is the one primary action.
// ---------------------------------------------------------------------------------------------
export function CookingControls({
  onPrevious,
  onRepeat,
  onNext,
  canGoBack,
  canRepeat,
  isLast,
  repeating,
  compact,
}: {
  onPrevious: () => void;
  onRepeat: () => void;
  onNext: () => void;
  canGoBack: boolean;
  canRepeat: boolean;
  isLast: boolean;
  repeating?: boolean;
  compact?: boolean;
}) {
  return (
    <View style={s.controls}>
      <Pressable
        testID="control-previous"
        accessibilityRole="button"
        accessibilityLabel="Previous step"
        accessibilityState={{ disabled: !canGoBack }}
        disabled={!canGoBack}
        onPress={onPrevious}
        style={({ pressed }) => [s.ctrl, { flex: compact ? 0.85 : 0.9, minWidth: 64, backgroundColor: pressed ? color.surfaceMuted : color.surface, borderWidth: 1.5, borderColor: color.outline }, !canGoBack && { opacity: 0.38 }]}
      >
        <Icon name="arrow_back" size={24} />
        <T v="label" numberOfLines={1} maxFontSizeMultiplier={1.15}>Previous</T>
      </Pressable>
      <Pressable
        testID="control-repeat"
        accessibilityRole="button"
        accessibilityLabel={repeating ? 'Repeating this step' : 'Repeat this step'}
        accessibilityState={{ disabled: !canRepeat, busy: !!repeating }}
        disabled={!canRepeat}
        onPress={onRepeat}
        style={({ pressed }) => [
          s.ctrl,
          { flex: compact ? 0.9 : 1, minWidth: 68, backgroundColor: pressed || repeating ? color.primaryContainerActive : color.primaryContainer },
          repeating && { borderWidth: 1.5, borderColor: color.primary },
          !canRepeat && { opacity: 0.38 },
        ]}
      >
        <Icon name="replay" size={24} color={color.primaryInk} />
        <T v="label" numberOfLines={1} maxFontSizeMultiplier={1.15} adjustsFontSizeToFit style={{ color: color.primaryInk }}>{repeating ? 'Repeating' : 'Repeat'}</T>
      </Pressable>
      <Pressable
        testID="control-next"
        accessibilityRole="button"
        accessibilityLabel={isLast ? 'Finish cooking' : 'Next step'}
        onPress={onNext}
        style={({ pressed }) => [s.ctrl, s.next, { backgroundColor: pressed ? color.primaryPressed : color.primary }]}
      >
        <AppText maxFontSizeMultiplier={1.3} style={text.buttonNext}>{isLast ? 'Finish' : 'Next'}</AppText>
        <Icon name={isLast ? 'check' : 'chev'} size={24} color={color.onPrimary} />
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Chip · pill labels that name a source or a state — always icon + word, never colour alone.
// ---------------------------------------------------------------------------------------------
export type ChipKind = 'fromRecipe' | 'suggestion' | 'upNext' | 'lastStep' | 'timer' | 'asked';
const CHIP: Record<ChipKind, { icon: IconName; bg: string; fg: string; border?: string; label: string }> = {
  fromRecipe: { icon: 'book', bg: color.primaryContainer, fg: color.primaryInk, label: 'From recipe' },
  suggestion: { icon: 'bulb', bg: color.surface, fg: color.slateInk, border: color.slateInk, label: 'Cooking suggestion' },
  upNext: { icon: 'arrow_forward', bg: color.surfaceMuted, fg: color.textSecondary, label: 'Up next' },
  lastStep: { icon: 'check', bg: color.surfaceMuted, fg: color.textSecondary, label: 'Last step' },
  timer: { icon: 'timer', bg: color.saffronContainer, fg: color.saffronInk, label: 'Timer' },
  asked: { icon: 'voice', bg: color.surface, fg: color.saffronInk, border: color.saffron, label: 'Asked' },
};
export function Chip({ kind, label }: { kind: ChipKind; label?: string }) {
  const c = CHIP[kind];
  return (
    <View style={[s.chip, { backgroundColor: c.bg }, c.border ? { borderWidth: 1, borderColor: c.border } : null]}>
      <Icon name={c.icon} size={16} color={c.fg} />
      <T v="caption" numberOfLines={1} style={{ color: c.fg }}>{label ?? c.label}</T>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Step-type tag (v2) · tells the cook what kind of step this is. Added after testing ("step colour")
// as icon + label, not colour.
// ---------------------------------------------------------------------------------------------
export const STEP_KIND: Record<StepKind, { icon: IconName; label: string }> = {
  measure: { icon: 'measure', label: 'Measure & add' },
  watch: { icon: 'watch', label: 'Watch & do' },
  wait: { icon: 'wait', label: 'Wait' },
};
export function StepTypeTag({ kind }: { kind: StepKind }) {
  const k = STEP_KIND[kind];
  return (
    <View style={s.tag} accessibilityLabel={`Step type: ${k.label}`}>
      <Icon name={k.icon} size={18} color={color.textSecondary} />
      <T v="label" numberOfLines={1} style={{ color: color.textSecondary }}>{k.label}</T>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Swap button (v2) · makes alternatives discoverable by touch.
// ---------------------------------------------------------------------------------------------
export function SwapButton({ onPress, ingredient, iconOnly }: { onPress: () => void; ingredient: string; iconOnly?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Swap ${ingredient}`}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [s.swap, iconOnly && { minWidth: 44, width: 44, paddingLeft: 0, paddingRight: 0 }, { backgroundColor: pressed ? color.surfaceMuted : color.surface }]}
    >
      <Icon name="swap" size={18} />
      {iconOnly ? null : <T v="label" numberOfLines={1}>Swap</T>}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------------------------
// Hands-free switch · the explicit opt-in for the microphone. 76 × 56.
// ---------------------------------------------------------------------------------------------
export function HandsFreeSwitch({ on, disabled, onToggle, compact }: { on: boolean; disabled?: boolean; onToggle: () => void; compact?: boolean }) {
  return (
    <Pressable
      testID="handsfree-switch"
      accessibilityRole="switch"
      accessibilityLabel="Hands-free"
      accessibilityState={{ checked: on, disabled: !!disabled }}
      disabled={disabled}
      onPress={onToggle}
      style={[
        compact ? s.switchCompact : s.switchBox,
        !compact && { borderColor: on ? color.primary : color.outline },
        disabled && { opacity: 0.38 },
      ]}
    >
      <View style={[s.track, compact && { width: 34, height: 20 }, { backgroundColor: on ? color.primary : color.progressUpcoming, alignItems: on ? 'flex-end' : 'flex-start' }]}>
        <View style={[s.knob, compact && { width: 14, height: 14 }]} />
      </View>
      {!compact ? <T v="caption" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.semibold }}>Hands-free</T> : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------------------------
// Progress · segments show done / current / upcoming by size AND fill.
// ---------------------------------------------------------------------------------------------
export function ProgressSegments({ total, current, done, compact }: { total: number; current: number; done: Set<number>; compact?: boolean }) {
  return (
    <View style={[s.segments, compact && { gap: 3 }]} accessibilityLabel={`Step ${current + 1} of ${total}, ${done.size} done`}>
      {Array.from({ length: total }, (_, i) => {
        const isCur = i === current;
        const isDone = !isCur && (done.has(i) || i < current);
        return (
          <View key={i} style={[s.segWrap, compact && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: isCur ? 14 : 9 }]}>
            <View
              style={[
                s.seg,
                { backgroundColor: isCur || isDone ? color.primary : color.progressUpcoming },
                isCur && { height: compact ? 8 : 10, borderWidth: 2, borderColor: color.primaryContainer },
              ]}
            />
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Timer chip · a running timer follows the cook as a chip. Tap returns to its step.
// ---------------------------------------------------------------------------------------------
export function TimerChip({ label, onPress }: { label: string; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}. Go to the timer`} onPress={onPress} hitSlop={8} style={s.timerChip}>
      <Icon name="timer" size={18} color={color.saffronInk} />
      <T v="label" style={{ color: color.saffronInk, fontVariant: ['tabular-nums'] }}>{label}</T>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------------------------
// Ingredient row · quantity first, 20 px bold. Swap appears when an alternative exists;
// "Asked" highlights the row a question referred to.
// ---------------------------------------------------------------------------------------------
export function IngredientList({
  rows,
  askedId,
  onSwap,
  layout = 'rows',
}: {
  rows: { id: string; quantity?: string; name: string; canSwap: boolean }[];
  askedId?: string | null;
  onSwap: (id: string) => void;
  layout?: 'rows' | 'tiles' | 'stack';
}) {
  // Narrow column (small phone, or the right half in landscape): smaller amounts and an icon-only Swap,
  // so the ingredient name keeps room for at least a couple of words per line.
  const [w, setW] = React.useState(0);
  const narrow = w > 0 && w < 330;
  if (!rows.length) return null;
  if (layout === 'tiles') {
    return (
      <View style={s.tiles}>
        {rows.map((r) => {
          const asked = askedId === r.id;
          return (
            <View key={r.id} style={[s.tile, asked && { backgroundColor: color.saffronContainer, borderColor: color.saffron }]} accessibilityLabel={`${r.quantity ?? 'Amount not stated'} ${r.name}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <T v="quantity" style={{ fontSize: 28, lineHeight: 32 }}>{r.quantity ?? '—'}</T>
                {asked ? <Chip kind="asked" /> : null}
              </View>
              <T v="caption" numberOfLines={2}>{r.name}</T>
            </View>
          );
        })}
      </View>
    );
  }
  if (layout === 'stack') {
    return (
      <View style={{ gap: 4 }}>
        {rows.map((r, i) => (
          <View key={r.id} style={[s.stackRow, i > 0 && { borderTopWidth: 1, borderTopColor: color.divider }, askedId === r.id && { backgroundColor: color.saffronContainer }]}>
            <T v="quantity" style={{ fontSize: 26, lineHeight: 30 }}>{r.quantity ?? '—'}</T>
            <T v="supporting">{r.name}</T>
          </View>
        ))}
      </View>
    );
  }
  return (
    <View style={s.ingList} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      {rows.map((r, i) => {
        const asked = askedId === r.id;
        return (
          <View
            key={r.id}
            accessible
            accessibilityLabel={`${r.quantity ?? 'Amount not stated'}, ${r.name}`}
            style={[s.ingRow, i > 0 && { borderTopWidth: 1, borderTopColor: color.divider }, asked && { backgroundColor: color.saffronContainer }]}
          >
            <T v="quantity" style={[s.qty, narrow && { fontSize: 19, lineHeight: 24, minWidth: 52 }]}>{r.quantity ?? '—'}</T>
            <T v="bodyMedium" style={{ flex: 1, minWidth: 0 }}>{r.name}</T>
            {asked ? <Chip kind="asked" /> : r.canSwap ? <SwapButton ingredient={r.name} iconOnly={narrow} onPress={() => onSwap(r.id)} /> : null}
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Step row · used in the step overview.
// ---------------------------------------------------------------------------------------------
export function StepRow({ index, title, kind, state, onPress }: { index: number; title: string; kind: StepKind; state: 'done' | 'current' | 'upcoming'; onPress: () => void }) {
  const cur = state === 'current';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Step ${index + 1}, ${title}, ${state === 'done' ? 'done' : cur ? 'now' : 'not done yet'}`}
      onPress={onPress}
      style={({ pressed }) => [s.stepRow, cur && { backgroundColor: color.primaryContainer, borderWidth: 2, borderColor: color.primary }, pressed && !cur && { backgroundColor: color.surfaceMuted }]}
    >
      <Icon name={state === 'done' ? 'circle_check' : cur ? 'radio_on' : 'radio'} size={22} color={state === 'done' ? color.primary : state === 'upcoming' ? color.textSecondary : color.text} />
      <T v="label" style={{ color: color.textSecondary, width: 18 }}>{index + 1}</T>
      <T v="bodyMedium" numberOfLines={1} style={[{ flex: 1 }, cur && { fontFamily: font.bold }, state === 'upcoming' && { color: color.textSecondary }]}>{title}</T>
      <Icon name={STEP_KIND[kind].icon} size={18} color={color.textSecondary} />
      {state === 'done' ? <T v="caption" style={{ width: 32, textAlign: 'right' }}>Done</T> : cur ? <T v="caption" style={{ color: color.primary, width: 32, textAlign: 'right' }}>Now</T> : <View style={{ width: 32 }} />}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------------------------
// Bottom sheet frame (activation sheet, hands-free prompt, step overview).
// ---------------------------------------------------------------------------------------------
export function SheetFrame({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.sheet, style]} accessibilityViewIsModal>
      <View style={s.grabber} />
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  controls: { flexDirection: 'row', gap: 8, height: CONTROL_HEIGHT },
  ctrl: { height: CONTROL_HEIGHT, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center', gap: 2 },
  next: { flex: 1.6, flexDirection: 'row', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingLeft: 8, paddingRight: 10, borderRadius: radius.pill, alignSelf: 'flex-start' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingLeft: 8, paddingRight: 12, borderRadius: radius.pill, backgroundColor: color.surfaceMuted, alignSelf: 'flex-start' },
  swap: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 44, minWidth: 80, paddingLeft: 8, paddingRight: 12, borderRadius: radius.button, borderWidth: 1.5, borderColor: color.outline, justifyContent: 'center' },
  switchBox: { minWidth: 84, paddingHorizontal: 8, height: 56, borderRadius: radius.card, borderWidth: 1.5, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', gap: 4 },
  switchCompact: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  track: { width: 40, height: 24, borderRadius: 12, paddingHorizontal: 3, justifyContent: 'center' },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFFFFF' },
  segments: { flexDirection: 'row', gap: 4, alignItems: 'center', height: 12 },
  segWrap: { flex: 1, height: 12, justifyContent: 'center' },
  seg: { height: 6, borderRadius: radius.pill },
  timerChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingLeft: 8, paddingRight: 12, borderRadius: radius.pill, backgroundColor: color.saffronContainer, borderWidth: 1, borderColor: color.saffron },
  ingList: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.divider, overflow: 'hidden' },
  ingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingVertical: 8, paddingHorizontal: 16 },
  qty: { minWidth: 64, maxWidth: '38%' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: 96, minHeight: 72, backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.divider, padding: 12, gap: 2 },
  stackRow: { paddingVertical: 8, gap: 2 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 12, borderRadius: 12 },
  sheet: { backgroundColor: color.surface, borderTopLeftRadius: radius.container + 4, borderTopRightRadius: radius.container + 4, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 24 },
  grabber: { position: 'absolute', top: 10, alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: color.outline },
});
