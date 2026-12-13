import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { hasContentHash, insertTrack } from './db';
import { parseAudioFile } from './metadataParser';

export const AUDIO_EXTS = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus', 'weba', 'webm'];
export const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp'];
export const VIDEO_EXTS = ['mp4', 'm4v', 'webm', 'ogv', 'mov'];

export const ext = (p: string) => path.extname(p).slice(1).toLowerCase();
export const isAudioPath = (p: string) => AUDIO_EXTS.includes(ext(p));

export function hashFile(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(filePath)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}

/** Checks the file's leading bytes match a real audio container. */
export function looksLikeAudio(head: Buffer, extension: string): boolean {
  const s = (a: number, b: number) => head.subarray(a, b).toString('latin1');
  if (s(0, 3) === 'ID3') return true; // ID3-tagged stream (MP3, sometimes AAC/FLAC)
  switch (extension) {
    case 'mp3':
      return head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
    case 'aac':
      return (head[0] === 0xff && (head[1] & 0xf6) === 0xf0) || s(4, 8) === 'ftyp';
    case 'm4a':
      return s(4, 8) === 'ftyp';
    case 'flac':
      return s(0, 4) === 'fLaC';
    case 'ogg': case 'oga': case 'opus':
      return s(0, 4) === 'OggS';
    case 'wav':
      return s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE';
    case 'webm': case 'weba':
      return head.readUInt32BE(0) === 0x1a45dfa3;
    default:
      return false;
  }
}

/** Windows-safe file or folder name. */
export function safeName(name: string): string {
  // oxlint-disable-next-line no-control-regex -- strips characters Windows forbids in names
  const cleaned = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').trim();
  return /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(cleaned) || !cleaned ? `_${cleaned}` : cleaned;
}

/** Copies src into dir without ever overwriting: "name (1).ext", "name (2).ext", ... */
export async function copyIntoFolder(src: string, dir: string, fileName: string): Promise<string> {
  await fs.promises.mkdir(dir, { recursive: true });
  const parsed = path.parse(safeName(fileName));
  for (let n = 0; n < 10000; n += 1) {
    const dest = path.join(dir, n === 0 ? parsed.base : `${parsed.name} (${n})${parsed.ext}`);
    try {
      await fs.promises.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
      return dest;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
  throw new Error('Too many files with the same name.');
}

export interface MetaOverride {
  title?: string;
  artist?: string;
  album?: string;
  durationSec?: number;
  coverFile?: string;
  coverMimeType?: string;
  /** Import source label shown in the Folders list. */
  group?: string;
}

export type IngestOutcome =
  | { status: 'imported'; id: string }
  | { status: 'duplicate' }
  | { status: 'unsupported'; message: string }
  | { status: 'failed'; message: string };

/**
 * Validates, de-duplicates (SHA-256 of the content) and copies one audio file
 * into destDir, then records it. The source file is only ever read.
 */
export async function ingestAudio(
  source: string,
  destDir: string,
  coverCacheDir: string,
  override: MetaOverride = {},
  displayName = path.basename(source),
): Promise<IngestOutcome> {
  const extension = ext(displayName);
  if (!AUDIO_EXTS.includes(extension)) {
    return { status: 'unsupported', message: `${displayName}: .${extension || '?'} is not a supported audio format` };
  }
  let stat: fs.Stats;
  let head: Buffer;
  try {
    stat = await fs.promises.stat(source);
    if (!stat.isFile() || stat.size < 16) return { status: 'failed', message: `${displayName}: file is empty or not a file` };
    const fd = await fs.promises.open(source, 'r');
    try {
      head = Buffer.alloc(16);
      await fd.read(head, 0, 16, 0);
    } finally {
      await fd.close();
    }
  } catch (err) {
    return { status: 'failed', message: `${displayName}: could not be read (${(err as Error).message})` };
  }
  if (!looksLikeAudio(head, extension)) {
    return { status: 'failed', message: `${displayName}: not a valid ${extension.toUpperCase()} file (corrupted or mislabeled)` };
  }

  let hash: string;
  try {
    hash = await hashFile(source);
  } catch (err) {
    return { status: 'failed', message: `${displayName}: could not be read (${(err as Error).message})` };
  }
  if (hasContentHash(hash)) return { status: 'duplicate' };

  let meta;
  try {
    meta = await parseAudioFile(source, displayName, stat.size);
  } catch {
    meta = null; // tags are optional; the filename fallback below still applies
  }

  let dest: string;
  try {
    dest = await copyIntoFolder(source, destDir, displayName);
  } catch (err) {
    return { status: 'failed', message: `${displayName}: could not copy into the Valor folder (${(err as Error).message})` };
  }

  let coverPath: string | null = null;
  let coverMimeType: string | null = null;
  try {
    const coverBytes = override.coverFile ? await fs.promises.readFile(override.coverFile) : meta?.coverBlob;
    const mime = override.coverFile ? override.coverMimeType ?? 'image/jpeg' : meta?.coverMimeType ?? 'image/jpeg';
    if (coverBytes && coverBytes.length > 0) {
      await fs.promises.mkdir(coverCacheDir, { recursive: true });
      coverPath = path.join(coverCacheDir, `${hash}${mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg'}`);
      await fs.promises.writeFile(coverPath, coverBytes);
      coverMimeType = mime;
    }
  } catch {
    coverPath = null; // artwork is optional; the default cover is shown instead
  }

  try {
    const id = insertTrack({
      filePath: dest,
      fileName: path.basename(dest),
      contentHash: hash,
      title: override.title || meta?.title || path.parse(displayName).name,
      artist: override.artist || meta?.artist || 'Unknown Artist',
      album: override.album || meta?.album || 'Unknown Album',
      durationSec: meta?.durationSec || override.durationSec || 0,
      mimeType: meta?.mimeType || 'audio/mpeg',
      fileSize: stat.size,
      lastModified: stat.mtimeMs,
      coverPath,
      coverMimeType,
      importGroup: override.group,
    });
    return { status: 'imported', id };
  } catch (err) {
    await fs.promises.unlink(dest).catch(() => {}); // remove only the copy we just made
    return { status: 'failed', message: `${displayName}: could not be saved to the library (${(err as Error).message})` };
  }
}

/** Recursively lists files under root (skips unreadable folders). */
export async function walk(root: string): Promise<string[]> {
  const out: string[] = [];
  const visit = async (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await visit(full);
      else if (e.isFile()) out.push(full);
    }
  };
  await visit(root);
  return out;
}

/** True when child is inside parent (or equal). Both must be absolute. */
export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
