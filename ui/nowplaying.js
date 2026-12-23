// Song, cover and audio from the NowPlaying.WebSocket app (github.com/mrgogo7/NowPlaying.WebSocket).
// While it runs it beats the server's own readings; without it nothing changes.
const has = v => (v && v !== '-' ? v : ''); // the app sends "-" for "no data"

export function playerMedia(m, artVersion) {
  const timeline = m.timelineVisible !== false, art = has(m.albumArtUrl);
  return {
    title: has(m.title), artist: has(m.artist), album: has(m.album), isPlaying: m.isPlaying === true,
    positionSec: (timeline && m.positionSec) || 0, durationSec: (timeline && m.durationSec) || 0,
    albumArtUrl: art && `${art}?v=${artVersion}`,
  };
}

export const player = {};

export function connectPlayer(changed) {
  let last, track, version, reload;
  const show = () => { player.media = playerMedia(last, version); changed('nowPlaying'); };
  const socket = new WebSocket('ws://localhost:27871/');
  socket.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'audioVisualizer' && Array.isArray(m.spectrum)) {
      player.audio = m;
      player.audioAt = Date.now();
      changed('audioVisualizer');
    } else if (m.type === 'nowPlaying') {
      last = m;
      player.mediaAt = Date.now();
      const key = JSON.stringify([m.title, m.artist, m.album]);
      if (key !== track) {
        // The cover's link never changes, so a new version makes the browser load it again.
        track = key;
        version = Date.now();
        clearTimeout(reload);
        // Players often publish the cover a moment after the title: load it once more.
        reload = setTimeout(() => { version = Date.now(); show(); }, 2000);
      }
      show();
    }
  };
  socket.onclose = () => { // also fires when the app is not running
    clearTimeout(reload);
    player.media = player.audioAt = undefined;
    changed('nowPlaying');
    setTimeout(connectPlayer, 5000, changed);
  };
}
