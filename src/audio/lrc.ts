export interface LyricLine {
  /** Seconds from the start, or null for plain (unsynced) lyrics. */
  time: number | null;
  text: string;
}

const STAMP = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;

/** LRC ("[01:02.50]line", several stamps per line allowed, [ar:]/[offset:] tags) or plain text. */
export function parseLyrics(text: string): { lines: LyricLine[]; synced: boolean } {
  const offsetMs = Number(text.match(/^\[offset:\s*([+-]?\d+)\]/im)?.[1] ?? 0);
  const timed: LyricLine[] = [];
  const plain: LyricLine[] = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const stamps = [...raw.matchAll(STAMP)];
    const body = raw.replace(STAMP, '').trim();
    if (stamps.length) {
      for (const m of stamps) {
        const t = Number(m[1]) * 60 + Number(m[2].replace(':', '.')) - offsetMs / 1000;
        timed.push({ time: Math.max(0, t), text: body });
      }
    } else if (!/^\[[a-z]+:.*\]$/i.test(raw.trim())) {
      plain.push({ time: null, text: raw.trim() });
    }
  }
  if (timed.length) return { lines: timed.sort((a, b) => a.time! - b.time!), synced: true };
  // Collapse runs of blank lines into one stanza break and trim the ends.
  const lines = plain.filter((l, i) => l.text || (i > 0 && plain[i - 1].text));
  while (lines.length && !lines[lines.length - 1].text) lines.pop();
  return { lines, synced: false };
}

/** Index of the line being sung at `sec`, or -1 before the first one. */
export function currentLine(lines: LyricLine[], sec: number): number {
  let i = -1;
  while (i + 1 < lines.length && (lines[i + 1].time ?? Infinity) <= sec + 0.2) i++;
  return i;
}
