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
  await step('every RGB effect moves on fills, borders, text and the background', async () => {
    const effects = ['wave', 'stripes', 'sweep', 'rotate', 'cycle', 'jump', 'breathe', 'heartbeat', 'flicker', 'still'], rgb = effect => ({ mode: 'rgb', effect, time: 1.5 });
    await put(lcd, effects.flatMap((f, i) => [box(`f${f}`, 60 + 125 * (i % 5), 90 + 125 * (i / 5 | 0), { w: 100, h: 100, fill: rgb(f) }), box(`b${f}`, 60 + 125 * (i % 5), 360 + 125 * (i / 5 | 0), { w: 100, h: 100, borderW: 10, borderFill: rgb(f) })]));
    await sleep(400);
    await shot(lcd, 'rgb');
    for (const f of effects) for (const part of 'fb') assert.equal(await moves(lcd, `[data-id=${part}${f}]`), f !== 'still', part + f);
    await put(lcd, [{ id: 'letters', type: 'text', w: 400, h: 100, fill: rgb('wave') }]); await sleep(200); assert.ok(await moves(lcd, '[data-id=letters]'));
    for (const f of effects) { await put(lcd, [], { fill: rgb(f) }); await sleep(200); assert.equal(await moves(lcd, '.bg'), f !== 'still', `background ${f}`); }
  });
  await step('liquid glass letters show, and bend, what is behind them', async () => {
    const show = (liquid, behind) => put(lcd, [box('behind', 320, 320, { w: 500, h: 200, fill: { mode: 'solid', color: behind } }), { id: 'g', type: 'text', text: 'III', w: 300, h: 160, liquid }]);
    const pixels = async () => { await sleep(250); return (await lcd.screenshot()).toString('base64'); };
    await show(false, '#ff0000ff');
    assert.equal(await ev(lcd, `return getComputedStyle(document.querySelector('[data-id=g] .lens')).display`), 'none');
    const plain = await pixels();
    await show(true, '#ff0000ff');
    assert.notEqual(await pixels(), plain);
    assert.match(await ev(lcd, `const s=getComputedStyle(document.querySelector('[data-id=g] .lens'));return s.clipPath+s.backdropFilter`), /letters-g.*lens-g.*blur/);
    // A letter's own pixels take the color behind it: average the red and blue of a small spot inside the middle I.
    const spot = async () => { await sleep(250); const png = (await lcd.screenshot({ clip: { x: 314, y: 314, width: 12, height: 12 } })).toString('base64');
      return ev(lcd, `const i=new Image();i.src='data:image/png;base64,${png}';await i.decode();const c=new OffscreenCanvas(1,1).getContext('2d');c.drawImage(i,0,0,1,1);return [...c.getImageData(0,0,1,1).data]`); };
    const [r1, , b1] = await spot(); assert.ok(r1 > b1 + 60, `red behind: ${r1} ${b1}`);
    await show(true, '#0000ffff');
    const [r2, , b2] = await spot(); assert.ok(b2 > r2 + 60, `blue behind: ${r2} ${b2}`);
  });
  await step('the editor preview cuts the glass to the letters too', async () => {
    const ed = await tab(B + '/'); await sleep(900);
    const corner = async liquid => {
      await put(ed, [{ id: 'g', type: 'text', text: 'I', w: 300, h: 160, liquid }], { fill: { mode: 'solid', color: '#804020ff' } }); await sleep(400);
      const r = await ev(ed, `const r=document.querySelector('.clip [data-id=g]').getBoundingClientRect();return [r.x,r.y,r.height]`);
      return (await ed.screenshot({ clip: { x: r[0] + 10, y: r[1] + r[2] / 2, width: 20, height: 20 } })).toString('base64');
    };
    assert.equal(await corner(true), await corner(false));
    await ed.close();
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
