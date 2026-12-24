// Plays the part of the NowPlaying.WebSocket app on its port, 27871. Run like the other suites.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { B, close, ev, logs, sleep, step, tab } from './harness.mjs';

const sockets = new Set(), covers = [];
let coverReady = true;
const app = http.createServer((req, res) => {
  covers.push(req.url);
  if (!coverReady) return res.writeHead(404).end();
  res.setHeader('content-type', 'image/gif');
  res.end(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
});
app.on('upgrade', (req, s) => {
  const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sockets.add(s);
  s.on('error', () => {}).on('close', () => sockets.delete(s));
});
const send = m => {
  const body = Buffer.from(JSON.stringify(m)), head = Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
  const frame = body.length < 126 ? Buffer.concat([Buffer.from([0x81, body.length]), body]) : Buffer.concat([head, body]);
  for (const s of sockets) s.write(frame);
};
const song = title => send({ type: 'nowPlaying', title, artist: 'Someone', album: '-', isPlaying: true, positionSec: 50, durationSec: 100, timelineVisible: true, albumArtUrl: 'http://localhost:27871/album-art' });
const audio = v => send({ type: 'audioVisualizer', volume: v, bass: v, mid: v, treble: v, spectrum: Array(16).fill(v) });
const until = async (page, code, want, ms = 8000) => {
  let got;
  for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if ((got = await ev(page, `return ${code}`).catch(e => e.message)) === want) return;
  assert.equal(got, want);
};
const title = `document.querySelector('[data-id=t] text').textContent`, bar = `document.querySelector('[data-id=v] rect').getAttribute('height')`;
const cover = `document.querySelector('[data-id=c] img')`;

try {
  const pages = [await tab(B + '/')];
  await sleep(1200);
  pages.push(await tab(B + '/?kraken=1'));
  const elements = [{ id: 't', type: 'track', scroll: false }, { id: 'c', type: 'cover' }, { id: 'v', type: 'visBars', h: 100 }];
  await ev(pages[0], `await fetch('/api/state',{method:'PUT',body:JSON.stringify(${JSON.stringify({ gpu: 'auto', active: 'p1', from: 'test', presets: [{ id: 'p1', name: 'P', elements }] })})})`);
  const each = async run => { for (const p of pages) { await p.bringToFront(); await run(p); } };
  await step('without the app: placeholders', () => each(p => until(p, title, '--')));
  await step('the app starts later: song, cover and bars show up', async () => {
    await new Promise(r => app.listen(27871, 'localhost', r));
    for (let i = 0; sockets.size < 2 && i < 100; i++) await sleep(100);
    assert.equal(sockets.size, 2);
    song('First');
    await each(async p => { await until(p, title, 'First'); await until(p, `${cover}.naturalWidth`, 1); });
    await each(async p => { audio(50); await until(p, bar, '50', 2500); });
  });
  await step('a cover that arrives late is loaded again, then left alone', async () => {
    await sleep(2500);
    const seen = covers.length;
    song('First');
    await sleep(2500);
    assert.equal(covers.length, seen);
    song('Second');
    await sleep(2500);
    assert.ok(new Set(covers.slice(seen)).size >= 2);
    coverReady = false;
    song('Third');
    await each(p => until(p, `!!document.querySelector('[data-id=c] .no-art')`, true)); // no broken image
    await sleep(2500);
    coverReady = true;
    await each(p => until(p, `${cover}.naturalWidth`, 1));
  });
  await step('the editor says where the song comes from', async () => {
    await pages[0].bringToFront();
    await ev(pages[0], `[...document.querySelectorAll('.left li button')].find(b => b.textContent === 'Cover art').click()`);
    await until(pages[0], `document.querySelector('#song-source').textContent`, 'Connected to NowPlaying.WebSocket. “Third” by Someone');
  });
  await step('silence from the app drops the bars; closing it clears the song', async () => {
    await each(p => until(p, bar, '2'));
    for (const s of sockets) s.destroy();
    app.close();
    await each(p => until(p, title, '--'));
  });
  console.log('console errors:', [...new Set(logs)]);
} finally { await close(); app.close(); }
