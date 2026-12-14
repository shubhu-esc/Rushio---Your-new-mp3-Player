// Run with: node --test src/radio/stations.test.ts  (Node strips the types)
import test from 'node:test';
import assert from 'node:assert';
import { FEATURED, toStations } from './stations.ts';

test('toStations keeps playable rows only and dedupes by name', () => {
  const rows = [
    { stationuuid: 'a', name: ' Jazz  Sakura ', url_resolved: 'http://x/stream', favicon: 'javascript:alert(1)', country: 'Japan', tags: 'jazz,japanese', hls: 0 },
    { stationuuid: 'b', name: 'jazz sakura', url_resolved: 'http://y/stream', hls: 0 },
    { stationuuid: 'c', name: 'HLS one', url_resolved: 'https://z/live.m3u8', hls: 0 },
    { stationuuid: 'd', name: 'HLS flag', url_resolved: 'https://z/live', hls: 1 },
    { stationuuid: 'e', name: 'Bad url', url_resolved: 'file:///c:/x', hls: 0 },
    { stationuuid: 'f', name: 'No meta', url: 'https://ok/stream' },
  ];
  const out = toStations(rows);
  assert.deepStrictEqual(out.map((s) => s.id), ['a', 'f']);
  assert.strictEqual(out[0].name, 'Jazz Sakura');
  assert.strictEqual(out[0].favicon, undefined);
  assert.strictEqual(out[0].subtitle, 'Japan · Jazz');
  assert.strictEqual(out[1].subtitle, 'Live radio');
  assert.deepStrictEqual(toStations({ not: 'an array' }), []);
});

test('featured stations have unique ids and web URLs', () => {
  assert.strictEqual(new Set(FEATURED.map((s) => s.id)).size, FEATURED.length);
  for (const s of FEATURED) assert.match(s.url, /^https?:\/\//);
});
