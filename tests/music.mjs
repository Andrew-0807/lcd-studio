// Cover colors, sound, automatic switching, ready-made presets and multi-select. Run like the other suites.
import assert from 'node:assert/strict';
import http from 'node:http';
import { B, active, click, close, drag, ev, logs, saved, shot, sleep, step, tab } from './harness.mjs';

const RED = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
const until = async (page, code, want, ms = 6000) => { let got; for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (JSON.stringify(got = await ev(page, `return ${code}`).catch(e => e.message)) === JSON.stringify(want)) return; assert.deepEqual(got, want); };
const put = (page, presets, more = {}) => ev(page, `await fetch('/api/state',{method:'PUT',body:JSON.stringify(${JSON.stringify({ gpu: 'auto', audio: 'auto', active: 'p1', from: 'test', presets, ...more })})})`);
// Stands in for the page's readings: the server on Linux has no music or sound.
const feed = (page, name, data) => ev(page, `window.__events[${JSON.stringify(name)}]?.(${JSON.stringify({ data: JSON.stringify(data) })})`);
const app = http.createServer((q, r) => { r.setHeader('content-type', 'image/png'); r.end(Buffer.from(RED, 'base64')); }); // sends no CORS permission, like a strict app
try {
  const ed = await tab(B + '/');
  await sleep(900);
  const lcd = await tab('about:blank?kraken');
  await lcd.addInitScript(`window.__events={}; const add=EventSource.prototype.addEventListener; EventSource.prototype.addEventListener=function(n,f){window.__events[n]=f;return add.call(this,n,f)}`);
  await lcd.goto(B + '/?kraken=1');
  await sleep(500);
  const rgb = more => ({ mode: 'rgb', effect: 'solid', colors: ['#0000ffff'], ...more });
  const stop = `document.querySelector('[data-id=s] stop').getAttribute('stop-color')`;
  await step('RGB takes the colors of the cover, and its own without one', async () => {
    await new Promise(r => app.listen(27871, 'localhost', r));
    await put(ed, [{ id: 'p1', elements: [{ id: 's', type: 'shape', fill: rgb({ cover: true }) }] }]);
    await until(lcd, stop, '#0000ffff');
    await feed(lcd, 'nowPlaying', { title: 'T', isPlaying: true, albumArtUrl: 'http://localhost:27871/album-art' });
    await until(lcd, stop, '#ff0000ff');
    await feed(lcd, 'nowPlaying', null);
    await until(lcd, stop, '#0000ffff');
  });
  await step('RGB gets brighter and faster with the sound', async () => {
    await put(ed, [{ id: 'p1', elements: [{ id: 's', type: 'shape', fill: rgb({ beat: 'flash' }) }, { id: 'w', type: 'shape', fill: rgb({ effect: 'wave', beat: 'speed' }) }] }]);
    await until(lcd, `typeof window.__events.audioVisualizer`, 'function');
    const hear = bass => feed(lcd, 'audioVisualizer', { bass, mid: 0, treble: 0, volume: 0, spectrum: [] });
    const move = `document.querySelector('[data-id=w] linearGradient').style.transform`;
    await hear(0); await until(lcd, stop, '#0000ff33'); const still = await ev(lcd, `return ${move}`);
    for (let i = 0; i < 5; i++) { await hear(100); await sleep(60); }
    await until(lcd, stop, '#0000ffff'); assert.notEqual(await ev(lcd, `return ${move}`), still);
  });
  await step('the chase runs along borders of every line style', async () => {
    await put(ed, [{ id: 'p1', elements: ['solid', 'dashes', 'dots', 'comet'].map((borderLine, i) => ({ id: `c${i}`, type: 'shape', kind: i % 2 ? 'ellipse' : 'rect', x: 180 + 280 * (i % 2), y: 180 + 280 * (i >> 1), w: 220, h: 220, borderW: 16, borderGlow: 20, borderLine, borderFill: { mode: 'rgb', effect: 'chase', time: 3 } })) }]);
    await sleep(500); await shot(lcd, 'chase');
    for (const i of [0, 1, 2, 3]) { const seen = new Set(); for (let n = 0; n < 3; n++) { seen.add((await lcd.locator(`[data-id=c${i}]`).screenshot()).toString('base64')); await sleep(150); } assert.ok(seen.size > 1, `line ${i}`); }
  });
  await step('rules switch the LCD, not the preset being edited', async () => {
    const face = (id, text) => ({ id, name: text, elements: [{ id: 't', type: 'text', text }] }), text = `document.querySelector('.el text')?.textContent`;
    await put(ed, [face('p1', 'Mine'), face('p2', 'Music'), face('p3', 'Hot')], { auto: [{ when: 'sensor', sensor: 'cpuTemp', at: 80, preset: 'p3' }, { when: 'music', preset: 'p2' }] });
    await until(lcd, text, 'Mine');
    await feed(lcd, 'nowPlaying', { title: 'T', isPlaying: true }); await until(lcd, text, 'Music');
    assert.equal(await ev(ed, `return document.querySelector('.clip .el text').textContent`), 'Mine');
    const heat = t => ev(lcd, `window.nzxt??={v1:{width:640,height:640,shape:'circle'}}; await new Promise(r=>setTimeout(r,1100)); clearInterval(window.__h); const go=()=>window.nzxt.v1.onMonitoringDataUpdate({cpus:[{temperature:${t}}],gpus:[],ram:{},kraken:{}}); go(); window.__h=setInterval(go,900)`);
    await heat(82); await until(lcd, text, 'Hot'); await until(ed, `document.querySelector('.showing').textContent`, 'The LCD shows “Hot” (automatic switching)');
    await heat(78); await sleep(400); await until(lcd, text, 'Hot'); // held until it is clearly cooler
    await heat(70); await until(lcd, text, 'Music');
    await feed(lcd, 'nowPlaying', { title: 'T', isPlaying: false }); await until(lcd, text, 'Mine', 9000);
  });
  await step('editor: rules, sound source, ready-made presets', async () => {
    await ed.route('**/api/audio-devices', r => r.fulfill({ json: [{ id: 'wasapi:a', name: 'Headphones', input: false }, { id: 'wasapi:b', name: 'Microphone', input: true }] }));
    await click(ed, '.left li button', 'Background'); await sleep(400);
    await click(ed, '.right button', 'Add rule'); await sleep(300); assert.equal(saved().auto.length, 3);
    assert.deepEqual(await ev(ed, `return [...document.querySelectorAll('#sound-source option')].map(o=>o.textContent)`), ['Automatic', 'Default output', 'Headphones', 'Default input', 'Microphone']);
    await ed.selectOption('#sound-source', 'wasapi:b'); await sleep(300); assert.equal(saved().audio, 'wasapi:b');
    await click(ed, '.left button', 'Ready-made presets'); await sleep(900); await shot(ed, 'gallery');
    await ed.locator('.thumbs button', { hasText: 'RGB ring' }).click(); await sleep(400); assert.equal(active(saved()).name, 'RGB ring');
    await click(ed, '.left button', 'Delete preset'); await sleep(300); assert.notEqual(active(saved()).name, 'RGB ring');
  });
  await step('several elements move, align, group, copy and delete together', async () => {
    const box = (id, x, y, w) => ({ id, type: 'shape', x, y, w, h: 60 });
    await put(ed, [{ id: 'p1', name: 'M', elements: [box('a', 150, 150, 60), box('b', 300, 260, 100), box('c', 500, 400, 80)] }]);
    await sleep(400);
    const at = id => ev(ed, `const r=document.querySelector('.clip [data-id=${id}]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]`), els = async () => { await sleep(350); return active(saved()).elements; };
    const press = async (id, key) => { if (key) await ed.keyboard.down(key); await ed.mouse.click(...await at(id)); if (key) await ed.keyboard.up(key); };
    await press('a'); await press('b', 'Shift');
    const from = await at('a'); await drag(ed, [from, [from[0] + 30, from[1] + 20], [from[0] + 53, from[1] + 31]]);
    let [a, b, c] = await els(); assert.ok(a.x > 180); assert.deepEqual([b.x - a.x, b.y - a.y, c.x], [150, 110, 500]);
    await ed.keyboard.press('Control+z'); [a, b] = await els(); assert.deepEqual([a.x, b.x], [150, 300]);
    await click(ed, '.right button', 'Left'); [a, b] = await els(); assert.equal(a.x - a.w / 2, b.x - b.w / 2); await shot(ed, 'several');
    await click(ed, '.right button', 'Group'); [a, b, c] = await els(); assert.ok(a.group && a.group === b.group && !c.group);
    await press('c'); await press('b'); await ed.keyboard.press('ArrowRight'); let now = await els(); assert.deepEqual([now[0].x, now[1].x, now[2].x], [a.x + 1, b.x + 1, 500]);
    await ed.keyboard.press('Control+d'); now = await els(); assert.equal(now.length, 5); assert.ok(now[3].group === now[4].group && now[3].group !== a.group);
    await ed.keyboard.press('Delete'); assert.equal((await els()).length, 3);
    const spot = await at('b'); await ed.mouse.dblclick(...spot); await ed.keyboard.press('ArrowRight'); now = await els(); assert.deepEqual([now[0].x, now[1].x], [a.x + 1, b.x + 2]);
    await ed.keyboard.press('Control+a'); await click(ed, '.right button', 'Across'); now = (await els()).sort((p, q) => p.x - q.x); const gap = i => now[i + 1].x - now[i + 1].w / 2 - now[i].x - now[i].w / 2; assert.ok(Math.abs(gap(0) - gap(1)) <= 1);
  });
  assert.deepEqual(logs.filter(l => /TypeError|ReferenceError/.test(l)), []);
  console.log('console errors:', [...new Set(logs)]);
} finally { await close(); app.closeAllConnections(); app.close(); }
