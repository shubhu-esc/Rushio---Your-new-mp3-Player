/** Offline helper: turns a typed line into one player command. No network, no AI model. */
export type Intent =
  | { kind: 'play'; query: string }
  | { kind: 'pause' | 'resume' | 'next' | 'previous' | 'nowPlaying' | 'count' | 'sleep' | 'help' }
  | { kind: 'shuffle' | 'leveling'; on: boolean }
  | { kind: 'crossfade'; seconds: number }
  | { kind: 'unknown' };

const onOff = (s: string) => !/\b(off|stop|disable|no)\b/.test(s);

export function parseIntent(input: string): Intent {
  const s = input.toLowerCase().replace(/[?!.]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!s) return { kind: 'unknown' };
  if (/^(help|commands|what can you do)/.test(s)) return { kind: 'help' };
  if (/\b(sleep|night mode)\b/.test(s)) return { kind: 'sleep' };
  if (/^(next|skip)\b/.test(s)) return { kind: 'next' };
  if (/^(prev|previous|back)\b/.test(s)) return { kind: 'previous' };
  if (/^(pause|stop)\b/.test(s)) return { kind: 'pause' };
  if (/^(resume|continue|unpause)\b/.test(s) || s === 'play') return { kind: 'resume' };
  if (/\bshuffle\b/.test(s)) return { kind: 'shuffle', on: onOff(s) };
  if (/\b(level|leveling|loudness|normali[sz]e)\b/.test(s)) return { kind: 'leveling', on: onOff(s) };
  if (/\bcrossfade\b/.test(s)) {
    const n = /(\d+(?:\.\d+)?)/.exec(s);
    // Settings only offer 0, 2, 4 or 6 seconds (the main process rejects anything else).
    const want = !onOff(s) ? 0 : n ? Number(n[1]) : 4;
    return { kind: 'crossfade', seconds: [0, 2, 4, 6].reduce((best, c) => (Math.abs(c - want) < Math.abs(best - want) ? c : best)) };
  }
  if (/(what('s| is)? (playing|this song)|now playing|current song)/.test(s)) return { kind: 'nowPlaying' };
  if (/how many (songs|tracks)|song count|library size/.test(s)) return { kind: 'count' };
  const play = /^(?:play|put on|listen to)\s+(?:some(?:thing)?\s+(?:by|from)\s+|songs? (?:by|from)\s+|the song\s+)?(.+)$/.exec(s);
  if (play) return { kind: 'play', query: play[1].trim() };
  return { kind: 'unknown' };
}

/** Best tracks for a "play …" query: exact title, then title/artist/album containing every word. */
export function matchTracks<T extends { title: string; artistName: string; albumTitle: string }>(query: string, tracks: T[]): T[] {
  const q = query.toLowerCase().trim();
  const exact = tracks.filter((t) => t.title.toLowerCase() === q);
  if (exact.length) return exact;
  const words = q.split(' ').filter(Boolean);
  return tracks.filter((t) => {
    const hay = `${t.title} ${t.artistName} ${t.albumTitle}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
