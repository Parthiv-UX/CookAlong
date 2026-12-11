import React, { forwardRef, useCallback, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { buildPlayerHtml, mapPlayerError } from '../lib/playerHtml';

// YouTube requires embeds to identify the host app; a real https origin avoids "player configuration" errors.
const EMBED_ORIGIN = 'https://cookalong.app'; // kept: the YouTube embed is registered against this origin

export type YtPlayerHandle = {
  /** Jump to `start` and play. If `end` is given the player pauses itself there. */
  playFrom: (start: number, end?: number) => void;
  seekTo: (seconds: number) => void;
  play: () => void;
  pause: () => void;
  /** Forget any automatic stop point (used when the cook moves on). */
  clearStop: () => void;
  /** 0-100. Used to duck the recipe audio while the mic listens. */
  setVolume: (v: number) => void;
};

type Props = {
  videoId: string;
  width: number;
  height: number;
  controls: boolean;
  onReady: () => void;
  onError: (reason: string) => void;
  /** Called about 5 times a second while the player is ready. state: 1 playing, 2 paused, 3 buffering, 0 ended. */
  onTime: (seconds: number, state: number, duration?: number) => void;
  /** The page paused itself because the step's end was reached. */
  onStopped: (seconds: number) => void;
};

export const YtPlayer = forwardRef<YtPlayerHandle, Props>(function YtPlayer({ videoId, width, height, controls, onReady, onError, onTime, onStopped }, ref) {
  // react-native-webview's ref type differs per platform; we only call injectJavaScript.
  const web = useRef<any>(null);
  const html = useMemo(() => buildPlayerHtml(videoId, controls), [videoId, controls]);

  const run = useCallback((js: string) => {
    web.current?.injectJavaScript(`try { ${js} } catch (e) {} true;`);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      playFrom: (start, end) => run(`window.cb.playFrom(${Number(start)}, ${end === undefined ? 'null' : Number(end)});`),
      seekTo: (s) => run(`window.cb.seek(${Number(s)});`),
      play: () => run('window.cb.play();'),
      pause: () => run('window.cb.pause();'),
      clearStop: () => run('window.cb.clearStop();'),
      setVolume: (v) => run(`window.cb.setVolume(${Math.max(0, Math.min(100, Math.round(Number(v) || 0)))});`),
    }),
    [run],
  );

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      let m: any;
      try {
        m = JSON.parse(e.nativeEvent.data);
      } catch {
        return;
      }
      if (m.t === 'time') onTime(m.time, m.s, typeof m.d === 'number' && m.d > 0 ? m.d : undefined);
      else if (m.t === 'stopped') onStopped(m.time);
      else if (m.t === 'ready') onReady();
      else if (m.t === 'error') onError(mapPlayerError(Number(m.c)));
    },
    [onTime, onStopped, onReady, onError],
  );

  // The browser preview has no WebView: show the design's striped placeholder so layouts can be checked.
  if (Platform.OS === 'web') return <View style={{ width, height, backgroundColor: '#2A2725' }} />;

  return (
    <View style={{ width, height, backgroundColor: '#000' }}>
      <WebView
        ref={web}
        source={{ html, baseUrl: EMBED_ORIGIN }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction={false}
        bounces={false}
        setSupportMultipleWindows={false}
        onMessage={onMessage}
        style={{ backgroundColor: 'transparent' }}
      />
    </View>
  );
});
