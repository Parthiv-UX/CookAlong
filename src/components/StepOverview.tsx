/**
 * Step overview — Figma "09 · Step overview" (P17 portrait bottom sheet, L9 landscape side sheet).
 * "Steps" or "Show steps". The current step is always in view. Done steps carry a check and "Done";
 * the current step is filled with a border and "Now". Jumping more than one step ahead asks inline.
 */
import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Btn, StepRow, T } from './ds';
import { Icon } from './icons';
import { color, radius } from '../theme';
import type { Recipe } from '../types';
import { minutesLeft, stepKind, stepTitle } from '../lib/steps';

export function StepOverview({
  recipe,
  current,
  done,
  pendingJump,
  side,
  bottomInset,
  onPick,
  onConfirmJump,
  onCancelJump,
  onClose,
}: {
  recipe: Recipe;
  current: number;
  done: Set<number>;
  pendingJump: number | null;
  side: boolean;
  bottomInset: number;
  onPick: (i: number) => void;
  onConfirmJump: () => void;
  onCancelJump: () => void;
  onClose: () => void;
}) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const left = minutesLeft(recipe, current);
  useEffect(() => {
    // Keep the current step in view.
    const t = setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, (current - 2) * 48), animated: false }), 0);
    return () => clearTimeout(t);
  }, [current]);
  // Bring the inline "Jump to Step N?" card into view.
  useEffect(() => {
    if (pendingJump === null) return;
    const t = setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, (pendingJump - 1) * 48), animated: true }), 50);
    return () => clearTimeout(t);
  }, [pendingJump]);

  return (
    <View style={[StyleSheet.absoluteFill, { flexDirection: side ? 'row' : 'column', justifyContent: 'flex-end' }]} accessibilityViewIsModal>
      <Pressable accessibilityLabel="Close steps" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }]} />
      <View style={[side ? s.side : s.bottom, { paddingBottom: bottomInset + 16 }]}>
        {!side ? <View style={s.grabber} /> : null}
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <T v="section" style={{ fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 28 }} accessibilityRole="header">Cooking progress</T>
            <T v="caption" style={{ fontFamily: 'Inter_500Medium', fontSize: 13 }}>
              Step {current + 1} of {recipe.steps.length}{left ? ` · about ${left} min left` : ''}
            </T>
          </View>
          <Pressable testID="steps-close" accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={s.close}>
            <Icon name="close" size={18} />
            <T v="label">Close</T>
          </Pressable>
        </View>
        <ScrollView ref={scroll} contentContainerStyle={{ gap: 0, paddingBottom: 8 }}>
          {recipe.steps.map((st, i) => (
            <React.Fragment key={st.id}>
              <StepRow
                index={i}
                title={stepTitle(st)}
                kind={stepKind(st, recipe)}
                state={i === current ? 'current' : done.has(i) ? 'done' : 'upcoming'}
                onPress={() => onPick(i)}
              />
              {pendingJump === i ? (
                <View style={s.confirm} accessibilityLiveRegion="polite">
                  <T v="label" style={{ color: color.saffronInk, fontSize: 15 }}>Jump to Step {i + 1}: {stepTitle(st)}?</T>
                  <T v="caption" style={{ color: color.saffronInk, fontFamily: 'Inter_500Medium' }}>
                    {skippedText(current, i, done)}
                  </T>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                    <Btn type="secondary" size="small" label="Cancel" onPress={onCancelJump} style={{ flex: 1, minHeight: 48 }} />
                    <Btn type="dark" size="small" label={`Jump to Step ${i + 1}`} onPress={onConfirmJump} style={{ flex: 1, minHeight: 48 }} />
                  </View>
                </View>
              ) : null}
            </React.Fragment>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

/** "Steps 5–6 aren't done yet." */
export function skippedText(current: number, target: number, done: Set<number>): string {
  const skipped: number[] = [];
  for (let i = current + 1; i < target; i++) if (!done.has(i)) skipped.push(i + 1);
  if (!skipped.length) return 'You can come back any time.';
  if (skipped.length === 1) return `Step ${skipped[0]} isn’t done yet.`;
  return `Steps ${skipped[0]}–${skipped[skipped.length - 1]} aren’t done yet.`;
}

const s = StyleSheet.create({
  bottom: { maxHeight: '82%', backgroundColor: color.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 22 },
  side: { width: '48%', height: '100%', backgroundColor: color.surface, borderTopLeftRadius: 24, borderBottomLeftRadius: 24, paddingHorizontal: 16, paddingTop: 16 },
  grabber: { position: 'absolute', top: 10, alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: color.outline },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 10 },
  close: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 12, borderRadius: radius.button, borderWidth: 1.5, borderColor: color.outline },
  confirm: { backgroundColor: color.saffronContainer, borderRadius: radius.button, borderWidth: 1, borderColor: color.saffron, padding: 14, marginVertical: 6, gap: 2 },
});
