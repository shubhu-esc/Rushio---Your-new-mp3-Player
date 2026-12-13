import { protocol } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { getCoverPath } from './db';

/**
 * App-controlled local asset protocol: `valor://<kind>/<target>`
 *
 * The renderer never receives direct file paths or file:// URLs. All local
 * media (audio, cover art, wallpaper) is served through this scheme. The main
 * process validates every request against an allowlist of paths it itself
 * opened via user file dialogs, so the renderer cannot enumerate or read
 * arbitrary filesystem locations.
 *
 * Supported URLs:
 *   valor://file/<encoded absolute path>   - imported audio (track source)
 *   valor://cover/<trackId>                - extracted cover-art cache file
 *   valor://wallpaper                      - current desktop wallpaper file
 */

type Kind = 'file' | 'cover' | 'wallpaper';

// Paths the main process has opened through explicit user selection.
const allowedPaths = new Set<string>();
let wallpaperPath: string | null = null;
let wallpaperKind: 'image' | 'video' | null = null;

export function setWallpaperPath(filePath: string | null, kind: 'image' | 'video' | null = null): void {
  wallpaperPath = filePath ? normalizeAllowed(filePath) : null;
  wallpaperKind = kind;
}

function normalizeAllowed(filePath: string): string {
  return path.normalize(filePath);
}

export function allowPath(filePath: string): void {
  allowedPaths.add(normalizeAllowed(filePath));
}

export function allowPaths(filePaths: string[]): void {
  for (const filePath of filePaths) {
    allowPath(filePath);
  }
}

export function removeAllowedPath(filePath: string): void {
  allowedPaths.delete(normalizeAllowed(filePath));
}

export function clearAllowedPaths(): void {
  allowedPaths.clear();
}

export function isAllowed(filePath: string): boolean {
  return allowedPaths.has(normalizeAllowed(filePath));
}

function mimeForPath(filePath: string, hint?: 'audio' | 'video' | 'image'): string {
  const ext = path.extname(filePath).toLowerCase();

  // A few extensions are shared between audio and video; the hint disambiguates.
  if (ext === '.ogg' || ext === '.oga') {
    return hint === 'video' ? 'video/ogg' : 'audio/ogg';
  }
  if (ext === '.webm') {
    return hint === 'video' ? 'video/webm' : 'audio/webm';
  }

  switch (ext) {
    case '.mp3':
      return 'audio/mpeg';
    case '.m4a':
    case '.aac':
      return 'audio/mp4';
    case '.wav':
      return 'audio/wav';
    case '.flac':
      return 'audio/flac';
    case '.opus':
      return 'audio/opus';
    case '.weba':
      return 'audio/webm';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.avif':
      return 'image/avif';
    case '.svg':
      return 'image/svg+xml';
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.ogv':
      return 'video/ogg';
    case '.mov':
      return 'video/quicktime';
    default:
      return 'application/octet-stream';
  }
}

export function registerValorProtocol(): void {
  const handler = (request: any, callback: any) => {
    try {
      const url = new URL(request.url);
      const segments = url.pathname.split('/').filter(Boolean);
      const kind = segments[0] as Kind | undefined;
      const rest = segments.slice(1);

      let filePath: string | null = null;
      let hint: 'audio' | 'video' | 'image' | undefined;

      if (kind === 'file') {
        filePath = decodeURIComponent(rest.join('/'));
        hint = 'audio';
      } else if (kind === 'cover') {
        const trackId = rest.join('/');
        filePath = getCoverPath(trackId) ?? null;
        hint = 'image';
      } else if (kind === 'wallpaper') {
        filePath = wallpaperPath;
        hint = wallpaperKind ?? undefined;
      }

      if (!filePath || !path.isAbsolute(filePath)) {
        throw new Error('unsupported valor url');
      }
      if (!isAllowed(filePath)) {
        throw new Error('path not allowed');
      }
      if (!fs.existsSync(filePath)) {
        throw new Error('file missing');
      }
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) {
        throw new Error('not a file');
      }
      callback({ path: filePath, mimeType: mimeForPath(filePath, hint) });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[valor protocol]', err);
      callback({ error: -6 }); // net::ERR_FILE_NOT_FOUND-ish
    }
  };

  protocol.registerFileProtocol('valor', handler);
}
