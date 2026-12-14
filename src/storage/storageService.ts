import {
  clearStoredWallpaper,
  getAllStoredTracks,
  getStoredWallpaper,
  loadPreferences,
  savePreferences,
  type ValorPreferences,
} from './valorDb';
import type {
  AppInfo,
  ImportResult,
  ListeningSegment,
  ListeningStats,
  MetadataField,
  MigrationResult,
  PlayerState,
  Playlist,
  Preferences,
  ProgressEvent,
  RemoveTrackResult,
  SpotifyStatus,
  TrackDetails,
  TrackMetadata,
  TrackRow,
  ValorAPI,
  WallpaperInfo,
} from '../../electron/lib/valor-api-types';

/**
 * Storage service for Valor. React views call this instead of touching
 * IndexedDB, the filesystem or Electron IPC directly.
 *
 *  * Desktop (Electron): typed calls through `window.valorAPI`. The main process
 *    owns the SQLite database, dialogs and files. Media is addressed through
 *    `valor://` URLs that carry IDs, never paths.
 *  * Browser (original build): the unchanged IndexedDB + localStorage storage in
 *    valorDb.ts, plus a folder export used for migrating to the desktop app.
 */

const api = (window as unknown as { valorAPI?: ValorAPI }).valorAPI;
export const isElectron = Boolean(api);
function desktop(): ValorAPI {
  if (!api) throw new Error('This action needs the Valor desktop app.');
  return api;
}

export type { MetadataField, TrackDetails, TrackMetadata };
export type { AppInfo, ImportResult, ListeningStats, MigrationResult, PlayerState, Playlist, Preferences, ProgressEvent, RemoveTrackResult, SpotifyStatus, TrackRow, WallpaperInfo };

export function nextRequestId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export const mediaUrl = (trackId: string) => `valor://media/${encodeURIComponent(trackId)}`;
export const coverUrl = (trackId: string) => `valor://cover/${encodeURIComponent(trackId)}`;
export const wallpaperUrl = (info: WallpaperInfo) => `valor://wallpaper/${info.version}`;

/* ------------------------------------------------------------- desktop */

export const getAppInfo = () => desktop().getAppInfo();
export const chooseLibraryFolder = () => desktop().chooseLibraryFolder();
export const openLibraryFolder = () => desktop().openLibraryFolder();
export const getDesktopTracks = () => desktop().getTracks();
export const removeLibraryTrack = (id: string) => desktop().removeTrack(id);
export const undoRemoveTrack = (token: string) => desktop().undoRemoveTrack(token);
export const getTrackMetadata = (id: string) => desktop().getTrackMetadata(id);
export const getTrackDetails = (id: string) => desktop().getTrackDetails(id);
export const getReplayGain = (id: string) => desktop().getReplayGain(id);
export const getLyrics = (id: string) => desktop().getLyrics(id);
export const exportPlaylistFile = (id: string) => desktop().exportPlaylist(id);
export const importPlaylistFile = () => desktop().importPlaylist();
export const saveTrackMetadata = (id: string, edits: Partial<Record<MetadataField, string | number | null>>) =>
  desktop().saveTrackMetadata(id, edits);
export const getPathForFile = (file: File) => desktop().getPathForFile(file);
export const getCloseToTray = () => desktop().getCloseToTray();
export const setCloseToTray = (on: boolean) => desktop().setCloseToTray(on);
export const onTrayAction = (listener: (action: string) => void) => desktop().onTrayAction(listener);
export const relinkTrack = (id: string) => desktop().relinkTrack(id);
export const updateTrackDuration = (id: string, sec: number) => desktop().updateDuration(id, sec);
export const getDesktopWallpaper = () => desktop().getWallpaper();
export const chooseDesktopWallpaper = () => desktop().chooseWallpaper();
export const cancelOperation = (requestId: string) => desktop().cancelOperation(requestId);
export const setTrackFavorite = (id: string, favorite: boolean) => desktop().setFavorite(id, favorite);
export const chooseAlbumArt = (albumKey: string) => desktop().chooseAlbumArt(albumKey);
export const resetAlbumArt = (albumKey: string) => desktop().resetAlbumArt(albumKey);
export const getArtworkDataUrl = (trackId: string) => desktop().getArtworkDataUrl(trackId);
export const getPlaylists = () => desktop().getPlaylists();
export const createPlaylist = (name: string) => desktop().createPlaylist(name);
export const renamePlaylist = (id: string, name: string) => desktop().renamePlaylist(id, name);
export const deletePlaylist = (id: string) => desktop().deletePlaylist(id);
export const setPlaylistTracks = (id: string, trackIds: string[]) => desktop().setPlaylistTracks(id, trackIds);

const PLAYER_KEY = 'valor:player:v1';

/** Queue and position. Desktop: SQLite. Browser: localStorage. */
export async function getPlayerState(): Promise<PlayerState | null> {
  if (api) return api.getPlayerState();
  try {
    return JSON.parse(window.localStorage.getItem(PLAYER_KEY) ?? 'null') as PlayerState | null;
  } catch {
    return null;
  }
}

export function savePlayerState(state: PlayerState, sync = false): void {
  if (api) {
    if (sync) api.savePlayerStateSync(state);
    else void api.savePlayerState(state).catch(() => {});
    return;
  }
  try {
    window.localStorage.setItem(PLAYER_KEY, JSON.stringify(state));
  } catch {
    // storage full or unavailable; restoring the queue is best effort
  }
}

/** Runs a desktop operation that opens its own dialog and reports progress. */
async function withProgress<T>(requestId: string, onProgress: (p: ProgressEvent) => void, run: () => Promise<T>): Promise<T> {
  const off = desktop().onProgress((p) => {
    if (p.requestId === requestId) onProgress(p);
  });
  try {
    return await run();
  } finally {
    off();
  }
}

export const importFiles = (requestId: string, onProgress: (p: ProgressEvent) => void) =>
  withProgress(requestId, onProgress, () => desktop().importFiles(requestId));
export const importPaths = (requestId: string, paths: string[], onProgress: (p: ProgressEvent) => void) =>
  withProgress(requestId, onProgress, () => desktop().importPaths(requestId, paths));
export const importFolder = (requestId: string, onProgress: (p: ProgressEvent) => void) =>
  withProgress(requestId, onProgress, () => desktop().importFolder(requestId));
export const downloadFromYouTube = (requestId: string, url: string, onProgress: (p: ProgressEvent) => void) =>
  withProgress(requestId, onProgress, () => desktop().downloadYouTube(requestId, url));
export const downloadFromSpotify = (requestId: string, link: string, onProgress: (p: ProgressEvent) => void) =>
  withProgress(requestId, onProgress, () => desktop().downloadSpotify(requestId, link));
export const getSpotifyStatus = () => desktop().getSpotifyStatus();
export const connectSpotify = (clientId: string) => desktop().connectSpotify(clientId);
export const cancelSpotifyConnect = () => desktop().cancelSpotifyConnect();
export const disconnectSpotify = () => desktop().disconnectSpotify();
export const migrateBrowserExport = (requestId: string, onProgress: (p: ProgressEvent) => void) =>
  withProgress(requestId, onProgress, () => desktop().migrateBrowserExport(requestId));

/* ------------------------------------------------------------ both hosts */

export async function getAppPreferences(): Promise<Partial<Preferences>> {
  return api ? api.getPreferences() : (loadPreferences() as Partial<Preferences>);
}

export async function saveAppPreferences(patch: Partial<Preferences>): Promise<void> {
  if (api) {
    await api.savePreferences(patch);
    return;
  }
  savePreferences({ ...loadPreferences(), ...patch } as ValorPreferences);
}

export async function clearAppWallpaper(): Promise<void> {
  if (api) await api.clearWallpaper();
  else await clearStoredWallpaper();
}

export async function recordListeningSegment(segment: ListeningSegment): Promise<void> {
  if (api) await api.recordSegment(segment); // the browser build keeps no listening history
}

export function flushListeningSegment(segment: ListeningSegment): void {
  if (api) api.flushSegment(segment);
}

export async function getAppListeningStats(): Promise<ListeningStats | null> {
  return api ? api.getListeningStats() : null;
}

/* --------------------------------------------------- browser-only export */

interface DirHandle {
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(data: Blob | string): Promise<void>; close(): Promise<void> }> }>;
}

const extFor = (mime: string | undefined, fileName: string, fallback: string) => {
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(fileName)?.[1];
  if (fromName) return fromName.toLowerCase();
  if (mime?.includes('png')) return 'png';
  if (mime?.includes('webp')) return 'webp';
  return fallback;
};

export const canExportBrowserLibrary = () => 'showDirectoryPicker' in window;

/**
 * Writes the browser library into a folder the user picks: audio/, covers/,
 * wallpaper/ and valor-export.json. The manifest is written last, so an
 * interrupted export is never mistaken for a complete one. IndexedDB is only read.
 */
export async function exportBrowserLibrary(onProgress: (done: number, total: number) => void): Promise<{ folderName: string; tracks: number } | null> {
  const picker = (window as unknown as { showDirectoryPicker?: (o: object) => Promise<DirHandle> }).showDirectoryPicker;
  if (!picker) throw new Error('This browser cannot write folders. Use a current version of Chrome or Edge to export.');
  let parent: DirHandle;
  try {
    parent = await picker({ mode: 'readwrite' });
  } catch {
    return null; // user cancelled the picker
  }
  const folderName = `valor-export-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;
  const root = await parent.getDirectoryHandle(folderName, { create: true });
  const write = async (dir: DirHandle, name: string, data: Blob | string) => {
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(data);
    await w.close();
  };
  const audioDir = await root.getDirectoryHandle('audio', { create: true });
  const coverDir = await root.getDirectoryHandle('covers', { create: true });

  const records = await getAllStoredTracks();
  const tracks = [];
  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    onProgress(i, records.length);
    const audioName = `${i + 1}.${extFor(r.mimeType, r.fileName, 'mp3')}`;
    await write(audioDir, audioName, r.audioBlob);
    let coverFile: string | undefined;
    if (r.coverBlob) {
      coverFile = `covers/${i + 1}.${extFor(r.coverMimeType, '', 'jpg')}`;
      await write(coverDir, coverFile.slice('covers/'.length), r.coverBlob);
    }
    tracks.push({
      fileName: r.fileName, title: r.title, artist: r.artist, album: r.album,
      durationSec: r.durationSec, addedAt: r.addedAt,
      audioFile: `audio/${audioName}`, coverFile, coverMimeType: r.coverMimeType,
    });
  }
  const wp = await getStoredWallpaper();
  let wallpaper: { file: string; fileName: string } | null = null;
  if (wp) {
    const name = `wallpaper.${extFor(wp.mimeType, wp.fileName, wp.kind === 'video' ? 'mp4' : 'jpg')}`;
    await write(await root.getDirectoryHandle('wallpaper', { create: true }), name, wp.blob);
    wallpaper = { file: `wallpaper/${name}`, fileName: wp.fileName };
  }
  await write(root, 'valor-export.json', JSON.stringify({
    format: 'valor-browser-export', version: 2, exportedAt: new Date().toISOString(),
    tracks, wallpaper, preferences: loadPreferences(),
  }, null, 2));
  onProgress(records.length, records.length);
  return { folderName, tracks: records.length };
}

export type { TrackRow as DesktopTrack };
