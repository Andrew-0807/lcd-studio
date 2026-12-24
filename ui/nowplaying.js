// Song, cover and audio from the NowPlaying.WebSocket app (github.com/mrgogo7/NowPlaying.WebSocket).
// While it runs it beats the server's own readings; without it nothing changes.
const has = v => (v && v !== '-' ? v : ''); // the app sends "-" for "no data"

export function playerMedia(m, cover) {
  const timeline = m.timelineVisible !== false;
  return {
    title: has(m.title), artist: has(m.artist), album: has(m.album), isPlaying: m.isPlaying === true,
    positionSec: (timeline && m.positionSec) || 0, durationSec: (timeline && m.durationSec) || 0,
    albumArtUrl: cover,
  };
}

export const player = {};

// The app wins, but what it does not know is taken from the server's own readings.
export function currentMedia(own, app = player) {
  if (!app.media?.title) return own.media ? own : app;
  if (app.media.albumArtUrl || own.media?.title !== app.media.title) return app;
  return { media: { ...app.media, albumArtUrl: own.media.albumArtUrl }, mediaAt: app.mediaAt };
}

export function connectPlayer(changed) {
  let last, track, cover = '', timer;
  const show = () => { player.media = playerMedia(last, cover); changed('nowPlaying'); };
  // The cover's link never changes, so a version makes the browser load it again. It is shown once it has loaded.
  // Players often publish it a moment after the title: load it a second time, and keep trying while it fails.
  const load = (link, key, tries) => {
    const img = new Image(), src = `${link}?v=${Date.now()}`;
    const again = () => { if (key === track) timer = setTimeout(load, 2000, link, key, tries + 1); };
    img.onload = () => {
      if (key !== track) return;
      cover = src;
      show();
      if (!tries) again();
    };
    img.onerror = () => tries < 15 && again();
    img.src = src;
  };
  const socket = new WebSocket('ws://localhost:27871/');
  socket.onopen = () => { player.connected = true; changed('nowPlaying'); };
  socket.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'audioVisualizer' && Array.isArray(m.spectrum)) {
      player.audio = m;
      player.audioAt = Date.now();
      changed('audioVisualizer');
    } else if (m.type === 'nowPlaying') {
      last = m;
      player.mediaAt = Date.now();
      const link = has(m.albumArtUrl), key = JSON.stringify([m.title, m.artist, m.album, link]);
      if (key !== track) {
        track = key;
        cover = '';
        clearTimeout(timer);
        if (link) load(link, key, 0);
      }
      show();
    }
  };
  socket.onclose = () => { // also fires when the app is not running
    clearTimeout(timer);
    track = undefined;
    player.connected = false;
    player.media = player.audioAt = undefined;
    changed('nowPlaying');
    setTimeout(connectPlayer, 5000, changed);
  };
}
