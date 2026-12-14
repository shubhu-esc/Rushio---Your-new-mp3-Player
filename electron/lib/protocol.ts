import { net, protocol, session } from 'electron';
import dns from 'node:dns';
import fs from 'node:fs';
import { BlockList } from 'node:net';
import path from 'node:path';
import { Readable } from 'node:stream';
import { getAlbumArtPath, getTrackPaths, getWallpaperRow } from './db';

/**
 * App-controlled local media protocol. The renderer never sees file:// URLs and
 * can never name a path: every URL is an ID that the main process resolves
 * through the database.
 *
 *   valor://media/<trackId>   audio file of a library track (supports Range)
 *   valor://cover/<trackId>   cached cover art of a track
 *   valor://wallpaper/<ver>   the active wallpaper (supports Range for video)
 *   valor://album-art/<key>   a user-chosen album artwork override
 *   valor://radio/<url>       a live internet radio stream, relayed (file:// pages may not load anything remote)
 *   valor://radio-art/<url>   a station logo (images only)
 *   valor://radio-api/json/stations/search?...  the radio-browser.info directory (fixed hosts)
 */

const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav',
  '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg',
  '.weba': 'audio/webm',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.avif': 'image/avif', '.bmp': 'image/bmp',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ogv': 'video/ogg', '.mov': 'video/quicktime',
};

export function registerValorScheme(): void {
  protocol.registerSchemesAsPrivileged([
    // corsEnabled + Access-Control-Allow-Origin let Web Audio (the equalizer) process valor:// media.
    { scheme: 'valor', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
  ]);
}

function resolve(url: URL): string | null {
  const id = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (url.hostname === 'media') return getTrackPaths(id)?.filePath ?? null;
  if (url.hostname === 'cover') return getTrackPaths(id)?.coverPath ?? null;
  if (url.hostname === 'wallpaper') return getWallpaperRow()?.filePath ?? null;
  if (url.hostname === 'album-art') return getAlbumArtPath(id);
  return null;
}

async function serveFile(filePath: string, rangeHeader: string | null): Promise<Response> {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) return new Response('Not found', { status: 404 });
  const type = MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
  const size = stat.size;
  const match = rangeHeader ? /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim()) : null;
  if (match && size > 0) {
    let start = match[1] ? Number(match[1]) : NaN;
    let end = match[2] ? Number(match[2]) : size - 1;
    if (Number.isNaN(start)) {
      start = Math.max(0, size - end); // suffix range: last N bytes
      end = size - 1;
    }
    end = Math.min(end, size - 1);
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    const body = Readable.toWeb(fs.createReadStream(filePath, { start, end })) as ReadableStream;
    return new Response(body, {
      status: 206,
      headers: {
        'Content-Type': type,
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }
  const body = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream;
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' },
  });
}

const PRIVATE_HOST = /^(localhost|.*\.local|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|0\.0\.0\.0|\[.*\])$/i;

/** Only public http(s) hosts: the relay must not become a way to probe the local network. */
export function isRelayableStreamUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (u.protocol === 'http:' || u.protocol === 'https:') && !PRIVATE_HOST.test(u.hostname);
  } catch {
    return false;
  }
}

const PRIVATE_NETS = new BlockList();
for (const [net4, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]] as const) {
  PRIVATE_NETS.addSubnet(net4, bits, 'ipv4');
}
// IPv4-mapped IPv6 (::ffff:a.b.c.d) is checked against the IPv4 rules by BlockList itself.
for (const [net6, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) {
  PRIVATE_NETS.addSubnet(net6, bits, 'ipv6');
}

/** True when every address the host resolves to is public. */
export async function resolvesPublic(hostname: string): Promise<boolean> {
  const addrs = await dns.promises.lookup(hostname.replace(/^\[|\]$/g, ''), { all: true }).catch(() => []);
  return addrs.length > 0 && addrs.every((a) => !PRIVATE_NETS.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'));
}

/**
 * Station URLs come from a public, user-edited directory. Every request the main process makes through
 * Electron's network stack (each redirect hop included) must reach a public address, or it is cancelled.
 * shortcut: Chromium resolves the name again after this check (DNS rebinding); a pinned-IP fetch would close that.
 */
function blockPrivateRelayTargets(): void {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    if (details.webContentsId !== undefined) return callback({}); // the page's own requests (dev server); CSP covers those
    void resolvesPublic(new URL(details.url).hostname).then((ok) => callback({ cancel: !ok }));
  });
}

/** Audio only: the relay must not let the page read arbitrary cross-origin pages. */
export const isAudioContentType = (type: string | null) =>
  /^(audio\/|application\/(ogg|octet-stream)|video\/mp2t)/i.test((type ?? '').trim());

const isImageContentType = (type: string | null) => /^image\//i.test((type ?? '').trim());
const RADIO_DIRECTORY = ['https://all.api.radio-browser.info', 'https://de1.api.radio-browser.info', 'https://fi1.api.radio-browser.info'];

async function relayDirectory(url: URL): Promise<Response> {
  if (url.pathname !== '/json/stations/search') return new Response('Not found', { status: 404 });
  for (const base of RADIO_DIRECTORY) {
    try {
      const res = await net.fetch(`${base}${url.pathname}${url.search}`);
      if (res.ok && /json/i.test(res.headers.get('content-type') ?? '')) {
        return new Response(await res.text(), { status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
      }
    } catch {
      // try the next mirror
    }
  }
  return new Response('Directory unavailable', { status: 502 });
}

// Live streams being relayed, by station URL. Only one station may stream at a time.
const liveStreams = new Map<AbortController, string>();

async function relayRadio(target: string, allowType: (type: string | null) => boolean, exclusive = false): Promise<Response> {
  if (!isRelayableStreamUrl(target)) return new Response('Not found', { status: 404 });
  const upstream = new AbortController();
  if (exclusive) {
    // A new station cuts off every other one, so a player left behind can never keep playing.
    for (const [ctrl, url] of liveStreams) if (url !== target) ctrl.abort();
    liveStreams.set(upstream, target);
    upstream.signal.addEventListener('abort', () => liveStreams.delete(upstream));
  }
  const res = await net.fetch(target, { signal: upstream.signal, headers: { 'Icy-MetaData': '0' } });
  const type = res.headers.get('content-type');
  if (!res.ok || !res.body || !allowType(type)) {
    upstream.abort();
    return new Response('Unsupported content', { status: 502 });
  }
  const reader = res.body.getReader();
  // Aborting the request alone does not stop a body that is already streaming: cancel the reader too.
  upstream.signal.addEventListener('abort', () => void reader.cancel().catch(() => {}));
  // A live stream never ends: when the player lets go, stop downloading too.
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          liveStreams.delete(upstream);
          if (upstream.signal.aborted) controller.error(new Error('Station switched'));
          else controller.close();
        }
        else controller.enqueue(value);
      } catch (err) {
        controller.error(err);
      }
    },
    cancel() {
      upstream.abort();
    },
  });
  // A live stream cannot resume at a byte offset: say so, or the player splices old and new audio.
  return new Response(body, { status: 200, headers: { 'Content-Type': type!, 'Cache-Control': 'no-store', 'Accept-Ranges': 'none' } });
}

export function handleValorProtocol(): void {
  blockPrivateRelayTargets();
  protocol.handle('valor', async (request) => {
    try {
      const url = new URL(request.url);
      const target = () => decodeURIComponent(url.pathname.replace(/^\//, ''));
      if (url.hostname === 'radio') return await relayRadio(target(), isAudioContentType, true);
      if (url.hostname === 'radio-art') return await relayRadio(target(), isImageContentType);
      if (url.hostname === 'radio-api') return await relayDirectory(url);
      const filePath = resolve(url);
      if (!filePath || !path.isAbsolute(filePath)) return new Response('Not found', { status: 404 });
      return await serveFile(filePath, request.headers.get('Range'));
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}
