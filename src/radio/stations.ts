// rushio.fm: hand-picked world stations plus live shelves from the radio-browser.info community directory.

export interface Station {
  id: string;
  name: string;
  url: string;
  favicon?: string;
  /** Short "where · what" line, e.g. "Tokyo · Jazz". */
  subtitle: string;
}

const s = (id: string, name: string, subtitle: string, url: string, favicon?: string): Station => ({ id, name, subtitle, url, favicon });

/** World-famous stations; every stream URL was checked to answer with audio (Dec 2026). */
export const FEATURED: Station[] = [
  s('shonan', 'Shonan Beach FM', 'Kanagawa, Japan · Beach jazz', 'https://shonanbeachfm.out.airtime.pro/shonanbeachfm_a'),
  s('sakura', 'Jazz Sakura', 'Japan · Japanese jazz', 'http://kathy.torontocast.com:3330/stream/1/'),
  s('fip', 'FIP', 'Paris · Eclectic', 'https://icecast.radiofrance.fr/fip-hifi.aac', 'https://www.fip.fr/dist/favicons/logo-120.png'),
  s('fipjazz', 'FIP Jazz', 'Paris · Jazz', 'https://icecast.radiofrance.fr/fipjazz-hifi.aac', 'https://www.fip.fr/dist/favicons/logo-120.png'),
  s('fipgroove', 'FIP Groove', 'Paris · Funk & soul', 'https://icecast.radiofrance.fr/fipgroove-hifi.aac', 'https://www.fip.fr/dist/favicons/logo-120.png'),
  s('jazz24', 'Jazz24', 'Seattle · Jazz', 'https://knkx-live-a.edge.audiocdn.com/6285_256k'),
  s('swissjazz', 'Radio Swiss Jazz', 'Switzerland · Jazz', 'https://stream.srg-ssr.ch/m/rsj/mp3_128'),
  s('kexp', 'KEXP 90.3', 'Seattle · Indie', 'https://kexp.streamguys1.com/kexp160.aac'),
  s('paradise', 'Radio Paradise', 'California · Eclectic', 'https://stream.radioparadise.com/aac-128', 'https://radioparadise.com/apple-touch-icon.png'),
  s('groovesalad', 'SomaFM Groove Salad', 'San Francisco · Chillout', 'https://ice4.somafm.com/groovesalad-128-mp3', 'https://somafm.com/img3/groovesalad-400.jpg'),
  s('dronezone', 'SomaFM Drone Zone', 'San Francisco · Ambient', 'https://ice5.somafm.com/dronezone-128-mp3', 'https://somafm.com/img3/dronezone-400.jpg'),
  s('kcrw', 'KCRW Eclectic 24', 'Los Angeles · Eclectic', 'https://streams.kcrw.com/e24_mp3'),
  s('nova', 'Radio Nova', 'Paris · Groove', 'https://novazz.ice.infomaniak.ch/novazz-128.mp3'),
  s('triplej', 'triple j', 'Sydney · Alternative', 'http://abc.streamguys1.com/live/triplejnsw/icecast.audio'),
  s('bbcws', 'BBC World Service', 'London · News', 'https://stream.live.vc.bbcmedia.co.uk/bbc_world_service'),
  s('capital', 'Capital FM', 'London · Pop', 'https://media-ssl.musicradio.com/CapitalMP3'),
  s('heart', 'Heart London', 'London · Hits', 'https://media-ssl.musicradio.com/HeartLondonMP3'),
  s('hot97', 'Hot 97', 'New York · Hip-hop', 'https://18313.live.streamtheworld.com/WQHTFMAAC.aac'),
  s('classicfm', 'Classic FM', 'UK · Classical', 'https://media-ssl.musicradio.com/ClassicFM'),
  s('wqxr', 'WQXR', 'New York · Classical', 'https://stream.wqxr.org/wqxr'),
  s('swissclassic', 'Radio Swiss Classic', 'Switzerland · Classical', 'https://stream.srg-ssr.ch/m/rsc_de/mp3_128'),
  s('venice', 'Venice Classic Radio', 'Venice · Classical', 'http://vcr2gra.ondastreaming.eu/stream2'),
  s('ibiza', 'Ibiza Global Radio', 'Ibiza · House', 'http://ibizaglobalradio.streaming-pro.com:8024/'),
  s('kantipur', 'Radio Kantipur 96.1', 'Kathmandu · Nepali', 'https://radio-broadcast.ekantipur.com/stream'),
];

export interface Shelf {
  id: string;
  title: string;
  query: Record<string, string>;
}

export const SHELVES: Shelf[] = [
  { id: 'jp-jazz', title: 'Japanese jazz', query: { tag: 'jazz', countrycode: 'JP' } },
  { id: 'lofi', title: 'Lo-fi & chill', query: { tag: 'lofi' } },
  { id: 'jazz', title: 'Jazz around the world', query: { tag: 'jazz' } },
  { id: 'bollywood', title: 'Bollywood & Hindi', query: { tag: 'bollywood' } },
  { id: 'nepal', title: 'From Nepal', query: { countrycode: 'NP' } },
  { id: 'kpop', title: 'K-pop', query: { tag: 'k-pop' } },
  { id: 'rock', title: 'Rock', query: { tag: 'rock' } },
  { id: 'electronic', title: 'Electronic', query: { tag: 'electronic' } },
  { id: 'classical', title: 'Classical', query: { tag: 'classical' } },
  { id: 'news', title: 'News & talk', query: { tag: 'news' } },
];

// The desktop page is file://, which may not load anything remote: there the app relays through valor://.
const inDesktop = typeof window !== 'undefined' && 'valorAPI' in window;
const MIRRORS = inDesktop
  ? ['valor://radio-api']
  : ['https://all.api.radio-browser.info', 'https://de1.api.radio-browser.info', 'https://fi1.api.radio-browser.info'];

/** Where to load a station's audio or logo from in this environment. */
export const relayUrl = (kind: 'radio' | 'radio-art', url: string) =>
  !inDesktop
    ? url
    : kind === 'radio'
      ? // A fresh address per tune-in: the media cache would otherwise resume a live stream from stale bytes.
        `valor://radio/${encodeURIComponent(url)}?tune=${Date.now()}`
      : `valor://${kind}/${encodeURIComponent(url)}`;
const isWebUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/i.test(v);

/** Directory rows → playable stations: drops HLS (the audio element can't play it), bad URLs and same-name duplicates. */
export function toStations(rows: unknown): Station[] {
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  const out: Station[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const name = typeof r?.name === 'string' ? r.name.trim().replace(/\s+/g, ' ') : '';
    const url = r?.url_resolved || r?.url;
    if (!name || !isWebUrl(url) || r.hls === 1 || /\.m3u8(\?|$)/i.test(url)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const place = typeof r.country === 'string' ? r.country : '';
    const tag = typeof r.tags === 'string' ? r.tags.split(',')[0]?.trim() ?? '' : '';
    out.push({
      id: typeof r.stationuuid === 'string' ? r.stationuuid : url,
      name,
      url,
      favicon: isWebUrl(r.favicon) ? r.favicon : undefined,
      subtitle: [place, tag && tag[0].toUpperCase() + tag.slice(1)].filter(Boolean).join(' · ') || 'Live radio',
    });
  }
  return out;
}

async function directory(params: Record<string, string>, signal?: AbortSignal): Promise<Station[]> {
  const qs = new URLSearchParams({ order: 'votes', reverse: 'true', hidebroken: 'true', limit: '40', ...params });
  let lastError: unknown;
  for (const base of MIRRORS) {
    try {
      const res = await fetch(`${base}/json/stations/search?${qs}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return toStations(await res.json()).slice(0, 24);
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
    }
  }
  throw lastError;
}

export const fetchShelf = (shelf: Shelf, signal?: AbortSignal) =>
  directory({ ...shelf.query, ...(shelf.query.tag ? { tagExact: 'true' } : {}) }, signal);

export const searchStations = (q: string, signal?: AbortSignal) => directory({ name: q }, signal);

const FAV_KEY = 'rushio:radio:favorites';

export function loadFavoriteStations(): Station[] {
  try {
    const list = JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is Station => isWebUrl(x?.url) && typeof x?.name === 'string') : [];
  } catch {
    return [];
  }
}

export function saveFavoriteStations(list: Station[]): void {
  localStorage.setItem(FAV_KEY, JSON.stringify(list));
}
