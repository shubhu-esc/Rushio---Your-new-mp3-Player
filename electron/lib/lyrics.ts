import fs from 'node:fs';
import path from 'node:path';
import { parseAudioFile } from './metadataParser';

export interface Lyrics {
  /** Plain text, or LRC with [mm:ss.xx] line times. */
  text: string;
  source: 'file' | 'lrc' | 'online';
}

/** Title and artist as a lyrics site knows them: no "(Official Video)", "[Lyrics]", "feat." or second artists. */
export function lyricsQuery(title: string, artist: string): { title: string; artist: string } {
  let t = title.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+(feat|ft)\.?\s.*$/i, '').trim();
  // "Artist - Song" titles from YouTube downloads.
  const dash = t.match(/^(.+?)\s+[-–]\s+(.+)$/);
  if (dash && (!artist || /unknown/i.test(artist) || dash[1].toLowerCase() === artist.toLowerCase())) t = dash[2];
  const a = (dash && (!artist || /unknown/i.test(artist)) ? dash[1] : artist).split(/\s*(?:[/,;&]|\s(?:feat|ft)\.?\s|\sx\s)\s*/i)[0].trim();
  return { title: t || title, artist: /unknown/i.test(a) ? '' : a };
}

/** Saved in the file, else a .lrc/.txt with the same name next to it. */
export async function localLyrics(filePath: string): Promise<Lyrics | null> {
  try {
    const st = await fs.promises.stat(filePath);
    const tags = await parseAudioFile(filePath, path.basename(filePath), st.size);
    if (tags.lyrics) return { text: tags.lyrics, source: 'file' };
  } catch {
    // unreadable file: try the side files
  }
  const base = filePath.replace(/\.[^.\\/]+$/, '');
  for (const ext of ['.lrc', '.txt']) {
    try {
      const text = (await fs.promises.readFile(base + ext, 'utf8')).replace(/^﻿/, '').trim();
      if (text) return { text, source: 'lrc' };
    } catch {
      // no side file
    }
  }
  return null;
}

type LrcLibHit = { syncedLyrics?: string | null; plainLyrics?: string | null; instrumental?: boolean; duration?: number };
const pick = (h: LrcLibHit | null | undefined): string | null => (h ? h.syncedLyrics?.trim() || h.plainLyrics?.trim() || null : null);

/** LRCLIB (free, no key). Null when it has nothing; throws on network errors so they are not cached as "no lyrics". */
export async function onlineLyrics(title: string, artist: string, album: string, durationSec: number): Promise<Lyrics | null> {
  const q = lyricsQuery(title, artist);
  const get = async (url: string) => {
    const res = await fetch(url, { headers: { 'User-Agent': 'Valor local music player' }, signal: AbortSignal.timeout(10000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Lyrics service answered ${res.status}`);
    return res.json() as Promise<unknown>;
  };
  if (q.artist && durationSec > 0) {
    const p = new URLSearchParams({ track_name: q.title, artist_name: q.artist, duration: String(Math.round(durationSec)) });
    if (album && !/unknown/i.test(album)) p.set('album_name', album);
    const text = pick((await get(`https://lrclib.net/api/get?${p}`)) as LrcLibHit | null);
    if (text) return { text, source: 'online' };
  }
  // Looser search; only accept a hit whose length is close, so a different song is not shown.
  const p = new URLSearchParams({ track_name: q.title });
  if (q.artist) p.set('artist_name', q.artist);
  const hits = ((await get(`https://lrclib.net/api/search?${p}`)) as LrcLibHit[] | null) ?? [];
  const hit = hits.find((h) => pick(h) && (!durationSec || !h.duration || Math.abs(h.duration - durationSec) <= 4));
  const text = pick(hit);
  return text ? { text, source: 'online' } : null;
}
