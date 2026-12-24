// node --test skills/lcd-face/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { check, preview, reference } from './face.mjs';

const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
test('the reference matches the app', () => assert.equal(read('references/elements.md'), reference(), 'run: node face.mjs reference > references/elements.md'));
test('the examples are valid', () => {
  for (const f of fs.readdirSync(new URL('examples/', import.meta.url))) assert.deepEqual(check(JSON.parse(read(`examples/${f}`))).errors, [], f);
  const guide = JSON.parse(/```json\n(\{\n  "name"[\s\S]*?)```/.exec(read('SKILL.md'))[1]);
  assert.deepEqual(check(guide), { errors: [], warnings: [] });
});
test('silent replacements are reported', () => {
  const bad = [
    { type: 'gauge' }, { type: 'text', colour: 1 }, { type: 'text', stroke: '#fff' }, { type: 'text', h: 9999 }, { type: 'text', weight: 700 }, { type: 'icon', icon: 'nope' },
    { type: 'text', fill: { mode: 'solid', color: 'red' } }, { type: 'text', react: [{ prop: 'size', sensor: 'cpuLoad' }] }, { type: 'text', react: [{ prop: 'scale', sensor: 'cpuLoad', to: '2' }] },
    { type: 'text', css: '@keyframes a { }' }, { type: 'text', css: 'a {' }, { type: 'image', src: 'C:\\cat.png' }, { type: 'text', id: 'my-id' }, null,
  ];
  for (const e of bad) assert.equal(check({ elements: [e] }).errors.length, 1, JSON.stringify([e, check({ elements: [e] }).errors]));
  assert.equal(check({ elements: [{ type: 'text', css: 'content: "}"; /* { */' }] }).errors.length, 0);
  assert.equal(check({}).errors.length, 1);
});
test('the preview keeps embedded media and escapes text', () => {
  const page = preview({ elements: [{ type: 'image', src: 'data:image/gif;base64,R0lGOD==' }, { type: 'text', text: '<script>', css: '</style><script>' }] });
  assert.match(page, /src="data:image\/gif;base64,R0lGOD=="/);
  assert.doesNotMatch(page, /<\/style><script/);
});
test('RGB colors are checked one by one', () => {
  const face = colors => ({ elements: [{ type: 'shape', fill: { mode: 'rgb', effect: 'breathe', colors } }] });
  assert.deepEqual(check(face(['#ff0000ff', '#0000ffff'])).errors, []);
  assert.equal(check(face(['#ff0000ff', 'blue'])).errors.length, 1);
});
