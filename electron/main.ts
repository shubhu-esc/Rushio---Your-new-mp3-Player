import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  TrackRow,
  ImportedTrackInput,
  Preferences,
  WallpaperRow,
} from './lib/db';
import {
  initDb,
  getTracks,
  importTracks,
  removeTrack,
  updateTrackPath,
  updateTrackDuration,
  refreshAvailability,
  getWallpaper,
  setWallpaper,
  clearWallpaper,
  getPreferences,
  setPreferences,
  recordSegment,
  getListeningStats,
} from './lib/db';
import { parseAudioFile, readFilePart } from './lib/metadataParser';
import {
  registerValorProtocol,
  allowPath,
  removeAllowedPath,
  setWallpaperPath,
} from './lib/protocol';

/* ---------------------------------------------------------------- constants */

const AUDIO_EXTS = new Set([
  '.mp3',
  '.wav',
  '.ogg',
  '.oga',
  '.flac',
  '.m4a',
  '.aac',
  '.opus',
  '.weba',
  '.webm',
]);
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.ogv', '.ogg', '.mov', '.m4v']);

function getCoverCacheDir(userDataDir: string): string {
  return path.join(userDataDir, 'valor', 'cache', 'covers');
}

function getExt(filePath: string): string {
  return path.extname(filePath).toLowerCase();
}

function isAudioFile(filePath: string): boolean {
  return AUDIO_EXTS.has(getExt(filePath));
}

function detectWallpaperKind(filePath: string): 'image' | 'video' | null {
  if (IMAGE_EXTS.has(getExt(filePath))) return 'image';
  if (VIDEO_EXTS.has(getExt(filePath))) return 'video';
  return null;
}

function mimeForWallpaper(filePath: string): string {
  const ext = getExt(filePath);
  if (ext === '.jpeg') return 'image/jpeg';
  return `image/${ext.slice(1)}`;
}

/* ---------------------------------------------------------------- window */

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 700,
    title: 'Valor',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (!app.isPackaged) {
    // Development: renderer is served by the Vite dev server.
    void mainWindow.loadURL('http://localhost:5173');
    void mainWindow.webContents.openDevTools();
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  registerValorProtocol();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

/* ---------------------------------------------------------------- database */

let dbReady: Promise<void> | null = null;

app.whenReady().then(() => {
  dbReady = initDb(app.getPath('userData'));
});

async function ensureDb(): Promise<void> {
  if (!dbReady) {
    throw new Error('Valor database is not ready.');
  }
  await dbReady;
}

/* ---------------------------------------------------------------- IPC */

type ChannelHandler<Args, Result> = (args: Args) => Promise<Result>;

function handle<Args, Result>(channel: string, handler: ChannelHandler<Args, Result>): void {
  ipcMain.handle(channel, async (_event, args: Args) => handler(args));
}

interface PickAudioFilesResult { filePaths: string[] }
interface PickFolderResult { folderPath: string | null }
interface PickWallpaperResult {
  filePath: string | null;
  kind: 'image' | 'video' | null;
  fileName: string | null;
}
interface GetTracksResult { tracks: TrackRow[] }
interface ImportResult {
  imported: number;
  duplicates: number;
  nonAudio: number;
  failed: number;
  errors: string[];
}
interface ImportFilesArgs { paths: string[]; requestId: string }
interface ImportFolderArgs { folderPath: string; requestId: string }
interface RemoveTrackArgs { id: string }
interface RemoveTrackResult { removed: boolean }
interface LocateTrackArgs { id: string }
interface LocateTrackResult { filePath: string | null }
interface UpdateDurationArgs { id: string; durationSec: number }
interface UpdateDurationResult { ok: boolean }
interface GetPreferencesResult { preferences: Preferences }
interface SavePreferencesArgs { patch: Partial<Preferences> }
interface SavePreferencesResult { preferences: Preferences }
interface GetWallpaperResult { wallpaper: WallpaperRow | null }
interface SaveWallpaperArgs { filePath: string }
interface SaveWallpaperResult { ok: boolean; wallpaper: import('./lib/db').WallpaperRow | null }
interface ClearWallpaperResult { ok: boolean }
interface RecordSegmentArgs {
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  trackAlbum: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
}
interface RecordSegmentResult { ok: boolean }
interface GetListeningStatsResult { stats: import('./lib/db').ListeningStats }
interface ImportBrowserExportArgs { jsonPath: string; destinationFolder: string; requestId: string }
interface ImportBrowserExportResult {
  imported: number;
  duplicates: number;
  failed: number;
  errors: string[];
  wallpaper: boolean;
  preferences: boolean;
}

// Cancellation flags keyed by request id.
const cancelRequests = new Set<string>();

function cancelRequest(requestId: string): void {
  cancelRequests.add(requestId);
}

function isCanceled(requestId: string): boolean {
  return cancelRequests.has(requestId);
}

function clearCancel(requestId: string): void {
  cancelRequests.delete(requestId);
}

function sendProgress(channel: string, payload: unknown): void {
  if (mainWindow) {
    void mainWindow.webContents.send(channel, payload);
  }
}

async function probeWallpaperReadable(filePath: string): Promise<void> {
  await fs.promises.access(filePath, fs.constants.R_OK);
  const head = readFilePart(filePath, 0, 65536);
  if (head.length === 0) {
    throw new Error('File is empty.');
  }
}

// --- dialogs ---

handle<{}, PickAudioFilesResult>('dialog:pickAudioFiles', async () => {
  await ensureDb();
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'Import music files',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Audio files', extensions: ['mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus', 'webm'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return { filePaths: result.filePaths };
});

handle<{ accept: string }, { filePaths: string[] }>(
  'dialog:pickFile',
  async ({ accept }) => {
    await ensureDb();
    const extensions = accept
      .split(',')
      .map((s) => s.trim().replace(/^\./, '').toLowerCase())
      .filter((s) => s.length > 0);
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select file',
      properties: ['openFile'],
      filters:
        extensions.length > 0
          ? [{ name: 'Files', extensions }]
          : [{ name: 'All files', extensions: ['*'] }],
    });
    return { filePaths: result.filePaths };
  },
);

handle<{}, PickFolderResult>('dialog:pickFolder', async () => {
  await ensureDb();
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'Import music folder',
    properties: ['openDirectory'],
  });
  return { folderPath: result.filePaths[0] ?? null };
});

handle<{}, PickWallpaperResult>('dialog:pickWallpaper', async () => {
  await ensureDb();
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'Choose wallpaper',
    properties: ['openFile'],
    filters: [
      { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp'] },
      { name: 'Video', extensions: ['mp4', 'webm', 'ogv', 'ogg', 'mov', 'm4v'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  const filePath = result.filePaths[0];
  if (!filePath) return { filePath: null, kind: null, fileName: null };
  const kind = detectWallpaperKind(filePath);
  if (!kind) return { filePath: null, kind: null, fileName: null };
  return { filePath, kind, fileName: path.basename(filePath) };
});

// --- library ---

handle<{}, GetTracksResult>('library:getTracks', async () => {
  await ensureDb();
  refreshAvailability();
  const tracks = getTracks();
  for (const track of tracks) {
    if (track.isAvailable && track.filePath) {
      allowPath(track.filePath);
    }
    if (track.coverPath) {
      allowPath(track.coverPath);
    }
  }
  const wallpaper = getWallpaper();
  if (wallpaper?.filePath) {
    allowPath(wallpaper.filePath);
    setWallpaperPath(wallpaper.filePath, wallpaper.kind);
  } else {
    setWallpaperPath(null);
  }
  return { tracks };
});

async function importFileRecord(
  filePath: string,
  existingFingerprints: Set<string>,
  stats: ImportResult,
  coverCacheDir: string,
): Promise<ImportedTrackInput | null> {
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    stats.failed += 1;
    stats.errors.push(`${path.basename(filePath)} — could not be read`);
    return null;
  }
  if (!stat.isFile()) {
    stats.failed += 1;
    stats.errors.push(`${path.basename(filePath)} — not a file`);
    return null;
  }

  const fingerprint = `${path.normalize(filePath).toLowerCase()}::${stat.size}::${stat.mtimeMs}`;
  if (existingFingerprints.has(fingerprint)) {
    stats.duplicates += 1;
    return null;
  }
  existingFingerprints.add(fingerprint);

  let metadata;
  try {
    metadata = await parseAudioFile(filePath, path.basename(filePath), stat.size);
  } catch (err) {
    stats.failed += 1;
    stats.errors.push(
      `${path.basename(filePath)} — ${err instanceof Error ? err.message : 'unreadable audio file'}`,
    );
    return null;
  }

  let coverPath: string | undefined;
  let coverMimeType: string | undefined;
  if (metadata.coverBlob) {
    const mime = metadata.coverMimeType ?? 'image/jpeg';
    const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
    coverPath = path.join(coverCacheDir, `${crypto.randomUUID()}${ext}`);
    coverMimeType = mime;
    try {
      await fs.promises.mkdir(coverCacheDir, { recursive: true });
      await fs.promises.writeFile(coverPath, metadata.coverBlob);
    } catch {
      coverPath = undefined;
    }
  }

  return {
    filePath,
    fileName: path.basename(filePath),
    title: metadata.title,
    artist: metadata.artist,
    album: metadata.album,
    durationSec: metadata.durationSec,
    mimeType: metadata.mimeType,
    fileSize: stat.size,
    lastModified: stat.mtimeMs,
    coverPath,
    coverMimeType,
  };
}

handle<ImportFilesArgs, ImportResult>('library:importFiles', async ({ paths, requestId }) => {
  await ensureDb();
  clearCancel(requestId);
  const stats: ImportResult = { imported: 0, duplicates: 0, nonAudio: 0, failed: 0, errors: [] };
  const coverCacheDir = getCoverCacheDir(app.getPath('userData'));

  const existingFingerprints = new Set<string>();
  for (const track of getTracks()) {
    existingFingerprints.add(track.fingerprint);
  }

  let index = 0;
  for (const filePath of paths) {
    index += 1;
    if (isCanceled(requestId)) break;

    sendProgress('import:progress', {
      current: index,
      total: paths.length,
      fileName: path.basename(filePath),
    });

    if (!isAudioFile(filePath)) {
      stats.nonAudio += 1;
      continue;
    }

    const record = await importFileRecord(filePath, existingFingerprints, stats, coverCacheDir);
    if (!record) continue;

    try {
      const created = importTracks([record]);
      if (created.length > 0) {
        stats.imported += 1;
        allowPath(created[0].filePath);
        if (created[0].coverPath) {
          allowPath(created[0].coverPath);
        }
      }
    } catch (err) {
      stats.failed += 1;
      stats.errors.push(
        `${path.basename(filePath)} — ${err instanceof Error ? err.message : 'failed to save track'}`,
      );
    }
  }

  clearCancel(requestId);
  sendProgress('import:progress', { current: paths.length, total: paths.length, fileName: '' });
  return stats;
});

ipcMain.on('library:importCancel', (_event, requestId: string) => {
  cancelRequest(requestId);
});

handle<ImportFolderArgs, ImportResult>('library:importFolder', async ({ folderPath, requestId }) => {
  await ensureDb();
  clearCancel(requestId);
  const stats: ImportResult = { imported: 0, duplicates: 0, nonAudio: 0, failed: 0, errors: [] };

  const files: string[] = [];
  async function walkDir(dir: string): Promise<void> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walkDir(full);
      } else if (entry.isFile() && isAudioFile(full)) {
        files.push(full);
      }
    }
  }
  await walkDir(folderPath);

  const coverCacheDir = getCoverCacheDir(app.getPath('userData'));
  const existingFingerprints = new Set<string>();
  for (const track of getTracks()) {
    existingFingerprints.add(track.fingerprint);
  }

  let index = 0;
  for (const filePath of files) {
    index += 1;
    if (isCanceled(requestId)) break;

    sendProgress('import:progress', {
      current: index,
      total: files.length,
      fileName: path.basename(filePath),
    });

    const record = await importFileRecord(filePath, existingFingerprints, stats, coverCacheDir);
    if (!record) continue;

    try {
      const created = importTracks([record]);
      if (created.length > 0) {
        stats.imported += 1;
        allowPath(created[0].filePath);
        if (created[0].coverPath) {
          allowPath(created[0].coverPath);
        }
      }
    } catch (err) {
      stats.failed += 1;
      stats.errors.push(
        `${path.basename(filePath)} — ${err instanceof Error ? err.message : 'failed to save track'}`,
      );
    }
  }

  clearCancel(requestId);
  sendProgress('import:progress', { current: files.length, total: files.length, fileName: '' });
  return stats;
});

handle<RemoveTrackArgs, RemoveTrackResult>('library:removeTrack', async ({ id }) => {
  await ensureDb();
  const track = getTracks().find((t) => t.id === id);
  const removed = removeTrack(id);
  if (removed) {
    if (track?.coverPath) {
      try {
        await fs.promises.unlink(track.coverPath);
      } catch {
        // cache file may already be gone
      }
    }
    if (track?.filePath) {
      removeAllowedPath(track.filePath);
    }
  }
  return { removed };
});

handle<LocateTrackArgs, LocateTrackResult>('library:locateTrack', async ({ id }) => {
  await ensureDb();
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'Locate missing audio file',
    properties: ['openFile'],
    filters: [{ name: 'Audio files', extensions: ['mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus', 'webm'] }],
  });
  const filePath = result.filePaths[0];
  if (!filePath) return { filePath: null };
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    return { filePath: null };
  }
  const ok = updateTrackPath(id, filePath, { size: stat.size, mtime: stat.mtimeMs });
  if (ok) {
    allowPath(filePath);
    return { filePath };
  }
  return { filePath: null };
});

handle<UpdateDurationArgs, UpdateDurationResult>('library:updateDuration', async ({ id, durationSec }) => {
  await ensureDb();
  const track = getTracks().find((t) => t.id === id);
  if (!track) return { ok: false };
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(track.filePath);
  } catch {
    return { ok: false };
  }
  return { ok: updateTrackDuration(id, durationSec, stat.size, stat.mtimeMs) };
});

// --- settings ---

handle<{}, GetPreferencesResult>('settings:getPreferences', async () => {
  await ensureDb();
  return { preferences: getPreferences() };
});

handle<SavePreferencesArgs, SavePreferencesResult>('settings:savePreferences', async ({ patch }) => {
  await ensureDb();
  const preferences = setPreferences(patch);
  return { preferences };
});

// --- wallpaper ---

handle<{}, GetWallpaperResult>('wallpaper:getWallpaper', async () => {
  await ensureDb();
  const wallpaper = getWallpaper();
  if (wallpaper?.filePath) {
    allowPath(wallpaper.filePath);
    setWallpaperPath(wallpaper.filePath);
  } else {
    setWallpaperPath(null);
  }
  return { wallpaper };
});

handle<SaveWallpaperArgs, SaveWallpaperResult>('wallpaper:saveWallpaper', async ({ filePath }) => {
  await ensureDb();
  const kind = detectWallpaperKind(filePath);
  if (!kind) return { ok: false, wallpaper: null };
  try {
    await probeWallpaperReadable(filePath);
  } catch {
    return { ok: false, wallpaper: null };
  }
  const stat = await fs.promises.stat(filePath);
  setWallpaper({
    filePath,
    fileName: path.basename(filePath),
    kind,
    mimeType: kind === 'video' ? 'video/' + getExt(filePath).slice(1) : mimeForWallpaper(filePath),
    fileSize: stat.size,
    updatedAt: Date.now(),
  });
  allowPath(filePath);
  setWallpaperPath(filePath, kind);
  return { ok: true, wallpaper: getWallpaper() };
});

handle<{}, ClearWallpaperResult>('wallpaper:clearWallpaper', async () => {
  await ensureDb();
  clearWallpaper();
  setWallpaperPath(null);
  return { ok: true };
});

// --- listening ---

handle<RecordSegmentArgs, RecordSegmentResult>('listening:recordSegment', async (args) => {
  await ensureDb();
  recordSegment(args);
  return { ok: true };
});

ipcMain.on('listening:flushSegment', (_event, args: unknown) => {
  try {
    recordSegment(args as RecordSegmentArgs);
    _event.returnValue = true;
  } catch {
    _event.returnValue = false;
  }
});

handle<{}, GetListeningStatsResult>('listening:getListeningStats', async () => {
  await ensureDb();
  return { stats: getListeningStats() };
});

// --- migration (browser IndexedDB export -> desktop) ---

handle<ImportBrowserExportArgs, ImportBrowserExportResult>(
  'migration:importBrowserExport',
  async ({ jsonPath, destinationFolder, requestId }) => {
    await ensureDb();
    clearCancel(requestId);
    const result: ImportBrowserExportResult = {
      imported: 0,
      duplicates: 0,
      failed: 0,
      errors: [],
      wallpaper: false,
      preferences: false,
    };

    let raw: string;
    try {
      raw = await fs.promises.readFile(jsonPath, 'utf8');
    } catch (err) {
      result.errors.push(`Could not read export file: ${err instanceof Error ? err.message : String(err)}`);
      clearCancel(requestId);
      return result;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      result.errors.push('Export file is not valid JSON.');
      clearCancel(requestId);
      return result;
    }

    const data = parsed as {
      exportVersion?: number;
      tracks?: unknown[];
      wallpaper?: Record<string, unknown> | null;
      preferences?: Record<string, unknown> | null;
    };

    if (!Array.isArray(data.tracks)) {
      result.errors.push('Export file contains no track list.');
      clearCancel(requestId);
      return result;
    }

    await fs.promises.mkdir(destinationFolder, { recursive: true });
    const coverCacheDir = getCoverCacheDir(app.getPath('userData'));
    const existingFingerprints = new Set<string>();
    for (const track of getTracks()) {
      existingFingerprints.add(track.fingerprint);
    }

    let index = 0;
    for (const item of data.tracks) {
      index += 1;
      if (isCanceled(requestId)) break;

      sendProgress('migration:progress', {
        current: index,
        total: data.tracks.length,
        fileName: (item as Record<string, unknown> | null)?.fileName ?? 'track',
      });

      try {
        const track = item as Record<string, unknown>;
        const audioBase64 = track.audioBlob as string | undefined;
        if (typeof audioBase64 !== 'string') {
          result.failed += 1;
          result.errors.push(`${track.fileName ?? 'track'} — missing audio data`);
          continue;
        }

        let fileName = typeof track.fileName === 'string' ? track.fileName : 'audio';
        fileName = fileName.replace(/[^a-z0-9.\-_]/gi, '_') || 'audio';
        const destPath = uniqueDestination(destinationFolder, fileName);

        const audioBuffer = Buffer.from(audioBase64, 'base64');
        await fs.promises.writeFile(destPath, audioBuffer);

        let stat: fs.Stats;
        try {
          stat = await fs.promises.stat(destPath);
        } catch {
          result.failed += 1;
          result.errors.push(`${fileName} — could not verify written file`);
          continue;
        }

        const fingerprint = `${path.normalize(destPath).toLowerCase()}::${stat.size}::${stat.mtimeMs}`;
        if (existingFingerprints.has(fingerprint)) {
          result.duplicates += 1;
          try { await fs.promises.unlink(destPath); } catch { /* ignore */ }
          continue;
        }
        existingFingerprints.add(fingerprint);

        const coverBase64 = track.coverBlob as string | undefined;
        let coverPath: string | undefined;
        let coverMimeType: string | undefined;
        if (coverBase64 && typeof track.coverMimeType === 'string') {
          const ext = track.coverMimeType === 'image/png' ? '.png' : '.jpg';
          coverPath = path.join(coverCacheDir, `${crypto.randomUUID()}${ext}`);
          coverMimeType = track.coverMimeType;
          try {
            await fs.promises.mkdir(coverCacheDir, { recursive: true });
            await fs.promises.writeFile(coverPath, Buffer.from(coverBase64, 'base64'));
          } catch {
            coverPath = undefined;
          }
        }

        const created = importTracks([{
          filePath: destPath,
          fileName,
          title: typeof track.title === 'string' ? track.title : fileName,
          artist: typeof track.artist === 'string' ? track.artist : 'Unknown Artist',
          album: typeof track.album === 'string' ? track.album : 'Unknown Album',
          durationSec: typeof track.durationSec === 'number' ? track.durationSec : 0,
          mimeType: typeof track.mimeType === 'string' ? track.mimeType : 'audio/mpeg',
          fileSize: stat.size,
          lastModified: stat.mtimeMs,
          coverPath,
          coverMimeType,
        }]);

        if (created.length > 0) {
          result.imported += 1;
          allowPath(created[0].filePath);
          if (created[0].coverPath) allowPath(created[0].coverPath);
        } else {
          result.duplicates += 1;
          try { await fs.promises.unlink(destPath); } catch { /* ignore */ }
        }
      } catch (err) {
        result.failed += 1;
        result.errors.push(
          `${(item as Record<string, unknown> | null)?.fileName ?? 'track'} — ${err instanceof Error ? err.message : 'import failed'}`,
        );
      }
    }

    if (data.wallpaper) {
      const wallpaper = data.wallpaper;
      const blobBase64 = wallpaper.blob as string | undefined;
      const kind = wallpaper.kind === 'video' ? 'video' : 'image';
      const ext = kind === 'video' ? '.mp4' : '.jpg';
      const wallpaperName = (typeof wallpaper.fileName === 'string' ? wallpaper.fileName : `wallpaper${ext}`)
        .replace(/[^a-z0-9.\-_]/gi, '_') || `wallpaper${ext}`;
      const wallpaperDest = uniqueDestination(destinationFolder, wallpaperName);
      if (typeof blobBase64 === 'string') {
        try {
          await fs.promises.writeFile(wallpaperDest, Buffer.from(blobBase64, 'base64'));
          const stat = await fs.promises.stat(wallpaperDest);
          setWallpaper({
            filePath: wallpaperDest,
            fileName: path.basename(wallpaperDest),
            kind,
            mimeType: wallpaper.mimeType as string ?? (kind === 'video' ? 'video/mp4' : 'image/jpeg'),
            fileSize: stat.size,
            updatedAt: Date.now(),
          });
          allowPath(wallpaperDest);
          setWallpaperPath(wallpaperDest, kind);
          result.wallpaper = true;
        } catch (err) {
          result.errors.push(`Wallpaper — ${err instanceof Error ? err.message : 'failed'}`);
        }
      }
    }

    if (data.preferences) {
      try {
        setPreferences(data.preferences as Partial<Preferences>);
        result.preferences = true;
      } catch (err) {
        result.errors.push(`Preferences — ${err instanceof Error ? err.message : 'failed'}`);
      }
    }

    clearCancel(requestId);
    sendProgress('migration:progress', {
      current: data.tracks.length,
      total: data.tracks.length,
      fileName: '',
    });
    return result;
  }
);

function uniqueDestination(folder: string, fileName: string): string {
  const dest = path.join(folder, fileName);
  let exists = true;
  try { fs.statSync(dest); } catch { exists = false; }
  if (!exists) return dest;
  const dot = fileName.lastIndexOf('.');
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot) : '';
  let counter = 1;
  while (true) {
    const candidate = path.join(folder, `${base} (${counter})${ext}`);
    try { fs.statSync(candidate); counter += 1; continue; } catch { return candidate; }
  }
}
