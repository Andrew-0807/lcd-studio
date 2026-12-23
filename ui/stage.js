// Live data and drawing, shared by the LCD page and the editor preview.
import { connectPlayer, player } from './nowplaying.js';
import { onMonitoring } from './nzxt.js';
import { TYPES, SENSORS, WEATHER_QUERY, backgroundCss, filters, loadState, look, mediaTag, needsAudio, sensorValue, str } from './elements.js';

const own = {}; // the server's readings, used while NowPlaying.WebSocket sends nothing
export const ctx = {
  now: Date.now(), history: {}, icons: new Map(), weather, gpu: 'auto',
  get media() { return player.media ?? own.media; },
  get mediaAt() { return player.media ? player.mediaAt : own.mediaAt; },
  get audio() { return Date.now() - player.audioAt < 3000 ? player.audio : own.audio; },
};
let redraw = () => {};

let queued;
export function refresh() {
  queued ??= setTimeout(() => { queued = undefined; ctx.now = Date.now(); redraw(); });
}

const forecasts = new Map();
function weather(place) {
  if (!place) return undefined;
  const key = `latitude=${place.lat}&longitude=${place.lon}`;
  let f = forecasts.get(key);
  if (!f) forecasts.set(key, (f = { next: 0 }));
  if (Date.now() > f.next) {
    f.next = Date.now() + 60e3; // retry after a minute if this fails
    fetch(`https://api.open-meteo.com/v1/forecast?${key}&${WEATHER_QUERY}`)
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(data => { f.data = data; f.next = Date.now() + 15 * 60e3; refresh(); })
      .catch(e => console.warn('weather', e));
  }
  return f.data;
}

let audio;
export function setState(state) {
  ctx.state = state;
  ctx.gpu = state.gpu;
  updateAudio();
  refresh();
}
export function updateAudio() {
  const wanted = needsAudio(ctx.state.presets.find(p => p.id === ctx.state.active));
  if (wanted && !audio) {
    audio = new EventSource('/api/audio');
    audio.addEventListener('audioVisualizer', e => { own.audio = JSON.parse(e.data); refresh(); });
  } else if (!wanted && audio) {
    audio.close();
    audio = own.audio = undefined;
  }
}

export function connect(draw, onState = raw => raw && setState(loadState(raw))) {
  redraw = draw;
  // Opened here, not at import: the first event is the saved state and must find its listener.
  const events = new EventSource('/api/events');
  events.addEventListener('state', e => onState(JSON.parse(e.data)));
  events.addEventListener('nowPlaying', e => { own.media = JSON.parse(e.data); own.mediaAt = Date.now(); refresh(); });
  connectPlayer(type => { if (type === 'nowPlaying' || audio) refresh(); });
  onMonitoring(events, data => {
    ctx.data = data;
    ctx.now = Date.now();
    for (const key in SENSORS) {
      const v = sensorValue(key, ctx), h = (ctx.history[key] ??= []);
      if (typeof v === 'number') h.push(v);
      if (h.length > 600) h.shift();
    }
    refresh();
  });
  const tick = () => { refresh(); setTimeout(tick, 1000 - (Date.now() % 1000)); };
  tick();
  fetch('lucide.svg').then(r => r.text()).then(svg => {
    for (const s of new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('symbol'))
      if (!s.querySelector('use')) ctx.icons.set(s.id, s.innerHTML); // a <use> is an old name for another icon
    refresh();
  });
}

const fonts = new Set(['system-ui', 'sans-serif', 'serif', 'monospace', 'Segoe UI', 'Arial', 'Consolas', 'Georgia', 'Impact', '']);
function loadFont(name) {
  if (fonts.has(name)) return;
  fonts.add(name);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  // The old css endpoint skips weights a font lacks; css2 would reject the whole request.
  link.href = `https://fonts.googleapis.com/css?family=${encodeURIComponent(name)}:300,400,500,600,700,800,900&display=swap`;
  document.head.append(link);
}

// Only touches the DOM when something changed, so videos, GIFs and CSS animations keep running.
function put(node, key, value) {
  if (node[`_${key}`] === value) return;
  node[`_${key}`] = value;
  if (key === 'html') node.innerHTML = value;
  else node.style.cssText = value;
}
const div = className => Object.assign(document.createElement('div'), { className });

// Custom CSS runs inside @scope, so it can only style its own element or preset. insertRule takes
// exactly one rule, so text that closes the block early to reach the rest of the page is refused.
const scoped = (root, css) => `@scope (${root}) { ${css} }`;
const cssRules = p => (p.cssBlocked ? [] : [
  p.css.trim() && scoped('.stage', p.css),
  ...p.elements.map(e => e.css.trim() && scoped(`.el[data-id="${e.id}"]`, `:scope { ${e.css} }`)),
].filter(Boolean));
export function cssProblem(css, forPreset) {
  try {
    new CSSStyleSheet().insertRule(scoped('.stage', forPreset ? css : `:scope { ${css} }`));
  } catch {
    return 'This CSS is not used: check that every { has its }.';
  }
}

export class Stage {
  constructor(parent) {
    this.root = div('stage');
    this.bg = div('bg');
    this.media = div('bg-media');
    this.layers = div('layers');
    this.root.append(this.bg, this.media, this.layers);
    parent.append(this.root);
    this.nodes = new Map();
    this.sheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.sheet];
  }
  style(preset) {
    const rules = cssRules(preset), key = rules.join('\n');
    if (key === this.css) return;
    this.css = key;
    this.sheet.replaceSync('');
    for (const rule of rules) {
      try { this.sheet.insertRule(rule); } catch (e) { console.warn('custom CSS ignored:', e.message); }
    }
  }
  draw(preset) {
    const { id, bg, elements } = preset;
    if (id !== this.preset) { // fresh nodes, so entrances play for every preset
      this.preset = id;
      this.nodes.clear();
      this.layers.replaceChildren();
    }
    this.style(preset);
    put(this.bg, 'css', `background:${backgroundCss(bg.fill, ctx)}`);
    put(this.media, 'css', `object-fit:${bg.fit};opacity:${bg.opacity};transform:translate(${bg.x}px,${bg.y}px) scale(${bg.scale});filter:${filters(bg) || 'none'}`);
    put(this.media, 'html', bg.src ? str(mediaTag(bg.src, 'width:100%;height:100%;object-fit:inherit')) : '');
    const shown = elements.filter(e => !e.hidden), ids = new Set(shown.map(e => e.id));
    for (const [id, node] of this.nodes) if (!ids.has(id)) { node.el.remove(); this.nodes.delete(id); }
    shown.forEach((e, z) => {
      let n = this.nodes.get(e.id);
      if (!n) {
        n = { el: div('el'), react: div('react'), enter: div('enter'), loop: div('loop'), glass: div('glass'), fx: div('fx') };
        n.el.append(n.react);
        n.react.append(n.enter);
        n.enter.append(n.loop);
        n.loop.append(n.glass, n.fx);
        n.el.dataset.id = e.id;
        n.el.dataset.type = e.type;
        this.nodes.set(e.id, n);
        this.layers.append(n.el);
      }
      if (e.font) loadFont(e.font);
      put(n.el, 'css', `z-index:${z};left:${e.x - e.w / 2}px;top:${e.y - e.h / 2}px;width:${e.w}px;height:${e.h}px;transform:rotate(${e.rot}deg);` + (e.locked ? 'pointer-events:none;' : ''));
      const styles = look(e, ctx);
      for (const part in styles) put(n[part], 'css', styles[part]);
      put(n.fx, 'html', `<svg width="${e.w}" height="${e.h}" viewBox="0 0 ${e.w} ${e.h}">${str(TYPES[e.type].render(e, ctx))}</svg>`);
    });
  }
}
