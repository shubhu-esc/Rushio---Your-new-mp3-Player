// Run with: node --test src/player/queue.test.ts  (Node strips the types)
import test from 'node:test';
import assert from 'node:assert';
import * as Q from './queue.ts';

const base = (over: Partial<Q.QueueState> = {}): Q.QueueState => ({ ...Q.EMPTY_QUEUE, ...over });
const fixed = () => 0.5;

test('start, next, previous, end of queue', () => {
  let q = Q.startQueue(base(), ['a', 'b', 'c'], 'b');
  assert.strictEqual(Q.currentId(q), 'b');
  q = Q.step(q, 1)!;
  assert.strictEqual(Q.currentId(q), 'c');
  assert.strictEqual(Q.step(q, 1, true), null, 'stops at the end with repeat off');
  assert.strictEqual(Q.currentId(Q.step(q, -1)!), 'b');
});

test('repeat all wraps, repeat one replays only on auto-advance', () => {
  const q = Q.startQueue(base({ repeat: 'all' }), ['a', 'b'], 'b');
  assert.strictEqual(Q.currentId(Q.step(q, 1, true)!), 'a');
  const one = { ...q, repeat: 'one' as const };
  assert.strictEqual(Q.currentId(Q.step(one, 1, true)!), 'b');
  assert.strictEqual(Q.currentId(Q.step(one, 1)!), 'a');
  assert.strictEqual(Q.cycleRepeat('off'), 'all');
  assert.strictEqual(Q.cycleRepeat('one'), 'off');
});

test('play next, add to queue, remove, move keep the current track', () => {
  let q = Q.startQueue(base(), ['a', 'b', 'c'], 'a');
  q = Q.playNext(q, 'x');
  q = Q.addToQueue(q, 'y');
  assert.deepStrictEqual(q.items, ['a', 'x', 'b', 'c', 'y']);
  q = Q.move(q, 4, 0);
  assert.deepStrictEqual(q.items, ['y', 'a', 'x', 'b', 'c']);
  assert.strictEqual(Q.currentId(q), 'a');
  q = Q.removeAt(q, 0);
  assert.strictEqual(Q.currentId(q), 'a');
  q = Q.clearUpcoming(q);
  assert.deepStrictEqual([q.items, q.index], [['a'], 0]);
  assert.deepStrictEqual(Q.addToQueue(base(), 'z'), { ...base(), items: ['z'], index: 0 });
});

test('shuffle keeps current first and restores order when turned off', () => {
  let q = Q.startQueue(base(), ['a', 'b', 'c', 'd'], 'c');
  q = Q.setShuffle(q, true, fixed);
  assert.strictEqual(Q.currentId(q), 'c');
  assert.strictEqual(q.index, 0);
  assert.deepStrictEqual([...q.items].sort(), ['a', 'b', 'c', 'd']);
  q = Q.setShuffle(q, false);
  assert.deepStrictEqual(q.items, ['a', 'b', 'c', 'd']);
  assert.strictEqual(Q.currentId(q), 'c');
});

test('prune removes deleted tracks', () => {
  const q = Q.prune(Q.startQueue(base(), ['a', 'b', 'c'], 'c'), new Set(['b', 'c']));
  assert.deepStrictEqual([q.items, Q.currentId(q)], [['b', 'c'], 'c']);
  const gone = Q.prune(Q.startQueue(base(), ['a', 'b'], 'a'), new Set(['b']));
  assert.strictEqual(Q.currentId(gone), 'b');
});
