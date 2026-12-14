import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentLine, parseLyrics } from './lrc.ts';

test('LRC: tags skipped, multi-stamps, offset, sorted; current line', () => {
  const { lines, synced } = parseLyrics('[ar:Someone]\n[offset:500]\n[00:10.00][00:30.00]Chorus\n[00:20.5]Verse\n');
  assert.equal(synced, true);
  assert.deepEqual(lines.map((l) => [l.time, l.text]), [[9.5, 'Chorus'], [20, 'Verse'], [29.5, 'Chorus']]);
  assert.equal(currentLine(lines, 5), -1);
  assert.equal(currentLine(lines, 21), 1);
  assert.equal(currentLine(lines, 300), 2);
});

test('plain lyrics: blank runs collapse to one stanza break', () => {
  const { lines, synced } = parseLyrics('One\r\n\r\n\r\nTwo\n\n');
  assert.equal(synced, false);
  assert.deepEqual(lines.map((l) => l.text), ['One', '', 'Two']);
});
