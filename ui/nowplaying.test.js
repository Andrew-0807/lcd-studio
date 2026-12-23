import test from 'node:test';
import assert from 'node:assert/strict';
import { playerMedia } from './nowplaying.js';

const song = { title: 'Come Together', artist: 'The Beatles', album: '-', isPlaying: true, positionSec: 74, durationSec: 259, timelineVisible: true, albumArtUrl: 'http://localhost:27871/album-art' };

test('NowPlaying.WebSocket messages become media data', () => {
  assert.deepEqual(playerMedia(song, 7), { title: 'Come Together', artist: 'The Beatles', album: '', isPlaying: true, positionSec: 74, durationSec: 259, albumArtUrl: 'http://localhost:27871/album-art?v=7' });
  assert.equal(playerMedia({ ...song, albumArtUrl: '-' }, 7).albumArtUrl, '');
  assert.equal(playerMedia({ ...song, timelineVisible: false }, 7).durationSec, 0);
});
