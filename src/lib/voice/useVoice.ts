/**
 * Hands-free voice for Cooking Mode.
 *
 * Engine: Android's speech recogniser through `expo-speech-recognition`.
 *  - Indian English (en-IN) first, as in the case study; falls back to en-US if the phone lacks it.
 *  - On-device recognition whenever the phone supports it, so kitchen audio is not sent anywhere.
 *  - Continuous mode, restarted whenever Android ends a session, only while hands-free is on.
 * Answers are read aloud with `expo-speech` (the phone's text-to-speech).
 *
 * The mic is never opened unless the cook turned Hands-free on, or tapped "Tap to speak" once.
 */
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { afterWake, interpret, type Intent } from './commands';
import { initialVoice, micShouldRun, voiceReducer, type Voice } from './machine';

/** What Cooking Mode does with a command. Return what the voice bar should say. */
export type IntentResult =
  | { kind: 'heard'; label: string; sub: string }
  | { kind: 'answer'; sub: string; speak: string }
  | { kind: 'notUnderstood' }
  | { kind: 'ignored' };

const HEARD_MS = 2500;
const ERROR_MS = 4000;

export function useVoice(opts: {
  onIntent: (i: Intent) => IntentResult;
  /** Lower / restore the recipe video's volume. */
  onDuck: (ducked: boolean) => void;
  /** Words the recogniser should expect (ingredient names, "Hey Cook"). */
  vocabulary: string[];
}) {
  const [voice, dispatch] = useReducer(voiceReducer, initialVoice);
  const ref = useRef<Voice>(voice);
  ref.current = voice;
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const running = useRef(false);
  const speaking = useRef(false);
  const lang = useRef('en-IN');
  const onDevice = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failures = useRef(0);

  const settleIn = useCallback((ms: number) => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => dispatch({ type: 'settle' }), ms);
  }, []);

  const startEngine = useCallback(() => {
    if (running.current || speaking.current) return;
    running.current = true;
    try {
      ExpoSpeechRecognitionModule.start({
        lang: lang.current,
        interimResults: true,
        continuous: !ref.current.oneShot,
        maxAlternatives: 1,
        requiresOnDeviceRecognition: onDevice.current,
        addsPunctuation: false,
        contextualStrings: ['Hey Cook', 'next', 'repeat', 'go back', 'start the timer', 'how much', ...optsRef.current.vocabulary].slice(0, 100),
        androidIntentOptions: {
          // Kitchens are noisy and cooks pause mid-sentence; give them a moment.
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 1200,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 1000,
          EXTRA_MASK_OFFENSIVE_WORDS: false,
        },
        // Do not pause the recipe video: we duck it ourselves only while someone is speaking to us.
        androidAudioFocus: false,
        iosCategory: { category: 'playAndRecord', categoryOptions: ['defaultToSpeaker', 'mixWithOthers', 'allowBluetooth'], mode: 'measurement' },
      });
    } catch {
      running.current = false;
    }
  }, []);

  const stopEngine = useCallback(() => {
    if (restartTimer.current) clearTimeout(restartTimer.current);
    if (!running.current) return;
    running.current = false;
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch {
      /* already stopped */
    }
  }, []);

  /** Speak an answer with the mic paused, so the app does not hear itself. */
  const say = useCallback(
    (text: string, then?: () => void) => {
      speaking.current = true;
      stopEngine();
      optsRef.current.onDuck(true);
      Speech.stop();
      Speech.speak(text, {
        language: lang.current,
        rate: 0.95,
        onDone: () => {
          speaking.current = false;
          optsRef.current.onDuck(false);
          then?.();
          if (micShouldRun(ref.current)) startEngine();
        },
        onStopped: () => {
          speaking.current = false;
          optsRef.current.onDuck(false);
        },
        onError: () => {
          speaking.current = false;
          optsRef.current.onDuck(false);
          then?.();
        },
      });
    },
    [startEngine, stopEngine],
  );

  const handleIntent = useCallback(
    (intent: Intent) => {
      const r = optsRef.current.onIntent(intent);
      const now = Date.now();
      if (r.kind === 'ignored') return;
      if (r.kind === 'notUnderstood') {
        dispatch({ type: 'notUnderstood' });
        optsRef.current.onDuck(false);
        settleIn(ERROR_MS);
        if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return;
      }
      if (r.kind === 'heard') {
        dispatch({ type: 'heard', label: r.label, sub: r.sub, now });
        optsRef.current.onDuck(false);
        settleIn(HEARD_MS);
        if (Platform.OS !== 'web') void Haptics.selectionAsync();
        return;
      }
      dispatch({ type: 'answering', sub: r.sub, now });
      if (settleTimer.current) clearTimeout(settleTimer.current);
      say(r.speak, () => settleIn(1500));
    },
    [say, settleIn],
  );

  // ---- recogniser events
  useEffect(() => {
    const subs = [
      ExpoSpeechRecognitionModule.addListener('start', () => {
        failures.current = 0;
      }),
      ExpoSpeechRecognitionModule.addListener('result', (e) => {
        const heard = e.results?.[0]?.transcript?.trim() ?? '';
        if (!heard) return;
        const v = ref.current;
        const now = Date.now();
        if (!e.isFinal) {
          // Show the transcript as it forms, once we know it is meant for us.
          const after = afterWake(heard);
          if (after !== null) {
            if (v.state !== 'listening') {
              dispatch({ type: 'woke', now });
              optsRef.current.onDuck(true);
              if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            }
            if (after) dispatch({ type: 'partial', text: after });
          } else if (v.state === 'listening') dispatch({ type: 'partial', text: heard });
          return;
        }
        const { woke, intent } = interpret(heard, { now, followUntil: v.followUntil, oneShot: v.oneShot });
        if (woke && !intent) {
          // "Hey Cook" alone: wait for the command in the next breath.
          if (v.state !== 'listening') dispatch({ type: 'woke', now });
          optsRef.current.onDuck(true);
          settleIn(8000);
          return;
        }
        if (intent) handleIntent(intent);
        if (v.oneShot) {
          stopEngine();
          dispatch({ type: 'oneShotEnded' });
        }
      }),
      ExpoSpeechRecognitionModule.addListener('error', (e) => {
        const code = String(e.error);
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          running.current = false;
          dispatch({ type: 'unavailable', reason: 'Microphone not allowed · touch works' });
        } else if (code === 'language-not-supported' && lang.current !== 'en-US') {
          lang.current = 'en-US';
        } else if (code !== 'no-speech' && code !== 'speech-timeout' && code !== 'aborted') {
          failures.current += 1;
          if (failures.current >= 5) {
            running.current = false;
            dispatch({ type: 'unavailable', reason: 'Voice stopped working · touch works' });
          }
        }
      }),
      ExpoSpeechRecognitionModule.addListener('end', () => {
        running.current = false;
        const v = ref.current;
        if (v.oneShot) {
          dispatch({ type: 'oneShotEnded' });
          optsRef.current.onDuck(false);
          return;
        }
        // Android ends sessions on its own; keep listening while hands-free is on.
        if (micShouldRun(v) && !speaking.current) {
          const delay = Math.min(4000, 250 * 2 ** failures.current);
          restartTimer.current = setTimeout(startEngine, delay);
        }
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [handleIntent, settleIn, startEngine, stopEngine]);

  // ---- start/stop the mic to follow the state machine
  const shouldRun = micShouldRun(voice);
  useEffect(() => {
    if (shouldRun) startEngine();
    else stopEngine();
  }, [shouldRun, startEngine, stopEngine]);

  useEffect(
    () => () => {
      stopEngine();
      Speech.stop();
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [stopEngine],
  );

  /** Hands-free switch on: ask for the mic here (explicit opt-in), then start. */
  const enable = useCallback(async () => {
    dispatch({ type: 'enable' });
    try {
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        dispatch({ type: 'unavailable', reason: 'No speech recogniser on this phone' });
        return false;
      }
      const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!p.granted) {
        dispatch({ type: 'unavailable', reason: 'Microphone not allowed · touch works' });
        return false;
      }
      try {
        onDevice.current = Platform.OS !== 'web' && ExpoSpeechRecognitionModule.supportsOnDeviceRecognition();
      } catch {
        onDevice.current = false;
      }
      dispatch({ type: 'ready' });
      return true;
    } catch {
      dispatch({ type: 'unavailable', reason: 'Voice unavailable · touch works' });
      return false;
    }
  }, []);

  const disable = useCallback(() => {
    stopEngine();
    Speech.stop();
    optsRef.current.onDuck(false);
    dispatch({ type: 'disable' });
  }, [stopEngine]);

  const tapToSpeak = useCallback(async () => {
    const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync().catch(() => ({ granted: false }));
    if (!p.granted) {
      dispatch({ type: 'unavailable', reason: 'Microphone not allowed · touch works' });
      return;
    }
    optsRef.current.onDuck(true);
    dispatch({ type: 'tapToSpeak' });
  }, []);

  /** Speak something without a command (timer done, "Done. Enjoy your curry."). Only when hands-free is on. */
  const announce = useCallback(
    (text: string) => {
      if (ref.current.handsFree) say(text);
    },
    [say],
  );

  return { voice, enable, disable, tapToSpeak, announce, retry: enable };
}
