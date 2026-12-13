import fs from 'node:fs';
import path from 'node:path';
import { sanitizePreferences, setPreferences, setWallpaperRow } from './db';
import { IMAGE_EXTS, VIDEO_EXTS, copyIntoFolder, ext, ingestAudio, isInside, type IngestOutcome } from './media';
import type { ImportResult, MigrationResult } from './valor-api-types';

/** Copies an image/video into wallpaperDir and makes it the active wallpaper. */
export async function installWallpaper(source: string, wallpaperDir: string, displayName = path.basename(source)): Promise<void> {
  const e = ext(displayName);
  const kind = IMAGE_EXTS.includes(e) ? 'image' : VIDEO_EXTS.includes(e) ? 'video' : null;
  if (!kind) throw new Error(`.${e} is not a supported image or video format.`);
  const stat = await fs.promises.stat(source);
  if (!stat.isFile() || stat.size === 0) throw new Error('The file is empty.');
  const dest = await copyIntoFolder(source, wallpaperDir, displayName);
  setWallpaperRow({ filePath: dest, kind, mimeType: `${kind}/${e}`, fileSize: stat.size });
}

export function countOutcome(result: ImportResult, outcome: IngestOutcome): void {
  if (outcome.status === 'imported') result.imported += 1;
  else if (outcome.status === 'duplicate') result.duplicates += 1;
  else {
    result[outcome.status] += 1;
    result.errors.push(outcome.message);
  }
}

export interface ExportManifest {
  format: string;
  version: number;
  tracks: Array<Record<string, unknown>>;
  wallpaper?: { file?: unknown; fileName?: unknown } | null;
  preferences?: unknown;
}

/** Reads valor-export.json; throws if the folder is not a complete browser export. */
export async function readExportManifest(exportDir: string): Promise<ExportManifest> {
  const manifest = JSON.parse(await fs.promises.readFile(path.join(exportDir, 'valor-export.json'), 'utf8')) as ExportManifest;
  if (manifest?.format !== 'valor-browser-export' || !Array.isArray(manifest.tracks)) throw new Error('Unknown export format.');
  return manifest;
}

/**
 * Copies a browser export into the managed folders. Idempotent: tracks already
 * in the library are skipped by content hash, so an interrupted run can simply
 * be repeated. Never writes to the export folder.
 */
export async function runMigration(opts: {
  exportDir: string;
  manifest: ExportManifest;
  musicDir: string;
  wallpaperDir: string;
  coverCacheDir: string;
  isCancelled: () => boolean;
  onProgress: (current: number, total: number, fileName: string) => void;
}): Promise<MigrationResult> {
  const { exportDir, manifest } = opts;
  const result: MigrationResult = {
    imported: 0, duplicates: 0, unsupported: 0, failed: 0, cancelled: false, errors: [],
    total: manifest.tracks.length, wallpaper: false, preferences: false, complete: false,
  };
  const inExport = (rel: unknown): string | null => {
    if (typeof rel !== 'string') return null;
    const full = path.resolve(exportDir, rel);
    return isInside(exportDir, full) && full !== path.resolve(exportDir) && fs.existsSync(full) ? full : null;
  };
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 500) : undefined);
  const destDir = path.join(opts.musicDir, 'From Browser');

  for (let i = 0; i < manifest.tracks.length; i += 1) {
    if (opts.isCancelled()) {
      result.cancelled = true;
      break;
    }
    const t = manifest.tracks[i] ?? {};
    const name = text(t.fileName) || `track-${i + 1}.mp3`;
    opts.onProgress(i + 1, manifest.tracks.length, name);
    const audio = inExport(t.audioFile);
    if (!audio) {
      result.failed += 1;
      result.errors.push(`${name}: audio file missing from the export`);
      continue;
    }
    const cover = inExport(t.coverFile);
    countOutcome(result, await ingestAudio(audio, destDir, opts.coverCacheDir, {
      title: text(t.title), artist: text(t.artist), album: text(t.album),
      durationSec: typeof t.durationSec === 'number' ? t.durationSec : undefined,
      coverFile: cover ?? undefined,
      coverMimeType: text(t.coverMimeType),
      group: 'From Browser',
    }, name));
  }

  if (!result.cancelled) {
    const wp = manifest.wallpaper ? inExport(manifest.wallpaper.file) : null;
    if (wp) {
      try {
        await installWallpaper(wp, opts.wallpaperDir, text(manifest.wallpaper?.fileName) || path.basename(wp));
        result.wallpaper = true;
      } catch (err) {
        result.errors.push(`Wallpaper: ${(err as Error).message}`);
      }
    }
    if (manifest.preferences) {
      setPreferences(sanitizePreferences(manifest.preferences));
      result.preferences = true;
    }
  }
  result.complete = !result.cancelled && result.failed === 0 && result.unsupported === 0;
  return result;
}
