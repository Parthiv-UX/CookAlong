import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import type { TimerSpec } from '../types';
import { addTime, newTimer, restartTimer, startTimer, stopTimer, tickTimer, type TimerState } from './cook';

const CHANNEL = 'timers';
let configured = false;

export async function setupNotifications() {
  if (configured || Platform.OS === 'web') return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Cooking timers',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 250, 400],
      sound: 'default',
    });
  }
}

async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

async function schedule(label: string, seconds: number): Promise<string | null> {
  try {
    if (!(await ensurePermission())) return null;
    return await Notifications.scheduleNotificationAsync({
      content: { title: 'Timer done', body: label, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: Date.now() + Math.max(1, Math.round(seconds)) * 1000, channelId: CHANNEL, delivery: 'alarmClock' },
    });
  } catch {
    return null;
  }
}

async function cancel(id: string | undefined) {
  if (!id || Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    /* already fired */
  }
}

export function useTimers(specs: TimerSpec[]) {
  const [timers, setTimers] = useState<Record<string, TimerState>>(() => Object.fromEntries(specs.map((s) => [s.id, newTimer(s.seconds)])));
  const [now, setNow] = useState(Date.now());
  const ref = useRef(timers);
  const notif = useRef<Record<string, string>>({});
  const specsRef = useRef(specs);
  ref.current = timers;

  useEffect(() => {
    void setupNotifications();
    const iv = setInterval(() => {
      const n = Date.now();
      setNow(n);
      const cur = ref.current;
      let changed = false;
      const next: Record<string, TimerState> = {};
      for (const [id, t] of Object.entries(cur)) {
        const u = tickTimer(t, n);
        if (u !== t) {
          changed = true;
          if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        next[id] = u;
      }
      if (changed) setTimers(next);
    }, 250);
    return () => {
      clearInterval(iv);
      Object.values(notif.current).forEach((i) => void cancel(i));
    };
  }, []);

  const labelOf = (id: string) => specsRef.current.find((s) => s.id === id)?.label ?? 'Timer';
  const baseOf = (id: string) => specsRef.current.find((s) => s.id === id)?.seconds ?? 60;

  const update = useCallback((id: string, fn: (t: TimerState, n: number) => TimerState, reschedule: boolean) => {
    const n = Date.now();
    const cur = ref.current[id];
    if (!cur) return;
    const next = fn(cur, n);
    setTimers((p) => ({ ...p, [id]: next }));
    ref.current = { ...ref.current, [id]: next };
    void cancel(notif.current[id]);
    delete notif.current[id];
    if (reschedule && next.status === 'running' && next.endAt) {
      void schedule(labelOf(id), (next.endAt - n) / 1000).then((nid) => {
        if (nid) notif.current[id] = nid;
      });
    }
  }, []);

  return {
    timers,
    now,
    start: (id: string) => update(id, (t, n) => startTimer(t, n), true),
    stop: (id: string) => update(id, (t, n) => stopTimer(t, n), false),
    restart: (id: string) => update(id, (t, n) => restartTimer(t, n, baseOf(id)), true),
    add: (id: string, sec: number) => update(id, (t, n) => addTime(t, n, sec), true),
  };
}
