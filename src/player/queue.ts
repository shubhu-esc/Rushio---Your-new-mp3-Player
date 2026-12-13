/**
 * Pure play-queue logic (no React, no audio), so it can be tested directly.
 * `items` may contain the same track more than once; `index` points at the
 * current entry (-1 when nothing is queued).
 */

export type RepeatMode = 'off' | 'all' | 'one';

export interface QueueState {
  items: string[];
  index: number;
  /** Order before shuffle was switched on; restored when it is switched off. */
  original: string[] | null;
  shuffle: boolean;
  repeat: RepeatMode;
}

export const EMPTY_QUEUE: QueueState = { items: [], index: -1, original: null, shuffle: false, repeat: 'off' };

export const currentId = (q: QueueState): string | null => q.items[q.index] ?? null;

function shuffled<T>(list: T[], rng: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Starts a new queue from a list, playing `startId`. */
export function startQueue(q: QueueState, ids: string[], startId: string, rng = Math.random): QueueState {
  const list = ids.includes(startId) ? ids : [startId, ...ids];
  if (!q.shuffle) return { ...q, items: list, index: list.indexOf(startId), original: null };
  const rest = list.filter((_, i) => i !== list.indexOf(startId));
  return { ...q, items: [startId, ...shuffled(rest, rng)], index: 0, original: list };
}

/**
 * The entry to move to. `auto` is true when the previous track ended by itself,
 * so repeat-one replays it; pressing Next always moves on.
 */
export function step(q: QueueState, direction: 1 | -1, auto = false): QueueState | null {
  if (q.items.length === 0) return null;
  if (auto && q.repeat === 'one') return q;
  let index = q.index + direction;
  if (index >= q.items.length || index < 0) {
    if (q.repeat === 'off' && auto) return null;
    if (q.repeat === 'off' && direction === 1) return null;
    if (q.repeat === 'off') index = 0;
    else index = (index + q.items.length) % q.items.length;
  }
  return { ...q, index };
}

export function playNext(q: QueueState, id: string): QueueState {
  const items = [...q.items];
  items.splice(q.index + 1, 0, id);
  return { ...q, items, index: q.index < 0 ? 0 : q.index, original: q.original ? [...q.original, id] : null };
}

export function addToQueue(q: QueueState, id: string): QueueState {
  return { ...q, items: [...q.items, id], index: q.index < 0 ? 0 : q.index, original: q.original ? [...q.original, id] : null };
}

export function removeAt(q: QueueState, i: number): QueueState {
  if (i < 0 || i >= q.items.length) return q;
  const items = q.items.filter((_, k) => k !== i);
  let index = q.index;
  if (i < q.index) index -= 1;
  else if (i === q.index) index = Math.min(index, items.length - 1);
  return { ...q, items, index: items.length ? index : -1 };
}

export function move(q: QueueState, from: number, to: number): QueueState {
  if (from === to || from < 0 || to < 0 || from >= q.items.length || to >= q.items.length) return q;
  const items = [...q.items];
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved);
  let index = q.index;
  if (from === q.index) index = to;
  else if (from < q.index && to >= q.index) index -= 1;
  else if (from > q.index && to <= q.index) index += 1;
  return { ...q, items, index };
}

/** Keeps only the current track. */
export function clearUpcoming(q: QueueState): QueueState {
  const cur = currentId(q);
  return { ...q, items: cur ? [cur] : [], index: cur ? 0 : -1, original: null };
}

export function setShuffle(q: QueueState, on: boolean, rng = Math.random): QueueState {
  if (on === q.shuffle) return q;
  const cur = currentId(q);
  if (on) {
    const rest = q.items.filter((_, i) => i !== q.index);
    return { ...q, shuffle: true, original: q.items, items: cur ? [cur, ...shuffled(rest, rng)] : shuffled(rest, rng), index: cur ? 0 : -1 };
  }
  const items = q.original ?? q.items;
  const index = cur ? Math.max(0, items.indexOf(cur)) : -1;
  return { ...q, shuffle: false, original: null, items, index: items.length ? index : -1 };
}

export const cycleRepeat = (r: RepeatMode): RepeatMode => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off');

/** Drops ids that are no longer in the library (after a removal or on restore). */
export function prune(q: QueueState, valid: Set<string>): QueueState {
  const cur = currentId(q);
  const items = q.items.filter((id) => valid.has(id));
  let index = cur && valid.has(cur) ? q.items.slice(0, q.index + 1).filter((id) => valid.has(id)).length - 1 : -1;
  if (index < 0 && items.length) index = 0;
  return { ...q, items, index: items.length ? index : -1, original: q.original ? q.original.filter((id) => valid.has(id)) : null };
}
