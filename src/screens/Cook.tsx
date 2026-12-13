/**
 * Cooking Mode — Figma "Cooking Assist v2", sections 02–09 and 16.
 *
 * Each step is tagged by what it asks of the cook, and the tag sets the layout:
 *   measure (Ingredient-heavy · quantities lead)   P1 / L1 / P11 / L6
 *   watch   (Technique-heavy · the demonstration leads) P2 / L2 / P12 / L7
 *   wait    (Time-heavy · the timer leads)         P3 / L3 / P3b / P3c
 * Portrait and landscape both work; rotating keeps step, video position, timer, playback and voice.
 *
 * The YouTube player is mounted once and positioned over a "video slot" in whichever layout is
 * showing, so changing step or orientation never reloads the video.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import { SITE_URL } from '../config';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Btn, CookingControls, IngredientList, ProgressSegments, SheetFrame, StepTypeTag, T, TimerChip } from '../components/ds';
import { Icon } from '../components/icons';
import { VoiceBar, VoicePill } from '../components/VoiceBar';
import { OverlayCard, OVERLAY_MS, type Overlay } from '../components/overlays';
import { TimerCard } from '../components/TimerCard';
import { StepStrip, VideoBadge, VideoUnavailable, WatchThisStep } from '../components/video';
import { StepOverview } from '../components/StepOverview';
import { YtPlayer, type YtPlayerHandle } from '../components/YtPlayer';
import { ScrollFade } from '../components/ScrollFade';
import { fontScale } from '../components/AppText';
import { color, radius } from '../theme';
import { timerRemainingSec } from '../lib/cook';
import { useTimers } from '../lib/timers';
import { clock2, stepInstruction, stepKind, stepTitle, stepUses, upNext } from '../lib/steps';
import { answerHowMuch, answerSwap, canSwap } from '../lib/voice/answers';
import { intentLabel, type Intent } from '../lib/voice/commands';
import { useVoice, type IntentResult } from '../lib/voice/useVoice';
import type { Recipe, Settings } from '../types';

type Props = {
  recipe: Recipe;
  settings: Settings;
  onSettings: (patch: Partial<Settings>) => void;
  /** Finish Cooking: close the mode. */
  onExit: () => void;
  /** Return to YouTube: resume the source. */
  onReturnToSource: () => void;
  /** Open the step overview straight away ("Review steps" on the Ready sheet). */
  startWithOverview?: boolean;
};

export function CookScreen({ recipe, settings, onSettings, onExit, onReturnToSource, startWithOverview }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const reel = recipe.aspect === 'portrait';
  const steps = recipe.steps;

  // ---- cooking state
  const [idx, setIdx] = useState(0);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [finished, setFinished] = useState(false);
  const startedAt = useRef(Date.now());
  const step = steps[idx];
  const kind = stepKind(step, recipe);
  const isLast = idx === steps.length - 1;

  // ---- player state
  const player = useRef<YtPlayerHandle>(null);
  const [ready, setReady] = useState(Platform.OS === 'web');
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [clock, setClock] = useState(0);
  const [duration, setDuration] = useState<number | undefined>();
  const [repeating, setRepeating] = useState(false);
  const [peek, setPeek] = useState(false); // "Watch this step" on a wait step
  const [ducked, setDucked] = useState(false);
  const videoUnavailable = !!recipe.embedBlocked || !!playerError;
  const timed = step.startSec !== undefined;

  // ---- overlays, sheets, prompts
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [askedId, setAskedId] = useState<string | null>(null);
  const [showSteps, setShowSteps] = useState(!!startWithOverview);
  const [pendingJump, setPendingJump] = useState<number | null>(null);
  const [handsFreePrompt, setHandsFreePrompt] = useState(!settings.askedHandsFree && !startWithOverview);

  // ---- timers (keep running across steps)
  const allTimers = useMemo(() => steps.flatMap((s) => s.timers), [steps]);
  const T_ = useTimers(allTimers);
  const stepTimer = step.timers[0];
  const timerStepOf = useCallback((id: string) => steps.findIndex((s) => s.timers.some((t) => t.id === id)), [steps]);

  useEffect(() => {
    if (!settings.keepAwake) return;
    activateKeepAwakeAsync('cooking').catch(() => {});
    return () => void deactivateKeepAwake('cooking');
  }, [settings.keepAwake]);

  // The player never loaded → explain it instead of a dead box.
  useEffect(() => {
    if (ready || recipe.embedBlocked || Platform.OS === 'web') return;
    const t = setTimeout(() => setPlayerError((e) => e ?? 'timeout'), 15000);
    return () => clearTimeout(t);
  }, [ready, recipe.embedBlocked]);

  // ---- video behaviour per step: play this step's part, then stop and wait for the cook.
  const autoPlayed = useRef(-1);
  const blocked = handsFreePrompt || showSteps;
  useEffect(() => {
    player.current?.pause();
    player.current?.clearStop();
    setRepeating(false);
    setPeek(false);
    setAskedId(null);
  }, [idx]);
  useEffect(() => {
    if (!ready || blocked || videoUnavailable || autoPlayed.current === idx) return;
    autoPlayed.current = idx;
    if (timed && kind !== 'wait' && !step.adapted) player.current?.playFrom(step.startSec!, step.endSec);
  }, [ready, blocked, videoUnavailable, idx, timed, kind, step]);

  const playStepPart = useCallback(() => {
    if (step.startSec === undefined || videoUnavailable) return false;
    player.current?.playFrom(step.startSec, step.endSec);
    setRepeating(true);
    return true;
  }, [step, videoUnavailable]);

  const onTime = useCallback((t: number, _state: number, d?: number) => {
    setClock(t);
    if (d) setDuration(d);
  }, []);
  const onStopped = useCallback(() => {
    setRepeating(false);
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, []);
  const onPlayerReady = useCallback(() => setReady(true), []);
  const onPlayerError = useCallback((e: string) => setPlayerError(e), []);

  // ---- navigation
  const goTo = useCallback(
    (i: number) => {
      if (i < 0 || i >= steps.length) return;
      setOverlay(null);
      setPendingJump(null);
      setShowSteps(false);
      setIdx(i);
    },
    [steps.length],
  );
  const next = useCallback(() => {
    setDone((d) => new Set(d).add(idx));
    if (idx >= steps.length - 1) {
      player.current?.pause();
      setFinished(true);
      return;
    }
    goTo(idx + 1);
  }, [idx, steps.length, goTo]);
  const previous = useCallback(() => goTo(idx - 1), [idx, goTo]);
  const repeat = useCallback(() => {
    if (playStepPart()) return;
    // No video for this step: read it out instead, so Repeat still does something useful.
    Speech.stop();
    Speech.speak(`${stepTitle(step)}. ${step.text}`, { language: 'en-IN', rate: 0.95 });
  }, [playStepPart, step]);
  const pickStep = useCallback(
    (i: number) => {
      if (i > idx + 1 && [...Array(i - idx - 1)].some((_, k) => !done.has(idx + 1 + k))) setPendingJump(i);
      else goTo(i);
    },
    [idx, done, goTo],
  );

  // ---- timers: alert when one finishes on another step
  const prevStatus = useRef<Record<string, string>>({});
  const announceRef = useRef<(t: string) => void>(() => {});
  useEffect(() => {
    for (const spec of allTimers) {
      const st = T_.timers[spec.id]?.status;
      if (st === 'done' && prevStatus.current[spec.id] === 'running') {
        const at = timerStepOf(spec.id);
        announceRef.current(`${spec.label} timer done. Check the pot.`);
        if (at !== idx) setOverlay({ kind: 'timerDone', label: spec.label, stepIndex: at });
      }
      prevStatus.current[spec.id] = st;
    }
  }, [T_.timers, allTimers, idx, timerStepOf]);

  // ---- overlays settle away on their own
  useEffect(() => {
    if (!overlay) return;
    const ms = OVERLAY_MS[overlay.kind];
    if (!ms) return;
    const t = setTimeout(() => {
      setOverlay(null);
      setAskedId(null);
    }, ms);
    return () => clearTimeout(t);
  }, [overlay]);

  // Orientation hint (R1): once, in portrait, after the hands-free prompt; never over the step.
  useEffect(() => {
    if (settings.seenOrientationHint || handsFreePrompt || landscape || reel) return;
    const t = setTimeout(() => {
      setOverlay((o) => o ?? { kind: 'orientation' });
      onSettings({ seenOrientationHint: true });
    }, 1200);
    return () => clearTimeout(t);
  }, [settings.seenOrientationHint, handsFreePrompt, landscape, reel, onSettings]);

  // ---- swaps (touch) and answers (voice)
  const showSwap = useCallback(
    (ingredientId: string, spoken: boolean) => {
      const ing = recipe.ingredients.find((i) => i.id === ingredientId);
      if (!ing) return null;
      const a = answerSwap(ing, recipe);
      if (a.kind !== 'swap') return null;
      setAskedId(ingredientId);
      setOverlay({ kind: 'swap', source: a.source, text: a.text, spoken });
      return a;
    },
    [recipe],
  );

  // ---- voice
  const onIntent = useCallback(
    (i: Intent): IntentResult => {
      const sub = (n: number) => `Step ${n + 1} · ${stepTitle(steps[n])}`;
      switch (i.type) {
        case 'next':
          if (showSteps && pendingJump !== null) return { kind: 'ignored' };
          next();
          return { kind: 'heard', label: intentLabel(i), sub: isLast ? 'Finishing' : sub(idx + 1) };
        case 'previous':
          if (idx === 0) return { kind: 'heard', label: intentLabel(i), sub: 'Already at Step 1' };
          previous();
          return { kind: 'heard', label: intentLabel(i), sub: sub(idx - 1) };
        case 'repeat': {
          const ok = playStepPart();
          if (!ok) return { kind: 'answer', sub: stepTitle(step), speak: `${stepTitle(step)}. ${step.text}` };
          return { kind: 'heard', label: intentLabel(i), sub: `Replaying Step ${idx + 1}` };
        }
        case 'pause':
          player.current?.pause();
          setOverlay({ kind: 'paused' });
          return { kind: 'heard', label: 'Pause', sub: 'Video paused' };
        case 'play':
          player.current?.play();
          setOverlay(null);
          return { kind: 'heard', label: 'Play', sub: 'Video playing' };
        case 'startTimer': {
          if (!stepTimer) return { kind: 'answer', sub: 'No timer on this step', speak: 'This step has no timer.' };
          T_.start(stepTimer.id);
          return { kind: 'heard', label: intentLabel(i), sub: `Timer started · ${Math.round(stepTimer.seconds / 60)} min` };
        }
        case 'pauseTimer': {
          const running = allTimers.find((t) => T_.timers[t.id]?.status === 'running');
          if (!running) return { kind: 'answer', sub: 'No timer running', speak: 'No timer is running.' };
          T_.stop(running.id);
          return { kind: 'heard', label: intentLabel(i), sub: 'Timer paused' };
        }
        case 'addTime': {
          const t = stepTimer && T_.timers[stepTimer.id]?.status !== 'idle' ? stepTimer : allTimers.find((x) => ['running', 'done', 'stopped'].includes(T_.timers[x.id]?.status));
          if (!t) return { kind: 'answer', sub: 'No timer to extend', speak: 'There is no timer running.' };
          T_.add(t.id, i.minutes * 60);
          return { kind: 'heard', label: intentLabel(i), sub: `${t.label} timer +${i.minutes} min` };
        }
        case 'showSteps':
          setShowSteps(true);
          return { kind: 'heard', label: intentLabel(i), sub: 'Cooking progress' };
        case 'closeSteps':
          setShowSteps(false);
          setPendingJump(null);
          setOverlay(null);
          return { kind: 'heard', label: intentLabel(i), sub: `Step ${idx + 1}` };
        case 'goToStep': {
          const n = i.step - 1;
          if (n < 0 || n >= steps.length) return { kind: 'answer', sub: `There are ${steps.length} steps`, speak: `This recipe has ${steps.length} steps.` };
          if (n > idx + 1) {
            setShowSteps(true);
            setPendingJump(n);
            return { kind: 'heard', label: intentLabel(i), sub: 'Say “Yes” to jump' };
          }
          goTo(n);
          return { kind: 'heard', label: intentLabel(i), sub: sub(n) };
        }
        case 'yes':
          if (pendingJump !== null) {
            const n = pendingJump;
            goTo(n);
            return { kind: 'heard', label: 'Yes', sub: sub(n) };
          }
          if (overlay?.kind === 'upNext' || overlay?.kind === 'timerDone') {
            const n = overlay.stepIndex;
            goTo(n);
            return { kind: 'heard', label: 'Yes', sub: sub(n) };
          }
          return { kind: 'ignored' };
        case 'no':
          setPendingJump(null);
          setOverlay(null);
          return { kind: 'heard', label: 'Stay', sub: `Still on Step ${idx + 1}` };
        case 'whatsNext': {
          const u = upNext(recipe, idx);
          if (!u) return { kind: 'answer', sub: 'This is the last step', speak: 'This is the last step.' };
          setOverlay({ kind: 'upNext', stepIndex: u.index, title: u.title, text: stepInstruction(steps[u.index]) ?? '' });
          return { kind: 'heard', label: intentLabel(i), sub: `Showing Step ${u.index + 1} · nothing moved` };
        }
        case 'howMuch': {
          const a = answerHowMuch(i.query, recipe, idx);
          if (a.kind === 'noMatch') return { kind: 'answer', sub: `No ${i.query} in this recipe`, speak: a.spoken };
          setAskedId(a.stepIndex === idx || a.stepIndex === undefined ? a.ingredient.id : null);
          setOverlay({ kind: 'answer', quantity: a.quantity, name: a.ingredient.name, stepLabel: a.stepIndex !== undefined ? `Step ${a.stepIndex + 1}` : undefined, spoken: true });
          return { kind: 'answer', sub: `“${a.spoken.replace(/\.$/, '')}”`, speak: a.spoken };
        }
        case 'substitute': {
          const a = answerSwap(i.query, recipe);
          if (a.kind === 'noMatch') return { kind: 'answer', sub: `No ${i.query} in this recipe`, speak: a.spoken };
          showSwap(a.ingredient.id, true);
          return { kind: 'answer', sub: a.source === 'suggestion' ? 'Generated suggestion' : a.source === 'recipe' ? 'From the recipe' : 'No trusted swap', speak: a.spoken };
        }
        case 'handsFreeOff':
          setTimeout(() => toggleRef.current(), 0);
          return { kind: 'heard', label: intentLabel(i), sub: 'Hands-free off' };
        case 'unknown':
          setOverlay({ kind: 'notUnderstood' });
          return { kind: 'notUnderstood' };
      }
    },
    [steps, next, previous, isLast, idx, playStepPart, step, stepTimer, T_, allTimers, showSteps, pendingJump, goTo, overlay, recipe, showSwap],
  );

  const onDuck = useCallback((d: boolean) => {
    setDucked(d);
    player.current?.setVolume(d ? 20 : 100);
  }, []);
  const vocabulary = useMemo(() => recipe.ingredients.map((i) => i.name), [recipe.ingredients]);
  const V = useVoice({ onIntent, onDuck, vocabulary });
  announceRef.current = V.announce;

  const toggleHandsFree = useCallback(() => {
    if (V.voice.handsFree) {
      V.disable();
      onSettings({ handsFree: false });
    } else {
      void V.enable().then((ok) => onSettings({ handsFree: ok }));
    }
  }, [V, onSettings]);
  const toggleRef = useRef(toggleHandsFree);
  toggleRef.current = toggleHandsFree;

  // Re-enable hands-free if the cook chose it last time (they already gave permission then).
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || handsFreePrompt || !settings.handsFree) return;
    restored.current = true;
    void V.enable();
  }, [handsFreePrompt, settings.handsFree, V]);

  // "Done. Enjoy your curry." — spoken once.
  useEffect(() => {
    if (finished) V.announce(`Done. Enjoy your ${recipe.title.replace(/\s*[|(].*$/, '').toLowerCase()}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const exit = useCallback(() => {
    const running = allTimers.some((t) => T_.timers[t.id]?.status === 'running');
    if (!running) return onExit();
    Alert.alert('Leave cooking?', 'Your running timer will stop.', [
      { text: 'Keep cooking', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: onExit },
    ]);
  }, [allTimers, T_.timers, onExit]);

  // ---- the video slot: measured in each layout, the player is positioned over it
  const rootRef = useRef<React.ComponentRef<typeof View>>(null);
  const slotRef = useRef<React.ComponentRef<typeof View>>(null);
  const [slot, setSlot] = useState<LayoutRectangle | null>(null);
  const measureSlot = useCallback(() => {
    requestAnimationFrame(() => {
      if (!slotRef.current || !rootRef.current) return setSlot(null);
      slotRef.current.measureInWindow((x, y, w, h) => {
        rootRef.current?.measureInWindow((rx, ry) => {
          if (w > 0 && h > 0)
            setSlot((p) => {
              const n = { x: Math.round(x - rx), y: Math.round(y - ry), width: Math.round(w), height: Math.round(h) };
              return p && p.x === n.x && p.y === n.y && p.width === n.width && p.height === n.height ? p : n;
            });
        });
      });
    });
  }, []);

  // ---- derived view data
  const uses = stepUses(step, recipe, canSwap);
  const instruction = stepInstruction(step);
  const timerElsewhere = allTimers.find((t) => !step.timers.some((s) => s.id === t.id) && ['running', 'done'].includes(T_.timers[t.id]?.status));
  const timerChip = timerElsewhere
    ? {
        label: T_.timers[timerElsewhere.id].status === 'done' ? `${timerElsewhere.label} done` : `${timerElsewhere.label} ${clock2(timerRemainingSec(T_.timers[timerElsewhere.id], T_.now))}`,
        step: timerStepOf(timerElsewhere.id),
      }
    : null;
  const showVideo = !(kind === 'wait' && !peek) || landscape;
  const videoReason =
    recipe.embedBlocked || playerError === 'embed_not_allowed'
      ? 'The creator doesn’t allow this video in other apps. The step still works without it.'
      : playerError === 'timeout'
        ? 'The player didn’t load. Check your connection. The step still works without it.'
        : 'The step still works without it.';

  if (finished) {
    const mins = Math.max(1, Math.round((Date.now() - startedAt.current) / 60000));
    return (
      <Completion
        title={recipe.title}
        steps={steps.length}
        done={done.size}
        minutes={mins}
        insetTop={insets.top}
        insetBottom={insets.bottom}
        onFinish={onExit}
        onReturn={onReturnToSource}
      />
    );
  }

  // ---- shared pieces
  // Short phones (≈ 5.5" and smaller, or big system font): the step text and the timer get a tighter size and
  // the video gives up some height, so Start timer and the first ingredients stay on screen.
  // A big system font makes everything taller, so it counts like a shorter screen.
  const availH = (height - insets.top - insets.bottom) / Math.min(fontScale(), 1.5);
  const short = !landscape && availH < 720;
  const narrow = width < 360;
  // A plain element factory (not a component) so React keeps the same View between renders.
  const videoSlot = (style: object) => <View ref={slotRef} onLayout={measureSlot} style={[style, { backgroundColor: color.videoBg }]} collapsable={false} />;

  const titleBlock = (big?: boolean, small?: boolean) => (
    <View style={{ gap: small ? 2 : 6 }}>
      <T v="stepTitle" accessibilityRole="header" testID="step-title" style={big ? { fontSize: 36, lineHeight: 42 } : small ? { fontSize: 20, lineHeight: 25 } : landscape ? { fontSize: 26, lineHeight: 32 } : short ? { fontSize: 24, lineHeight: 30 } : { fontSize: 28, lineHeight: 34 }}>
        {stepTitle(step)}
      </T>
      {instruction ? (
        <T
          v="instruction"
          numberOfLines={small ? 2 : undefined}
          style={[kind === 'watch' && !landscape ? (short ? { fontSize: 18, lineHeight: 25, color: color.text } : { fontSize: 20, lineHeight: 28, color: color.text }) : { fontSize: 16, lineHeight: 23 }, big && { fontSize: 20, lineHeight: 28, color: color.text }, small && { fontSize: 14, lineHeight: 19 }]}
        >
          {instruction}
        </T>
      ) : null}
      {step.adapted ? <T v="caption" style={{ color: color.saffronInk }}>Changed for your swap: {step.adapted.reason}</T> : null}
    </View>
  );

  const timerBlock = stepTimer ? (
    <TimerCard
      label={stepTimer.label}
      state={T_.timers[stepTimer.id]}
      now={T_.now}
      compact={landscape || short}
      tight={short && availH < 640}
      onStart={() => T_.start(stepTimer.id)}
      onPause={() => T_.stop(stepTimer.id)}
      onAddMinute={() => T_.add(stepTimer.id, 60)}
      onNextStep={isLast ? undefined : next}
    />
  ) : null;

  const controls = (
    <CookingControls onPrevious={previous} onRepeat={repeat} onNext={next} canGoBack={idx > 0} canRepeat isLast={isLast} repeating={repeating} compact={landscape || narrow} />
  );

  const strip =
    timed && !videoUnavailable ? (
      <StepStrip
        startSec={step.startSec!}
        endSec={step.endSec}
        durationSec={duration}
        currentSec={clock}
        label={kind === 'watch' ? 'In the video' : 'This step in the video'}
        onReplay={kind === 'watch' ? repeat : undefined}
      />
    ) : null;

  // ---------------------------------------------------------------------------------------------
  // Layouts
  // ---------------------------------------------------------------------------------------------
  let body: React.ReactNode;
  if (!landscape) {
    const vw = width - 32;
    // 16:9 player, shrunk (and centred) on short screens so it never takes more than about a quarter of the height.
    const vh = Math.min((vw * 9) / 16, short ? Math.max(140, availH * 0.26) : Infinity);
    const fullH = Math.min((width * 9) / 16, short ? Math.max(150, availH * 0.3) : Infinity);
    let videoArea: React.ReactNode = null;
    if (kind === 'wait' && !peek) {
      videoArea = timed && !videoUnavailable ? <WatchThisStep videoId={recipe.videoId} startSec={step.startSec!} endSec={step.endSec} onPress={() => { setPeek(true); setTimeout(playStepPart, 400); }} /> : null;
    } else if (reel && kind === 'measure') {
      // P11: the vertical video sits beside the quantities at its native ratio.
      const rw = Math.min(180, (width - 48) * 0.48);
      videoArea = (
        <View style={{ flexDirection: 'row', gap: 16 }}>
          {videoSlot({ width: rw, height: (rw * 16) / 9, borderRadius: radius.button, overflow: 'hidden' })}
          <View style={{ flex: 1 }}>
            <IngredientList rows={uses} askedId={askedId} onSwap={(id) => showSwap(id, false)} layout="stack" />
          </View>
        </View>
      );
    } else if (reel) {
      // P12: the Reel grows and is centred; only narrow side bands remain.
      const rh = Math.min(height * 0.5, 416);
      videoArea = (
        <View style={{ marginHorizontal: -16, backgroundColor: color.toastBg, alignItems: 'center' }}>
          {videoSlot({ width: (rh * 9) / 16, height: rh })}
        </View>
      );
    } else if (kind === 'watch') {
      // P2: edge-to-edge 16:9 player.
      videoArea = videoSlot({ marginHorizontal: -16, height: fullH });
    } else {
      videoArea = videoSlot({ width: (vh * 16) / 9, height: vh, alignSelf: 'center', borderRadius: radius.button, overflow: 'hidden' });
    }

    body = (
      <View style={{ flex: 1, paddingTop: insets.top, paddingHorizontal: 16 }}>
        <TopBar title={recipe.title} onExit={exit} onSteps={() => setShowSteps(true)} />
        <View style={{ gap: 4, marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 }}>
            <T v="supporting" style={{ fontFamily: 'Inter_600SemiBold' }}>Step {idx + 1} of {steps.length}</T>
            {timerChip ? <TimerChip label={timerChip.label} onPress={() => goTo(timerChip.step)} /> : <StepTypeTag kind={kind} />}
          </View>
          <ProgressSegments total={steps.length} current={idx} done={done} />
        </View>
        {videoUnavailable && showVideo && !(kind === 'wait' && !peek) ? (
          <View style={{ height: vh, borderRadius: radius.button, overflow: 'hidden' }}>
            <VideoUnavailable reason={videoReason} onRetry={recipe.embedBlocked ? undefined : () => { setPlayerError(null); setReady(false); }} onOpen={() => void Linking.openURL(recipe.url)} />
          </View>
        ) : (
          videoArea
        )}
        <ScrollFade resetKey={idx} contentContainerStyle={{ paddingTop: short ? 10 : 14, paddingBottom: 28, gap: short ? 10 : 14 }} showsVerticalScrollIndicator={false}>
          {kind === 'watch' && strip && !reel ? strip : null}
          {titleBlock()}
          {kind === 'wait' ? timerBlock : null}
          {!(reel && kind === 'measure') ? <IngredientList rows={uses} askedId={askedId} onSwap={(id) => showSwap(id, false)} /> : null}
        </ScrollFade>
        <View style={{ gap: 8, paddingBottom: insets.bottom + 10, paddingTop: 6 }}>
          {controls}
          <VoiceBar voice={V.voice} onToggle={toggleHandsFree} onTapToSpeak={() => void V.tapToSpeak()} onRetry={() => void V.retry()} />
        </View>
      </View>
    );
  } else {
    // ---- landscape: video left, step right (L1/L2/L3, L6/L7 for Reels)
    const topH = 52;
    const usableH = height - insets.top - insets.bottom - topH - 12;
    // Wait steps keep room under the video for the step title (L3); others only need the strip.
    const leftW = reel ? Math.min(usableH * (9 / 16), width * 0.28) : Math.min(width * (kind === 'watch' ? 0.56 : kind === 'wait' ? 0.44 : 0.5), ((usableH - (kind === 'wait' ? 120 : 66)) * 16) / 9);
    const vh = reel ? usableH : (leftW * 9) / 16;
    body = (
      <View style={{ flex: 1, paddingTop: insets.top + 4, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }}>
        <View style={{ height: topH, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconLabel icon="close" label="Exit" onPress={exit} testID="cook-exit" />
          <View style={{ gap: 4 }}>
            <T v="label">Step {idx + 1} of {steps.length}</T>
            <ProgressSegments total={steps.length} current={idx} done={done} compact />
          </View>
          <T v="supporting" numberOfLines={1} style={{ flex: 1 }}>{recipe.title}</T>
          {timerChip ? <TimerChip label={timerChip.label} onPress={() => goTo(timerChip.step)} /> : null}
          <VoicePill voice={V.voice} onToggle={toggleHandsFree} onTapToSpeak={() => void V.tapToSpeak()} />
          <IconLabel icon="list" label="Steps" onPress={() => setShowSteps(true)} testID="cook-steps" />
        </View>
        <View style={{ flex: 1, flexDirection: 'row', gap: 16, paddingBottom: insets.bottom + 8 }}>
          <View style={{ width: leftW, gap: 10 }}>
            {videoUnavailable ? (
              <View style={{ width: leftW, height: vh, borderRadius: radius.button, overflow: 'hidden' }}>
                <VideoUnavailable reason={videoReason} onOpen={() => void Linking.openURL(recipe.url)} />
              </View>
            ) : (
              videoSlot({ width: leftW, height: vh, borderRadius: radius.button, overflow: 'hidden' })
            )}
            {!reel ? strip : null}
            {!reel && kind === 'wait' ? titleBlock(false, true) : null}
          </View>
          <View style={{ flex: 1 }}>
            <ScrollFade resetKey={idx} contentContainerStyle={{ gap: 12, paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
              {kind === 'wait' && !reel ? timerBlock : titleBlock(reel && kind === 'watch')}
              {kind === 'wait' && reel ? timerBlock : null}
              {reel && kind === 'watch' && timed && !videoUnavailable ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  <View>
                    <T v="caption">In the video</T>
                    <T v="label">{clock2(step.startSec!)}{step.endSec !== undefined ? ` – ${clock2(step.endSec)}` : ''}</T>
                  </View>
                  <Btn type="tonal" size="small" icon="replay" label="Replay this moment" onPress={repeat} />
                </View>
              ) : null}
              {kind !== 'wait' ? <IngredientList rows={uses} askedId={askedId} onSwap={(id) => showSwap(id, false)} layout={reel ? 'tiles' : 'rows'} /> : null}
            </ScrollFade>
            {controls}
          </View>
        </View>
      </View>
    );
  }

  // The player is hidden (but alive) when no slot is on screen.
  const hasSlot = !videoUnavailable && (landscape || !(kind === 'wait' && !peek));
  const rect = hasSlot && slot ? slot : null;
  const overlayCompact = landscape || (rect ? rect.height < 200 : false);

  return (
    <View ref={rootRef} style={{ flex: 1, backgroundColor: color.background }} collapsable={false}>
      {body}

      {/* The one YouTube player, floated over the current slot. */}
      {!videoUnavailable ? (
        <View
          pointerEvents={rect ? 'auto' : 'none'}
          style={rect ? { position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height, borderRadius: kind === 'watch' && !landscape && !reel ? 0 : radius.button, overflow: 'hidden', backgroundColor: color.videoBg } : s.hiddenPlayer}
        >
          <YtPlayer
            ref={player}
            videoId={recipe.videoId}
            width={rect ? rect.width : 160}
            height={rect ? rect.height : 90}
            controls
            onReady={onPlayerReady}
            onError={onPlayerError}
            onTime={onTime}
            onStopped={onStopped}
          />
          {rect && ducked ? <VideoBadge icon="volume" label="Recipe audio lowered" /> : rect && repeating ? <VideoBadge icon="replay" label={`Replaying Step ${idx + 1}`} /> : null}
        </View>
      ) : null}

      {/* Overlay cards sit over the lower video — never over the step or the controls. */}
      {overlay ? (
        <View
          pointerEvents="box-none"
          style={
            rect && overlay.kind !== 'orientation'
              ? { position: 'absolute', left: rect.x + 10, width: Math.min(rect.width - 20, 420), top: Math.max(rect.y + 10, rect.y + rect.height - 10 - (overlayCompact ? 120 : 150)) }
              : rect && rect.height >= 200
                ? { position: 'absolute', left: rect.x + 16, right: width - rect.x - rect.width + 16, top: rect.y + 24 }
                : { position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 150 }
          }
        >
          <OverlayCard
            o={overlay}
            compact={overlayCompact}
            onClose={() => {
              setOverlay(null);
              setAskedId(null);
            }}
            onGoTo={goTo}
            onTryAgain={() => {
              setOverlay(null);
              if (V.voice.handsFree) V.announce('Go ahead.');
              else void V.tapToSpeak();
            }}
          />
        </View>
      ) : null}

      {showSteps ? (
        <StepOverview
          recipe={recipe}
          current={idx}
          done={done}
          pendingJump={pendingJump}
          side={landscape}
          bottomInset={insets.bottom}
          onPick={pickStep}
          onConfirmJump={() => pendingJump !== null && goTo(pendingJump)}
          onCancelJump={() => setPendingJump(null)}
          onClose={() => {
            setShowSteps(false);
            setPendingJump(null);
          }}
        />
      ) : null}

      {handsFreePrompt ? (
        <HandsFreePrompt
          bottomInset={insets.bottom}
          onTurnOn={() => {
            setHandsFreePrompt(false);
            onSettings({ askedHandsFree: true });
            void V.enable().then((ok) => onSettings({ handsFree: ok }));
          }}
          onNotNow={() => {
            setHandsFreePrompt(false);
            onSettings({ askedHandsFree: true, handsFree: false });
          }}
        />
      ) : null}
    </View>
  );
}

// -------------------------------------------------------------------------------------------------
function TopBar({ title, onExit, onSteps }: { title: string; onExit: () => void; onSteps: () => void }) {
  return (
    <View style={s.topBar}>
      <IconLabel icon="close" label="Exit" onPress={onExit} testID="cook-exit" />
      <T v="supporting" numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 15 }}>{title}</T>
      <IconLabel icon="list" label="Steps" onPress={onSteps} testID="cook-steps" />
    </View>
  );
}

function IconLabel({ icon, label, onPress, testID }: { icon: 'close' | 'list'; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={({ pressed }) => [s.iconLabel, pressed && { backgroundColor: color.surfaceMuted }]}>
      <Icon name={icon} size={20} />
      <T v="label" style={{ fontSize: 15 }}>{label}</T>
    </Pressable>
  );
}

/** P5 · Hands-free activation prompt — shown once at the start. "Not now" keeps Tap to speak. */
function HandsFreePrompt({ onTurnOn, onNotNow, bottomInset }: { onTurnOn: () => void; onNotNow: () => void; bottomInset: number }) {
  return (
    <View style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
      <Pressable accessibilityLabel="Not now" onPress={onNotNow} style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }]} />
      <SheetFrame style={{ paddingBottom: bottomInset + 20, maxWidth: 560, width: '100%', alignSelf: 'center', maxHeight: '94%' }}>
        <ScrollView contentContainerStyle={{ gap: 14 }} showsVerticalScrollIndicator={false}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="mic" size={22} color={color.primary} />
        </View>
        <T v="display" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34 }}>Cook hands-free?</T>
        <T v="body" style={{ color: color.textSecondary }}>Control your recipe with your voice, so your hands can stay on the pan. Say “Hey Cook”, then a command.</T>
        <View style={s.privacy}>
          <Icon name="lock" size={18} color={color.textSecondary} />
          <T v="caption" style={{ flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18 }}>The mic listens only while hands-free is on. Turn it off any time.</T>
        </View>
        <Btn testID="handsfree-on" icon="mic" label="Turn on hands-free" onPress={onTurnOn} />
        <Btn testID="handsfree-not-now" type="tertiary" label="Not now" onPress={onNotNow} />
        <T v="caption" style={{ textAlign: 'center', fontFamily: 'Inter_400Regular' }}>“Not now” keeps Tap to speak. The phone asks for the microphone only after you turn hands-free on.</T>
        </ScrollView>
      </SheetFrame>
    </View>
  );
}

/** 16 · Completion — no confetti, points or streaks. */
function Completion({ title, steps, done, minutes, insetTop, insetBottom, onFinish, onReturn }: { title: string; steps: number; done: number; minutes: number; insetTop: number; insetBottom: number; onFinish: () => void; onReturn: () => void }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.background }} contentContainerStyle={{ flexGrow: 1, paddingTop: insetTop + 16, paddingBottom: insetBottom + 16, paddingHorizontal: 16 }}>
      <ProgressSegments total={steps} current={steps - 1} done={new Set(Array.from({ length: steps }, (_, i) => i))} />
      <View style={{ marginTop: 32, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={24} color={color.primary} />
        </View>
        <View>
          <T v="display" accessibilityRole="header" style={{ fontSize: 44, lineHeight: 50 }}>Done.</T>
          <T v="supporting" style={{ fontSize: 15 }}>{title} complete</T>
        </View>
        <View style={s.stats}>
          <View style={s.stat}>
            <T v="section" style={{ fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30 }}>{Math.max(done, steps)} of {steps}</T>
            <T v="caption">steps completed</T>
          </View>
          <View style={[s.stat, { borderLeftWidth: 1, borderLeftColor: color.divider }]}>
            <T v="section" style={{ fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30 }}>{minutes} min</T>
            <T v="caption">cooking time</T>
          </View>
        </View>
      </View>
      <View style={{ flex: 1, minHeight: 24 }} />
      <View style={{ gap: 10, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <Btn testID="finish-cooking" label="Finish cooking" onPress={onFinish} />
        <Btn testID="return-to-youtube" type="secondary" icon="arrow_back" label="Return to YouTube" onPress={onReturn} />
        <Btn
          testID="share-after-cooking"
          type="tertiary"
          size="small"
          icon="share"
          label="Tell a friend about Cooking Assist"
          onPress={() => void Share.share({ message: `I just cooked ${title} step by step with Cooking Assist. It turns any YouTube recipe into steps that wait for you. Free: ${SITE_URL}` })}
        />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  topBar: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  iconLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 48, minWidth: 64, paddingHorizontal: 6, borderRadius: radius.button },
  hiddenPlayer: { position: 'absolute', left: -10000, top: 0, width: 160, height: 90, opacity: 0 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: color.surfaceMuted, borderRadius: 12, padding: 14 },
  stats: { flexDirection: 'row', backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.divider },
  stat: { flex: 1, padding: 16, gap: 2 },
});
