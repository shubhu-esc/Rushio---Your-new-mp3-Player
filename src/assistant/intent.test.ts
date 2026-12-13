// Run with: node --test src/assistant/intent.test.ts  (Node strips the types)
import test from 'node:test';
import assert from 'node:assert';
import { matchTracks, parseIntent } from './intent.ts';

test('commands', () => {
  assert.deepStrictEqual(parseIntent('Play hope'), { kind: 'play', query: 'hope' });
  assert.deepStrictEqual(parseIntent('play something by dai'), { kind: 'play', query: 'dai' });
  assert.deepStrictEqual(parseIntent('play'), { kind: 'resume' });
  assert.deepStrictEqual(parseIntent('skip'), { kind: 'next' });
  assert.deepStrictEqual(parseIntent('shuffle off'), { kind: 'shuffle', on: false });
  assert.deepStrictEqual(parseIntent('turn on shuffle'), { kind: 'shuffle', on: true });
  assert.deepStrictEqual(parseIntent('crossfade 6 seconds'), { kind: 'crossfade', seconds: 6 });
  assert.deepStrictEqual(parseIntent('crossfade 3'), { kind: 'crossfade', seconds: 2 });
  assert.deepStrictEqual(parseIntent('crossfade off'), { kind: 'crossfade', seconds: 0 });
  assert.deepStrictEqual(parseIntent('crossfade 60'), { kind: 'crossfade', seconds: 6 });
  assert.deepStrictEqual(parseIntent("what's playing?"), { kind: 'nowPlaying' });
  assert.deepStrictEqual(parseIntent('how many songs do I have'), { kind: 'count' });
  assert.deepStrictEqual(parseIntent('go to sleep'), { kind: 'sleep' });
  assert.deepStrictEqual(parseIntent('make me a sandwich'), { kind: 'unknown' });
  assert.deepStrictEqual(parseIntent('   '), { kind: 'unknown' });
});

test('matching prefers exact titles, then all words anywhere', () => {
  const t = [
    { title: 'Hope', artistName: 'dai', albumTitle: 'Box' },
    { title: 'Hope Again', artistName: 'Kai', albumTitle: 'X' },
    { title: 'Other', artistName: 'dai', albumTitle: 'Box' },
  ];
  assert.deepStrictEqual(matchTracks('hope', t).map((x) => x.title), ['Hope']);
  assert.deepStrictEqual(matchTracks('dai box', t).map((x) => x.title), ['Hope', 'Other']);
  assert.deepStrictEqual(matchTracks('nothing', t), []);
});
