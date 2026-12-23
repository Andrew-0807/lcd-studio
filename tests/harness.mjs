// Drives a running lcd-studio-server in headless Chromium, the engine CAM and WebView2 use.
// The suites overwrite the saved presets: run the server with a throwaway HOME (APPDATA on Windows).
// STATE=<path to its state.json> node tests/editor.mjs   (then tests/effects.mjs, one at a time)
import fs from 'node:fs';
import { chromium } from 'playwright-core';

export const B = 'http://127.0.0.1:27880', logs = [];
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch(), context = await browser.newContext();
export const close = () => browser.close();
export async function tab(url) {
  const p = await context.newPage();
  p.on('console', m => m.type() === 'error' && logs.push(m.text()));
  p.on('pageerror', e => logs.push(String(e)));
  await p.setViewportSize(url.includes('kraken') ? { width: 640, height: 640 } : { width: 1440, height: 900 });
  await p.goto(url);
  return p;
}
export async function ev(page, code) {
  const r = await page.evaluate(`(async()=>JSON.stringify(await(async()=>{${code}})()))()`);
  return r === undefined ? undefined : JSON.parse(r);
}
export const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
export async function drag(page, points) {
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 4 });
  await page.mouse.up();
}
export const saved = () => JSON.parse(fs.readFileSync(process.env.STATE));
export const active = s => s.presets.find(p => p.id === s.active);
export const click = (page, selector, text) => ev(page, `const b=[...document.querySelectorAll(${JSON.stringify(selector)})].find(b=>b.textContent.trim()===${JSON.stringify(text)}||b.title===${JSON.stringify(text)}); if(!b) throw new Error('no button ${text}'); b.click()`);
export async function step(name, run) {
  try { await run(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', e.message); process.exitCode = 1; }
}
