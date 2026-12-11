/**
 * Voice bar state machine — Figma → Design System → "04 · Voice state flow".
 *
 *  Off → Loading → On                 user turns Hands-free on (explicit opt-in; mic permission asked here)
 *  On → Listening                     hears "Hey Cook" (soft chime)
 *  Listening → Heard/Answering/Error  command, question, or not understood
 *  Heard/Answering → On               follow-up window 8 s: no need to repeat "Hey Cook"
 *  Any → Unavailable                  permission denied or recogniser missing → touch-only, retry offered
 *
 * With hands-free off, "Tap to speak" runs one listening turn (no wake word) and returns to Off.
 * Touch works in every state.
 */
import { FOLLOW_UP_MS } from './commands';

export type VoiceState = 'off' | 'loading' | 'on' | 'listening' | 'heard' | 'answering' | 'error' | 'unavailable';

export type Voice = {
  state: VoiceState;
  /** Hands-free (wake-word) mode is on. False = Tap to speak only. */
  handsFree: boolean;
  /** Bold line of the voice bar. */
  label: string;
  /** Second line: transcript, answer or hint. */
  sub: string;
  /** Until when a bare command works without "Hey Cook" (ms epoch). */
  followUntil: number;
  /** A single Tap-to-speak turn is running. */
  oneShot: boolean;
};

export type VoiceEvent =
  | { type: 'enable' }
  | { type: 'ready' }
  | { type: 'disable' }
  | { type: 'unavailable'; reason?: string }
  | { type: 'tapToSpeak' }
  | { type: 'woke'; now: number }
  | { type: 'partial'; text: string }
  | { type: 'heard'; label: string; sub: string; now: number }
  | { type: 'answering'; sub: string; now: number }
  | { type: 'notUnderstood' }
  | { type: 'settle' }
  | { type: 'oneShotEnded' };

export const IDLE_ON: Pick<Voice, 'label' | 'sub'> = { label: 'Hands-free on', sub: 'Say “Hey Cook”, then a command' };
export const IDLE_OFF: Pick<Voice, 'label' | 'sub'> = { label: 'Tap to speak', sub: 'Mic off · touch always works' };

export const initialVoice: Voice = { state: 'off', handsFree: false, ...IDLE_OFF, followUntil: 0, oneShot: false };

const rest = (v: Voice): Voice =>
  v.handsFree ? { ...v, state: 'on', ...IDLE_ON, oneShot: false } : { ...v, state: 'off', ...IDLE_OFF, oneShot: false, followUntil: 0 };

export function voiceReducer(v: Voice, e: VoiceEvent): Voice {
  switch (e.type) {
    case 'enable':
      return { ...v, state: 'loading', handsFree: true, label: 'Getting voice ready…', sub: 'Asking for the microphone', oneShot: false };
    case 'ready':
      return v.state === 'loading' ? { ...v, state: 'on', ...IDLE_ON } : v;
    case 'disable':
      return { ...initialVoice };
    case 'unavailable':
      return { ...v, state: 'unavailable', handsFree: false, label: 'Voice unavailable', sub: e.reason ?? 'Touch always works', oneShot: false, followUntil: 0 };
    case 'tapToSpeak':
      return { ...v, state: 'listening', label: 'I’m listening', sub: 'Say a command', oneShot: true };
    case 'woke':
      return { ...v, state: 'listening', label: 'I’m listening', sub: '…', followUntil: e.now + FOLLOW_UP_MS };
    case 'partial':
      return v.state === 'listening' ? { ...v, sub: `“${e.text}”` } : v;
    case 'heard':
      return { ...v, state: 'heard', label: `Heard “${e.label}”`, sub: e.sub, followUntil: e.now + FOLLOW_UP_MS };
    case 'answering':
      return { ...v, state: 'answering', label: 'Answering', sub: e.sub, followUntil: e.now + FOLLOW_UP_MS };
    case 'notUnderstood':
      return { ...v, state: 'error', label: 'Didn’t catch that', sub: 'Say it again, or tap', oneShot: false };
    case 'settle':
      if (v.state === 'heard' || v.state === 'answering' || v.state === 'error' || (v.state === 'listening' && !v.oneShot)) return rest(v);
      return v;
    case 'oneShotEnded':
      return v.oneShot && v.state === 'listening' ? rest(v) : v;
  }
}

/** Is the microphone supposed to be open right now? */
export function micShouldRun(v: Voice): boolean {
  return (v.handsFree && v.state !== 'loading' && v.state !== 'unavailable') || v.oneShot;
}
