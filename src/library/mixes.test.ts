// Run with: node --test src/library/mixes.test.ts  (Node strips the types)
import test from 'node:test';
import assert from 'node:assert';
import { buildMixes } from './mixes.ts';

const DAY = 86_400_000;
const now = 100 * DAY;
const t = (id: string, o: Partial<{ fav: boolean; played: number | null; dur: number; gone: boolean }> = {}) => ({
  id,
  source: 'imported' as const,
  isAvailable: !o.gone,
  isFavorite: o.fav ?? false,
  addedAt: Number(id.slice(1)),
  lastPlayedAt: o.played ?? null,
  durationSec: o.dur ?? 240,
});

test('mixes: for-you order, fresh excludes recent plays, missing files and tiny mixes dropped', () => {
  const tracks = [t('a1', { played: now - DAY }), t('a2', { fav: true }), t('a3', { dur: 120 }), t('a4', { gone: true }), t('a5', { dur: 100 })];
  const mixes = buildMixes(tracks, (id) => (id === 'a2' ? 'hindi' : undefined), ['a3', 'zz'], now);
  const get = (id: string) => mixes.find((m) => m.id === id)?.tracks.map((x) => x.id);

  assert.deepStrictEqual(get('for-you'), ['a3', 'a2', 'a1']);
  assert.deepStrictEqual(get('fresh')?.sort(), ['a2', 'a3', 'a5']);
  assert.deepStrictEqual(get('added'), ['a5', 'a3', 'a2', 'a1']);
  assert.deepStrictEqual(get('quick')?.sort(), ['a3', 'a5']);
  assert.strictEqual(get('favorites'), undefined); // only 1 favorite
  assert.strictEqual(get('lang-hindi'), undefined);
  assert.ok(!mixes.some((m) => m.tracks.some((x) => x.id === 'a4')));
  // same day → same shuffle
  assert.deepStrictEqual(buildMixes(tracks, () => undefined, [], now).find((m) => m.id === 'shuffle')?.tracks, mixes.find((m) => m.id === 'shuffle')?.tracks);
});
