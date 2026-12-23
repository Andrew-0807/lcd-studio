import { BACKGROUND, COMMON, COMMON_GROUPS, CSS_FIELD, MOTIONS, REACTIONS, SCALES, SENSORS, SIZE, TYPES, element, hasCss, importedPreset, loadState, newId, preset, starters } from './elements.js';
import { Stage, connect, cssProblem, ctx, refresh, setState, updateAudio } from './stage.js';

const LISTS = {
  fonts: ['system-ui', 'Segoe UI', 'Consolas', 'Impact', 'Inter', 'Roboto', 'Montserrat', 'Poppins', 'Oswald', 'Bebas Neue', 'Orbitron', 'Rajdhani', 'Exo 2', 'Audiowide', 'Michroma',
    'Share Tech Mono', 'VT323', 'Press Start 2P', 'JetBrains Mono', 'Space Grotesk', 'Chakra Petch', 'Teko', 'Russo One', 'Quicksand', 'Nunito', 'Playfair Display', 'Pacifico', 'Permanent Marker'],
  clockFormats: ['HH:mm', 'HH:mm:ss', 'h:mm A', 'h:mm:ss A', 'hh:mm'],
  dateFormats: ['ddd, D MMM', 'dddd', 'D MMMM', 'DD.MM.YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'dddd, D MMMM YYYY'],
};

// ---------- tiny DOM helper ----------
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in node && k !== 'list' ? (node[k] = v) : node.setAttribute(k, v);
  node.append(...children.flat().filter(c => c != null && c !== false));
  return node;
}
const icon = (name, label, onclick, props = {}) => {
  const b = h('button', { type: 'button', className: 'icon', title: label, 'aria-label': label, onclick, ...props });
  b.dataset.icon = name;
  return b;
};
function paintIcons() {
  if (!ctx.icons.size) return;
  for (const b of document.querySelectorAll('[data-icon]')) {
    b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" aria-hidden="true">${ctx.icons.get(b.dataset.icon) ?? ''}</svg>`);
    delete b.dataset.icon;
  }
}
let toastTimer;
function toast(message) {
  ui.toast.textContent = message;
  ui.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (ui.toast.hidden = true), 5000);
}

// ---------- layout ----------
const GROUP_ICONS = { Content: 'type', Data: 'gauge', Time: 'clock', Audio: 'eighth-notes' };
const ui = {
  presets: h('ul'), layers: h('ul'), inspector: h('aside', { className: 'panel right', 'aria-label': 'Properties' }),
  canvas: h('div', { className: 'canvas' }), clip: h('div', { className: 'clip' }), box: h('div', { className: 'box', hidden: true }),
  guideX: h('div', { className: 'guide x', hidden: true }), guideY: h('div', { className: 'guide y', hidden: true }),
  main: h('main'), toast: h('div', { className: 'toast', role: 'status', hidden: true }), status: h('span', { className: 'status', role: 'status' }),
  undo: icon('undo-2', 'Undo (Ctrl+Z)', () => travel(undoStack, redoStack)), redo: icon('redo-2', 'Redo (Ctrl+Y)', () => travel(redoStack, undoStack)),
  file: h('input', { type: 'file', accept: '.json', hidden: true, onchange: e => importFile(e.target) }),
};
const url = `${location.origin}/`;
const help = h('dialog', { className: 'help' },
  h('h2', {}, 'Show it on your Kraken'),
  h('ol', {}, h('li', {}, 'Open NZXT CAM and go to Lighting, your Kraken, then the LCD display.'), h('li', {}, 'Choose Web Integration and add a custom one.'), h('li', {}, 'Paste this address and apply:')),
  h('input', { readOnly: true, value: url, 'aria-label': 'Address for NZXT CAM', onfocus: e => e.target.select() }),
  h('p', {}, 'You only do this once. Changes you make here appear on the LCD right away. You can also right-click the LCD Studio tray icon and pick "Add to NZXT CAM".'),
  h('form', { method: 'dialog' }, h('button', {}, 'Close')));
const addMenu = h('div', { id: 'add-menu', popover: 'auto' }, Object.entries(GROUP_ICONS).map(([group, groupIcon]) =>
  h('section', {}, h('h3', { 'data-icon': groupIcon }, group), Object.entries(TYPES).filter(([, t]) => t.group === group).map(([type, t]) => h('button', { type: 'button', onclick: () => { addMenu.hidePopover(); add(type); } }, t.name)))));
document.body.className = 'editor';
document.body.append(
  h('header', {}, h('h1', {}, 'LCD Studio'), h('button', { type: 'button', className: 'primary', popovertarget: 'add-menu', 'data-icon': 'plus' }, 'Add element'), addMenu, ui.undo, ui.redo,
    icon('copy', 'Duplicate (Ctrl+D)', duplicate), icon('trash', 'Delete (Del)', remove), ui.status, h('span', { className: 'spacer' }),
    h('button', { type: 'button', 'data-icon': 'upload', onclick: () => ui.file.click() }, 'Import'), h('button', { type: 'button', 'data-icon': 'download', onclick: exportPreset }, 'Export'),
    h('button', { type: 'button', 'data-icon': 'monitor', onclick: () => help.showModal() }, 'Show on Kraken'), ui.file),
  h('aside', { className: 'panel left', 'aria-label': 'Presets and layers' },
    h('div', { className: 'head' }, h('h2', {}, 'Presets'), icon('plus', 'New preset', () => addPreset({ name: 'New preset', elements: [] })), icon('copy', 'Duplicate preset', () => addPreset({ ...cur(), id: undefined, agent: false, agentCss: false, name: `${cur().name} copy` })),
      icon('trash', 'Delete preset', removePreset)), ui.presets,
    h('div', { className: 'head' }, h('h2', {}, 'Layers')), ui.layers),
  ui.main, ui.inspector, ui.toast, help,
  ...Object.entries(LISTS).map(([id, items]) => h('datalist', { id }, items.map(value => h('option', { value })))));
ui.main.append(ui.canvas);
ui.canvas.append(ui.clip, ui.guideX, ui.guideY, ui.box);
const stage = new Stage(ui.clip);

// ---------- state, undo, saving ----------
const me = newId();
let selected = 'bg'; // an element id, or 'bg'
const undoStack = [], redoStack = [];
let last = {};
const cur = () => ctx.state.presets.find(p => p.id === ctx.state.active);
const find = () => cur().elements.find(e => e.id === selected);

function edit(change, key) {
  const before = JSON.stringify(ctx.state);
  change();
  // One slider drag is one undo step.
  if (!(key && key === last.key && Date.now() - last.at < 800)) undoStack.push(before);
  if (undoStack.length > 100) undoStack.shift();
  last = { key, at: Date.now() };
  redoStack.length = 0;
  save();
  updateAudio();
  refresh();
  lists();
}
function travel(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(ctx.state));
  setState(JSON.parse(from.pop()));
  last = {};
  save();
  show();
}

let timer, saving = Promise.resolve();
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 120);
}
function flush() {
  clearTimeout(timer);
  timer = undefined;
  const body = JSON.stringify({ ...ctx.state, from: me });
  // Chromium caps keepalive bodies at 64 KB; it only matters while the window is closing.
  saving = saving.then(() => fetch('/api/state', { method: 'PUT', body, keepalive: body.length < 60000 }))
    .then(r => { if (!r.ok) throw r.status; ui.status.textContent = ''; })
    .catch(() => { ui.status.textContent = 'Not saved. Is LCD Studio still running in the tray?'; });
}
addEventListener('pagehide', () => timer && flush());

// ---------- actions ----------
function select(id) {
  selected = id;
  show();
}
function add(type) {
  const el = element(type);
  edit(() => cur().elements.push(el));
  select(el.id);
}
function duplicate() {
  const source = find();
  if (!source) return;
  paste(source);
}
function paste(source) {
  const el = element(source.type, { ...structuredClone(source), id: undefined, x: source.x + 20, y: source.y + 20 });
  edit(() => cur().elements.push(el));
  select(el.id);
}
function remove() {
  if (!find()) return;
  edit(() => (cur().elements = cur().elements.filter(e => e.id !== selected)));
  select('bg');
}
function addPreset(source) {
  const p = { ...preset(structuredClone(source)), id: newId() };
  edit(() => { ctx.state.presets.push(p); ctx.state.active = p.id; });
  select('bg');
}
function removePreset() {
  if (ctx.state.presets.length === 1) return toast('This is your only preset. Add another one first.');
  const name = cur().name;
  edit(() => { ctx.state.presets = ctx.state.presets.filter(p => p !== cur()); ctx.state.active = ctx.state.presets[0].id; });
  select('bg');
  toast(`Deleted "${name}". Press Ctrl+Z to bring it back.`);
}
function reorder(el, by) {
  const list = cur().elements, i = list.indexOf(el), j = i + by;
  if (j < 0 || j >= list.length) return;
  edit(() => { [list[i], list[j]] = [list[j], list[i]]; });
}

// ---------- import / export; uploaded media travels inside the file ----------
async function upload(blob) {
  const r = await fetch('/api/media', { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
  const reply = await r.text();
  if (!r.ok) throw new Error(reply || 'The upload failed.');
  return reply;
}
const withMedia = p => [p.bg, ...p.elements].filter(o => typeof o?.src === 'string');
async function exportPreset() {
  try {
    const p = structuredClone(cur());
    for (const o of withMedia(p)) {
      if (!o.src.startsWith('/media/')) continue;
      const r = await fetch(o.src);
      if (!r.ok) throw new Error('A media file of this preset is missing.');
      const blob = await r.blob();
      o.src = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
    }
    const href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' }));
    h('a', { href, download: `${p.name.replace(/[^\w -]+/g, '_')}.lcd.json` }).click();
    setTimeout(() => URL.revokeObjectURL(href), 60e3);
  } catch (e) {
    toast(`Could not export: ${e.message}`);
  }
}
async function importFile(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const p = importedPreset(JSON.parse(await file.text()));
    for (const o of withMedia(p)) if (o.src.startsWith('data:')) o.src = await upload(await (await fetch(o.src)).blob());
    addPreset(p);
    if (p.cssBlocked) toast('Imported. Its custom CSS is off until you allow it.');
  } catch (e) {
    toast(`Could not import ${file.name}: ${e.message}`);
  }
}

// ---------- lists ----------
function lists() {
  ui.undo.disabled = !undoStack.length;
  ui.redo.disabled = !redoStack.length;
  ui.presets.replaceChildren(...ctx.state.presets.map(p => h('li', { className: p === cur() ? 'on' : '' },
    h('button', { type: 'button', 'aria-pressed': p === cur(), onclick: () => { if (p === cur()) return select('bg'); edit(() => (ctx.state.active = p.id)); select('bg'); } }, p.name))));
  const row = (id, name, ...tools) => h('li', { className: selected === id ? 'on' : '' }, h('button', { type: 'button', 'aria-pressed': selected === id, onclick: () => select(id) }, name), ...tools);
  ui.layers.replaceChildren(...[...cur().elements].reverse().map(e => row(e.id, e.name,
    icon('chevron-up', `Bring ${e.name} forward`, () => reorder(e, 1)), icon('chevron-down', `Send ${e.name} back`, () => reorder(e, -1)),
    icon(e.locked ? 'lock' : 'lock-open', e.locked ? `Unlock ${e.name}` : `Lock ${e.name}`, () => { edit(() => (e.locked = !e.locked)); box(); }),
    icon(e.hidden ? 'eye-off' : 'eye', e.hidden ? `Show ${e.name}` : `Hide ${e.name}`, () => { edit(() => (e.hidden = !e.hidden)); box(); }))), row('bg', 'Background'));
  paintIcons();
}

// ---------- inspector, generated from the field lists ----------
let syncs = []; // keep the number boxes current while dragging on the canvas
function control(f, o, prefix = '') {
  const key = `${selected}.${prefix}${f.key}`;
  const set = v => edit(() => (o[f.key] = v), key);
  const row = (...c) => h('label', { className: 'row' }, h('span', {}, f.label), ...c);
  switch (f.kind) {
    case 'number': {
      if (f.on) return switchControl(f, o);
      const input = h('input', { type: 'number', min: f.min, max: f.max, step: f.step, value: o[f.key] });
      const range = f.max - f.min <= 720 && h('input', { type: 'range', min: f.min, max: f.max, step: f.step, value: o[f.key], tabIndex: -1, 'aria-hidden': true });
      const change = (from, to) => () => {
        if (from.value === '' || !Number.isFinite(from.valueAsNumber)) return;
        const v = Math.min(f.max, Math.max(f.min, from.valueAsNumber));
        if (to) to.value = v;
        set(v);
        box();
      };
      input.oninput = change(input, range);
      input.onchange = () => (input.value = o[f.key]);
      if (range) range.oninput = change(range, input);
      syncs.push(() => { if (document.activeElement !== input) input.value = Math.round(o[f.key] * 100) / 100; if (range) range.value = o[f.key]; });
      return row(range, input);
    }
    case 'bool': return row(h('input', { type: 'checkbox', checked: o[f.key], onchange: e => set(e.target.checked) }));
    case 'select': {
      const options = Array.isArray(f.options) ? f.options.map(v => [v, v]) : Object.entries(f.options);
      return row(h('select', { onchange: e => {
        set(e.target.value);
        // A new sensor brings its own natural range.
        if (f.key === 'sensor' && 'max' in o && SENSORS[o.sensor].max) { o.min = 0; o.max = SENSORS[o.sensor].max; syncs.forEach(s => s()); save(); }
      } }, options.map(([value, text]) => h('option', { value, selected: value === o[f.key] }, text))));
    }
    case 'color': return row(...colorInputs(o[f.key], set, f.label));
    case 'datetime': return row(h('input', { type: 'datetime-local', value: o[f.key], onchange: e => e.target.value && set(e.target.value) }));
    case 'paint': return paintControl(f, o, key);
    case 'reactive': return reactiveControl(o);
    case 'css': return cssControl(o, set);
    case 'media': return mediaControl(f, o, set);
    case 'place': return placeControl(f, o, set);
    case 'icon': return iconControl(f, o, set);
    default: {
      const input = h('input', { type: 'text', value: o[f.key], ...(f.list && { list: f.list }) });
      input[f.key === 'font' ? 'onchange' : 'oninput'] = () => set(input.value); // fonts download, so wait for the full name
      return row(input);
    }
  }
}
// An effect that is off at 0: its strength and the fields under it show only while it is on.
function switchControl(f, o) {
  const under = o.type === 'shape' ? [] : COMMON.filter(x => x.under === f.key);
  const toggle = h('input', { type: 'checkbox', id: `switch-${f.key}`, checked: o[f.key] > 0, onchange: () => {
    edit(() => {
      o[f.key] = toggle.checked ? f.on : 0;
      // A solid fill would hide the glass behind it.
      if (toggle.checked && o.type === 'shape' && o.fill.mode === 'solid' && parseInt(o.fill.color.slice(7), 16) > 0x80) o.fill.color = o.fill.color.slice(0, 7) + '55';
    });
    inspector();
    document.getElementById(toggle.id).focus();
  } });
  return h('div', {}, h('label', { className: 'row' }, h('span', {}, f.label), toggle), o[f.key] > 0 && [control({ ...f, on: undefined, label: f.onLabel, min: 1 }, o), ...under.map(x => control(x, o))]);
}
function colorInputs(value, set, label) {
  const c = h('input', { type: 'color', value: value.slice(0, 7), 'aria-label': label });
  const a = h('input', { type: 'range', min: 0, max: 255, value: parseInt(value.slice(7), 16), 'aria-label': `${label} opacity`, title: 'Opacity' });
  c.oninput = a.oninput = () => set(c.value + Number(a.value).toString(16).padStart(2, '0'));
  return [c, a];
}
function paintControl(f, o, key) {
  const p = o[f.key], root = h('fieldset', {});
  const set = (k, v) => edit(() => (p[k] = v), `${key}.${k}`);
  const sub = (kind, k, label, extra) => control({ kind, key: k, label, ...extra }, p, `${f.key}.`);
  const build = () => {
    const mode = h('select', { 'aria-label': `${f.label} type`, onchange: e => { set('mode', e.target.value); build(); } },
      Object.entries({ solid: 'Solid', gradient: 'Gradient', sensor: 'Follows a sensor', none: 'None' }).map(([value, t]) => h('option', { value, selected: p.mode === value }, t)));
    const parts = {
      none: () => [], solid: () => [sub('color', 'color', 'Color')],
      gradient: () => [sub('color', 'color', 'From'), sub('color', 'color2', 'To'), sub('number', 'angle', 'Angle', { min: 0, max: 360, step: 1 }),
        sub('select', 'motion', 'Movement', { options: MOTIONS }), sub('number', 'time', 'Movement time (s)', { min: 0.2, max: 60, step: 0.1 })],
      sensor: () => [
        sub('select', 'sensor', 'Sensor', { options: Object.fromEntries(Object.entries(SENSORS).filter(([, s]) => s.max).map(([k, s]) => [k, s.label])) }),
        h('label', { className: 'row' }, h('span', {}, 'Scale'), h('select', { onchange: e => { if (e.target.value) { set('stops', structuredClone(SCALES[e.target.value])); build(); } } }, h('option', { value: '' }, 'Custom'), Object.keys(SCALES).map(s => h('option', { selected: JSON.stringify(SCALES[s]) === JSON.stringify(p.stops) }, s)))),
        ...p.stops.map((s, i) => {
          const stop = (at, v) => set('stops', p.stops.map((x, k) => (k === i ? (at ? [v, x[1]] : [x[0], v]) : x)));
          return h('div', { className: 'row stop' }, h('input', { type: 'number', value: s[0], 'aria-label': `Stop ${i + 1} value`, onchange: e => Number.isFinite(e.target.valueAsNumber) && stop(true, e.target.valueAsNumber) }),
            ...colorInputs(s[1], v => stop(false, v), `Stop ${i + 1} color`), icon('x', `Remove stop ${i + 1}`, () => { set('stops', p.stops.filter((_, k) => k !== i)); build(); }, { disabled: p.stops.length === 1 }));
        }),
        h('button', { type: 'button', onclick: () => { const end = p.stops.at(-1); set('stops', [...p.stops, [end[0] + 10, end[1]]]); build(); } }, 'Add color stop'),
        sub('bool', 'stepped', 'Hard steps'),
      ],
    };
    root.replaceChildren(h('legend', {}, f.label), mode, ...parts[p.mode]());
    paintIcons();
  };
  build();
  return root;
}
function reactiveControl(o) {
  const root = h('div', {});
  const change = react => { edit(() => (o.react = react)); build(); };
  const build = () => {
    root.replaceChildren(...o.react.map((r, i) => {
      const number = (key, label) => h('label', { className: 'row' }, h('span', {}, label), h('input', { type: 'number', step: 'any', value: r[key], onchange: e => Number.isFinite(e.target.valueAsNumber) && edit(() => (r[key] = e.target.valueAsNumber)) }));
      const pick = (key, label, options) => h('label', { className: 'row' }, h('span', {}, label), h('select', { onchange: e => change(o.react.map((x, k) => (k === i ? reaction(key === 'prop' ? e.target.value : x.prop, key === 'sensor' ? e.target.value : x.sensor) : x))) }, options.map(([value, text]) => h('option', { value, selected: r[key] === value }, text))));
      return h('fieldset', {}, h('legend', {}, `Reaction ${i + 1}`), pick('prop', 'Change', Object.entries(REACTIONS).map(([k, v]) => [k, v[0]])), pick('sensor', 'Driven by', Object.entries(SENSORS).filter(([, s]) => s.max).map(([k, s]) => [k, s.label])),
        number('min', 'Reading from'), number('max', 'Reading to'), number('from', 'Result from'), number('to', 'Result to'),
        r.prop === 'shadow' && h('p', { className: 'hint' }, 'The glow uses the shadow color under Effects.'), h('button', { type: 'button', onclick: () => change(o.react.filter((_, k) => k !== i)) }, 'Remove'));
    }), h('button', { type: 'button', disabled: o.react.length >= 12, onclick: () => change([...o.react, reaction('scale', 'audioBass')]) }, 'Add reaction'));
  };
  const reaction = (prop, sensor) => ({ prop, sensor, min: 0, max: SENSORS[sensor].max, from: REACTIONS[prop][1], to: REACTIONS[prop][2] });
  build();
  return root;
}
function cssNotice() {
  const p = cur();
  if (!p.cssBlocked || !hasCss(p)) return null;
  const code = [p.css.trim() && `/* preset */\n${p.css}`, ...p.elements.filter(e => e.css.trim()).map(e => `/* ${e.name} */\n${e.css}`)].filter(Boolean).join('\n\n');
  return h('div', { className: 'notice' }, h('p', {}, p.agent ? 'Your agent added custom CSS. It is off because CSS can load content from other websites. Allowing it also covers later changes the agent makes to this preset.'
    : 'This preset came with custom CSS. It is off because CSS can load content from other websites. Allow it only if you trust where the file came from.'),
    h('details', {}, h('summary', {}, 'Show the CSS'), h('pre', {}, code)), h('button', { type: 'button', onclick: () => { edit(() => { p.cssBlocked = false; p.agentCss = p.agent; }); show(); } }, 'Allow this CSS'));
}
function cssControl(o, set) {
  const forPreset = o === cur(), problem = h('p', { className: 'problem', role: 'status' });
  const check = () => (problem.textContent = (area.value.trim() && cssProblem(area.value, forPreset)) || '');
  const area = h('textarea', { value: o.css, spellcheck: false, 'aria-label': 'Custom CSS', placeholder: forPreset ? '.el text { letter-spacing: 4px; }' : 'mix-blend-mode: screen;\n& text { font-style: italic; }', 
    oninput: () => { check(); if (!problem.textContent) set(area.value); }, // half-typed CSS leaves the last working version on screen
    onchange: () => { if (area.value !== o.css) set(area.value); } });
  check();
  return h('div', {}, area, problem, h('p', { className: 'hint' }, 'Applied as you type. Add !important to override a setting above.'));
}
function mediaControl(f, o, set) {
  const text = h('input', { type: 'text', value: o[f.key], placeholder: 'https://…', 'aria-label': f.label, onchange: () => set(text.value.trim()) });
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm', hidden: true, onchange: async () => {
    if (!file.files[0]) return;
    try { set((text.value = await upload(file.files[0]))); } catch (e) { toast(e.message); }
    file.value = '';
  } });
  return h('fieldset', {}, h('legend', {}, f.label), text, file, h('div', { className: 'buttons' }, h('button', { type: 'button', onclick: () => file.click() }, 'Choose file'), h('button', { type: 'button', onclick: () => set((text.value = '')) }, 'Clear')));
}
function placeControl(f, o, set) {
  const text = h('input', { type: 'search', value: o[f.key]?.name ?? '', placeholder: 'City name, then Enter', 'aria-label': f.label }), found = h('div', { className: 'results' });
  text.onchange = async () => {
    if (!text.value.trim()) return;
    try {
      const r = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&name=${encodeURIComponent(text.value.trim())}`)).json();
      found.replaceChildren(...(r.results ?? []).map(c => h('button', { type: 'button', onclick: () => { set({ name: c.name, lat: c.latitude, lon: c.longitude }); text.value = c.name; found.replaceChildren(); } }, [c.name, c.admin1, c.country].filter(Boolean).join(', '))));
      if (!r.results) found.textContent = 'No city found.';
    } catch { found.textContent = 'Could not reach the weather service.'; }
  };
  return h('fieldset', {}, h('legend', {}, f.label), text, found);
}
function iconControl(f, o, set) {
  const grid = h('div', { className: 'icons' }), search = h('input', { type: 'search', placeholder: 'Search icons', 'aria-label': 'Search icons' });
  const build = () => {
    const names = [...ctx.icons.keys()].filter(n => n.includes(search.value.trim().toLowerCase().replaceAll(' ', '-'))).slice(0, 120);
    grid.replaceChildren(...names.map(n => icon(n, n, () => { set(n); build(); }, { 'aria-pressed': n === o[f.key] })));
    paintIcons();
  };
  search.oninput = build;
  build();
  return h('fieldset', {}, h('legend', {}, f.label), search, grid);
}
const closed = new Set(['Animation', 'React to sensors or sound', 'Custom CSS']); // sections the user keeps folded
function inspector() {
  syncs = [];
  const el = find(), o = el ?? cur().bg, target = el ?? cur();
  const group = (title, fields, on = o) => h('details', { open: !closed.has(title), ontoggle: e => (e.target.open ? closed.delete(title) : closed.add(title)) }, h('summary', {}, title), fields.filter(f => !f.under).map(f => control(f, on)));
  const gpus = ctx.data?.gpus ?? [];
  ui.inspector.replaceChildren(
    control({ kind: 'text', key: 'name', label: el ? 'Name' : 'Preset name' }, target), ...[cssNotice()].filter(Boolean),
    ...(el ? [
      h('div', { className: 'buttons' }, ['x', 'y'].map(k => h('button', { type: 'button', onclick: () => { edit(() => (el[k] = SIZE / 2)); box(); syncs.forEach(s => s()); } }, k === 'x' ? 'Center across' : 'Center down'))),
      group(TYPES[el.type].name, TYPES[el.type].fields), ...Object.entries(COMMON_GROUPS).map(([title, fields]) => group(title, fields)),
    ] : [group('Background', BACKGROUND), group('Custom CSS', [CSS_FIELD], cur()), gpus.length > 1 && control({ kind: 'select', key: 'gpu', label: 'GPU to show', options: { auto: 'Busiest', ...Object.fromEntries(gpus.map((g, i) => [i, g.name ?? `GPU ${i + 1}`])) } }, ctx.state)].filter(Boolean)));
  paintIcons();
}
function show() {
  if (!find()) selected = 'bg';
  lists();
  inspector();
  box();
}

// ---------- canvas: select, move, resize, rotate ----------
let scale = 1;
function fit() {
  scale = Math.max(0.2, Math.min(ui.main.clientWidth - 90, ui.main.clientHeight - 90) / SIZE);
  ui.canvas.style.setProperty('--k', scale);
}
new ResizeObserver(fit).observe(ui.main);
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) if (x || y) {
  const n = h('i', { style: `left:${(x + 1) * 50}%;top:${(y + 1) * 50}%;cursor:${x && y ? (x === y ? 'nwse' : 'nesw') : x ? 'ew' : 'ns'}-resize` });
  n.dataset.handle = `${x},${y}`;
  ui.box.append(n);
}
ui.box.append(Object.assign(h('i', { className: 'turn', title: 'Rotate' })));
ui.box.lastChild.dataset.handle = 'turn';

function box() {
  const e = find();
  ui.box.hidden = !e || e.hidden || e.locked;
  if (e) ui.box.style.cssText = `left:${e.x - e.w / 2}px;top:${e.y - e.h / 2}px;width:${e.w}px;height:${e.h}px;transform:rotate(${e.rot}deg)`;
}
const turn = (x, y, d) => { const a = (d * Math.PI) / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
function snap(value, half, others) {
  let best = [6, value, null];
  for (const [line, offsets] of [[SIZE / 2, [0]], [0, [-half]], [SIZE, [half]], ...others.map(o => [o, [0]])])
    for (const off of offsets) { const d = Math.abs(value + off - line); if (d < best[0]) best = [d, line - off, line]; }
  return best;
}
ui.main.addEventListener('pointerdown', down => {
  if (down.button) return;
  const handle = down.target.dataset?.handle, hit = down.target.closest?.('.el');
  if (!handle) {
    if (!hit) return select('bg');
    if (hit.dataset.id !== selected) select(hit.dataset.id);
  }
  down.preventDefault();
  document.activeElement?.blur();
  const e = find(), s = { ...e }, id = `drag${down.timeStamp}`, bounds = ui.canvas.getBoundingClientRect();
  ui.main.setPointerCapture(down.pointerId);
  const move = ev => {
    const dx = (ev.clientX - down.clientX) / scale, dy = (ev.clientY - down.clientY) / scale;
    if (Math.hypot(dx, dy) * scale < 3 && e.x === s.x && e.y === s.y && e.w === s.w && e.h === s.h && e.rot === s.rot) return;
    last.at = Date.now(); // a pause mid-drag stays one undo step
    edit(() => {
      if (handle === 'turn') {
        let a = (Math.atan2((ev.clientY - bounds.top) / scale - s.y, (ev.clientX - bounds.left) / scale - s.x) * 180) / Math.PI + 90;
        const near = Math.round(a / 45) * 45;
        a = ev.shiftKey ? Math.round(a / 15) * 15 : Math.abs(a - near) < 4 ? near : Math.round(a);
        e.rot = ((a + 540) % 360) - 180;
      } else if (handle) {
        const [hx, hy] = handle.split(',').map(Number), [lx, ly] = turn(dx, dy, -s.rot);
        e.w = Math.round(Math.min(SIZE, Math.max(4, s.w + hx * lx)));
        e.h = Math.round(Math.min(SIZE, Math.max(4, s.h + hy * ly)));
        if (ev.shiftKey && hx && hy) { const r = Math.min(Math.max(e.w / s.w, e.h / s.h), SIZE / s.w, SIZE / s.h); e.w = Math.round(s.w * r); e.h = Math.round(s.h * r); }
        const [cx, cy] = turn((hx * (e.w - s.w)) / 2, (hy * (e.h - s.h)) / 2, s.rot);
        e.x = s.x + cx;
        e.y = s.y + cy;
      } else {
        const others = cur().elements.filter(o => o !== e && !o.hidden);
        const [, x, gx] = ev.altKey ? [0, s.x + dx, null] : snap(s.x + dx, e.w / 2, others.map(o => o.x));
        const [, y, gy] = ev.altKey ? [0, s.y + dy, null] : snap(s.y + dy, e.h / 2, others.map(o => o.y));
        e.x = Math.round(x);
        e.y = Math.round(y);
        ui.guideX.hidden = gx == null;
        ui.guideX.style.left = `${gx}px`;
        ui.guideY.hidden = gy == null;
        ui.guideY.style.top = `${gy}px`;
      }
    }, id);
    box();
    syncs.forEach(f => f());
  };
  const stop = new AbortController();
  const up = () => { stop.abort(); ui.guideX.hidden = ui.guideY.hidden = true; };
  ui.main.addEventListener('pointermove', move, stop);
  ui.main.addEventListener('pointerup', up, stop);
  ui.main.addEventListener('pointercancel', up, stop);
});

let clipboard;
addEventListener('keydown', ev => {
  if (ev.target.matches('input:not([type=checkbox]):not([type=range]),select,textarea') || help.open) return;
  const e = find(), k = ev.key.toLowerCase(), arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  let done = true;
  if (ev.ctrlKey && k === 'z') ev.shiftKey ? travel(redoStack, undoStack) : travel(undoStack, redoStack);
  else if (ev.ctrlKey && k === 'y') travel(redoStack, undoStack);
  else if (ev.ctrlKey && k === 'v' && clipboard) paste(clipboard);
  else if (!e) done = false;
  else if (ev.ctrlKey && k === 'c') clipboard = { ...structuredClone(e), css: cur().cssBlocked ? '' : e.css }; // blocked CSS must not leave its preset
  else if (ev.ctrlKey && k === 'd') duplicate();
  else if (k === 'delete' || k === 'backspace') remove();
  else if (k === 'escape') select('bg');
  else if (arrows[k] && !e.locked && ev.target.type !== 'range') {
    const step = ev.shiftKey ? 10 : 1;
    edit(() => { e.x += arrows[k][0] * step; e.y += arrows[k][1] * step; }, `${e.id}.nudge`);
    box();
    syncs.forEach(f => f());
  } else done = false;
  if (done) ev.preventDefault();
});

// ---------- go ----------
let ready = false;
connect(() => {
  paintIcons();
  if (!ready) return;
  ui.clip.classList.toggle('square', ctx.data?.screen?.shape === 'square');
  stage.draw(cur());
}, saved => {
  if (saved?.from === me) return;
  try {
    setState(saved ? loadState(saved) : loadState({ presets: starters() }));
  } catch (e) {
    return toast(`Could not read the saved presets: ${e.message}`);
  }
  ready = true;
  if (!saved) save();
  show();
});
