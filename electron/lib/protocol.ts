import { protocol } from 'electron';
import fs from 'node:fs';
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

export function handleValorProtocol(): void {
  protocol.handle('valor', async (request) => {
    try {
      const filePath = resolve(new URL(request.url));
      if (!filePath || !path.isAbsolute(filePath)) return new Response('Not found', { status: 404 });
      return await serveFile(filePath, request.headers.get('Range'));
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}
