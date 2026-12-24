import test from 'node:test';
import assert from 'node:assert/strict';
import { currentMedia, playerMedia } from './nowplaying.js';

const song = { title: 'Come Together', artist: 'The Beatles', album: '-', isPlaying: true, positionSec: 74, durationSec: 259, timelineVisible: true, albumArtUrl: 'http://localhost:27871/album-art' };

test('NowPlaying.WebSocket messages become media data', () => {
  assert.deepEqual(playerMedia(song, '/c'), { title: 'Come Together', artist: 'The Beatles', album: '', isPlaying: true, positionSec: 74, durationSec: 259, albumArtUrl: '/c' });
  assert.equal(playerMedia({ ...song, timelineVisible: false }, '').durationSec, 0);
});
test('gaps in the app data are filled from our own readings', () => {
  const app = (title, albumArtUrl = '') => ({ media: { title, albumArtUrl }, mediaAt: 1 }), own = { media: { title: 'A', albumArtUrl: '/own' }, mediaAt: 2 };
  assert.equal(currentMedia(own, app('')), own);
  assert.equal(currentMedia(own, {}), own);
  assert.equal(currentMedia(own, app('A', '/app')).media.albumArtUrl, '/app');
  assert.deepEqual(currentMedia(own, app('A')), { media: { title: 'A', albumArtUrl: '/own' }, mediaAt: 1 });
  assert.equal(currentMedia(own, app('B')).media.albumArtUrl, ''); // another song's cover
  assert.equal(currentMedia({}, {}).media, undefined);
});
