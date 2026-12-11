/**
 * The page that runs inside the WebView and hosts the official YouTube IFrame player.
 *
 * Why our own page instead of a player library: on Android, react-native-webview delivers
 * `postMessage` to `document` while the library listened on `window`, so its play/pause
 * commands never arrived and the video could not be paused. Here every command is plain
 * injected JavaScript (the channel that does work), and the page itself pauses at the end of
 * a step, so stopping does not depend on a round trip over the React Native bridge.
 */
const ID = /^[\w-]{11}$/;

export function buildPlayerHtml(videoId: string, controls: boolean): string {
  if (!ID.test(videoId)) throw new Error('Invalid video id');
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#player{position:absolute;top:0;left:0;width:100%;height:100%}</style>
</head>
<body>
<div id="player"></div>
<script>
var player = null;
var stopAt = null;      // pause automatically when playback reaches this many seconds
var graceUntil = 0;     // right after a seek the player may still report the old position
function post(o) { window.ReactNativeWebView.postMessage(JSON.stringify(o)); }

window.cb = {
  playFrom: function (start, end) {
    stopAt = (end === null || end === undefined) ? null : end;
    graceUntil = Date.now() + 1500;
    player.seekTo(start, true);
    player.playVideo();
  },
  seek: function (t) { graceUntil = Date.now() + 1500; player.seekTo(t, true); },
  play: function () { player.playVideo(); },
  pause: function () { player.pauseVideo(); },
  clearStop: function () { stopAt = null; },
  // Ducking: lowered while the mic listens or an answer is spoken ("Recipe audio lowered").
  setVolume: function (v) { player.setVolume(v); }
};

function tick() {
  try {
    var t = player.getCurrentTime();
    var s = player.getPlayerState();
    if (stopAt !== null && s === 1 && Date.now() > graceUntil && t >= stopAt - 0.2) {
      player.pauseVideo();
      stopAt = null;
      post({ t: 'stopped', time: t });
    }
    post({ t: 'time', time: t, s: s, d: player.getDuration() });
  } catch (e) { /* player not ready yet */ }
}

function onYouTubeIframeAPIReady() {
  player = new YT.Player('player', {
    width: '100%', height: '100%', videoId: '${videoId}',
    playerVars: { controls: ${controls ? 1 : 0}, rel: 0, cc_load_policy: 0, playsinline: 1, modestbranding: 1, fs: 1, iv_load_policy: 3 },
    events: {
      onReady: function () { post({ t: 'ready' }); setInterval(tick, 200); },
      onStateChange: function (e) { post({ t: 'state', s: e.data }); },
      onError: function (e) { post({ t: 'error', c: e.data }); }
    }
  });
}
var tag = document.createElement('script');
tag.src = 'https://www.youtube.com/iframe_api';
document.head.appendChild(tag);
</script>
</body>
</html>`;
}

/** YouTube IFrame API error codes → the names the UI already understands. */
export function mapPlayerError(code: number): string {
  if (code === 100) return 'video_not_found';
  if (code === 101 || code === 150) return 'embed_not_allowed';
  return 'player_error';
}
