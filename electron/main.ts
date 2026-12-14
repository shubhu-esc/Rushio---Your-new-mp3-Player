import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, safeStorage, screen, session, shell, Tray, type IpcMainInvokeEvent, type IpcMainEvent } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  getImportedText, getTrackEdits, restoreTrack, sanitizeEdits, saveTrackEdits, snapshotTrack, type TrackSnapshot,
  albumExists, backfillImportGroups, clearAlbumArt, deleteSetting, INDIVIDUAL_GROUP, getAlbumArtFile, hasTitleArtist, createPlaylist, deletePlaylist, flushDb, getPlayerState, getPlaylists,
  renamePlaylist, sanitizePlayerState, setAlbumArt, setFavorite, setPlayerState, setPlaylistTracks,
  clearWallpaperRow, deleteTrack, getDbPath, getListeningStats, getPreferences, getSetting,
  getTrackPaths, getTracks, getWallpaperRow, initDb, recordSegment, replaceTrackFile,
  sanitizePreferences, setPreferences, setSetting, updateTrackDuration,
} from './lib/db';
import {
  AUDIO_EXTS, IMAGE_EXTS, VIDEO_EXTS, copyIntoFolder, ext, hashFile, ingestAudio, isInside,
  looksLikeAudio, safeName, walk,
} from './lib/media';
import { countOutcome, installWallpaper, readExportManifest, runMigration, type ExportManifest } from './lib/migration';
import { parseAudioFile } from './lib/metadataParser';
import { handleValorProtocol, registerValorScheme } from './lib/protocol';
import { MIN_H, MIN_W, placeWindow } from './lib/windowPlacement';
import { readAudioInfo } from './lib/audioInfo';
import { localLyrics, onlineLyrics, type Lyrics } from './lib/lyrics';
import { buildM3u, matchEntries, parseM3u } from './lib/m3u';
import { canonicalYouTubePlaylistUrl, canonicalYouTubeUrl, downloadAudio, findTool, INSTALL_HINT, isMixUrl, listYouTubePlaylist, MIX_LIMIT } from './lib/youtube';
import { fetchPlaylistViaApi, fetchSpotifyList, parseSpotifyLink, youtubeSearchFor, type SpotifyList } from './lib/spotify';
import { apiGet, authorizeUrl, exchangeCode, isClientId, pkcePair, REDIRECT_PORT, REDIRECT_URI, refreshTokens, SpotifyApiError, waitForCallback, type Tokens } from './lib/spotifyAuth';
import type { AppInfo, ImportResult, ListeningSegment, WallpaperInfo } from './lib/valor-api-types';

/* ------------------------------------------------------------ locations */

app.setName('Valor');
// Stable, writable per-user location, independent of where the portable .exe lives
// or where it is extracted to: %APPDATA%\Valor. VALOR_USER_DATA overrides it (testing only).
app.setPath('userData', process.env.VALOR_USER_DATA || path.join(app.getPath('appData'), 'Valor'));
const dataDir = path.join(app.getPath('userData'), 'data'); // valor.db
const coverCacheDir = path.join(dataDir, 'covers'); // regenerable artwork cache
const defaultLibraryFolder = () => path.join(app.getPath('music'), 'Valor');
const libraryFolder = () => getSetting('libraryFolder') ?? defaultLibraryFolder();
const musicDir = () => path.join(libraryFolder(), 'Music');
const wallpaperDir = () => path.join(libraryFolder(), 'Wallpapers');

const DEV_URL = process.env.VALOR_DEV_URL;
const INDEX_HTML = path.join(__dirname, '..', '..', 'dist', 'index.html');

/* --------------------------------------------------------------- window */

let mainWindow: BrowserWindow | null = null;

if (!app.requestSingleInstanceLock()) {
  // A second copy would write the same database file; focus the first instead.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) showWindow();
  });
}

registerValorScheme();


function savedWindowState(): { x?: number; y?: number; width?: number; height?: number; maximized?: boolean } | null {
  try {
    const v = JSON.parse(getSetting('windowState') ?? 'null') as Record<string, unknown> | null;
    if (!v || typeof v !== 'object') return null;
    const n = (k: string) => (typeof v[k] === 'number' && Number.isFinite(v[k]) ? (v[k] as number) : undefined);
    return { x: n('x'), y: n('y'), width: n('width'), height: n('height'), maximized: v.maximized === true };
  } catch {
    return null;
  }
}

function saveWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized()) return;
  setSetting('windowState', JSON.stringify({ ...mainWindow.getNormalBounds(), maximized: mainWindow.isMaximized() }));
}

/* ---------------------------------------------------- optional tray */

let tray: Tray | null = null;
const closeToTray = () => getSetting('closeToTray') === '1';

/** 32x32 red-vinyl tray icon drawn in code (BGRA), so no image file is needed. */
function trayImage(): Electron.NativeImage {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x - 15.5, y - 15.5);
      const i = (y * size + x) * 4;
      const [b, g, r, a] = d > 15 ? [0, 0, 0, 0] : d < 3 ? [20, 18, 18, 255] : d < 7 ? [236, 238, 240, 255] : [72, 78, 232, 255];
      buf[i] = b; buf[i + 1] = g; buf[i + 2] = r; buf[i + 3] = a;
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function showWindow(): void {
  if (!mainWindow) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function updateTray(): void {
  if (closeToTray() && !tray) {
    tray = new Tray(trayImage());
    tray.setToolTip('Valor');
    const send = (action: string) => mainWindow?.webContents.send('valor:tray', action);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Show Valor', click: showWindow },
      { type: 'separator' },
      { label: 'Play / Pause', click: () => send('playPause') },
      { label: 'Next track', click: () => send('next') },
      { type: 'separator' },
      { label: 'Quit Valor', click: quitFully },
    ]));
    tray.on('click', showWindow);
  } else if (!closeToTray() && tray) {
    tray.destroy();
    tray = null;
  }
}

function quitFully(): void {
  app.quit();
  // Safety net: one unreproduced test run stayed alive after quit. Save the DB, then force the exit.
  setTimeout(() => {
    flushDb();
    app.exit(0);
  }, 3000).unref();
}

function createWindow(): void {
  const saved = savedWindowState();
  const placed = placeWindow(saved, screen.getAllDisplays().map((d) => d.workArea), screen.getPrimaryDisplay().workArea);
  mainWindow = new BrowserWindow({
    ...placed,
    minWidth: MIN_W,
    minHeight: MIN_H,
    title: 'Valor',
    backgroundColor: '#0d110b',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  mainWindow.removeMenu();
  if (saved?.maximized) mainWindow.maximize();
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  let saveTimer: NodeJS.Timeout | undefined;
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveWindowState, 500);
  };
  mainWindow.on('resize', saveSoon);
  mainWindow.on('move', saveSoon);
  mainWindow.on('close', () => saveWindowState()); // closing always quits (window-all-closed)
  // F11 toggles fullscreen (hides the title bar); the menu that would own it is removed.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      mainWindow?.setFullScreen(!mainWindow.isFullScreen());
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  if (DEV_URL) void mainWindow.loadURL(DEV_URL);
  else void mainWindow.loadFile(INDEX_HTML);
}

app.on('web-contents-created', (_e, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, url) => {
    if (url !== contents.getURL()) event.preventDefault();
  });
});

app.whenReady().then(async () => {
  try {
    await initDb(dataDir);
    backfillImportGroups(musicDir());
  } catch (err) {
    dialog.showErrorBox('Valor could not open its database', `${(err as Error).message}\n\nDatabase: ${path.join(dataDir, 'valor.db')}`);
    app.quit();
    return;
  }
  handleValorProtocol();
  // The player needs no camera, mic, location, notifications or similar: refuse every permission prompt.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'fullscreen'));
  createWindow();
  updateTray();
  void regenerateMissingCovers();
});

app.on('window-all-closed', quitFully);
app.on('will-quit', () => flushDb());

/* ------------------------------------------------------------------ IPC */

const appUrl = () => (DEV_URL ? new URL(DEV_URL).origin : pathToFileURL(INDEX_HTML).href);

function trusted(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  const url = event.senderFrame?.url ?? '';
  return DEV_URL ? url.startsWith(appUrl()) : url === appUrl() || url.startsWith(`${appUrl()}#`) || url.startsWith(`${appUrl()}?`);
}

function handle(channel: string, fn: (...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    return fn(...args);
  });
}

const str = (v: unknown): string => {
  if (typeof v !== 'string' || v.length === 0 || v.length > 200) throw new Error('Invalid argument');
  return v;
};

const cancelled = new Set<string>();
ipcMain.on('valor:cancel', (event, requestId: unknown) => {
  if (!trusted(event) || typeof requestId !== 'string') return;
  cancelled.add(requestId);
  downloads.get(requestId)?.abort();
});

function progress(requestId: string, current: number, total: number, fileName: string): void {
  mainWindow?.webContents.send('valor:progress', { requestId, current, total, fileName });
}

function appInfo(): AppInfo {
  return {
    version: app.getVersion(),
    libraryFolder: libraryFolder(),
    defaultLibraryFolder: defaultLibraryFolder(),
    dataFolder: dataDir,
    databasePath: getDbPath(),
    coverCacheFolder: coverCacheDir,
  };
}

async function ensureWritable(dir: string): Promise<void> {
  await fs.promises.mkdir(dir, { recursive: true });
  const probe = path.join(dir, `.valor-write-test-${process.pid}`);
  await fs.promises.writeFile(probe, 'ok');
  await fs.promises.unlink(probe);
}

handle('app:getInfo', () => appInfo());

handle('app:chooseLibraryFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow!, {
    title: 'Choose the Valor media folder',
    defaultPath: libraryFolder(),
    properties: ['openDirectory', 'createDirectory'],
  });
  const dir = res.filePaths[0];
  if (res.canceled || !dir) return null;
  try {
    await ensureWritable(dir);
  } catch (err) {
    await dialog.showMessageBox(mainWindow!, { type: 'error', message: 'Valor cannot write to that folder.', detail: (err as Error).message });
    return null;
  }
  setSetting('libraryFolder', dir);
  return appInfo();
});

handle('app:getCloseToTray', () => closeToTray());

handle('app:setCloseToTray', (on) => {
  setSetting('closeToTray', on === true ? '1' : '0');
  updateTray();
  return closeToTray();
});

handle('app:openLibraryFolder', async () => {
  await fs.promises.mkdir(libraryFolder(), { recursive: true });
  await shell.openPath(libraryFolder());
});

/* --------------------------------------------------------------- library */

handle('library:getTracks', () => getTracks());

async function runImport(requestId: string, files: Array<{ source: string; destDir: string }>, group: string): Promise<ImportResult> {
  const result: ImportResult = { imported: 0, duplicates: 0, unsupported: 0, failed: 0, cancelled: false, errors: [] };
  try {
    await ensureWritable(musicDir());
  } catch (err) {
    result.failed = files.length;
    result.errors.push(`Valor's media folder is not writable: ${musicDir()} (${(err as Error).message})`);
    return result;
  }
  for (let i = 0; i < files.length; i += 1) {
    if (cancelled.has(requestId)) {
      result.cancelled = true;
      break;
    }
    const name = path.basename(files[i].source);
    progress(requestId, i + 1, files.length, name);
    const outcome = await ingestAudio(files[i].source, files[i].destDir, coverCacheDir, { group });
    countOutcome(result, outcome);
    (result.files ??= []).push({ name, status: outcome.status, message: 'message' in outcome ? outcome.message : undefined });
  }
  cancelled.delete(requestId);
  return result;
}

handle('library:importFiles', async (requestId) => {
  const id = str(requestId);
  const res = await dialog.showOpenDialog(mainWindow!, {
    title: 'Import music into Valor',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: AUDIO_EXTS }, { name: 'All files', extensions: ['*'] }],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  return runImport(id, res.filePaths.map((source) => ({ source, destDir: musicDir() })), INDIVIDUAL_GROUP);
});

/** Files dropped onto the window (paths from Electron's webUtils in the preload). Same importer as Import Music. */
handle('library:importPaths', async (requestId, rawPaths) => {
  const id = str(requestId);
  if (!Array.isArray(rawPaths) || rawPaths.length === 0 || rawPaths.length > 5000) throw new Error('Invalid file list');
  const accepted: string[] = [];
  const skipped: NonNullable<ImportResult['files']> = [];
  for (const p of rawPaths) {
    if (typeof p !== 'string' || p.length > 1000 || !path.isAbsolute(p)) throw new Error('Invalid file list');
    const name = path.basename(p);
    const st = await fs.promises.stat(p).catch(() => null);
    if (!st) skipped.push({ name, status: 'failed', message: `${name}: file not found` });
    else if (st.isDirectory()) skipped.push({ name, status: 'unsupported', message: `${name}: folders cannot be dropped. Use Import Folder for whole folders.` });
    else if (!st.isFile()) skipped.push({ name, status: 'unsupported', message: `${name}: not a regular file` });
    else if (isInside(libraryFolder(), p)) skipped.push({ name, status: 'duplicate', message: `${name}: already in Valor's media folder` });
    else accepted.push(p);
  }
  const result: ImportResult = accepted.length
    ? await runImport(id, accepted.map((source) => ({ source, destDir: musicDir() })), INDIVIDUAL_GROUP)
    : { imported: 0, duplicates: 0, unsupported: 0, failed: 0, cancelled: false, errors: [] };
  for (const f of skipped) {
    if (f.status === 'duplicate') result.duplicates += 1;
    else {
      result[f.status as 'failed' | 'unsupported'] += 1;
      result.errors.push(f.message as string);
    }
  }
  result.files = [...(result.files ?? []), ...skipped];
  return result;
});

handle('library:importFolder', async (requestId) => {
  const id = str(requestId);
  const res = await dialog.showOpenDialog(mainWindow!, { title: 'Import a music folder into Valor', properties: ['openDirectory'] });
  const root = res.filePaths[0];
  if (res.canceled || !root) return null;
  if (isInside(libraryFolder(), root)) {
    return { imported: 0, duplicates: 0, unsupported: 0, failed: 1, cancelled: false, errors: ['That folder is inside Valor\'s own media folder. Choose a folder outside it.'] };
  }
  progress(id, 0, 0, 'Scanning folder…');
  const all = await walk(root);
  const audio = all.filter((f) => AUDIO_EXTS.includes(ext(f)));
  const base = safeName(path.basename(root) || 'Imported Folder');
  const result = await runImport(
    id,
    // Keep the chosen folder's structure: Music\<folder>\<sub folders>\<file>
    audio.map((source) => ({
      source,
      destDir: path.join(musicDir(), base, ...path.relative(root, path.dirname(source)).split(path.sep).filter(Boolean).map(safeName)),
    })),
    path.basename(root) || 'Imported Folder',
  );
  result.unsupported += all.length - audio.length;
  if (all.length - audio.length > 0) result.errors.push(`${all.length - audio.length} non-audio file(s) in the folder were skipped.`);
  return result;
});

handle('library:removeTrack', async (trackId) => {
  const id = str(trackId);
  const track = getTracks().find((t) => t.id === id);
  if (!track) return { removed: false, deletedCopy: false, cancelled: false, error: 'Track not found.' };
  const canDeleteCopy = track.isManaged && track.isAvailable && isInside(libraryFolder(), track.filePath);
  const buttons = canDeleteCopy
    ? ['Remove from library', 'Remove and delete Valor\'s copy', 'Cancel']
    : ['Remove from library', 'Cancel'];
  const { response } = await dialog.showMessageBox(mainWindow!, {
    type: 'question',
    title: 'Remove track',
    message: `Remove "${track.title}" from Valor?`,
    detail: canDeleteCopy
      ? `Removing keeps Valor's copy on disk:\n${track.filePath}\n\nDeleting also moves that copy to the Recycle Bin. Your original file (the one you imported from) is never touched.`
      : 'Only the library entry is removed. No files are deleted.',
    buttons,
    cancelId: buttons.length - 1,
    defaultId: 0,
    noLink: true,
  });
  if (response === buttons.length - 1) return { removed: false, deletedCopy: false, cancelled: true };
  const paths = getTrackPaths(id);
  const snapshot = snapshotTrack(id);
  deleteTrack(id);
  if (canDeleteCopy && response === 1) {
    if (paths?.coverPath) await fs.promises.unlink(paths.coverPath).catch(() => {});
    try {
      await shell.trashItem(track.filePath);
      return { removed: true, deletedCopy: true, cancelled: false };
    } catch (err) {
      return { removed: true, deletedCopy: false, cancelled: false, error: `Removed from library, but the copy could not be deleted: ${(err as Error).message}` };
    }
  }
  // Library entry only: the audio file is untouched, and the entry can be put back for a while.
  return { removed: true, deletedCopy: false, cancelled: false, undoToken: snapshot ? keepForUndo(snapshot, paths?.coverPath ?? null) : undefined };
});

const UNDO_MS = 2 * 60_000;
const undoable = new Map<string, { snap: TrackSnapshot; coverPath: string | null; timer: NodeJS.Timeout }>();

/** Holds a removed entry for UNDO_MS; its cached cover is only deleted once undo is no longer possible. */
function keepForUndo(snap: TrackSnapshot, coverPath: string | null): string {
  const token = crypto.randomUUID();
  const timer = setTimeout(() => {
    undoable.delete(token);
    if (coverPath) void fs.promises.unlink(coverPath).catch(() => {});
  }, UNDO_MS);
  undoable.set(token, { snap, coverPath, timer });
  return token;
}

handle('library:undoRemove', (token) => {
  const entry = undoable.get(str(token));
  if (!entry) return { restored: false, error: 'This removal can no longer be undone.' };
  clearTimeout(entry.timer);
  undoable.delete(str(token));
  const restored = restoreTrack(entry.snap);
  return restored ? { restored: true } : { restored: false, error: 'That song is already back in the library.' };
});

/* ---------------------------------------------------------- metadata */

handle('library:getMetadata', async (trackId) => {
  const id = str(trackId);
  const imported = getImportedText(id);
  const paths = getTrackPaths(id);
  if (!imported || !paths) throw new Error('Track not found.');
  // Year, genre and track number are read from the file's tags now (Valor never stored them).
  let fromFile: { year?: string; genre?: string; trackNo?: number } = {};
  try {
    const st = await fs.promises.stat(paths.filePath);
    fromFile = await parseAudioFile(paths.filePath, path.basename(paths.filePath), st.size);
  } catch {
    // file missing: only the imported text values are known
  }
  return {
    edits: getTrackEdits(id),
    original: { ...imported, year: fromFile.year ?? null, genre: fromFile.genre ?? null, trackNo: fromFile.trackNo ?? null },
  };
});

handle('library:saveMetadata', (trackId, edits) => saveTrackEdits(str(trackId), sanitizeEdits(edits)));

/* ------------------------------------------- track details & leveling */

handle('library:trackDetails', async (trackId) => {
  const track = getTracks().find((t) => t.id === str(trackId));
  if (!track) throw new Error('Track not found.');
  const base = { filePath: track.filePath, isManaged: track.isManaged, available: track.isAvailable };
  if (!track.isAvailable) return base;
  const st = await fs.promises.stat(track.filePath);
  let info = {};
  try {
    info = readAudioInfo(track.filePath, track.durationSec);
  } catch {
    // unreadable header: show what is known
  }
  const tags = await parseAudioFile(track.filePath, path.basename(track.filePath), st.size).catch(() => null);
  return { ...base, ...info, fileSize: st.size, replayGainDb: tags?.replayGainDb, replayGainPeak: tags?.replayGainPeak };
});

// shortcut: cached per session by track id; a file re-tagged outside Valor is re-read after restart.
const replayGainCache = new Map<string, { gainDb: number; peak: number | null } | null>();
handle('library:replayGain', async (trackId) => {
  const id = str(trackId);
  if (replayGainCache.has(id)) return replayGainCache.get(id);
  const paths = getTrackPaths(id);
  let rg: { gainDb: number; peak: number | null } | null = null;
  try {
    const st = await fs.promises.stat(paths!.filePath);
    const m = await parseAudioFile(paths!.filePath, path.basename(paths!.filePath), st.size);
    if (m.replayGainDb !== undefined) rg = { gainDb: m.replayGainDb, peak: m.replayGainPeak ?? null };
  } catch {
    // missing or unreadable file: no ReplayGain
  }
  replayGainCache.set(id, rg);
  return rg;
});

// shortcut: cached per session by track id; lyrics added to a file outside Valor show after restart.
const lyricsCache = new Map<string, Lyrics | null>();
handle('library:lyrics', async (trackId) => {
  const id = str(trackId);
  if (lyricsCache.has(id)) return lyricsCache.get(id);
  const track = getTracks().find((t) => t.id === id);
  if (!track) throw new Error('Track not found.');
  let found = track.isAvailable ? await localLyrics(track.filePath) : null;
  // Network errors throw past the cache, so the next open tries again.
  found ??= await onlineLyrics(track.title, track.artist, track.album, track.durationSec);
  lyricsCache.set(id, found);
  return found;
});

/* ------------------------------------------------- M3U8 playlists */

const m3uTracks = () =>
  getTracks().map((t) => ({ id: t.id, filePath: t.filePath, fileName: t.fileName, title: t.title, artist: t.artist, durationSec: t.durationSec }));

handle('playlists:export', async (playlistId) => {
  const pl = getPlaylists().find((p) => p.id === str(playlistId));
  if (!pl) throw new Error('Playlist not found.');
  const byId = new Map(m3uTracks().map((t) => [t.id, t]));
  const tracks = pl.trackIds.map((id) => byId.get(id)).filter((t) => t !== undefined);
  const res = await dialog.showSaveDialog(mainWindow!, {
    title: 'Export playlist',
    defaultPath: path.join(app.getPath('music'), `${[...pl.name].map((c) => (c < ' ' || '<>:"/\\|?*'.includes(c) ? '_' : c)).join('').trim() || 'Playlist'}.m3u8`),
    filters: [{ name: 'M3U8 playlist', extensions: ['m3u8'] }],
  });
  if (res.canceled || !res.filePath) return { saved: false };
  const target = /\.m3u8?$/i.test(res.filePath) ? res.filePath : `${res.filePath}.m3u8`;
  await fs.promises.writeFile(target, buildM3u(pl.name, tracks), 'utf8');
  return { saved: true, path: target, count: tracks.length };
});

handle('playlists:import', async () => {
  const res = await dialog.showOpenDialog(mainWindow!, {
    title: 'Import playlist',
    properties: ['openFile'],
    filters: [{ name: 'Playlists', extensions: ['m3u8', 'm3u'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const file = res.filePaths[0];
  const st = await fs.promises.stat(file);
  if (st.size > 5 * 1024 * 1024) throw new Error('That playlist file is too large (over 5 MB).');
  const bytes = await fs.promises.readFile(file);
  // .m3u8 is UTF-8; old .m3u files are often Windows-1252, so fall back when UTF-8 does not decode.
  let text = new TextDecoder('utf-8').decode(bytes);
  if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(bytes);
  const entries = parseM3u(text);
  if (entries.length === 0) throw new Error('No songs found in that playlist file.');
  const { ids, unmatched } = matchEntries(entries, path.dirname(file), m3uTracks());
  if (ids.length === 0) return { playlistId: '', name: '', matched: 0, unmatched };
  const taken = new Set(getPlaylists().map((p) => p.name.toLowerCase()));
  const base = playlistName(path.basename(file).replace(/\.m3u8?$/i, '').trim().slice(0, 100) || 'Imported playlist');
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${base} (${n})`;
  const playlistId = createPlaylist(name);
  setPlaylistTracks(playlistId, ids);
  return { playlistId, name, matched: ids.length, unmatched };
});

handle('library:relinkTrack', async (trackId) => {
  const id = str(trackId);
  const res = await dialog.showOpenDialog(mainWindow!, {
    title: 'Locate the missing audio file',
    properties: ['openFile'],
    filters: [{ name: 'Audio', extensions: AUDIO_EXTS }],
  });
  const source = res.filePaths[0];
  if (res.canceled || !source) return false;
  const head = Buffer.alloc(16);
  const fd = await fs.promises.open(source, 'r');
  await fd.read(head, 0, 16, 0).finally(() => fd.close());
  if (!looksLikeAudio(head, ext(source))) throw new Error('That file is not a valid audio file.');
  const dest = await copyIntoFolder(source, musicDir(), path.basename(source));
  const stat = await fs.promises.stat(dest);
  return replaceTrackFile(id, { filePath: dest, fileName: path.basename(dest), contentHash: await hashFile(dest), fileSize: stat.size, lastModified: stat.mtimeMs });
});

handle('library:updateDuration', (trackId, seconds) => {
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 && seconds < 86400) {
    updateTrackDuration(str(trackId), seconds);
  }
});

/** The cover cache is safe to delete: missing covers are re-extracted from the audio. */
async function regenerateMissingCovers(): Promise<void> {
  for (const t of getTracks()) {
    const paths = getTrackPaths(t.id);
    if (!paths?.coverPath || !t.isAvailable || fs.existsSync(paths.coverPath)) continue;
    try {
      const meta = await parseAudioFile(t.filePath, t.fileName, t.fileSize);
      if (meta.coverBlob) {
        await fs.promises.mkdir(coverCacheDir, { recursive: true });
        await fs.promises.writeFile(paths.coverPath, meta.coverBlob);
      }
    } catch {
      // leave it; the UI falls back to the default cover
    }
  }
}

handle('library:setFavorite', (trackId, favorite) => {
  setFavorite(str(trackId), favorite === true);
});

/* ------------------------------------------------------- YouTube → MP3 */

const downloads = new Map<string, AbortController>();

handle('library:downloadYouTube', async (requestId, rawUrl) => {
  const id = str(requestId);
  const fail = (message: string): ImportResult => ({ imported: 0, duplicates: 0, unsupported: 0, failed: 1, cancelled: false, errors: [message] });
  const raw = typeof rawUrl === 'string' && rawUrl.length <= 2000 ? rawUrl : '';
  const playlistUrl = canonicalYouTubePlaylistUrl(raw);
  const url = canonicalYouTubeUrl(raw);
  if (!url && !playlistUrl) return fail('That is not a YouTube video or playlist link. Paste a link like https://www.youtube.com/watch?v=… or https://www.youtube.com/playlist?list=…');
  const ytDlp = findTool('yt-dlp');
  const ffmpeg = findTool('ffmpeg');
  if (!ytDlp || !ffmpeg) return fail(`YouTube download needs ${!ytDlp ? 'yt-dlp' : ''}${!ytDlp && !ffmpeg ? ' and ' : ''}${!ffmpeg ? 'ffmpeg' : ''}, which were not found next to Valor or on this PC. ${INSTALL_HINT}`);
  if (playlistUrl) return downloadYouTubePlaylist(id, playlistUrl, ytDlp, ffmpeg);
  if (!url) return fail('That is not a YouTube video link.');
  const destDir = path.join(musicDir(), 'YouTube');
  try {
    await ensureWritable(destDir);
  } catch (err) {
    return fail(`Valor's media folder is not writable: ${(err as Error).message}`);
  }

  // Download into a private temp folder, then import the MP3 like any other file.
  const tmp = path.join(dataDir, 'downloads', crypto.randomUUID());
  await fs.promises.mkdir(tmp, { recursive: true });
  const controller = new AbortController();
  downloads.set(id, controller);
  const result: ImportResult = { imported: 0, duplicates: 0, unsupported: 0, failed: 0, cancelled: false, errors: [] };
  try {
    progress(id, 0, 100, 'Starting download…');
    const file = await downloadAudio({
      url,
      outDir: tmp,
      ytDlp,
      ffmpeg,
      jsRuntime: process.execPath, // Valor's own Electron, run as Node (ELECTRON_RUN_AS_NODE)
      signal: controller.signal,
      onProgress: (pct, title) => progress(id, Math.round(pct), 100, title),
    });
    progress(id, 100, 100, 'Converting and adding to library…');
    countOutcome(result, await ingestAudio(file, destDir, coverCacheDir, { group: 'YouTube' }));
  } catch (err) {
    if (controller.signal.aborted) result.cancelled = true;
    else {
      result.failed = 1;
      const e = err as NodeJS.ErrnoException;
      result.errors.push(e.code === 'ENOENT' ? `yt-dlp could not be started. ${INSTALL_HINT}` : `Download failed: ${e.message}`);
    }
  } finally {
    downloads.delete(id);
    cancelled.delete(id);
    await fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
  return result;
});

/** Whole playlist: list the videos, then download each one in turn (like Spotify lists). */
async function downloadYouTubePlaylist(id: string, url: string, ytDlp: string, ffmpeg: string): Promise<ImportResult> {
  const controller = new AbortController();
  downloads.set(id, controller);
  const result: ImportResult = { imported: 0, duplicates: 0, unsupported: 0, failed: 0, cancelled: false, errors: [] };
  const tmp = path.join(dataDir, 'downloads', crypto.randomUUID());
  try {
    progress(id, 0, 0, 'Reading the YouTube playlist…');
    const list = await listYouTubePlaylist(ytDlp, url, controller.signal);
    if (list.videos.length === 0) throw new Error('That YouTube playlist has no videos Valor can download (it may be private or empty).');
    if (isMixUrl(url) && list.videos.length >= MIX_LIMIT) result.note = `YouTube Mixes never end, so Valor took the first ${MIX_LIMIT} songs.`;
    const destDir = path.join(musicDir(), 'YouTube', safeName(list.name));
    await ensureWritable(destDir);
    await fs.promises.mkdir(tmp, { recursive: true });
    const jsRuntime = process.execPath; // Valor's own Electron, run as Node
    for (let i = 0; i < list.videos.length; i += 1) {
      if (controller.signal.aborted) break;
      const v = list.videos[i];
      progress(id, i + 1, list.videos.length, v.title);
      const dir = path.join(tmp, String(i));
      try {
        await fs.promises.mkdir(dir, { recursive: true });
        const file = await downloadAudio({
          url: v.url,
          outDir: dir,
          ytDlp,
          ffmpeg,
          jsRuntime,
          signal: controller.signal,
          onProgress: (pct) => progress(id, i + 1, list.videos.length, `${v.title} · ${Math.round(pct)}%`),
        });
        countOutcome(result, await ingestAudio(file, destDir, coverCacheDir, { group: `YouTube · ${list.name}` }));
      } catch (err) {
        if (controller.signal.aborted) break;
        result.failed += 1;
        result.errors.push(`${v.title}: ${(err as Error).message}`);
      } finally {
        await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
      }
    }
    result.cancelled = controller.signal.aborted;
  } catch (err) {
    if (controller.signal.aborted) result.cancelled = true;
    else {
      result.failed += 1;
      const e = err as NodeJS.ErrnoException;
      result.errors.push(e.code === 'ENOENT' ? `yt-dlp could not be started. ${INSTALL_HINT}` : e.message);
    }
  } finally {
    downloads.delete(id);
    cancelled.delete(id);
    await fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
  return result;
}

/* ------------------------------------------- optional Spotify sign-in (PKCE) */

let spotifyTokens: Tokens | null = null;
let spotifyLogin: AbortController | null = null;

function storedRefreshToken(): string | null {
  const enc = getSetting('spotify:refresh');
  if (!enc || !safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'));
  } catch {
    return null;
  }
}

/** The refresh token is stored encrypted with Windows DPAPI via safeStorage, never in plain text. */
function storeRefreshToken(token: string): void {
  setSetting('spotify:refresh', safeStorage.encryptString(token).toString('base64'));
}

/** Access token for the signed-in account, refreshed when needed; null when not connected. */
async function spotifyAccessToken(force = false): Promise<string | null> {
  const clientId = getSetting('spotify:clientId');
  const refresh = spotifyTokens?.refreshToken ?? storedRefreshToken();
  if (!clientId || !refresh) return null;
  if (!force && spotifyTokens && spotifyTokens.expiresAt > Date.now()) return spotifyTokens.accessToken;
  const t = await refreshTokens(clientId, refresh);
  spotifyTokens = t;
  if (t.refreshTokenRotated) storeRefreshToken(t.refreshToken);
  return t.accessToken;
}

const spotifyStatus = () => ({
  clientId: getSetting('spotify:clientId') ?? '',
  connected: Boolean(getSetting('spotify:refresh')),
  account: getSetting('spotify:account'),
  redirectUri: REDIRECT_URI,
});

handle('spotify:status', () => spotifyStatus());

handle('spotify:connect', async (clientId) => {
  if (!isClientId(clientId)) throw new Error('A Spotify Client ID is 32 letters and digits (developer.spotify.com → your app → Settings).');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows encryption is unavailable, so Valor cannot store a Spotify sign-in safely.');
  spotifyLogin?.abort();
  const login = new AbortController();
  spotifyLogin = login;
  try {
    const { verifier, challenge } = pkcePair();
    const state = crypto.randomBytes(16).toString('hex');
    const callback = waitForCallback(state, 5 * 60_000, REDIRECT_PORT, login.signal);
    callback.catch(() => {}); // awaited below; avoids an unhandled rejection while the browser opens
    await shell.openExternal(authorizeUrl(clientId, challenge, state));
    const tokens = await exchangeCode(clientId, await callback, verifier);
    const me = await apiGet<{ display_name?: string; id?: string }>('https://api.spotify.com/v1/me', tokens.accessToken).catch(() => null);
    setSetting('spotify:clientId', clientId);
    storeRefreshToken(tokens.refreshToken);
    setSetting('spotify:account', me?.display_name || me?.id || 'your Spotify account');
    spotifyTokens = tokens;
  } finally {
    if (spotifyLogin === login) spotifyLogin = null;
  }
  return spotifyStatus();
});

handle('spotify:cancelConnect', () => {
  spotifyLogin?.abort();
});

handle('spotify:disconnect', () => {
  spotifyTokens = null;
  deleteSetting('spotify:refresh');
  deleteSetting('spotify:account');
  return spotifyStatus();
});

/** Full playlist through the signed-in account, or null (with a reason) to fall back to the public embed. */
async function readPlaylistWithAccount(id: string): Promise<{ list: SpotifyList | null; note: string | null }> {
  let token: string | null;
  try {
    token = await spotifyAccessToken();
  } catch {
    return { list: null, note: 'Your Spotify sign-in has expired; reconnect it in Settings to get full playlists.' };
  }
  if (!token) return { list: null, note: null };
  const read = () => fetchPlaylistViaApi(id, async () => (await spotifyAccessToken()) as string, apiGet);
  try {
    return { list: await read(), note: null };
  } catch (err) {
    if (err instanceof SpotifyApiError && err.status === 401) {
      await spotifyAccessToken(true);
      return { list: await read(), note: null };
    }
    if (err instanceof SpotifyApiError && err.status === 404) {
      return { list: null, note: 'Spotify does not let apps read Spotify-owned (editorial) playlists, even when signed in.' };
    }
    if (err instanceof SpotifyApiError) {
      return { list: null, note: `Spotify refused full access to this playlist (${err.message}).` };
    }
    throw err;
  }
}

/* -------------------------------------------------------- Spotify → MP3 */

handle('library:downloadSpotify', async (requestId, rawLink) => {
  const id = str(requestId);
  const fail = (message: string): ImportResult => ({ imported: 0, duplicates: 0, unsupported: 0, failed: 1, cancelled: false, errors: [message] });
  const link = typeof rawLink === 'string' && rawLink.length <= 2000 ? parseSpotifyLink(rawLink) : null;
  if (!link) return fail('That is not a Spotify song, album or playlist link. Use Share → Copy link in Spotify.');
  const ytDlp = findTool('yt-dlp');
  const ffmpeg = findTool('ffmpeg');
  if (!ytDlp || !ffmpeg) return fail(`Spotify download needs ${!ytDlp ? 'yt-dlp' : ''}${!ytDlp && !ffmpeg ? ' and ' : ''}${!ffmpeg ? 'ffmpeg' : ''}, which were not found next to Valor or on this PC. ${INSTALL_HINT}`);

  const controller = new AbortController();
  downloads.set(id, controller);
  const result: ImportResult = { imported: 0, duplicates: 0, unsupported: 0, failed: 0, cancelled: false, errors: [] };
  const tmp = path.join(dataDir, 'downloads', crypto.randomUUID());
  try {
    progress(id, 0, 0, 'Reading the Spotify track list…');
    const viaAccount = link.kind === 'playlist' ? await readPlaylistWithAccount(link.id) : { list: null, note: null };
    const list = viaAccount.list ?? (await fetchSpotifyList(link.kind, link.id));
    if (list.tracks.length === 0) return fail('That Spotify item has no songs Valor can read.');
    if (!viaAccount.list && list.total && list.total > list.tracks.length) {
      result.note = `${viaAccount.note ? `${viaAccount.note} ` : ''}Spotify only shares the first ${list.tracks.length} of ${list.total} songs without signing in, so Valor works through those ${list.tracks.length}.${viaAccount.note || getSetting('spotify:refresh') ? '' : ' Connect your Spotify account in Settings to get whole playlists.'}`;
    } else if (viaAccount.note) result.note = viaAccount.note;
    const destDir = path.join(musicDir(), 'Spotify', link.kind === 'track' ? '' : safeName(list.name));
    await ensureWritable(destDir);
    await fs.promises.mkdir(tmp, { recursive: true });
    const jsRuntime = process.execPath; // Valor's own Electron, run as Node

    for (let i = 0; i < list.tracks.length; i += 1) {
      if (controller.signal.aborted) break;
      const t = list.tracks[i];
      const label = `${t.title} — ${t.artists}`;
      if (hasTitleArtist(t.title, t.artists)) {
        result.duplicates += 1; // already in the library: skip without downloading
        continue;
      }
      progress(id, i + 1, list.tracks.length, label);
      const { query, matchFilter } = youtubeSearchFor(t);
      const dir = path.join(tmp, String(i));
      try {
        await fs.promises.mkdir(dir, { recursive: true });
        const file = await downloadAudio({
          url: query,
          matchFilter,
          outDir: dir,
          ytDlp,
          ffmpeg,
          jsRuntime,
          signal: controller.signal,
          onProgress: (pct) => progress(id, i + 1, list.tracks.length, `${label} · ${Math.round(pct)}%`),
        });
        // Spotify's names, not the YouTube video's, so songs group and match correctly.
        countOutcome(result, await ingestAudio(file, destDir, coverCacheDir, {
          title: t.title,
          artist: t.artists,
          album: t.album,
          group: link.kind === 'track' ? 'Spotify' : `Spotify · ${list.name}`,
        }));
      } catch (err) {
        if (controller.signal.aborted) break;
        result.failed += 1;
        result.errors.push(`${label}: ${(err as Error).message}`);
      } finally {
        await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
      }
    }
    result.cancelled = controller.signal.aborted;
  } catch (err) {
    if (controller.signal.aborted) result.cancelled = true;
    else {
      result.failed += 1;
      result.errors.push((err as Error).message);
    }
  } finally {
    downloads.delete(id);
    cancelled.delete(id);
    await fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
  return result;
});

/* ---------------------------------------------------------------- artwork */

const artOverrideDir = path.join(dataDir, 'artwork'); // user-chosen album art (copies)

function imageKind(head: Buffer): string | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return '.jpg';
  if (head.subarray(0, 4).toString('latin1') === '\x89PNG') return '.png';
  if (head.subarray(0, 4).toString('latin1') === 'RIFF' && head.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp';
  if (head.subarray(0, 4).toString('latin1') === 'GIF8') return '.gif';
  return null;
}

handle('art:choose', async (key) => {
  const albumKeyArg = str(key);
  if (!albumExists(albumKeyArg)) throw new Error('Album not found.');
  const res = await dialog.showOpenDialog(mainWindow!, {
    title: 'Choose album artwork',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }],
  });
  const source = res.filePaths[0];
  if (res.canceled || !source) return false;
  const stat = await fs.promises.stat(source);
  if (!stat.isFile() || stat.size === 0 || stat.size > 25 * 1024 * 1024) throw new Error('Choose an image file under 25 MB.');
  const head = Buffer.alloc(12);
  const fd = await fs.promises.open(source, 'r');
  await fd.read(head, 0, 12, 0).finally(() => fd.close());
  const extension = imageKind(head);
  if (!extension) throw new Error('That file is not a JPG, PNG, WebP or GIF image.');
  await fs.promises.mkdir(artOverrideDir, { recursive: true });
  // A copy in Valor's data folder; the chosen image and the music files are never modified.
  const dest = path.join(artOverrideDir, `${crypto.randomUUID()}${extension}`);
  await fs.promises.copyFile(source, dest);
  const previous = setAlbumArt(albumKeyArg, dest);
  if (previous && isInside(artOverrideDir, previous)) await fs.promises.unlink(previous).catch(() => {});
  return true;
});

// Windows media controls cannot load valor:// images, so the current cover is sent as a data URL.
handle('art:dataUrl', async (trackId) => {
  const file = getAlbumArtFile(str(trackId));
  if (!file) return null;
  const stat = await fs.promises.stat(file).catch(() => null);
  if (!stat?.isFile() || stat.size > 4 * 1024 * 1024) return null;
  const data = await fs.promises.readFile(file);
  const kind = imageKind(data);
  if (!kind) return null;
  const mime = kind === '.jpg' ? 'image/jpeg' : `image/${kind.slice(1)}`;
  return `data:${mime};base64,${data.toString('base64')}`;
});

handle('art:reset', async (key) => {
  const previous = clearAlbumArt(str(key));
  if (previous && isInside(artOverrideDir, previous)) await fs.promises.unlink(previous).catch(() => {});
});

/* -------------------------------------------------------------- playlists */

const playlistName = (v: unknown): string => {
  const name = typeof v === 'string' ? v.trim() : '';
  if (!name || name.length > 120) throw new Error('Playlist names must be 1-120 characters.');
  return name;
};

handle('playlists:list', () => getPlaylists());
handle('playlists:create', (name) => createPlaylist(playlistName(name)));
handle('playlists:rename', (id, name) => {
  renamePlaylist(str(id), playlistName(name));
});
handle('playlists:delete', (id) => {
  deletePlaylist(str(id));
});
handle('playlists:setTracks', (id, trackIds) => {
  if (!Array.isArray(trackIds) || trackIds.length > 10000) throw new Error('Invalid track list.');
  setPlaylistTracks(str(id), trackIds.filter((t): t is string => typeof t === 'string'));
});

/* ----------------------------------------------------------- player state */

handle('player:getState', () => getPlayerState());
handle('player:saveState', (state) => setPlayerState(sanitizePlayerState(state)));
ipcMain.on('player:saveStateSync', (event, state) => {
  try {
    if (!trusted(event)) throw new Error('Untrusted sender');
    setPlayerState(sanitizePlayerState(state));
    flushDb();
  } catch {
    // best effort while closing
  }
  event.returnValue = true;
});

/* ------------------------------------------------------- settings/wallpaper */

handle('settings:get', () => getPreferences());
handle('settings:save', (patch) => setPreferences(sanitizePreferences(patch)));

function wallpaperInfo(): WallpaperInfo | null {
  const row = getWallpaperRow();
  if (!row) return null;
  return { kind: row.kind, fileName: row.fileName, version: row.updatedAt, missing: !fs.existsSync(row.filePath) };
}

async function chooseAndInstall(source: string): Promise<WallpaperInfo> {
  await ensureWritable(wallpaperDir());
  await installWallpaper(source, wallpaperDir());
  return wallpaperInfo()!;
}

handle('wallpaper:get', () => wallpaperInfo());

handle('wallpaper:choose', async () => {
  const res = await dialog.showOpenDialog(mainWindow!, {
    title: 'Choose a Valor wallpaper',
    properties: ['openFile'],
    filters: [
      { name: 'Images and videos', extensions: [...IMAGE_EXTS, ...VIDEO_EXTS] },
      { name: 'Images', extensions: IMAGE_EXTS },
      { name: 'Videos', extensions: VIDEO_EXTS },
    ],
  });
  const source = res.filePaths[0];
  if (res.canceled || !source) return null;
  try {
    return { wallpaper: await chooseAndInstall(source) };
  } catch (err) {
    return { wallpaper: wallpaperInfo(), error: (err as Error).message };
  }
});

// Restoring the default only clears the setting; Valor's wallpaper copy stays in the Wallpapers folder.
handle('wallpaper:clear', () => clearWallpaperRow());

/* -------------------------------------------------------------- listening */

function segment(v: unknown): ListeningSegment {
  const s = (v ?? {}) as Record<string, unknown>;
  const text = (x: unknown) => (typeof x === 'string' ? x.slice(0, 500) : '');
  const durationSec = Number(s.durationSec);
  if (!(durationSec > 0 && durationSec < 86400)) throw new Error('Invalid segment');
  if (Number.isNaN(Date.parse(text(s.startedAt))) || Number.isNaN(Date.parse(text(s.endedAt)))) throw new Error('Invalid segment');
  return {
    trackId: str(s.trackId),
    trackTitle: text(s.trackTitle),
    trackArtist: text(s.trackArtist),
    trackAlbum: text(s.trackAlbum),
    startedAt: text(s.startedAt),
    endedAt: text(s.endedAt),
    durationSec,
  };
}

handle('listening:record', (s) => recordSegment(segment(s)));
ipcMain.on('listening:flush', (event, s) => {
  try {
    if (!trusted(event)) throw new Error('Untrusted sender');
    recordSegment(segment(s));
    event.returnValue = true;
  } catch {
    event.returnValue = false;
  }
});
handle('listening:stats', () => getListeningStats());

/* -------------------------------------------------------------- migration */

handle('migration:run', async (requestId) => {
  const id = str(requestId);
  const pick = await dialog.showOpenDialog(mainWindow!, {
    title: 'Choose the folder exported from the Valor browser version',
    properties: ['openDirectory'],
  });
  const exportDir = pick.filePaths[0];
  if (pick.canceled || !exportDir) return null;

  let manifest: ExportManifest;
  try {
    manifest = await readExportManifest(exportDir);
  } catch {
    await dialog.showMessageBox(mainWindow!, {
      type: 'error',
      message: 'That folder is not a complete Valor browser export.',
      detail: 'Choose the folder created by "Export Browser Library" (it contains valor-export.json). An interrupted export has no valor-export.json; run the export again.',
    });
    return null;
  }

  // Ask the user to confirm (or change) where the media copies will go.
  for (;;) {
    const { response } = await dialog.showMessageBox(mainWindow!, {
      type: 'question',
      title: 'Migrate browser library',
      message: `Copy ${manifest.tracks.length} track(s) into Valor's media folder?`,
      detail: `Destination: ${path.join(musicDir(), 'From Browser')}\n\nThe browser version and its data are not changed or deleted.`,
      buttons: ['Copy here', 'Choose another folder…', 'Cancel'],
      cancelId: 2,
      defaultId: 0,
      noLink: true,
    });
    if (response === 2) return null;
    if (response === 0) break;
    const res = await dialog.showOpenDialog(mainWindow!, { title: 'Choose the Valor media folder', defaultPath: libraryFolder(), properties: ['openDirectory', 'createDirectory'] });
    if (!res.canceled && res.filePaths[0]) {
      try {
        await ensureWritable(res.filePaths[0]);
        setSetting('libraryFolder', res.filePaths[0]);
      } catch (err) {
        await dialog.showMessageBox(mainWindow!, { type: 'error', message: 'Valor cannot write to that folder.', detail: (err as Error).message });
      }
    }
  }

  try {
    await ensureWritable(musicDir());
  } catch (err) {
    await dialog.showMessageBox(mainWindow!, { type: 'error', message: 'Valor cannot write to its media folder.', detail: (err as Error).message });
    return null;
  }
  const result = await runMigration({
    exportDir,
    manifest,
    musicDir: musicDir(),
    wallpaperDir: wallpaperDir(),
    coverCacheDir,
    isCancelled: () => cancelled.has(id),
    onProgress: (current, total, fileName) => progress(id, current, total, fileName),
  });
  cancelled.delete(id);
  return result;
});
