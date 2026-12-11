import React, { useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, Button, Card, Icon, IconButton, Pill, Txt } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { adaptRecipe, applyAdaptation } from '../lib/substitutions';
import { thumbUrl } from '../lib/youtube';
import type { Adaptation, Recipe, Settings, Step } from '../types';

type Answer = 'have' | 'missing' | undefined;

export function ChecklistScreen({ recipe, settings, canAdapt, onUpgrade, onStart, onBack }: { recipe: Recipe; settings: Settings; canAdapt: boolean; onUpgrade: () => void; onStart: (steps: Step[]) => void; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [adaptation, setAdaptation] = useState<Adaptation | null>(null);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const missing = useMemo(() => recipe.ingredients.filter((i) => answers[i.id] === 'missing'), [answers, recipe]);
  const answered = Object.values(answers).filter(Boolean).length;
  const needsWorkaround = missing.length > 0 && !adaptation;
  const adaptedCount = adaptation ? adaptation.substitutions.filter((s) => s.substitute && accepted.has(s.ingredientId)).length : 0;

  const set = (id: string, a: Answer) => {
    setAnswers((p) => ({ ...p, [id]: p[id] === a ? undefined : a }));
    setAdaptation(null); // any change invalidates the suggestions
  };

  const findWorkarounds = async () => {
    setLoading(true);
    abort.current = new AbortController();
    try {
      const res = await adaptRecipe(recipe, missing.map((m) => m.id), { ...settings, serverAi: true }, abort.current.signal);
      setAdaptation(res);
      setAccepted(new Set(res.substitutions.filter((s) => s.substitute).map((s) => s.ingredientId)));
    } catch {
      /* aborted */
    } finally {
      setLoading(false);
    }
  };

  const toggleAccepted = (id: string) =>
    setAccepted((p) => {
      const n = new Set(p);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 150, paddingHorizontal: 20, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: -10 }}>
          <IconButton name="arrow-left" label="Back" onPress={onBack} />
        </View>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Image source={{ uri: thumbUrl(recipe.videoId) }} style={styles.thumb} />
          <View style={{ flex: 1, gap: 4 }}>
            <Txt variant="label">Before you start</Txt>
            <Txt variant="h2" numberOfLines={3}>{recipe.title}</Txt>
            {recipe.servings ? <Txt variant="caption">{recipe.servings}</Txt> : null}
          </View>
        </View>

        {recipe.source === 'sample' ? (
          <Banner tone="saffron" icon="info" title="Demo recipe">
            The video steps follow the real chapters of this video. The amounts and the batter timer are illustrative, not the creator's.
          </Banner>
        ) : null}

        {recipe.confidence === 'low' ? (
          <Banner tone="saffron" icon="alert-triangle" title="I was not fully sure about this recipe">
            Some amounts or steps may be off. Check them against the video.
          </Banner>
        ) : null}

        <View style={{ gap: 4 }}>
          <Txt variant="h1">Do you have everything?</Txt>
          <Txt variant="bodySoft">Tap each ingredient: you have it, or you are missing it. I will suggest workarounds for anything missing.</Txt>
        </View>

        <Card style={{ padding: 4 }}>
          {recipe.ingredients.map((ing, idx) => {
            const a = answers[ing.id];
            return (
              <View key={ing.id} style={[styles.ingRow, idx > 0 && styles.ingDivider]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt variant="body" style={[{ fontFamily: fonts.medium }, a === 'missing' && { color: colors.tomatoDark }]}>{ing.name}</Txt>
                  {ing.quantity || ing.note ? <Txt variant="caption">{[ing.quantity, ing.note].filter(Boolean).join(' · ')}</Txt> : null}
                </View>
                <View style={styles.seg}>
                  <Pressable testID={`have-${ing.id}`} accessibilityRole="button" accessibilityLabel={`I have ${ing.name}`} accessibilityState={{ selected: a === 'have' }} onPress={() => set(ing.id, 'have')} style={[styles.segBtn, a === 'have' && { backgroundColor: colors.basil }]}>
                    <Icon name="check" size={16} color={a === 'have' ? colors.white : colors.inkSoft} />
                  </Pressable>
                  <Pressable testID={`missing-${ing.id}`} accessibilityRole="button" accessibilityLabel={`I am missing ${ing.name}`} accessibilityState={{ selected: a === 'missing' }} onPress={() => set(ing.id, 'missing')} style={[styles.segBtn, a === 'missing' && { backgroundColor: colors.tomato }]}>
                    <Icon name="x" size={16} color={a === 'missing' ? colors.white : colors.inkSoft} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </Card>

        <Button label="I have everything" variant="secondary" small icon="check-circle" onPress={() => { setAnswers(Object.fromEntries(recipe.ingredients.map((i) => [i.id, 'have' as Answer]))); setAdaptation(null); }} />

        {adaptation ? (
          <View style={{ gap: 12 }}>
            <Banner tone="saffron" icon="shuffle" title="You are changing the recipe">
              Follow the app's steps from here, not the video. Changed steps are marked and will not auto-play the video, because it shows the original.
            </Banner>
            <Txt variant="bodySoft">{adaptation.overview}</Txt>
            {adaptation.substitutions.map((s) => {
              const ing = recipe.ingredients.find((i) => i.id === s.ingredientId);
              if (!ing) return null;
              const on = accepted.has(s.ingredientId);
              return (
                <Card key={s.ingredientId} style={{ gap: 8, borderColor: s.substitute ? colors.line : colors.tomatoTint }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="caption">Instead of {ing.name.toLowerCase()}</Txt>
                      <Txt variant="body" style={{ fontFamily: fonts.bold }}>{s.substitute || 'No good swap'}</Txt>
                    </View>
                    {s.substitute ? <Switch value={on} onValueChange={() => toggleAccepted(s.ingredientId)} thumbColor={colors.white} trackColor={{ true: colors.basil, false: colors.line }} accessibilityLabel={`Use swap for ${ing.name}`} /> : null}
                  </View>
                  <Txt variant="bodySoft">{s.advice}</Txt>
                  {s.caution ? <Banner tone="tomato" icon="alert-circle">{s.caution}</Banner> : null}
                </Card>
              );
            })}
            {adaptation.stepPatches.length ? (
              <Pill label={`${adaptation.stepPatches.length} step${adaptation.stepPatches.length > 1 ? 's' : ''} will change`} tone="saffron" icon="edit-3" />
            ) : null}
            <Txt variant="caption">{adaptation.source === 'ai' ? 'Suggested by AI.' : 'From a built-in list of common swaps.'} These are suggestions, not tested for this exact dish, so cook with your own judgement.</Txt>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
        <Txt variant="caption" style={{ textAlign: 'center' }}>
          {answered} of {recipe.ingredients.length} checked{missing.length ? ` · ${missing.length} missing` : ''}
        </Txt>
        {needsWorkaround ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Skip, I'll improvise" variant="secondary" style={{ flex: 1 }} onPress={() => onStart(recipe.steps)} />
            <Button testID="find-workarounds" label={canAdapt ? 'Find workarounds' : 'Workarounds (Plus)'} icon={canAdapt ? 'shuffle' : 'lock'} style={{ flex: 1.2 }} loading={loading} onPress={canAdapt ? findWorkarounds : onUpgrade} />
          </View>
        ) : (
          <Button testID="start-cooking" label={adaptedCount ? `Start cooking (${adaptedCount} swap${adaptedCount > 1 ? 's' : ''})` : 'Start cooking'} icon="play" onPress={() => onStart(applyAdaptation(recipe, adaptation, accepted))} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 96, height: 72, borderRadius: radius.sm, backgroundColor: colors.line },
  ingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12 },
  ingDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  seg: { flexDirection: 'row', backgroundColor: colors.bg, borderRadius: radius.sm, padding: 3, gap: 3 },
  segBtn: { width: 44, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 10, gap: 8, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.line },
});
