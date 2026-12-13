/**
 * Spotify links → track lists. Spotify audio is DRM-protected and is never
 * downloaded: Valor reads the public track list (title, artists, duration)
 * from Spotify's embed page, and the audio comes from a matching YouTube
 * upload found by yt-dlp. No Spotify login or API key is used.
 */

export type SpotifyKind = 'track' | 'album' | 'playlist';

export interface SpotifyTrack {
  title: string;
  artists: string;
  durationSec: number;
  album?: string;
}

export interface SpotifyList {
  kind: SpotifyKind;
  name: string;
  tracks: SpotifyTrack[];
  /** Song count Spotify reports for a playlist (the embed lists at most 100). */
  total: number | null;
}

const ID = /^[A-Za-z0-9]{22}$/;

/** Accepts open.spotify.com links (with or without /intl-xx/) and spotify: URIs. */
export function parseSpotifyLink(input: string): { kind: SpotifyKind; id: string } | null {
  const text = input.trim();
  let parts: string[];
  const uri = text.match(/^spotify:(track|album|playlist):([A-Za-z0-9]+)$/);
  if (uri) parts = [uri[1], uri[2]];
  else {
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com') return null;
    parts = url.pathname.split('/').filter(Boolean);
    if (parts[0]?.startsWith('intl-')) parts.shift();
    if (parts[0] === 'embed') parts.shift();
  }
  const [kind, id] = parts;
  if ((kind === 'track' || kind === 'album' || kind === 'playlist') && id && ID.test(id)) return { kind, id };
  return null;
}

interface EmbedEntity {
  type?: string;
  name?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
  artists?: Array<{ name?: string }>;
  trackList?: Array<{ title?: string; subtitle?: string; duration?: number; entityType?: string }>;
}

/** Extracts the track list from an embed page (pure, for tests). */
export function parseEmbedHtml(html: string, kind: SpotifyKind): Omit<SpotifyList, 'total'> {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('Spotify returned a page Valor cannot read. The link may be private or Spotify changed its page.');
  const entity = (JSON.parse(m[1]) as { props?: { pageProps?: { state?: { data?: { entity?: EmbedEntity } } } } })
    .props?.pageProps?.state?.data?.entity;
  if (!entity) throw new Error('Spotify did not return this item. Check that it is public.');
  const name = entity.name || entity.title || 'Spotify';
  const sec = (ms?: number) => (typeof ms === 'number' && ms > 0 ? Math.round(ms / 1000) : 0);
  if (kind === 'track') {
    const artists = (entity.artists ?? []).map((a) => a.name).filter(Boolean).join(', ');
    return { kind, name, tracks: [{ title: name, artists, durationSec: sec(entity.duration) }] };
  }
  const tracks = (entity.trackList ?? [])
    .filter((t) => t.title && (t.entityType ?? 'track') === 'track')
    .map((t) => ({
      title: String(t.title),
      artists: String(t.subtitle ?? ''),
      durationSec: sec(t.duration),
      album: kind === 'album' ? name : undefined,
    }));
  return { kind, name, tracks };
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 404) throw new Error('Spotify could not find that link (it may be private or deleted).');
  if (!res.ok) throw new Error(`Spotify answered with HTTP ${res.status}.`);
  return res.text();
}

export async function fetchSpotifyList(kind: SpotifyKind, id: string): Promise<SpotifyList> {
  const list = parseEmbedHtml(await getText(`https://open.spotify.com/embed/${kind}/${id}`), kind);
  let total: number | null = null;
  if (kind === 'playlist') {
    // The embed lists at most 100 songs; the public page says how many there really are.
    const page = await getText(`https://open.spotify.com/playlist/${id}`).catch(() => '');
    const count = page.match(/<meta name="music:song_count" content="(\d+)"/);
    total = count ? Number(count[1]) : null;
  }
  return { ...list, total };
}

/** yt-dlp search term and the duration window a match must fall in. */
export function youtubeSearchFor(track: SpotifyTrack): { query: string; matchFilter: string | null } {
  const firstArtist = track.artists.split(',')[0]?.trim();
  const query = `ytsearch5:${firstArtist ? `${firstArtist} - ` : ''}${track.title} audio`;
  if (!track.durationSec) return { query, matchFilter: null };
  const slack = Math.max(20, Math.round(track.durationSec * 0.1));
  return {
    query,
    matchFilter: `duration >= ${Math.max(1, track.durationSec - slack)} & duration <= ${track.durationSec + slack}`,
  };
}

/* ------------------------------------------- full playlists via the Web API */

interface ApiTrack {
  type?: string;
  name?: string;
  duration_ms?: number;
  artists?: Array<{ name?: string }>;
  album?: { name?: string };
}
interface ApiPage {
  items?: Array<{ item?: ApiTrack | null; track?: ApiTrack | null }>;
  next?: string | null;
  total?: number;
}

/** One page of GET /playlists/{id}/items → tracks (Feb 2026 field `item`, older `track`). Skips episodes and removed songs. */
export function tracksFromApiPage(page: ApiPage): SpotifyTrack[] {
  return (page.items ?? [])
    .map((entry) => entry.item ?? entry.track)
    .filter((t): t is ApiTrack => Boolean(t?.name) && (t?.type ?? 'track') === 'track')
    .map((t) => ({
      title: String(t.name),
      artists: (t.artists ?? []).map((a) => a.name).filter(Boolean).join(', '),
      durationSec: t.duration_ms ? Math.round(t.duration_ms / 1000) : 0,
      album: t.album?.name || undefined,
    }));
}

/** Reads every song of a playlist through the signed-in account (100 per request). */
export async function fetchPlaylistViaApi(
  id: string,
  token: () => Promise<string>,
  get: <T>(url: string, accessToken: string) => Promise<T>,
): Promise<SpotifyList> {
  const meta = await get<{ name?: string }>(`https://api.spotify.com/v1/playlists/${id}`, await token());
  const tracks: SpotifyTrack[] = [];
  let total: number | null = null;
  let url: string | null = `https://api.spotify.com/v1/playlists/${id}/items?limit=100&offset=0`;
  for (let pages = 0; url && pages < 200; pages += 1) {
    const page: ApiPage = await get<ApiPage>(url, await token());
    total = page.total ?? total;
    tracks.push(...tracksFromApiPage(page));
    url = page.next ?? null;
  }
  return { kind: 'playlist', name: meta.name || 'Spotify playlist', tracks, total };
}
