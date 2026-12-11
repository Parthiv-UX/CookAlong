import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Banner, Button, Card, Icon, IconButton, Pill, Txt } from '../components/ui';
import { TimerRing } from '../components/TimerRing';
import { YtPlayer, type YtPlayerHandle } from '../components/YtPlayer';
import { colors, fonts, radius } from '../theme';
import { backTarget, formatTimer, isVideoDriven, rewindTarget, stepProgress, timerRemainingSec, type Phase } from '../lib/cook';
import { useTimers } from '../lib/timers';
import type { Recipe, Settings, Step, TimerSpec } from '../types';
import type { TimerState } from '../lib/cook';

type Props = { recipe: Recipe; steps: Step[]; settings: Settings; onExit: () => void };

export function CookScreen({ recipe, steps, settings, onExit }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const player = useRef<YtPlayerHandle>(null);
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  // Mirrors the real player state (reported by the player itself), so the Pause/Resume label is always true.
  const [playing, setPlaying] = useState(false);
  // The web preview cannot receive player events, so only Android/iOS wait for the player.
  const [ready, setReady] = useState(Platform.OS === 'web');
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [completed, setCompleted] = useState<Set<number>>(new Set());
  const [clock, setClock] = useState(0);
  const lastTime = useRef(0);

  const step = steps[idx];
  const allTimers = useMemo(() => steps.flatMap((s) => s.timers), [steps]);
  const T = useTimers(allTimers);
  const videoUnavailable = !!recipe.embedBlocked || !!playerError;
  const driven = isVideoDriven(step, recipe.hasTiming) && !videoUnavailable;
  const canPeek = !videoUnavailable && recipe.hasTiming && step.startSec !== undefined && !driven;
  // Portrait: full width on top. Landscape: video on the left, steps on the right.
  const playerW = landscape ? Math.round(Math.min(width * 0.52, (height - insets.top - 48) * (16 / 9))) : Math.min(width, 640);
  const playerH = Math.round((playerW * 9) / 16);

  useEffect(() => {
    if (!settings.keepAwake) return;
    activateKeepAwakeAsync('cooking').catch(() => {});
    return () => void deactivateKeepAwake('cooking');
  }, [settings.keepAwake]);

  // If the player never reports ready, say so instead of leaving a dead button.
  useEffect(() => {
    if (ready || recipe.embedBlocked || Platform.OS === 'web') return;
    const t = setTimeout(() => setPlayerError((e) => e ?? 'timeout'), 15000);
    return () => clearTimeout(t);
  }, [ready, recipe.embedBlocked]);

  // New step → make sure the video is stopped, then ready (video-driven) or waiting (you just cook).
  useEffect(() => {
    player.current?.pause();
    player.current?.clearStop();
    setPlaying(false);
    setPhase(driven ? 'ready' : 'waiting');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  const onTime = useCallback((t: number, state: number) => {
    lastTime.current = t;
    setClock(t);
    setPlaying(state === 1 || state === 3);
    if (state === 0) setPhase((p) => (p === 'playing' ? 'waiting' : p));
  }, []);

  // The player paused itself at the end of the step.
  const onStopped = useCallback(() => {
    setPlaying(false);
    setPhase((p) => (p === 'playing' ? 'waiting' : p));
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, []);

  const onPlayerReady = useCallback(() => setReady(true), []);
  const onPlayerError = useCallback((e: string) => setPlayerError(e), []);

  const playPart = useCallback(() => {
    if (step.startSec === undefined) return;
    player.current?.playFrom(step.startSec, step.endSec);
    setClock(step.startSec);
    setPlaying(true);
    setPhase('playing');
  }, [step]);

  // After a step has ended: go back 10 s from where it ended and play that bit again (it stops at the end again).
  const rewindFromEnd = useCallback(() => {
    const to = rewindTarget(step, lastTime.current);
    player.current?.playFrom(to, step.endSec);
    setClock(to);
    setPlaying(true);
    setPhase('playing');
  }, [step]);

  const next = () => {
    player.current?.pause();
    setPlaying(false);
    setCompleted((c) => new Set(c).add(idx));
    if (idx >= steps.length - 1) return setPhase('done');
    setIdx(idx + 1);
  };

  const jumpTo = (i: number) => {
    setShowAll(false);
    setIdx(i);
  };

  if (phase === 'done') {
    return (
      <View style={[styles.doneWrap, { paddingTop: insets.top + (landscape ? 20 : 60), paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.doneBubble}>
          <Icon name="check" size={40} color={colors.white} />
        </View>
        <Txt variant="hero" style={{ textAlign: 'center' }}>All done.{'\n'}Enjoy!</Txt>
        <Txt variant="bodySoft" style={{ textAlign: 'center' }}>{recipe.title}</Txt>
        <View style={{ flex: 1 }} />
        <Button label="Back to my recipes" icon="home" onPress={onExit} style={{ alignSelf: 'stretch' }} />
        <Button label="Cook it again" variant="secondary" onPress={() => { setIdx(0); setCompleted(new Set()); setPhase(isVideoDriven(steps[0], recipe.hasTiming) && !videoUnavailable ? 'ready' : 'waiting'); }} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }

  const stepTimers = step.timers;
  const runningElsewhere = allTimers.filter((t) => !stepTimers.some((s) => s.id === t.id) && ['running', 'done'].includes(T.timers[t.id]?.status));
  const isLast = idx === steps.length - 1;
  const prog = driven || phase === 'playing' ? stepProgress(clock, step) : undefined;

  const videoBlock = (
    <View style={[styles.videoWrap, landscape ? { width: playerW + insets.left, paddingLeft: insets.left, paddingTop: insets.top } : { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <IconButton name="x" label="Leave cooking" color={colors.white} onPress={onExit} testID="leave-cook" />
        <Txt variant="caption" numberOfLines={1} style={{ flex: 1, color: '#E9DCC4', textAlign: 'center' }}>{recipe.title}</Txt>
        <View style={{ width: 44 }} />
      </View>
      <View style={{ alignSelf: 'center', width: playerW, height: playerH, backgroundColor: '#000' }}>
        {videoUnavailable ? (
          <View style={styles.noVideo}>
            <Icon name="video-off" size={26} color="#E9DCC4" />
            <Txt variant="bodySoft" style={{ color: '#E9DCC4', textAlign: 'center' }}>
              {recipe.embedBlocked || playerError === 'embed_not_allowed' ? "The creator doesn't allow this video inside other apps. You can still follow the steps." : playerError === 'timeout' ? 'The video player did not load. Check your connection. You can still follow the steps.' : playerError === 'video_not_found' ? 'This video could not be loaded.' : 'The video could not be played here. You can still follow the steps.'}
            </Txt>
            <Button label="Open in YouTube" icon="external-link" small variant="secondary" onPress={() => void Linking.openURL(recipe.url)} />
          </View>
        ) : (
          <YtPlayer ref={player} videoId={recipe.videoId} width={playerW} height={playerH} controls={!recipe.hasTiming} onReady={onPlayerReady} onError={onPlayerError} onTime={onTime} onStopped={onStopped} />
        )}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, flexDirection: landscape ? 'row' : 'column' }}>
      {videoBlock}

      <View style={{ flex: 1, paddingRight: landscape ? insets.right : 0 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: landscape ? insets.top + 12 : 20, paddingBottom: 24, gap: 14 }}>
          <View style={{ gap: 8 }}>
            <View style={styles.progressRow}>
              <Txt variant="label">Step {idx + 1} of {steps.length}</Txt>
              {phase === 'waiting' ? <Pill label="Your turn" tone="tomato" icon="user" /> : phase === 'playing' ? <Pill label="Watch this part" tone="basil" icon="play-circle" /> : <Pill label="Up next" icon="clock" />}
            </View>
            <View style={styles.segments}>
              {steps.map((_, i) => (
                <View key={i} style={[styles.segment, i < idx || completed.has(i) ? { backgroundColor: colors.basil } : i === idx ? { backgroundColor: colors.tomato } : null]} />
              ))}
            </View>
          </View>

          <Card style={{ gap: 12, borderColor: phase === 'waiting' ? colors.tomato : colors.line, borderWidth: phase === 'waiting' ? 2 : 1 }}>
            <Txt variant="stepText" testID="step-text">{step.text}</Txt>
            {phase === 'playing' && prog ? (
              <View style={{ gap: 6 }} accessibilityLabel={`Step progress ${Math.round(prog.frac * 100)} percent, ${Math.ceil(prog.remainingSec)} seconds left`}>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${Math.round(prog.frac * 100)}%` }]} />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Txt variant="caption">{formatTimer(prog.elapsedSec)} of {formatTimer(prog.totalSec)}</Txt>
                  <Txt variant="caption" style={{ fontFamily: fonts.bold, color: colors.basil }}>{Math.ceil(prog.remainingSec)}s left</Txt>
                </View>
              </View>
            ) : null}
            {step.adapted ? (
              <Banner tone="saffron" icon="shuffle" title="Adapted step">
                {step.adapted.reason} Follow this text, not the video. Original: “{step.adapted.originalText}”
              </Banner>
            ) : null}
            {!driven && !step.adapted && !videoUnavailable && !recipe.hasTiming ? <Txt variant="caption">This recipe has no video timestamps. Scrub the video yourself if you want to see this part.</Txt> : null}
          </Card>

          {stepTimers.map((spec) => (
            <TimerCard key={spec.id} spec={spec} state={T.timers[spec.id]} now={T.now} onStart={() => T.start(spec.id)} onStop={() => T.stop(spec.id)} onRestart={() => T.restart(spec.id)} onAdd={(s) => T.add(spec.id, s)} />
          ))}

          {runningElsewhere.length ? (
            <View style={{ gap: 8 }}>
              <Txt variant="label">Also running</Txt>
              {runningElsewhere.map((spec) => (
                <MiniTimer key={spec.id} spec={spec} state={T.timers[spec.id]} now={T.now} onStop={() => T.stop(spec.id)} onAdd={() => T.add(spec.id, 60)} />
              ))}
            </View>
          ) : null}

          <Pressable accessibilityRole="button" onPress={() => setShowAll((v) => !v)} style={styles.allHead}>
            <Txt variant="label">All steps</Txt>
            <Icon name={showAll ? 'chevron-up' : 'chevron-down'} size={18} color={colors.inkSoft} />
          </Pressable>
          {showAll
            ? steps.map((s, i) => (
                <Pressable key={s.id} onPress={() => jumpTo(i)} accessibilityRole="button" accessibilityLabel={`Go to step ${i + 1}`} style={[styles.listRow, i === idx && { borderColor: colors.tomato }]}>
                  <View style={[styles.num, (i < idx || completed.has(i)) && { backgroundColor: colors.basil }, i === idx && { backgroundColor: colors.tomato }]}>
                    {i < idx || completed.has(i) ? <Icon name="check" size={13} color={colors.white} /> : <Txt variant="caption" style={{ color: i === idx ? colors.white : colors.inkSoft, fontFamily: fonts.bold }}>{i + 1}</Txt>}
                  </View>
                  <Txt variant="bodySoft" style={{ flex: 1 }} numberOfLines={2}>{s.text}</Txt>
                  {s.adapted ? <Icon name="shuffle" size={14} color={colors.saffron} /> : null}
                </Pressable>
              ))
            : null}
        </ScrollView>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
          {phase === 'ready' ? (
            <Button testID="watch-step" label={`Watch step ${idx + 1}`} icon="play" onPress={playPart} disabled={!ready} />
          ) : phase === 'playing' ? (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label="Back 10s" icon="rotate-ccw" variant="secondary" style={{ flex: 1 }} onPress={() => player.current?.seekTo(backTarget(lastTime.current, step))} />
              <Button testID="pause-resume" label={playing ? 'Pause' : 'Resume'} icon={playing ? 'pause' : 'play'} variant="secondary" style={{ flex: 1 }} onPress={() => (playing ? player.current?.pause() : player.current?.play())} />
              <Button label="My turn" icon="skip-forward" style={{ flex: 1 }} onPress={() => { player.current?.pause(); player.current?.clearStop(); setPlaying(false); setPhase('waiting'); }} />
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              <Button testID="next-step" label={isLast ? 'Done, finish' : 'Done, next step'} icon="check" variant="basil" onPress={next} />
              {driven ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Button testID="replay-step" label="Replay step" icon="rotate-ccw" variant="secondary" style={{ flex: 1 }} onPress={playPart} disabled={!ready} />
                  <Button testID="back-10" label="Back 10s" icon="skip-back" variant="secondary" style={{ flex: 1 }} onPress={rewindFromEnd} disabled={!ready} />
                </View>
              ) : canPeek ? (
                <Button label="Peek at the original video" icon="eye" variant="ghost" small onPress={playPart} disabled={!ready} />
              ) : null}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

function TimerCard({ spec, state, now, onStart, onStop, onRestart, onAdd }: { spec: TimerSpec; state: TimerState; now: number; onStart: () => void; onStop: () => void; onRestart: () => void; onAdd: (s: number) => void }) {
  const rem = timerRemainingSec(state, now);
  const running = state.status === 'running';
  const done = state.status === 'done';
  return (
    <Card style={{ gap: 12, flexDirection: 'row', alignItems: 'center' }}>
      <TimerRing remainingSec={rem} totalSec={state.totalSec} done={done} running={running} />
      <View style={{ flex: 1, gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Txt variant="label">Timer</Txt>
          <Txt variant="body" style={{ fontFamily: fonts.bold }}>{spec.label}</Txt>
          {state.status === 'idle' ? <Txt variant="caption">Start it when you've finished the step.</Txt> : null}
          {done ? <Txt variant="caption" style={{ color: colors.basil }}>Time is up.</Txt> : null}
        </View>
        {state.status === 'idle' ? (
          <Button testID={`timer-start-${spec.id}`} label="Start timer" icon="play" small onPress={onStart} />
        ) : (
          <View style={styles.timerBtns}>
            {running ? <Button label="Stop" icon="square" small variant="danger" onPress={onStop} /> : null}
            {state.status === 'stopped' ? <Button label="Resume" icon="play" small onPress={onStart} /> : null}
            <Button label="Restart" icon="rotate-ccw" small variant="secondary" onPress={onRestart} />
            <Button label="+1 min" small variant="secondary" onPress={() => onAdd(60)} />
            <Button label="+5 min" small variant="secondary" onPress={() => onAdd(300)} />
          </View>
        )}
      </View>
    </Card>
  );
}

function MiniTimer({ spec, state, now, onStop, onAdd }: { spec: TimerSpec; state: TimerState; now: number; onStop: () => void; onAdd: () => void }) {
  const rem = timerRemainingSec(state, now);
  const done = state.status === 'done';
  return (
    <View style={[styles.mini, done && { backgroundColor: colors.basilTint, borderColor: colors.basil }]}>
      <TimerRing remainingSec={rem} totalSec={state.totalSec} size={52} done={done} running />
      <Txt variant="body" style={{ flex: 1, fontFamily: fonts.medium }} numberOfLines={1}>{spec.label}</Txt>
      <Button label="+1" small variant="secondary" onPress={onAdd} />
      {!done ? <Button label="Stop" small variant="danger" onPress={onStop} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  videoWrap: { backgroundColor: colors.night },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, height: 48 },
  noVideo: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20, backgroundColor: colors.night },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  segments: { flexDirection: 'row', gap: 3 },
  segment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.line },
  allHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: colors.line },
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  bottom: { paddingHorizontal: 20, paddingTop: 14, backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderColor: colors.line, elevation: 12, shadowColor: '#5A3E1B', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: -4 } },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: colors.basil },
  timerBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.md, padding: 10, borderWidth: 1, borderColor: colors.line },
  doneWrap: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', gap: 14, paddingHorizontal: 22 },
  doneBubble: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.basil, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
});
