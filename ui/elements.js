// Every element type is a list of fields (the inspector is generated from them) plus a render function.
// No DOM access here, so elements.test.js can run it under plain node.

export const SIZE = 640; // layouts live in a 640x640 space and are scaled to the real LCD

// ---------- escaping template: presets can be imported, so nothing is trusted ----------
class Raw { constructor(s) { this.s = s; } }
const esc = v =>
  v instanceof Raw ? v.s
  : Array.isArray(v) ? v.map(esc).join('')
  : v == null || v === false ? ''
  : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
export const html = (s, ...v) => new Raw(s.reduce((a, part, i) => a + esc(v[i - 1]) + part));
export const raw = s => new Raw(s);
export const str = r => esc(r);

// ---------- sensors ----------
const pct = v => (v == null ? undefined : v * 100);
const sum = (a, b) => (a == null && b == null ? undefined : (a ?? 0) + (b ?? 0));
const cpu = f => c => f(c.data?.cpus?.[0] ?? {});
const gpu = f => c => {
  const all = c.data?.gpus ?? [];
  const busiest = all.reduce((a, b) => ((b.load ?? 0) > (a?.load ?? -1) ? b : a), undefined);
  return f((c.gpu === 'auto' || c.gpu == null ? busiest : all[c.gpu]) ?? {});
};
const S = (label, unit, max, get) => ({ label, unit, max, get });
export const SENSORS = {
  cpuTemp: S('CPU temperature', '°C', 100, cpu(x => x.temperature)),
  cpuLoad: S('CPU load', '%', 100, cpu(x => pct(x.load))),
  cpuFreq: S('CPU frequency', 'MHz', 6000, cpu(x => x.frequency)),
  cpuPower: S('CPU power', 'W', 250, cpu(x => x.power)),
  cpuFan: S('CPU fan speed', 'RPM', 3000, cpu(x => x.fanSpeed)),
  cpuName: S('CPU name', '', 0, cpu(x => x.name)),
  gpuTemp: S('GPU temperature', '°C', 100, gpu(x => x.temperature)),
  gpuLoad: S('GPU load', '%', 100, gpu(x => pct(x.load))),
  gpuFreq: S('GPU frequency', 'MHz', 3500, gpu(x => x.frequency)),
  gpuPower: S('GPU power', 'W', 450, gpu(x => x.power)),
  gpuFan: S('GPU fan speed', 'RPM', 4000, gpu(x => x.fanSpeed)),
  gpuName: S('GPU name', '', 0, gpu(x => x.name)),
  totalPower: S('CPU + GPU power', 'W', 700, c => sum(SENSORS.cpuPower.get(c), SENSORS.gpuPower.get(c))),
  ramLoad: S('RAM usage', '%', 100, c => (c.data?.ram?.totalSize ? (100 * c.data.ram.inUse) / c.data.ram.totalSize : undefined)),
  ramUsed: S('RAM used', 'GB', 64, c => (c.data?.ram?.inUse == null ? undefined : c.data.ram.inUse / 1024)),
  liquidTemp: S('Liquid temperature', '°C', 60, c => c.data?.kraken?.liquidTemperature),
  trackProgress: S('Track progress', '%', 100, c => (c.media?.durationSec ? Math.min(100, (100 * trackPos(c)) / c.media.durationSec) : undefined)),
  audioVolume: S('Audio volume', '%', 100, c => c.audio?.volume ?? 0),
  audioBass: S('Audio bass', '%', 100, c => c.audio?.bass ?? 0),
  audioMid: S('Audio mid', '%', 100, c => c.audio?.mid ?? 0),
  audioTreble: S('Audio treble', '%', 100, c => c.audio?.treble ?? 0),
};
export const sensorValue = (key, ctx) => SENSORS[key]?.get(ctx);
const trackPos = c => c.media.positionSec + (c.media.isPlaying ? (c.now - c.mediaAt) / 1000 : 0);

// ---------- colour ----------
export const SCALES = {
  Classic: [[30, '#22c55eff'], [60, '#facc15ff'], [85, '#ef4444ff']],
  'Ice and fire': [[30, '#38bdf8ff'], [55, '#e2e8f0ff'], [80, '#f97316ff']],
  'White to red': [[40, '#ffffffff'], [85, '#ef4444ff']],
  Neon: [[20, '#22d3eeff'], [50, '#a3e635ff'], [80, '#f0abfcff']],
};
const channels = c => [1, 3, 5, 7].map(i => parseInt((c + 'ff').slice(i, i + 2), 16));
export function scaleColor(stops, value, stepped) {
  const s = [...stops].sort((a, b) => a[0] - b[0]);
  const i = s.findLastIndex(([at]) => value >= at);
  if (i < 0 || value == null) return s[0][1];
  if (stepped || i === s.length - 1) return s[i][1];
  const t = (value - s[i][0]) / (s[i + 1][0] - s[i][0]);
  const to = channels(s[i + 1][1]);
  return '#' + channels(s[i][1]).map((a, k) => Math.round(a + (to[k] - a) * t).toString(16).padStart(2, '0')).join('');
}
export const solid = color => ({ mode: 'solid', color, color2: '#6366f1ff', angle: 90, sensor: 'cpuTemp', stops: SCALES.Classic, stepped: false });

// Gradients use canvas units so they stay put while a gauge fills up.
function paint(p, el, ctx) {
  if (p.mode === 'none') return { def: '', ref: 'none' };
  if (p.mode === 'sensor') return { def: '', ref: scaleColor(p.stops, sensorValue(p.sensor, ctx), p.stepped) };
  if (p.mode !== 'gradient') return { def: '', ref: p.color };
  const a = (p.angle * Math.PI) / 180, x = (Math.sin(a) * el.w) / 2, y = (-Math.cos(a) * el.h) / 2, cx = el.w / 2, cy = el.h / 2;
  const id = `p-${el.id}`;
  return {
    ref: `url(#${id})`,
    def: html`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${cx - x}" y1="${cy - y}" x2="${cx + x}" y2="${cy + y}"><stop stop-color="${p.color}"/><stop offset="1" stop-color="${p.color2}"/></linearGradient>`,
  };
}
export function backgroundCss(p, ctx) {
  return p.mode === 'gradient' ? `linear-gradient(${p.angle}deg, ${p.color}, ${p.color2})` : paint(p, { w: 0, h: 0 }, ctx).ref;
}

// ---------- fields ----------
const F = (kind, key, label, def, extra) => ({ kind, key, label, def, ...extra });
const num = (key, label, def, min, max, step = 1) => F('number', key, label, def, { min, max, step });
const sel = (key, label, def, options) => F('select', key, label, def, { options });
const bool = (key, label, def) => F('bool', key, label, def);
const text = (key, label, def, extra) => F('text', key, label, def, extra);
const color = (key, label, def) => F('color', key, label, def);
const fillF = (c, label = 'Color') => F('paint', 'fill', label, solid(c));
const sensorF = def => sel('sensor', 'Sensor', def, Object.fromEntries(Object.entries(SENSORS).map(([k, s]) => [k, s.label])));

const FILTERS = [num('brightness', 'Brightness', 1, 0, 3, 0.05), num('saturation', 'Saturation', 1, 0, 3, 0.05), num('hue', 'Hue shift', 0, -180, 180)];
export const CSS_FIELD = F('css', 'css', 'Custom CSS', '');
export const COMMON_GROUPS = {
  Position: [
    num('x', 'X', 320, -SIZE, 2 * SIZE), num('y', 'Y', 320, -SIZE, 2 * SIZE),
    num('w', 'Width', 200, 4, 2 * SIZE), num('h', 'Height', 60, 4, 2 * SIZE), num('rot', 'Rotation', 0, -360, 360),
  ],
  Effects: [
    num('opacity', 'Opacity', 1, 0, 1, 0.05), num('shadow', 'Shadow / glow', 0, 0, 60), color('shadowColor', 'Shadow color', '#000000ff'),
    num('blur', 'Blur', 0, 0, 60), ...FILTERS, num('glass', 'Frosted glass', 0, 0, 60), num('glassRadius', 'Glass corners', 16, 0, 320),
  ],
  Animation: [
    sel('enter', 'Entrance', 'none', { none: 'None', fade: 'Fade in', zoom: 'Zoom in', up: 'Slide up', down: 'Slide down', left: 'Slide left', right: 'Slide right' }),
    num('enterTime', 'Entrance time (s)', 0.8, 0.1, 10, 0.1), num('enterDelay', 'Entrance delay (s)', 0, 0, 10, 0.1),
    sel('loop', 'Loop', 'none', { none: 'None', pulse: 'Pulse', fade: 'Fade', spin: 'Spin', float: 'Float' }),
    num('loopTime', 'Loop time (s)', 3, 0.2, 60, 0.1), num('loopAmount', 'Loop strength', 20, 0, 100),
  ],
  'React to sensors or sound': [F('reactive', 'react', 'Reactions', [])],
  'Custom CSS': [CSS_FIELD],
};
export const COMMON = Object.values(COMMON_GROUPS).flat();

// prop: [label, from, to] with the values a new reaction starts with
export const REACTIONS = {
  scale: ['Size (×)', 1, 1.3], x: ['Move across (px)', 0, 40], y: ['Move down (px)', 0, 40],
  rot: ['Rotation (°)', 0, 90], opacity: ['Opacity (×)', 0.3, 1], shadow: ['Glow (px)', 0, 40],
};
export function reactive(rules, ctx) {
  const out = { scale: 1, x: 0, y: 0, rot: 0, opacity: 1, shadow: 0 };
  for (const r of rules) {
    const v = sensorValue(r.sensor, ctx);
    if (typeof v !== 'number') continue; // no reading, no effect
    const t = r.max === r.min ? 0 : Math.min(1, Math.max(0, (v - r.min) / (r.max - r.min)));
    const amount = r.from + (r.to - r.from) * t;
    if (r.prop === 'scale' || r.prop === 'opacity') out[r.prop] *= amount;
    else out[r.prop] += amount;
  }
  return out;
}
export const filters = o => [
  o.blur && `blur(${o.blur}px)`, o.brightness !== 1 && `brightness(${o.brightness})`,
  o.saturation !== 1 && `saturate(${o.saturation})`, o.hue && `hue-rotate(${o.hue}deg)`,
].filter(Boolean).join(' ');

// Inline styles for the wrappers around one element. Opacity and filters sit next to the glass, not
// above it: on a parent they would cut the frosted glass off from what is behind it.
export function look(e, ctx) {
  const r = reactive(e.react, ctx), glow = Math.max(0, e.shadow + r.shadow);
  const opacity = `opacity:calc(${Math.min(1, Math.max(0, e.opacity * r.opacity))} * var(--enter-fade) * var(--loop-fade));`;
  const speed = e.react.some(x => x.sensor.startsWith('audio')) ? 0.08 : 0.6;
  const shape = e.type !== 'shape' ? `border-radius:${e.glassRadius}px;`
    : e.kind === 'rect' ? `border-radius:${e.radius}px;` : e.kind === 'ellipse' ? 'border-radius:50%;' : 'clip-path:polygon(50% 0,100% 100%,0 100%);';
  const filter = [filters(e), glow && `drop-shadow(0 0 ${glow / 2}px ${e.shadowColor})`].filter(Boolean).join(' ');
  return {
    react: e.react.length ? `transform:translate(${r.x}px,${r.y}px) rotate(${r.rot}deg) scale(${Math.max(0, r.scale)});transition:transform ${speed}s linear;` : '',
    enter: e.enter === 'none' ? '' : `animation:enter-${e.enter} ${e.enterTime}s ${e.enterDelay}s ease-out both;`,
    loop: e.loop === 'none' ? '' : `--amount:${e.loopAmount};animation:loop-${e.loop} ${e.loopTime}s ${e.loop === 'spin' ? 'linear' : 'ease-in-out'} infinite;`,
    glass: e.glass ? `${opacity}${shape}backdrop-filter:blur(${e.glass}px);` : 'display:none;',
    fx: opacity + (filter && `filter:${filter};`) + (e.react.length ? `transition:opacity ${speed}s linear,filter ${speed}s linear;` : ''),
  };
}
const TYPO = [
  text('font', 'Font', 'system-ui', { list: 'fonts' }),
  sel('weight', 'Weight', '700', ['300', '400', '500', '600', '700', '800', '900']),
  sel('align', 'Align', 'middle', { start: 'Left', middle: 'Center', end: 'Right' }),
  num('spacing', 'Letter spacing', 0, -10, 40), bool('upper', 'Uppercase', false),
  fillF('#ffffffff'), num('strokeW', 'Outline width', 0, 0, 20), color('stroke', 'Outline color', '#000000ff'),
];
const GAUGE = (sensor, c = '#2dd4bfff') => [
  sensorF(sensor), num('min', 'Minimum', 0, -100, 10000), num('max', 'Maximum', 100, 1, 10000),
  fillF(c), color('track', 'Track color', '#ffffff22'),
];

// ---------- drawing helpers ----------
function label(d, ctx, value) {
  const p = paint(d.fill, d, ctx);
  const x = { start: 0, middle: d.w / 2, end: d.w }[d.align];
  return html`${p.def}<text x="${x}" y="${d.h / 2}" dominant-baseline="central" text-anchor="${d.align}" font-family="${d.font}, system-ui, sans-serif" font-weight="${d.weight}" font-size="${d.h * 0.8}" letter-spacing="${d.spacing}" fill="${p.ref}" stroke="${d.stroke}" stroke-width="${d.strokeW}" stroke-linejoin="round" paint-order="stroke" style="font-variant-numeric:tabular-nums;white-space:pre">${d.upper ? String(value).toUpperCase() : value}</text>`;
}
const level = (d, ctx) => {
  const v = sensorValue(d.sensor, ctx);
  return typeof v === 'number' && d.max > d.min ? Math.min(1, Math.max(0, (v - d.min) / (d.max - d.min))) : 0;
};
const polar = (cx, cy, r, deg) => { const a = ((deg - 90) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
function arc(cx, cy, r, from, sweep) {
  sweep = Math.min(sweep, 359.99);
  const [x0, y0] = polar(cx, cy, r, from), [x1, y1] = polar(cx, cy, r, from + sweep);
  return `M${x0} ${y0}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}
const range = n => Array.from({ length: n }, (_, i) => i);

// A shape shown twice, track and fill, with the fill clipped to the level. Bar and triangle share it.
function clipped(d, ctx, shape) {
  const p = paint(d.fill, d, ctx), v = level(d, ctx), n = d.segments, vertical = d.direction === 'vertical';
  const len = vertical ? d.h : d.w, step = n ? (len + d.gap) / n : len;
  const cells = (count, size) => range(count).map(i => vertical
    ? html`<rect width="${d.w}" y="${d.h - i * step - size}" height="${size}"/>`
    : html`<rect height="${d.h}" x="${i * step}" width="${size}"/>`);
  const size = Math.max(0, step - (n ? d.gap : 0));
  const lit = n ? cells(Math.round(v * n), size) : cells(1, v * len);
  return html`<defs>${p.def}<clipPath id="t-${d.id}">${cells(n || 1, size)}</clipPath><clipPath id="c-${d.id}">${lit}</clipPath></defs>
    <g clip-path="url(#t-${d.id})" fill="${d.track}">${shape}</g><g clip-path="url(#c-${d.id})" fill="${p.ref}">${shape}</g>`;
}
const SEGMENTS = [num('segments', 'Segments (0 = solid)', 0, 0, 60), num('gap', 'Segment gap', 4, 0, 30)];

function spectrum(ctx, n) {
  const s = ctx.audio?.spectrum ?? Array(16).fill(0);
  return range(n).map(i => {
    const at = (i / Math.max(1, n - 1)) * (s.length - 1), k = Math.floor(at);
    return (s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (at - k)) / 100;
  });
}

// ---------- dates ----------
const pad = n => String(n).padStart(2, '0');
export function formatDate(t, f) {
  const name = o => t.toLocaleDateString('en', o), h12 = t.getHours() % 12 || 12;
  const map = {
    YYYY: () => t.getFullYear(), YY: () => pad(t.getFullYear() % 100),
    MMMM: () => name({ month: 'long' }), MMM: () => name({ month: 'short' }), MM: () => pad(t.getMonth() + 1), M: () => t.getMonth() + 1,
    dddd: () => name({ weekday: 'long' }), ddd: () => name({ weekday: 'short' }), DD: () => pad(t.getDate()), D: () => t.getDate(),
    HH: () => pad(t.getHours()), H: () => t.getHours(), hh: () => pad(h12), h: () => h12,
    mm: () => pad(t.getMinutes()), ss: () => pad(t.getSeconds()), A: () => (t.getHours() < 12 ? 'AM' : 'PM'),
  };
  return f.replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D|HH|H|hh|h|mm|ss|A/g, (m, literal) => literal ?? map[m]());
}
export function nextOccurrence(target, repeat, now) {
  const t = new Date(target);
  if (Number.isNaN(+t) || repeat === 'none') return t;
  const next = new Date(now);
  next.setHours(t.getHours(), t.getMinutes(), t.getSeconds(), 0);
  if (repeat === 'yearly') next.setMonth(t.getMonth(), t.getDate());
  if (repeat === 'weekly') next.setDate(next.getDate() + ((t.getDay() - next.getDay() + 7) % 7));
  if (next < now) {
    if (repeat === 'yearly') next.setFullYear(next.getFullYear() + 1);
    else next.setDate(next.getDate() + (repeat === 'weekly' ? 7 : 1));
  }
  return next;
}
export function formatSpan(ms, f) {
  if (Number.isNaN(ms)) return '--';
  const s = Math.max(0, Math.floor(ms / 1000));
  const v = { d: Math.floor(s / 86400), h: pad(Math.floor(s / 3600) % 24), m: pad(Math.floor(s / 60) % 60), s: pad(s % 60) };
  return f.replace(/\{([dhms])\}/g, (_, k) => v[k]);
}

// ---------- weather (Open-Meteo) ----------
const WMO = [[0, 'Clear', 'sun'], [1, 'Mostly clear', 'cloud-sun'], [2, 'Partly cloudy', 'cloud-sun'], [3, 'Overcast', 'cloud'],
  [45, 'Fog', 'cloud-fog'], [51, 'Drizzle', 'cloud-drizzle'], [61, 'Rain', 'cloud-rain'], [71, 'Snow', 'cloud-snow'],
  [80, 'Showers', 'cloud-rain-wind'], [85, 'Snow showers', 'cloud-snow'], [95, 'Thunderstorm', 'cloud-lightning']];
const wmo = code => (code == null ? undefined : WMO.findLast(([c]) => code >= c));
const deg = v => (v == null ? undefined : `${Math.round(v)}°`);
const unit = (v, u) => (v == null ? undefined : `${Math.round(v)}${u}`);
const time = v => v?.slice(11, 16);
// metric: [label, reading for "now", reading for a whole day]
const WEATHER = {
  temp: ['Temperature', c => deg(c.temperature_2m), d => deg(d.temperature_2m_max)],
  condition: ['Conditions', c => wmo(c.weather_code)?.[1], d => wmo(d.weather_code)?.[1]],
  icon: ['Condition icon', c => wmo(c.weather_code)?.[2], d => wmo(d.weather_code)?.[2]],
  feels: ['Feels like', c => deg(c.apparent_temperature), d => deg(d.apparent_temperature_max)],
  high: ['High', (c, d) => deg(d.temperature_2m_max)], low: ['Low', (c, d) => deg(d.temperature_2m_min)],
  humidity: ['Humidity', c => unit(c.relative_humidity_2m, '%'), d => unit(d.relative_humidity_2m_mean, '%')],
  wind: ['Wind', c => unit(c.wind_speed_10m, ' km/h'), d => unit(d.wind_speed_10m_max, ' km/h')],
  rain: ['Chance of rain', (c, d) => unit(d.precipitation_probability_max, '%')],
  uv: ['UV index', c => unit(c.uv_index, ''), d => unit(d.uv_index_max, '')],
  pressure: ['Pressure', c => unit(c.pressure_msl, ' hPa'), d => unit(d.pressure_msl_mean, ' hPa')],
  sunrise: ['Sunrise', (c, d) => time(d.sunrise)], sunset: ['Sunset', (c, d) => time(d.sunset)],
};
export const WEATHER_QUERY = 'current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,pressure_msl,uv_index'
  + '&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset,relative_humidity_2m_mean,pressure_msl_mean&timezone=auto';
function weatherText(d, ctx) {
  const w = ctx.weather?.(d.place);
  if (!w) return undefined;
  const i = d.day === 'now' ? 0 : Number(d.day);
  const day = Object.fromEntries(Object.entries(w.daily).map(([k, v]) => [k, v[i]]));
  const [, now, whole] = WEATHER[d.metric];
  return d.day === 'now' || !whole ? now(w.current, day) : whole(day);
}
function icon(d, ctx, name, strokeW) {
  const p = paint(d.fill, d, ctx), s = Math.min(d.w, d.h) / 24;
  // The gradient is defined outside the scaled group, so undo the scale through the group's own transform.
  return html`${p.def}<g transform="translate(${(d.w - 24 * s) / 2} ${(d.h - 24 * s) / 2}) scale(${s})" fill="none" stroke="${p.ref}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round">${raw(ctx.icons?.get(name) ?? '')}</g>`;
}

// ---------- media ----------
export const isVideo = src => /\.(mp4|webm)(\?|#|$)/i.test(src);
export const safeSrc = src => (/^(https?:\/\/|\/media\/|\/album-art)/i.test(src) ? src : '');
export const youtubeId = src => /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(src)?.[1];
export function mediaTag(src, style) {
  const id = youtubeId(src);
  if (id) return html`<iframe title="" src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&controls=0&loop=1&playlist=${id}" allow="autoplay" referrerpolicy="origin" style="${style};border:0;pointer-events:none"></iframe>`;
  src = safeSrc(src);
  if (!src) return html``;
  return isVideo(src) ? html`<video src="${src}" autoplay loop muted playsinline style="${style}"></video>` : html`<img src="${src}" alt="" draggable="false" style="${style}">`;
}
const FIT = sel('fit', 'Fit', 'cover', { cover: 'Fill', contain: 'Fit inside', fill: 'Stretch' });
const boxed = markup => html`<foreignObject width="100%" height="100%">${markup}</foreignObject>`;

// ---------- the element types ----------
const T = (group, name, size, fields, render) => ({ group, name, size, fields, render });
export const TYPES = {
  text: T('Content', 'Text', [300, 70], [text('text', 'Text', 'Your text'), ...TYPO], (d, c) => label(d, c, d.text)),
  shape: T('Content', 'Shape', [200, 200], [
    sel('kind', 'Shape', 'rect', { rect: 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle' }), num('radius', 'Corner radius', 16, 0, 320),
    fillF('#1f2a30ff', 'Fill'), num('strokeW', 'Border width', 0, 0, 60), color('stroke', 'Border color', '#ffffffff'),
  ], (d, c) => {
    const p = paint(d.fill, d, c), s = d.strokeW, w = Math.max(0, d.w - s), h = Math.max(0, d.h - s);
    const shape = d.kind === 'ellipse' ? html`<ellipse cx="${d.w / 2}" cy="${d.h / 2}" rx="${w / 2}" ry="${h / 2}"/>`
      : d.kind === 'triangle' ? html`<polygon points="${d.w / 2},${s / 2} ${d.w - s / 2},${d.h - s / 2} ${s / 2},${d.h - s / 2}"/>`
      : html`<rect x="${s / 2}" y="${s / 2}" width="${w}" height="${h}" rx="${d.radius}"/>`;
    return html`${p.def}<g fill="${p.ref}" stroke="${d.stroke}" stroke-width="${s}" stroke-linejoin="round">${shape}</g>`;
  }),
  icon: T('Content', 'Icon', [96, 96], [F('icon', 'icon', 'Icon', 'cpu'), fillF('#ffffffff'), num('strokeW', 'Line width', 2, 0.5, 4, 0.25)], (d, c) => icon(d, c, d.icon, d.strokeW)),
  image: T('Content', 'Image, GIF or sticker', [240, 240], [F('media', 'src', 'Source', ''), FIT, num('radius', 'Corner radius %', 0, 0, 50)],
    d => d.src ? boxed(mediaTag(d.src, `width:100%;height:100%;object-fit:${d.fit};border-radius:${d.radius}%`))
      : html`<rect width="${d.w}" height="${d.h}" rx="8" fill="#ffffff14" stroke="#ffffff66" stroke-dasharray="8 8"/>`),

  sensor: T('Data', 'Sensor', [220, 100], [sensorF('cpuTemp'), num('decimals', 'Decimals', 0, 0, 2), bool('unit', 'Show unit', true), bool('fahrenheit', 'Fahrenheit', false),
    text('prefix', 'Text before', ''), ...TYPO], (d, c) => {
    let v = sensorValue(d.sensor, c), u = SENSORS[d.sensor].unit;
    if (typeof v === 'number') {
      if (u === '°C' && d.fahrenheit) [v, u] = [v * 1.8 + 32, '°F'];
      v = v.toFixed(d.decimals) + (d.unit ? (/^[%°]/.test(u) ? u : ` ${u}`) : '');
    }
    return label(d, c, d.prefix + (v ?? '--'));
  }),
  weather: T('Data', 'Weather', [200, 80], [F('place', 'place', 'City', null), sel('metric', 'Show', 'temp', Object.fromEntries(Object.entries(WEATHER).map(([k, v]) => [k, v[0]]))),
    sel('day', 'Day', 'now', { now: 'Now', 0: 'Today', 1: 'Tomorrow', 2: 'In 2 days', 3: 'In 3 days', 4: 'In 4 days', 5: 'In 5 days', 6: 'In 6 days' }),
    bool('fahrenheit', 'Fahrenheit', false), ...TYPO], (d, c) => {
    let v = weatherText(d, c);
    if (d.metric === 'icon') return icon(d, c, v ?? 'cloud-off', 2);
    if (d.fahrenheit && /°$/.test(v)) v = deg(parseFloat(v) * 1.8 + 32);
    return label(d, c, v ?? '--');
  }),
  radial: T('Data', 'Radial gauge', [360, 360], [...GAUGE('cpuTemp'), num('start', 'Start angle', -135, -360, 360), num('sweep', 'Sweep', 270, 1, 360), num('thick', 'Thickness', 28, 1, 160),
    ...SEGMENTS, bool('round', 'Round ends', true), bool('needle', 'Needle', false)], (d, c) => {
    const p = paint(d.fill, d, c), v = level(d, c), cx = d.w / 2, cy = d.h / 2, r = Math.max(1, (Math.min(d.w, d.h) - d.thick) / 2);
    const cap = d.round ? 'round' : 'butt', n = d.segments, step = d.sweep / (n || 1);
    const arcs = n ? range(n).map(i => html`<path d="${arc(cx, cy, r, d.start + i * step, Math.max(0.1, step - d.gap))}" stroke="${i < Math.round(v * n) ? p.ref : d.track}"/>`)
      : html`<path d="${arc(cx, cy, r, d.start, d.sweep)}" stroke="${d.track}"/>${v > 0 && !d.needle && html`<path d="${arc(cx, cy, r, d.start, v * d.sweep)}" stroke="${p.ref}"/>`}`;
    const [nx, ny] = polar(cx, cy, r, d.start + v * d.sweep);
    return html`${p.def}<g fill="none" stroke-width="${d.thick}" stroke-linecap="${n ? 'butt' : cap}">${arcs}</g>
      ${d.needle && html`<path d="M${cx} ${cy}L${nx} ${ny}" stroke="${p.ref}" stroke-width="${Math.max(3, d.thick / 4)}" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="${Math.max(5, d.thick / 2)}" fill="${p.ref}"/>`}`;
  }),
  bar: T('Data', 'Bar gauge', [320, 32], [...GAUGE('cpuLoad'), sel('direction', 'Direction', 'horizontal', { horizontal: 'Horizontal', vertical: 'Vertical' }), num('radius', 'Corner radius', 16, 0, 200), ...SEGMENTS],
    (d, c) => clipped(d, c, html`<rect width="${d.w}" height="${d.h}" rx="${d.radius}"/>`)),
  circle: T('Data', 'Circle gauge', [200, 200], [...GAUGE('gpuLoad'), sel('style', 'Style', 'level', { level: 'Fill level', grow: 'Grow', pie: 'Pie' })], (d, c) => {
    const p = paint(d.fill, d, c), v = level(d, c), cx = d.w / 2, cy = d.h / 2, r = Math.min(d.w, d.h) / 2;
    const fill = d.style === 'grow' ? html`<circle cx="${cx}" cy="${cy}" r="${r * v}" fill="${p.ref}"/>`
      : d.style === 'pie' ? v > 0 && html`<path d="${arc(cx, cy, r, 0, v * 360)}L${cx} ${cy}Z" fill="${p.ref}"/>`
      : html`<clipPath id="c-${d.id}"><rect y="${cy + r - 2 * r * v}" width="${d.w}" height="${2 * r * v}"/></clipPath><circle cx="${cx}" cy="${cy}" r="${r}" fill="${p.ref}" clip-path="url(#c-${d.id})"/>`;
    return html`${p.def}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${d.track}"/>${fill}`;
  }),
  triangle: T('Data', 'Triangle gauge', [320, 100], [...GAUGE('cpuLoad'), bool('flip', 'Flip', false), ...SEGMENTS],
    (d, c) => clipped(d, c, html`<polygon points="${d.flip ? `0,0 ${d.w},${d.h} 0,${d.h}` : `0,${d.h} ${d.w},0 ${d.w},${d.h}`}"/>`)),
  chart: T('Data', 'Sensor chart', [360, 140], [...GAUGE('cpuLoad'), num('seconds', 'History (seconds)', 60, 10, 600), sel('style', 'Style', 'area', { area: 'Area', line: 'Line', bars: 'Bars' }),
    num('lineW', 'Line width', 4, 1, 20)], (d, c) => {
    const p = paint(d.fill, d, c), vals = (c.history?.[d.sensor] ?? []).slice(-d.seconds), dx = d.w / Math.max(1, d.seconds - 1);
    const y = v => d.h - Math.min(1, Math.max(0, ((v ?? d.min) - d.min) / Math.max(1e-6, d.max - d.min))) * d.h;
    const pts = vals.map((v, i) => [d.w - (vals.length - 1 - i) * dx, y(v)]);
    const base = html`${p.def}<rect width="${d.w}" height="${d.h}" rx="6" fill="${d.track}"/>`;
    if (d.style === 'bars') return html`${base}<g fill="${p.ref}">${pts.map(([x, t]) => html`<rect x="${x - dx * 0.8}" y="${t}" width="${dx * 0.8}" height="${d.h - t}"/>`)}</g>`;
    if (pts.length < 2) return base;
    const line = pts.map(q => q.map(n => n.toFixed(1)).join(' ')).join('L');
    return html`${base}${d.style === 'area' && html`<path d="M${line}L${d.w} ${d.h}L${pts[0][0]} ${d.h}Z" fill="${p.ref}" opacity=".3"/>`}<path d="M${line}" fill="none" stroke="${p.ref}" stroke-width="${d.lineW}" stroke-linejoin="round"/>`;
  }),

  clock: T('Time', 'Digital clock', [320, 110], [text('format', 'Format', 'HH:mm', { list: 'clockFormats' }), ...TYPO], (d, c) => label(d, c, formatDate(new Date(c.now), d.format))),
  analog: T('Time', 'Analog clock', [360, 360], [fillF('#ffffffff', 'Hands'), color('second', 'Second hand', '#f5b942ff'), color('ticks', 'Tick color', '#ffffff99'), color('face', 'Face color', '#00000000'),
    bool('seconds', 'Show seconds', true), sel('tickCount', 'Ticks', '12', { 0: 'None', 4: '4', 12: '12', 60: '60' }), num('hand', 'Hand width', 10, 1, 40)], (d, c) => {
    const p = paint(d.fill, d, c), t = new Date(c.now), r = Math.min(d.w, d.h) / 2, cx = d.w / 2, cy = d.h / 2, n = Number(d.tickCount);
    const s = t.getSeconds(), m = t.getMinutes() + s / 60, h = t.getHours() + m / 60;
    const line = (a, from, to, w, col) => { const [x0, y0] = polar(cx, cy, r * from, a), [x1, y1] = polar(cx, cy, r * to, a); return html`<path d="M${x0} ${y0}L${x1} ${y1}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`; };
    return html`${p.def}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${d.face}"/>${range(n).map(i => line((i * 360) / n, i % (n / 4) ? 0.92 : 0.86, 0.97, i % (n / 4) ? 2 : 4, d.ticks))}
      ${line(h * 30, 0, 0.5, d.hand, p.ref)}${line(m * 6, 0, 0.78, d.hand * 0.7, p.ref)}${d.seconds && line(s * 6, -0.12, 0.85, d.hand * 0.3, d.second)}<circle cx="${cx}" cy="${cy}" r="${d.hand * 0.8}" fill="${d.seconds ? d.second : p.ref}"/>`;
  }),
  date: T('Time', 'Date', [320, 50], [text('format', 'Format', 'ddd, D MMM', { list: 'dateFormats' }), ...TYPO], (d, c) => label(d, c, formatDate(new Date(c.now), d.format))),
  countdown: T('Time', 'Countdown', [360, 60], [F('datetime', 'target', 'Until', '2027-01-01T00:00'), sel('repeat', 'Repeat', 'yearly', { none: 'Never', daily: 'Daily', weekly: 'Weekly', yearly: 'Yearly' }),
    text('format', 'Format', '{d}d {h}:{m}:{s}'), ...TYPO], (d, c) => label(d, c, formatSpan(nextOccurrence(d.target, d.repeat, c.now) - c.now, d.format))),
  countup: T('Time', 'Count up', [360, 60], [F('datetime', 'target', 'Since', '2026-01-01T00:00'), text('format', 'Format', '{d} days'), ...TYPO], (d, c) => label(d, c, formatSpan(c.now - new Date(d.target), d.format))),

  cover: T('Audio', 'Cover art', [280, 280], [sel('style', 'Style', 'rounded', { square: 'Square', rounded: 'Rounded', circle: 'Circle', vinyl: 'Vinyl' }), bool('spin', 'Spin', false)], (d, c) => {
    const radius = { square: 0, rounded: 10, circle: 50, vinyl: 50 }[d.style], src = c.media?.albumArtUrl;
    const art = src ? mediaTag(src, `width:100%;height:100%;object-fit:cover;border-radius:${radius}%`) : html`<div class="no-art" style="border-radius:${radius}%"></div>`;
    return boxed(html`<div class="art ${d.style === 'vinyl' && 'vinyl'} ${d.spin && c.media?.isPlaying && 'spin'}">${art}</div>`);
  }),
  track: T('Audio', 'Now playing text', [400, 50], [sel('show', 'Show', 'title', { title: 'Title', artist: 'Artist', album: 'Album' }), bool('scroll', 'Scroll long text', true), ...TYPO], (d, c) => {
    const value = c.media?.[d.show] || '--', width = value.length * d.h * 0.45 + d.h;
    if (!d.scroll || width - d.h <= d.w) return label(d, c, value);
    return html`<svg width="${d.w}" height="${d.h}" overflow="hidden"><g class="marquee" style="--shift:-${width}px;animation-duration:${width / 60}s">${label({ ...d, align: 'start' }, c, value)}<g transform="translate(${width} 0)">${label({ ...d, align: 'start' }, c, value)}</g></g></svg>`;
  }),
  visBars: T('Audio', 'Visualizer bars', [400, 160], [fillF('#2dd4bfff'), num('bars', 'Bars', 24, 4, 64), num('gap', 'Gap', 5, 0, 20), num('radius', 'Bar radius', 4, 0, 30), bool('mirror', 'Mirror', false)], (d, c) => {
    const p = paint(d.fill, d, c), step = (d.w + d.gap) / d.bars, w = Math.max(1, step - d.gap);
    return html`${p.def}<g fill="${p.ref}">${spectrum(c, d.bars).map((v, i) => { const h = Math.max(2, v * d.h); return html`<rect x="${i * step}" y="${d.mirror ? (d.h - h) / 2 : d.h - h}" width="${w}" height="${h}" rx="${d.radius}"/>`; })}</g>`;
  }),
  visWave: T('Audio', 'Visualizer wave', [400, 160], [fillF('#2dd4bfff'), num('lineW', 'Line width', 6, 1, 30), bool('filled', 'Filled', false)], (d, c) => {
    const p = paint(d.fill, d, c), pts = spectrum(c, 24).map((v, i) => [(i / 23) * d.w, d.h - v * d.h]);
    let path = `M${pts[0]}`;
    for (let i = 1; i < pts.length; i++) { const mid = (pts[i - 1][0] + pts[i][0]) / 2; path += `C${mid},${pts[i - 1][1]} ${mid},${pts[i][1]} ${pts[i]}`; }
    return html`${p.def}${d.filled && html`<path d="${path}L${d.w} ${d.h}L0 ${d.h}Z" fill="${p.ref}" opacity=".35"/>`}<path d="${path}" fill="none" stroke="${p.ref}" stroke-width="${d.lineW}" stroke-linecap="round"/>`;
  }),
  visCircle: T('Audio', 'Visualizer circle', [400, 400], [fillF('#2dd4bfff'), num('bars', 'Bars', 64, 8, 120), num('inner', 'Inner radius %', 60, 5, 95), num('lineW', 'Bar width', 6, 1, 30)], (d, c) => {
    const p = paint(d.fill, d, c), r = Math.min(d.w, d.h) / 2, from = (r * d.inner) / 100, half = spectrum(c, Math.ceil(d.bars / 2)), all = [...half, ...[...half].reverse()];
    return html`${p.def}<g stroke="${p.ref}" stroke-width="${d.lineW}" stroke-linecap="round">${all.map((v, i) => { const a = (i * 360) / all.length, [x0, y0] = polar(d.w / 2, d.h / 2, from, a), [x1, y1] = polar(d.w / 2, d.h / 2, from + Math.max(1, v * (r - from)), a); return html`<path d="M${x0} ${y0}L${x1} ${y1}"/>`; })}</g>`;
  }),
};
export const BACKGROUND = [
  F('paint', 'fill', 'Background', solid('#0b1114ff')), F('media', 'src', 'Image, GIF, video or YouTube link', ''), FIT,
  num('scale', 'Scale', 1, 0.1, 5, 0.05), num('x', 'Offset X', 0, -SIZE, SIZE), num('y', 'Offset Y', 0, -SIZE, SIZE),
  num('opacity', 'Media opacity', 1, 0, 1, 0.05), num('blur', 'Blur', 0, 0, 40), ...FILTERS,
];

export const needsAudio = preset => /"(visBars|visWave|visCircle|audio[A-Z]\w+)"/.test(JSON.stringify(preset.elements)) || /"audio[A-Z]\w+"/.test(JSON.stringify(preset.bg));

// ---------- normalising (load, import, create) ----------
const HEX = /^#[0-9a-f]{8}$/i;
const okColor = (v, def) => (HEX.test(v) ? v : def);
const okNumber = (v, f) => (Number.isFinite(v) ? Math.min(f.max, Math.max(f.min, v)) : f.def);
function clean(v, f) {
  switch (f.kind) {
    case 'number': return okNumber(v, f);
    case 'bool': return typeof v === 'boolean' ? v : f.def;
    case 'color': return okColor(v, f.def);
    case 'select': return (Array.isArray(f.options) ? f.options.includes(v) : Object.hasOwn(f.options, v)) ? v : f.def;
    case 'place': return Number.isFinite(v?.lat) && Number.isFinite(v?.lon) ? { name: String(v.name), lat: v.lat, lon: v.lon } : null;
    case 'reactive': return (Array.isArray(v) ? v : []).filter(r => Object.hasOwn(REACTIONS, r?.prop) && Object.hasOwn(SENSORS, r.sensor)).slice(0, 12).map(r => {
      const n = (x, def) => okNumber(x, { min: -10000, max: 10000, def });
      return { prop: r.prop, sensor: r.sensor, min: n(r.min, 0), max: n(r.max, 100), from: n(r.from, REACTIONS[r.prop][1]), to: n(r.to, REACTIONS[r.prop][2]) };
    });
    case 'paint': {
      const stops = Array.isArray(v?.stops) ? v.stops.filter(s => Number.isFinite(s?.[0]) && HEX.test(s[1])).map(s => [s[0], s[1]]) : [];
      return {
        mode: ['none', 'solid', 'gradient', 'sensor'].includes(v?.mode) ? v.mode : f.def.mode,
        color: okColor(v?.color, f.def.color), color2: okColor(v?.color2, f.def.color2),
        angle: okNumber(v?.angle, { min: 0, max: 360, def: 90 }), sensor: Object.hasOwn(SENSORS, v?.sensor) ? v.sensor : 'cpuTemp',
        stops: stops.length ? stops : structuredClone(f.def.stops), stepped: v?.stepped === true,
      };
    }
    default: return typeof v === 'string' ? v : f.def;
  }
}
const cleanAll = (fields, src) => Object.fromEntries(fields.map(f => [f.key, clean(src?.[f.key], f)]));
export const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(36)).join('');
const okId = id => (typeof id === 'string' && /^[a-z0-9]+$/i.test(id) ? id : newId());
export function element(type, props = {}) {
  const t = TYPES[type];
  return { id: okId(props.id), type, name: String(props.name || t.name), hidden: props.hidden === true, locked: props.locked === true, ...cleanAll([...COMMON, ...t.fields], { w: t.size[0], h: t.size[1], ...props }) };
}
export function preset(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.elements)) throw new Error('This file is not an LCD Studio preset.');
  const seen = new Set();
  const elements = p.elements.filter(e => Object.hasOwn(TYPES, e?.type)).map(e => {
    const el = element(e.type, e);
    if (seen.has(el.id)) el.id = newId();
    seen.add(el.id);
    return el;
  });
  return { id: okId(p.id), name: String(p.name || 'Untitled'), bg: cleanAll(BACKGROUND, p.bg), css: clean(p.css, CSS_FIELD), cssBlocked: p.cssBlocked === true, agent: p.agent === true, agentCss: p.agentCss === true, elements };
}
export const hasCss = p => Boolean(p.css.trim() || p.elements.some(e => e.css.trim()));
// CSS can load outside content, so CSS from someone else's file stays off until the user allows it.
export function importedPreset(file) {
  const p = preset(file);
  return { ...p, cssBlocked: hasCss(p), agent: false, agentCss: false };
}
// agent: made by an agent, which may replace it. agentCss: the user allowed that agent's CSS for it.
export function loadState(s) {
  const presets = s.presets.map(preset);
  if (!presets.length) presets.push(...starters());
  return { gpu: String(s.gpu ?? 'auto'), presets, active: presets.some(p => p.id === s.active) ? s.active : presets[0].id };
}

// ---------- starter presets ----------
const grad = (a, b, angle = 90) => ({ ...solid(a), mode: 'gradient', color2: b, angle });
const heat = sensor => ({ ...solid('#ffffffff'), mode: 'sensor', sensor });
const small = { h: 34, fill: solid('#9fb3baff'), weight: '600', spacing: 3 };
export const starters = () => [
  { name: 'Dual temps', bg: { fill: grad('#0b1114ff', '#13262bff', 160) }, elements: [
    { type: 'radial', w: 600, h: 600, sensor: 'cpuTemp', start: -170, sweep: 160, thick: 22, fill: heat('cpuTemp') },
    { type: 'radial', w: 600, h: 600, sensor: 'gpuTemp', start: 10, sweep: 160, thick: 22, fill: heat('gpuTemp') },
    { type: 'text', text: 'CPU', x: 200, y: 215, w: 120, ...small }, { type: 'sensor', sensor: 'cpuTemp', x: 200, y: 300, w: 200, h: 100 },
    { type: 'text', text: 'GPU', x: 440, y: 215, w: 120, ...small }, { type: 'sensor', sensor: 'gpuTemp', x: 440, y: 300, w: 200, h: 100 },
    { type: 'shape', w: 3, h: 180, y: 285, radius: 2, fill: solid('#ffffff33') },
    { type: 'chart', sensor: 'cpuLoad', y: 440, w: 300, h: 80, track: '#ffffff0d' }, { type: 'clock', y: 535, w: 160, h: 56, fill: solid('#9fb3baff') } ] },
  { name: 'Analog', bg: { fill: solid('#07090aff') }, elements: [
    { type: 'analog', w: 580, h: 580, tickCount: '60' }, { type: 'date', y: 440, w: 260, h: 40, fill: solid('#9fb3baff') }, { type: 'sensor', sensor: 'cpuTemp', y: 200, w: 140, h: 50, fill: heat('cpuTemp') } ] },
  { name: 'Now playing', bg: { fill: grad('#1a1026ff', '#0b1114ff', 180) }, elements: [
    { type: 'visCircle', w: 620, h: 620, inner: 72, fill: grad('#f5b942ff', '#2dd4bfff', 180) }, { type: 'cover', y: 260, w: 250, h: 250, style: 'circle', spin: true },
    { type: 'track', show: 'title', y: 425, w: 340, h: 48 }, { type: 'track', show: 'artist', y: 470, w: 300, h: 34, weight: '400', fill: solid('#c3b5d6ff') },
    { type: 'bar', name: 'Track progress', sensor: 'trackProgress', y: 510, w: 240, h: 8, radius: 4 } ] },
].map(preset);
