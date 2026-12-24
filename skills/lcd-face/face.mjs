#!/usr/bin/env node
// Checks, previews and pushes LCD Studio faces. Needs Node 22+; "look" also needs Edge or Chrome.
//   node face.mjs check face.lcd.json
//   node face.mjs look face.lcd.json out.png [seconds,...]   the file, with sample readings
//   node face.mjs push face.lcd.json                         into the running app and onto the LCD
//   node face.mjs watch face.lcd.json                        push again at every save
//   node face.mjs look live out.png [seconds,...]            what the LCD page shows right now
//   node face.mjs pull                                       list the app's faces
//   node face.mjs pull "Name" face.lcd.json                  save one to a file
//   node face.mjs icons fan                                  find icon names
//   node face.mjs reference                                  print references/elements.md
// If face.css lies next to face.lcd.json, it is used as the preset's css.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

// app/ is the copy inside the packed skill; ../../ui is the repository.
const app = [new URL('./app/', import.meta.url), new URL('../../ui/', import.meta.url)].find(u => fs.existsSync(new URL('elements.js', u)));
const { BACKGROUND, COMMON_GROUPS, REACTIONS, SENSORS, SIZE, TYPES, backgroundCss, filters, look, mediaTag, preset, str } = await import(new URL('elements.js', app));
const asset = name => fs.readFileSync(new URL(name, app), 'utf8');
const icons = new Map([...asset('lucide.svg').matchAll(/<symbol id="([^"]+)"[^>]*>(.*?)<\/symbol>/gs)].filter(m => !m[2].includes('<use')).map(m => [m[1], m[2]]));

// ---------- check: the app replaces bad values with defaults without a word, so say so here ----------
export function check(file) {
  const errors = [], warnings = [];
  if (!Array.isArray(file?.elements)) return { errors: ['The file needs an "elements" list.'], warnings };
  const compare = (given, kept, where) => {
    for (const [key, value] of Object.entries(given ?? {})) {
      if (!(key in kept)) errors.push(`${where}: unknown field "${key}"`);
      else if (Array.isArray(value) && Array.isArray(kept[key])) {
        if (value.length !== kept[key].length) errors.push(`${where}.${key}: ${value.length - kept[key].length} invalid entries are dropped`);
        else value.forEach((v, i) => (Array.isArray(v) || typeof v !== 'object' ? isDeepStrictEqual(v, kept[key][i]) || errors.push(`${where}.${key}[${i}]: invalid`) : compare(v, kept[key][i], `${where}.${key}[${i}]`)));
      } else if (value && typeof value === 'object' && kept[key]) compare(value, kept[key], `${where}.${key}`);
      else if (!isDeepStrictEqual(value, kept[key])) errors.push(`${where}.${key}: ${JSON.stringify(value)} is not valid, the app uses ${JSON.stringify(kept[key])}`);
    }
  };
  const css = (text, where) => {
    if (!text) return;
    const bare = text.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
    if (bare.split('{').length !== bare.split('}').length) errors.push(`${where}: { and } do not match, so the app ignores this CSS`);
    if (/@import|@font-face/.test(bare)) errors.push(`${where}: @import and @font-face do not work here`);
  };
  const media = (src, where) => {
    if (src && !/^(https?:\/\/|\/media\/|data:(image\/(png|jpeg|gif|webp)|video\/(mp4|webm));base64,)/.test(src)) errors.push(`${where}: use an http(s) link or a base64 data URL of a PNG, JPG, GIF, WebP, MP4 or WebM`);
  };
  const p = preset(file);
  const { elements, bg, name, css: presetCss, id, cssBlocked, agent, agentCss, ...extra } = file;
  Object.keys(extra).forEach(k => errors.push(`preset: unknown field "${k}"`));
  compare(bg, p.bg, 'bg');
  media(bg?.src, 'bg.src');
  css(presetCss, 'css');
  const ids = new Set();
  elements.forEach((e, i) => {
    const where = `elements[${i}]${e?.name ? ` "${e.name}"` : ''}`;
    if (!Object.hasOwn(TYPES, e?.type)) return errors.push(`${where}: unknown type ${JSON.stringify(e?.type)}`);
    if (ids.has(e.id)) errors.push(`${where}: id "${e.id}" is used twice`);
    if (e.id) ids.add(e.id);
    const kept = preset({ elements: [e] }).elements[0];
    compare(e, kept, where);
    css(e.css, `${where}.css`);
    if (/@keyframes/.test(e.css)) errors.push(`${where}.css: @keyframes only work in the preset's css`);
    if (e.type === 'image') media(e.src, `${where}.src`);
    if (e.type === 'icon' && !icons.has(kept.icon)) errors.push(`${where}.icon: there is no icon "${kept.icon}"`);
    if (e.type === 'weather' && !kept.place) warnings.push(`${where}: no place set, so it shows "--"`);
    if (Math.hypot(kept.x - SIZE / 2, kept.y - SIZE / 2) > SIZE / 2) warnings.push(`${where}: its center is outside the round screen`);
    if (kept.type === 'text' && kept.text.length * kept.h * 0.45 > kept.w * 1.15) warnings.push(`${where}: the text is probably wider than its box`);
    if ('font' in kept && kept.h < 32) warnings.push(`${where}: text under 32 px high is hard to read on the LCD`);
  });
  if (presetCss || elements.some(e => e?.css)) warnings.push('uses custom CSS: the user has to click "Allow this CSS" in the editor once');
  return { errors, warnings };
}

// ---------- preview: one self-contained page with sample readings ----------
export function preview(file) {
  const now = Date.now(), wave = i => 50 + 30 * Math.sin(i / 4) + 12 * Math.sin(i * 1.3);
  const days = v => Array(7).fill(v);
  const ctx = {
    now, icons, gpu: 'auto', mediaAt: now,
    data: { cpus: [{ name: 'Sample CPU', load: 0.46, temperature: 58, frequency: 4700, power: 92, fanSpeed: 1400 }], gpus: [{ name: 'Sample GPU', load: 0.63, temperature: 66, frequency: 2100, power: 180, fanSpeed: 1600 }], ram: { totalSize: 32768, inUse: 14200 }, kraken: { liquidTemperature: 33.4 } },
    media: { title: 'Sample Song', artist: 'Sample Artist', album: 'Sample Album', isPlaying: true, positionSec: 80, durationSec: 200 },
    audio: { volume: 60, bass: 70, mid: 50, treble: 35, spectrum: Array.from({ length: 16 }, (_, i) => Math.round(75 - i * 3 + 15 * Math.sin(i * 2))) },
    history: Object.fromEntries(Object.keys(SENSORS).map(k => [k, Array.from({ length: 600 }, (_, i) => (wave(i) / 100) * (SENSORS[k].max || 1))])),
    weather: place => place && { current: { temperature_2m: 18, apparent_temperature: 17, relative_humidity_2m: 60, weather_code: 2, wind_speed_10m: 12, pressure_msl: 1015, uv_index: 4 },
      daily: { weather_code: days(61), temperature_2m_max: days(21), temperature_2m_min: days(12), apparent_temperature_max: days(20), precipitation_probability_max: days(40), wind_speed_10m_max: days(20), uv_index_max: days(5), sunrise: days('2026-01-01T06:42'), sunset: days('2026-01-01T19:58'), relative_humidity_2m_mean: days(62), pressure_msl_mean: days(1014) } },
  };
  // The app uploads embedded media on import; here it goes back in after the app's own link check.
  const embedded = [];
  const p = preset(file);
  for (const o of [p.bg, ...p.elements]) if (o.src?.startsWith('data:')) o.src = `https://embedded.invalid/${embedded.push(o.src)}.${/^data:video/.test(o.src) ? 'mp4' : 'png'}`;
  const fonts = [...new Set(p.elements.map(e => e.font).filter(f => f && f !== 'system-ui'))].map(f => `<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=${encodeURIComponent(f)}:300,400,500,600,700,800,900">`).join('');
  // Mirrors Stage.draw in stage.js.
  const elements = p.elements.filter(e => !e.hidden).map((e, z) => {
    const s = look(e, ctx);
    return `<div class="el" data-id="${e.id}" data-type="${e.type}" style="z-index:${z};left:${e.x - e.w / 2}px;top:${e.y - e.h / 2}px;width:${e.w}px;height:${e.h}px;transform:rotate(${e.rot}deg)"><div class="react" style="${s.react}"><div class="enter" style="${s.enter}"><div class="loop" style="${s.loop}"><div class="glass" style="${s.glass}"></div><div class="fx" style="${s.fx}"><svg width="${e.w}" height="${e.h}" viewBox="0 0 ${e.w} ${e.h}">${str(TYPES[e.type].render(e, ctx))}</svg></div></div></div></div></div>`;
  }).join('');
  const css = [p.css && `@scope (.stage) { ${p.css} }`, ...p.elements.map(e => e.css && `@scope (.el[data-id="${e.id}"]) { :scope { ${e.css} } }`)].filter(Boolean).join('\n').replace(/<\/style/gi, '');
  const page = `<!doctype html><meta charset="utf-8"><title>Preview</title>${fonts}<style>${asset('app.css')}</style><style>${css}</style>
<body style="background:#000;overflow:hidden"><div class="stage" style="border-radius:50%"><div class="bg" style="background:${backgroundCss(p.bg.fill, ctx)}"></div>
<div class="bg-media" style="object-fit:${p.bg.fit};opacity:${p.bg.opacity};transform:translate(${p.bg.x}px,${p.bg.y}px) scale(${p.bg.scale});filter:${filters(p.bg) || 'none'}">${p.bg.src ? str(mediaTag(p.bg.src, 'width:100%;height:100%;object-fit:inherit')) : ''}</div>
<div class="layers">${elements}</div></div></body>`;
  return page.replace(/https:\/\/embedded\.invalid\/(\d+)\.\w+/g, (_, n) => embedded[n - 1].replace(/[^\w:;/,+=-]/g, ''));
}

// ---------- reference, generated from the app so it cannot drift ----------
export function reference() {
  const code = v => `\`${JSON.stringify(v)}\``;
  const allowed = f => ({
    number: () => `${f.min} to ${f.max}`, bool: () => 'true, false', color: () => '`#rrggbbaa`', paint: () => 'paint', media: () => 'link or data URL',
    datetime: () => '`YYYY-MM-DDTHH:mm`', place: () => '`{name, lat, lon}`', icon: () => 'Lucide icon name', reactive: () => 'list of reactions', css: () => 'CSS text', text: () => 'text',
    select: () => f.key === 'sensor' ? 'sensor' : (Array.isArray(f.options) ? f.options : Object.keys(f.options)).map(o => `\`"${o}"\``).join(', '),
  })[f.kind]();
  const table = fields => ['| Field | Meaning | Values | Default |', '| --- | --- | --- | --- |', ...fields.map(f => `| \`${f.key}\` | ${f.label} | ${allowed(f)} | ${f.kind === 'paint' ? `solid ${code(f.def.color)}` : code(f.def)} |`)].join('\n');
  const typo = new Set(['font', 'weight', 'align', 'spacing', 'upper', 'fill', 'strokeW', 'stroke']);
  const isText = t => t.fields.some(f => f.key === 'font');
  return `# Elements and fields

Generated from the app by \`node face.mjs reference\`. Do not edit.

## Every element

${Object.entries(COMMON_GROUPS).map(([g, f]) => `### ${g}\n\n${table(f)}`).join('\n\n')}

Also: \`name\` (shown in the layer list), \`id\` (letters and digits, for CSS), \`hidden\`, \`locked\`, \`group\` (elements with the same letters and digits here are selected together).
Width and height default to the size given with each type below.

## Text fields

Shared by the types marked "text fields".

${table(TYPES.text.fields.filter(f => typo.has(f.key)))}

## Types

${Object.entries(TYPES).map(([k, t]) => { const own = isText(t) ? t.fields.filter(f => !typo.has(f.key)) : t.fields; return `### \`${k}\`: ${t.name}\n\n${t.group}. Default size ${t.size.join(' × ')}.${isText(t) ? ' Has the text fields.' : ''}\n\n${table(own)}`; }).join('\n\n')}

## Background (\`bg\`)

${table(BACKGROUND)}

## Sensors

| Key | Reading | Unit | Usual maximum |
| --- | --- | --- | --- |
${Object.entries(SENSORS).map(([k, s]) => `| \`${k}\` | ${s.label} | ${s.unit || 'text'} | ${s.max || 'text only'} |`).join('\n')}

## Reactions

| \`prop\` | Changes | Default \`from\` | Default \`to\` |
| --- | --- | --- | --- |
${Object.entries(REACTIONS).map(([k, [l, a, b]]) => `| \`${k}\` | ${l} | ${a} | ${b} |`).join('\n')}
`;
}

// ---------- the running app ----------
const APP = 'http://127.0.0.1:27880';
async function api(route, options) {
  const r = await fetch(APP + route, options).catch(() => { throw new Error('LCD Studio is not running. Start it from the Start menu.'); });
  if (r.status === 404 || r.status === 405) throw new Error('This LCD Studio is too old for agents. Install version 0.2.0 or newer.');
  if (!r.ok) throw new Error(await r.text());
  return r;
}
const faceId = f => (typeof f.id === 'string' && f.id) || `agent${Buffer.from(f.name ?? 'face').toString('hex')}`; // same name, same face
async function push(file) {
  file = { ...structuredClone(file), id: faceId(file) };
  for (const o of [file.bg, ...file.elements]) {
    if (!o?.src?.startsWith('data:')) continue;
    const blob = await (await fetch(o.src)).blob();
    o.src = await (await api('/api/media', { method: 'POST', headers: { 'content-type': blob.type }, body: blob })).text();
  }
  const { cssBlocked } = await (await api('/api/face', { method: 'POST', body: JSON.stringify(preset(file)) })).json();
  console.log(`Showing "${file.name ?? 'Untitled'}" on the LCD.`);
  if (cssBlocked) console.log('Its CSS is off. Ask the user to click "Allow this CSS" in the LCD Studio editor; later pushes of this face then keep it.');
}
async function pull(name, output) {
  const state = await (await api('/api/state')).json();
  if (!state) throw new Error('Open the LCD Studio editor once first.');
  if (!name) return state.presets.forEach(p => console.log(`${p.id === state.active ? '*' : ' '} ${p.name}${p.agent ? ' (made by an agent)' : ''}`));
  const p = state.presets.find(x => x.name === name);
  if (!p || !output) throw new Error(p ? 'Say which file to write.' : `There is no face called "${name}".`);
  const { cssBlocked, agent, agentCss, id, ...face } = p;
  // The user's own faces are never overwritten: without the id, a push makes a new one.
  fs.writeFileSync(output, JSON.stringify(agent ? { id, ...face } : { ...face, name: `${name} (agent)` }, null, 2));
}

// ---------- screenshots, through the DevTools protocol of the installed browser ----------
function browserPath() {
  const { LCD_BROWSER, PATH = '', ProgramFiles, LOCALAPPDATA } = process.env;
  const windows = [process.env['ProgramFiles(x86)'], ProgramFiles, LOCALAPPDATA].filter(Boolean).flatMap(d => ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'].map(f => path.join(d, f)));
  const mac = ['Google Chrome', 'Microsoft Edge', 'Chromium'].map(n => `/Applications/${n}.app/Contents/MacOS/${n}`);
  const unix = PATH.split(path.delimiter).flatMap(d => ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].map(n => path.join(d, n)));
  const found = [LCD_BROWSER, ...windows, ...mac, ...unix].find(f => f && fs.existsSync(f));
  if (!found) throw new Error('No Edge or Chrome found. Set LCD_BROWSER to the path of one.');
  return found;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function screenshots(url, output, seconds) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lcd-face-'));
  const browser = spawn(browserPath(), ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  const gone = new Promise(r => { browser.once('exit', r); browser.once('error', r); });
  try {
    let address;
    for (let i = 0; i < 100 && !address; i++) {
      await sleep(100);
      try { address = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); } catch { /* still starting */ }
    }
    if (!address?.[1]) throw new Error('The browser did not start.');
    const socket = new WebSocket(`ws://127.0.0.1:${address[0]}${address[1]}`), waiting = new Map();
    await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = no; });
    let n = 0;
    const send = (method, params, sessionId) => new Promise((ok, no) => { waiting.set(++n, [ok, no]); socket.send(JSON.stringify({ id: n, method, params, sessionId })); });
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.method === 'Runtime.exceptionThrown') console.log('page error:', m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (!m.id) return;
      const [ok, no] = waiting.get(m.id);
      m.error ? no(new Error(m.error.message)) : ok(m.result);
    };
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Emulation.setDeviceMetricsOverride', { width: SIZE, height: SIZE, deviceScaleFactor: 1, mobile: false }, sessionId);
    await send('Runtime.enable', {}, sessionId);
    await send('Page.navigate', { url }, sessionId);
    const start = Date.now();
    for (const at of seconds) {
      await sleep(Math.max(0, start + at * 1000 - Date.now()));
      // The real screen hides the corners, so hide them here too.
      await send('Runtime.evaluate', { expression: "document.querySelector('.stage')?.style.setProperty('border-radius','50%')" }, sessionId);
      const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
      const file = seconds.length > 1 ? output.replace(/(\.png)?$/i, `-${at}s.png`) : output;
      fs.writeFileSync(file, data, 'base64');
      console.log('wrote', file);
    }
    send('Browser.close').catch(() => {});
    await Promise.race([gone, sleep(3000)]);
  } finally {
    browser.kill();
    await Promise.race([gone, sleep(2000)]);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a leftover temp folder does no harm */ }
  }
}
async function lookAt(input, output, times = '3') {
  const seconds = times.split(',').map(Number).sort((a, b) => a - b);
  if (!seconds.every(s => s >= 0 && s <= 60)) throw new Error('Times are seconds from 0 to 60, such as 0.4,1,3');
  if (input === 'live') {
    await api('/api/state');
    return screenshots(`${APP}/?kraken=1`, output, seconds);
  }
  const page = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lcd-page-')), 'preview.html');
  fs.writeFileSync(page, preview(readFace(input)));
  try { await screenshots(pathToFileURL(page).href, output, seconds); } finally { fs.rmSync(path.dirname(page), { recursive: true, force: true }); }
}

const cssFile = input => input.replace(/(\.lcd)?\.json$/i, '') + '.css';
function readFace(input) {
  const file = JSON.parse(fs.readFileSync(input, 'utf8')), css = cssFile(input);
  if (!fs.existsSync(css)) return file;
  if (file.css) throw new Error(`The CSS is in both ${input} and ${css}. Keep one.`);
  return { ...file, css: fs.readFileSync(css, 'utf8') };
}
// Polls, because editors that save by renaming make change events unreliable.
async function watch(input) {
  const stamp = () => [input, cssFile(input)].map(f => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs).join();
  console.log(`Watching ${input} and ${cssFile(input)}. Stop with Ctrl+C.`);
  for (let last; ; await sleep(150)) {
    if (stamp() === last) continue;
    last = stamp();
    try {
      const file = readFace(input);
      if (report(file)) await push(file);
    } catch (e) {
      console.log('not pushed:', e.message); // a half-saved file, or the app is closed; the next save tries again
    }
  }
}

function report(file) {
  const { errors, warnings } = check(file);
  errors.forEach(e => console.log('ERROR  ', e));
  warnings.forEach(w => console.log('warning', w));
  if (errors.length) process.exitCode = 1;
  else console.log('OK: the app will use every value as written.');
  return !errors.length;
}
async function main([command, input, output, times]) {
  if (command === 'reference') process.stdout.write(reference());
  else if (command === 'icons') console.log([...icons.keys()].filter(n => n.includes(input ?? '')).join(' '));
  else if (command === 'check' && input) report(readFace(input));
  else if (command === 'push' && input) { const file = readFace(input); if (report(file)) await push(file); }
  else if (command === 'watch' && input) await watch(input);
  else if (command === 'pull') await pull(input, output);
  else if (command === 'look' && output) await lookAt(input, output, times);
  else {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//   ')).map(l => l.slice(5)).join('\n'));
    process.exitCode = 2;
  }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
}
