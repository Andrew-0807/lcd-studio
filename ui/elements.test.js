// node --test ui/
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, element, preset, starters, str, scaleColor, formatDate, formatSpan, nextOccurrence, youtubeId, safeSrc, needsAudio, sensorValue, loadState, reactive, look, filters, importedPreset } from './elements.js';

const data = { cpus: [{ name: 'C', load: 0.5, temperature: 61, frequency: 4700, power: 90 }], gpus: [{ load: 0.1, temperature: 40, power: 30 }, { load: 0.9, temperature: 70, power: 200 }], ram: { totalSize: 32768, inUse: 8192 }, kraken: {} };
const now = +new Date(2026, 11, 23, 15, 4, 5);
const ctx = { now, data, history: { cpuLoad: [1, 50, 99] }, media: { title: '<b>x</b>', isPlaying: true, positionSec: 10, durationSec: 100 }, mediaAt: now - 5000, audio: { spectrum: Array(16).fill(50), volume: 40 } };

test('every type renders with and without data, without NaN/undefined', () => {
  for (const type of Object.keys(TYPES)) for (const c of [ctx, { now }]) {
    const out = str(TYPES[type].render(element(type), c));
    assert.doesNotMatch(out, /NaN|undefined|\[object/, type);
  }
});
test('imported presets cannot inject markup or bad values', () => {
  const p = preset({ elements: [{ type: 'text', text: '<script>1</script>', font: '"><x', x: 'left', id: '"', stroke: 'url(evil)' }, { type: 'constructor' }, null] });
  assert.equal(p.elements.length, 1);
  const [e] = p.elements;
  assert.equal(e.x, 320);
  assert.equal(e.stroke, '#000000ff');
  assert.doesNotMatch(str(TYPES.text.render(e, ctx)), /<script|<x/);
  assert.throws(() => preset({ nope: 1 }));
  assert.equal(safeSrc('javascript:alert(1)'), '');
});
test('sensors follow the CAM payload', () => {
  assert.equal(sensorValue('cpuLoad', ctx), 50);
  assert.equal(sensorValue('gpuTemp', ctx), 70); // busiest GPU
  assert.equal(sensorValue('gpuTemp', { ...ctx, gpu: '0' }), 40);
  assert.equal(sensorValue('totalPower', ctx), 290);
  assert.equal(sensorValue('ramLoad', ctx), 25);
  assert.equal(sensorValue('trackProgress', ctx), 15);
  assert.equal(sensorValue('liquidTemp', ctx), undefined);
});
test('colour scale', () => {
  const s = [[0, '#000000ff'], [100, '#ffffffff']];
  assert.equal(scaleColor(s, 50), '#808080ff');
  assert.equal(scaleColor(s, 50, true), '#000000ff');
  assert.equal(scaleColor(s, 500), '#ffffffff');
  assert.equal(scaleColor(s, undefined), '#000000ff');
});
test('time', () => {
  assert.equal(formatDate(new Date(now), 'ddd D MMM YYYY [at] h:mm A'), 'Wed 23 Dec 2026 at 3:04 PM');
  assert.equal(formatSpan(90061000, '{d}d {h}:{m}:{s}'), '1d 01:01:01');
  assert.equal(formatSpan(NaN, '{d}'), '--');
  assert.equal(+nextOccurrence('2020-01-01T00:00', 'yearly', now), +new Date(2027, 0, 1));
  assert.equal(+nextOccurrence('2020-01-01T09:00', 'daily', now), +new Date(2026, 11, 24, 9));
  assert.equal(nextOccurrence('2020-01-01T09:00', 'weekly', now).getDay(), 3);
});
test('media links and audio detection', () => {
  assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://evil.com/youtu.be/dQw4w9WgXcQ'), undefined);
  assert.deepEqual(starters().map(needsAudio), [false, false, true]);
});
test('saved ids survive a reload, duplicates do not', () => {
  const [p] = starters();
  const again = loadState({ active: p.id, presets: [JSON.parse(JSON.stringify(p))] });
  assert.deepEqual(again.presets[0], p);
  assert.equal(again.active, p.id);
  assert.notEqual(element('text').id, element('text').id);
  assert.deepEqual([element('shape', { w: 1280 }).w, element('shape', { h: 641 }).h], [640, 640]); // never larger than the screen
  assert.equal(new Set(starters().map(q => q.id)).size, 3);
  const dup = preset({ elements: [p.elements[0], p.elements[0]] });
  assert.notEqual(dup.elements[0].id, dup.elements[1].id);
  assert.equal(loadState({ presets: [], active: 'x' }).presets.length, 3);
});

test('borders and moving gradients', () => {
  const fill = { mode: 'gradient', motion: 'flow', time: 2 };
  for (const type of Object.keys(TYPES)) for (const borderLine of ['solid', 'dashes', 'dots', 'comet']) {
    const e = element(type, { borderW: 8, borderLine, borderFill: { ...fill, motion: 'rotate' }, borderGlow: 9, breathe: 50 }), out = str(TYPES[type].render(e, ctx));
    assert.match(out, /class="border"/);
    assert.doesNotMatch(out, /NaN|undefined/);
  }
  assert.match(look(element('shape', { fill, borderW: 4, borderLine: 'comet', breathe: 50 }), ctx).fx, /animation:fill-t 2s linear infinite,lap 6s linear infinite,breath 4s ease-in-out infinite;/);
  assert.doesNotMatch(look(element('shape', { borderLine: 'comet', breathe: 50 }), ctx).fx, /animation/); // no border, nothing runs
  const old = element('shape', { strokeW: 5, stroke: '#ff0000ff' });
  assert.deepEqual([old.borderW, old.borderFill.color], [5, '#ff0000ff']);
});

test('reactions map a reading onto a range, and combine', () => {
  const rule = (prop, sensor, from, to, min = 0, max = 100) => ({ prop, sensor, from, to, min, max });
  assert.equal(reactive([rule('scale', 'cpuLoad', 1, 2)], ctx).scale, 1.5);
  assert.equal(reactive([rule('rot', 'cpuTemp', 0, 90, 80, 100)], ctx).rot, 0); // below the range
  assert.equal(reactive([rule('y', 'gpuTemp', 0, -40, 20, 60)], ctx).y, -40); // above it, and downwards
  assert.equal(reactive([rule('x', 'cpuLoad', 0, 10), rule('x', 'cpuLoad', 0, 20)], ctx).x, 15);
  assert.equal(reactive([rule('opacity', 'liquidTemp', 0, 0)], ctx).opacity, 1); // no reading, no effect
  assert.equal(reactive([rule('scale', 'cpuLoad', 1, 2, 5, 5)], ctx).scale, 1); // empty range
  assert.equal(reactive([rule('shadow', 'audioVolume', 0, 50)], ctx).shadow, 20);
});
test('effects and animations become styles', () => {
  const e = element('text', { blur: 3, hue: 40, glass: 12, loop: 'float', loopTime: 2, enter: 'zoom', shadow: 10, react: [{ prop: 'opacity', sensor: 'cpuLoad', from: 0, to: 1 }] });
  const l = look(e, ctx);
  assert.match(l.fx, /opacity:calc\(0\.5 .*filter:blur\(3px\) hue-rotate\(40deg\) drop-shadow/);
  assert.match(l.glass, /backdrop-filter:blur\(12px\)/);
  assert.match(l.loop, /loop-float 2s/);
  assert.match(l.enter, /enter-zoom 0\.8s/);
  assert.equal(look(element('text'), ctx).react, '');
  assert.equal(filters(element('text')), '');
  assert.match(l.glass, /background:#ffffff26/);
  assert.match(look(element('shape', { kind: 'ellipse', glass: 5 }), ctx).glass, /radius:50%/);
  assert.doesNotMatch(look(element('shape', { glass: 5 }), ctx).glass, /background/); // its fill is the tint
});
test('reactions are cleaned, and audio ones request audio', () => {
  const e = element('text', { react: [{ prop: 'scale', sensor: 'audioBass', min: 'x', to: Infinity }, { prop: 'evil', sensor: 'cpuLoad' }, null] });
  assert.deepEqual(e.react, [{ prop: 'scale', sensor: 'audioBass', min: 0, max: 100, from: 1, to: 1.3 }]);
  assert.equal(needsAudio(preset({ elements: [e] })), true);
});
test('imported CSS is blocked whatever the file claims, own CSS is not', () => {
  const file = { cssBlocked: false, elements: [{ type: 'text', css: 'background:url(//evil)' }] };
  assert.equal(importedPreset(file).cssBlocked, true);
  assert.equal(importedPreset({ css: '.el{}', elements: [] }).cssBlocked, true);
  assert.equal(importedPreset({ elements: [] }).cssBlocked, false);
  assert.equal(preset(importedPreset(file)).cssBlocked, true); // survives saving, reloading, duplicating
  assert.equal(preset(file).cssBlocked, false);
  const claims = importedPreset({ agent: true, agentCss: true, elements: [] });
  assert.deepEqual([claims.agent, claims.agentCss], [false, false]);
});
