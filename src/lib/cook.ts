import type { Step } from '../types';

export type Phase = 'ready' | 'playing' | 'waiting' | 'done';

/** Can the video drive this step? Adapted steps are never auto-played. */
export function isVideoDriven(step: Step, hasTiming: boolean): boolean {
  return hasTiming && !step.adapted && step.startSec !== undefined;
}

/** True once playback has reached the end of the step's window and we should pause. */
export function shouldAutoPause(phase: Phase, currentTime: number, step: Step, leadSec = 0.2): boolean {
  if (phase !== 'playing') return false;
  if (step.endSec === undefined) return false;
  return currentTime >= step.endSec - leadSec;
}

/** Where to seek when the user taps "back 10 s", never before the step start. */
export function backTarget(currentTime: number, step: Step, by = 10): number {
  return Math.max(step.startSec ?? 0, currentTime - by);
}

export function formatTimer(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  return `${h > 0 ? h + ':' : ''}${mm}:${String(r).padStart(2, '0')}`;
}

export type TimerStatus = 'idle' | 'running' | 'stopped' | 'done';
export type TimerState = {
  status: TimerStatus;
  /** Original length plus any added time (seconds). */
  totalSec: number;
  /** When running: wall-clock ms at which it finishes. */
  endAt?: number;
  /** When stopped: seconds that were left. */
  leftSec?: number;
};

export const newTimer = (seconds: number): TimerState => ({ status: 'idle', totalSec: seconds });

export function timerRemainingSec(t: TimerState, now: number): number {
  if (t.status === 'running' && t.endAt !== undefined) return Math.max(0, (t.endAt - now) / 1000);
  if (t.status === 'stopped') return t.leftSec ?? t.totalSec;
  if (t.status === 'done') return 0;
  return t.totalSec;
}

export function startTimer(t: TimerState, now: number): TimerState {
  const left = t.status === 'stopped' ? t.leftSec ?? t.totalSec : t.totalSec;
  return { ...t, status: 'running', endAt: now + left * 1000, leftSec: undefined };
}

/** Stop completely. The remaining time is remembered; Restart goes back to the full length. */
export function stopTimer(t: TimerState, now: number): TimerState {
  if (t.status !== 'running') return t;
  return { ...t, status: 'stopped', leftSec: timerRemainingSec(t, now), endAt: undefined };
}

export function restartTimer(t: TimerState, now: number, baseSeconds: number): TimerState {
  return { status: 'running', totalSec: baseSeconds, endAt: now + baseSeconds * 1000 };
}

export function addTime(t: TimerState, now: number, addSec: number): TimerState {
  if (t.status === 'running' && t.endAt !== undefined) return { ...t, totalSec: t.totalSec + addSec, endAt: t.endAt + addSec * 1000 };
  if (t.status === 'stopped') return { ...t, totalSec: t.totalSec + addSec, leftSec: (t.leftSec ?? t.totalSec) + addSec };
  if (t.status === 'done') return { status: 'running', totalSec: addSec, endAt: now + addSec * 1000 };
  return { ...t, totalSec: t.totalSec + addSec };
}

export function tickTimer(t: TimerState, now: number): TimerState {
  if (t.status === 'running' && t.endAt !== undefined && now >= t.endAt) return { ...t, status: 'done', endAt: undefined };
  return t;
}

export type StepProgress = { frac: number; elapsedSec: number; remainingSec: number; totalSec: number };

/** How far through a step's video window we are. Undefined when the step has no known window. */
export function stepProgress(currentTime: number, step: { startSec?: number; endSec?: number }): StepProgress | undefined {
  if (step.startSec === undefined || step.endSec === undefined || step.endSec <= step.startSec) return undefined;
  const total = step.endSec - step.startSec;
  const elapsed = Math.min(total, Math.max(0, currentTime - step.startSec));
  return { frac: elapsed / total, elapsedSec: elapsed, remainingSec: total - elapsed, totalSec: total };
}

/** Where "back 10 s" should land after a step has ended: 10 s before its end, never before its start. */
export function rewindTarget(step: { startSec?: number; endSec?: number }, lastTime: number, by = 10): number {
  const from = (step.endSec ?? lastTime) - by;
  return Math.max(step.startSec ?? 0, from);
}
