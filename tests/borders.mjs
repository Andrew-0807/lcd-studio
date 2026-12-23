import assert from 'node:assert/strict';
import { B, close, ev, logs, shot, sleep, step, tab } from './harness.mjs';

const grad = (motion, time = 2) => ({ mode: 'gradient', color: '#ff2d55ff', color2: '#22d3eeff', angle: 90, motion, time });
const put = (page, elements, bg = {}) => ev(page, `await fetch('/api/state',{method:'PUT',body:JSON.stringify(${JSON.stringify({ gpu: 'auto', active: 'p1', from: 'test', presets: [{ id: 'p1', name: 'P', bg, elements }] })})})`);
// True when the pixels change on their own, not just the styles.
const moves = async (page, sel) => {
  const seen = new Set();
  for (let i = 0; i < 4; i++) { seen.add((await page.locator(sel).screenshot()).toString('base64')); await sleep(170); }
  return seen.size > 1;
};
try {
  const lcd = await tab(B + '/');
  await sleep(1200);
  await lcd.goto(B + '/?kraken=1');
  await sleep(600);
  const box = (id, x, y, more) => ({ id, type: 'shape', x, y, w: 150, h: 150, ...more });
  await step('gradients, border lines, breathing and color cycle all move', async () => {
    const els = [
      box('rotate', 200, 120, { fill: grad('rotate') }), box('flow', 370, 120, { fill: grad('flow') }), box('blend', 540, 120, { fill: grad('blend') }),
      box('edge', 110, 300, { borderW: 10, borderFill: grad('rotate') }), box('dashes', 280, 300, { borderW: 8, borderLine: 'dashes' }), box('dots', 450, 300, { kind: 'ellipse', borderW: 8, borderLine: 'dots' }),
      box('comet', 200, 480, { kind: 'triangle', borderW: 8, borderLine: 'comet', borderTime: 3, borderFill: grad('none'), borderGlow: 30 }), box('breath', 370, 480, { borderW: 8, breathe: 90, breatheTime: 2 }),
      box('cycle', 540, 480, { fill: { mode: 'solid', color: '#ff0000ff' }, loop: 'hue' }), box('still', 600, 300, { w: 60, borderW: 8, borderLine: 'dashes', borderTime: 0 }),
    ];
    await put(lcd, els);
    await sleep(600);
    await shot(lcd, 'borders');
    for (const e of els) assert.equal(await moves(lcd, `[data-id=${e.id}]`), e.id !== 'still', e.id);
  });
  await step('redrawing the element does not restart the movement', async () => {
    await put(lcd, [{ id: 'c', type: 'clock', format: 'HH:mm:ss', w: 400, fill: grad('flow', 30), borderW: 6, borderLine: 'comet', borderTime: 30 }]);
    await sleep(3300); // the clock has redrawn itself three times
    const t = Number(await ev(lcd, `return getComputedStyle(document.querySelector('[data-id=c] .fx')).getPropertyValue('--lap')`));
    assert.ok(t > 9, `lap ${t}`);
  });
  await step('the background moves too', async () => {
    for (const motion of ['rotate', 'flow', 'blend']) { await put(lcd, [], { fill: grad(motion) }); await sleep(300); assert.ok(await moves(lcd, '.bg'), motion); }
  });
  console.log('console errors:', [...new Set(logs)]);
} finally { await close(); }
