import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface M3uEntry {
  /** As written in the file (path or URL). */
  location: string;
  /** From #EXTINF, usually "Artist - Title". */
  display?: string;
  durationSec?: number;
}

export interface M3uTrack {
  id: string;
  filePath: string;
  fileName: string;
  title: string;
  artist: string;
  durationSec: number;
}

/** Parses .m3u / .m3u8 text: plain lists and extended (#EXTM3U / #EXTINF) lists. */
export function parseM3u(text: string): M3uEntry[] {
  const entries: M3uEntry[] = [];
  let pending: { display?: string; durationSec?: number } = {};
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = /^#EXTINF:\s*(-?\d+(?:\.\d+)?)[^,]*,(.*)$/i.exec(line);
      if (m) pending = { durationSec: Number(m[1]) > 0 ? Number(m[1]) : undefined, display: m[2].trim() || undefined };
      continue;
    }
    entries.push({ location: line.replace(/^"(.*)"$/, '$1'), ...pending });
    pending = {};
  }
  return entries;
}

const norm = (p: string) => path.normalize(p).toLowerCase();
const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Local path for an entry, resolved against the playlist's folder; null for web URLs. */
function entryPath(location: string, baseDir: string): string | null {
  if (/^file:\/\//i.test(location)) {
    try {
      return fileURLToPath(location);
    } catch {
      return null;
    }
  }
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(location)) return null; // http(s) and other URLs
  return path.resolve(baseDir, location.replace(/\//g, path.sep));
}

/**
 * Resolves entries to library songs, in order: same file path, then same file name,
 * then the #EXTINF "Artist - Title" (or title alone). Unresolved entries are reported, never guessed.
 */
export function matchEntries(entries: M3uEntry[], baseDir: string, tracks: M3uTrack[]): { ids: string[]; unmatched: string[] } {
  const byPath = new Map<string, string>();
  const byName = new Map<string, string[]>();
  const byDisplay = new Map<string, string>();
  const byTitle = new Map<string, string[]>();
  for (const t of tracks) {
    byPath.set(norm(t.filePath), t.id);
    byName.set(t.fileName.toLowerCase(), [...(byName.get(t.fileName.toLowerCase()) ?? []), t.id]);
    byDisplay.set(key(`${t.artist} - ${t.title}`), t.id);
    byTitle.set(key(t.title), [...(byTitle.get(key(t.title)) ?? []), t.id]);
  }
  const ids: string[] = [];
  const unmatched: string[] = [];
  for (const e of entries) {
    const p = entryPath(e.location, baseDir);
    const titleHits = e.display ? byTitle.get(key(e.display)) : undefined;
    const nameHits = p ? byName.get(path.basename(p).toLowerCase()) : undefined;
    const id =
      (p && byPath.get(norm(p))) ||
      (nameHits?.length === 1 ? nameHits[0] : undefined) || // a file name shared by several songs is ambiguous
      (e.display && byDisplay.get(key(e.display))) ||
      (titleHits?.length === 1 ? titleHits[0] : undefined);
    if (id) ids.push(id);
    else unmatched.push(e.display ? `${e.display} (${e.location})` : e.location);
  }
  return { ids, unmatched };
}

/** Extended M3U8 (UTF-8, absolute paths, CRLF) that other Windows players open. */
export function buildM3u(name: string, tracks: M3uTrack[]): string {
  const lines = ['#EXTM3U', `#PLAYLIST:${name.replace(/[\r\n]/g, ' ')}`];
  for (const t of tracks) {
    lines.push(`#EXTINF:${Math.round(t.durationSec) || -1},${`${t.artist} - ${t.title}`.replace(/[\r\n]/g, ' ')}`);
    lines.push(t.filePath);
  }
  return `${lines.join('\r\n')}\r\n`;
}
