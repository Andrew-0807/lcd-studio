// The agent's loop from skills/lcd-face against the running app. LCD_BROWSER picks the browser for "look".
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadState, starters } from '../ui/elements.js';
import { B, active, click, close, ev, logs, saved, sleep, step, tab } from './harness.mjs';

const skill = fileURLToPath(new URL('../skills/lcd-face/', import.meta.url)), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-'));
const face = (...args) => new Promise(done => execFile('node', [skill + 'face.mjs', ...args], { cwd: dir }, (e, out, err) => done({ code: e?.code ?? 0, out: out + err })));
const write = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
const fontStyle = p => ev(p, `return getComputedStyle(document.querySelector('.stage .el')).fontStyle`);
try {
  await fetch(B + '/api/state', { method: 'PUT', body: JSON.stringify(loadState({ presets: starters() })) });
  const ed = await tab(B + '/');
  await sleep(1200);
  const lcd = await tab(B + '/?kraken=1');
  const text = (t, more) => ({ name: 'Agent face', elements: [{ type: 'text', id: 'a', text: t, ...more }] });
  await step('push adds the face, shows it in the editor and on the LCD', async () => {
    write('f.json', text('ONE'));
    const r = await face('push', 'f.json');
    assert.equal(r.code, 0, r.out);
    await sleep(600);
    for (const p of [ed, lcd]) assert.equal(await ev(p, `return document.querySelector('.stage .el text').textContent`), 'ONE');
    assert.equal(saved().presets.length, 4);
  });
  await step('pushing again updates it in place; invalid files are not sent', async () => {
    write('f.json', text('TWO'));
    await face('push', 'f.json');
    write('bad.json', text('BAD', { stroke: 'red' }));
    assert.equal((await face('push', 'bad.json')).code, 1);
    await sleep(500);
    assert.equal(saved().presets.length, 4);
    assert.equal(active(saved()).elements[0].text, 'TWO');
  });
  await step('CSS waits for the user, then later pushes keep it', async () => {
    write('f.json', text('CSS', { css: 'font-style: italic' }));
    assert.match((await face('push', 'f.json')).out, /CSS is off/);
    await sleep(500);
    assert.equal(await fontStyle(lcd), 'normal');
    await click(ed, '.notice button', 'Allow this CSS');
    await sleep(600);
    assert.equal(await fontStyle(lcd), 'italic');
    write('f.json', text('CSS', { css: 'font-style: oblique' }));
    assert.doesNotMatch((await face('push', 'f.json')).out, /CSS is off/);
    await sleep(500);
    assert.match(await fontStyle(lcd), /oblique/);
  });
  await step('watch hot reloads the CSS file, survives broken saves, keeps animations running', async () => {
    const css = value => fs.writeFileSync(path.join(dir, 'f.css'), value);
    const color = () => ev(lcd, `return getComputedStyle(document.querySelector('.stage .el')).color`);
    write('f.lcd.json', text('HOT', { loop: 'spin', loopTime: 60 }));
    css('.el { color: rgb(1, 2, 3); }');
    const w = spawn('node', [skill + 'face.mjs', 'watch', 'f.lcd.json'], { cwd: dir, stdio: 'ignore' });
    try {
      await sleep(1200);
      assert.equal(await color(), 'rgb(1, 2, 3)');
      const spin = () => ev(lcd, `return document.getAnimations().find(a => a.animationName === 'loop-spin').currentTime`), t = await spin();
      css('.el { color: rgb(4, 5');
      css('.el { color: rgb(4, 5, 6); }');
      const from = Date.now();
      while (await color() !== 'rgb(4, 5, 6)' && Date.now() - from < 3000) await sleep(20);
      assert.equal(await color(), 'rgb(4, 5, 6)');
      console.log('      reloaded after', Date.now() - from, 'ms');
      css('.el { color: red; } }');
      await sleep(600);
      assert.equal(await color(), 'rgb(4, 5, 6)');
      assert.ok(await spin() > t + 500, 'the animation restarted');
    } finally { w.kill(); }
  });
  await step('faces the user made are copied, never replaced', async () => {
    assert.match((await face('pull')).out, /Dual temps\n[\s\S]*\* Agent face \(made by an agent\)/);
    await face('pull', 'Dual temps', 'dual.json');
    const before = JSON.stringify(saved().presets[0]);
    assert.equal((await face('push', 'dual.json')).code, 0);
    write('steal.json', { ...text('X'), id: saved().presets[0].id });
    assert.match((await face('push', 'steal.json')).out, /belongs to a face the user made/);
    await sleep(500);
    assert.equal(JSON.stringify(saved().presets[0]), before);
    assert.equal(active(saved()).name, 'Dual temps (agent)');
  });
  await step('embedded media is uploaded; look live writes a picture', async () => {
    write('m.json', { name: 'Media', elements: [{ type: 'image', w: 640, h: 640, src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' }] });
    assert.equal((await face('push', 'm.json')).code, 0);
    assert.match(active(saved()).elements[0].src, /^\/media\//);
    const r = await face('push', skill + 'examples/reactor.lcd.json');
    assert.equal(r.code, 0, r.out);
    const shot = await face('look', 'live', 'live.png', '0.5,3');
    assert.equal(shot.code, 0, shot.out);
    for (const f of ['live-0.5s.png', 'live-3s.png']) assert.ok(fs.statSync(path.join(dir, f)).size > 5000);
    if (process.env.SHOTS) fs.copyFileSync(path.join(dir, 'live-3s.png'), path.join(process.env.SHOTS, 'live.png'));
  });
  await step('a duplicate in the editor belongs to the user', async () => {
    await click(ed, '.left button', 'Duplicate preset');
    await sleep(500);
    assert.deepEqual([active(saved()).agent, active(saved()).cssBlocked], [false, true]);
  });
  console.log('page errors:', logs);
} finally {
  await close();
  fs.rmSync(dir, { recursive: true, force: true });
}
