import {
  clearStoredWallpaper,
  getAllStoredTracks,
  getStoredWallpaper,
  loadPreferences,
  savePreferences,
  type ValorPreferences,
} from './valorDb';
import type {
  ListeningStats,
  Preferences,
  TrackRow,
  ValorAPI,
  ImportBrowserExportResult,
} from '../../electron/lib/valor-api-types';
import { formatTime } from '../data/mockLibrary';

/**
 * Storage service for Valor.
 *
 * The React views never touch IndexedDB, the filesystem, or Electron IPC
 * directly. They call this service, which adapts to the host:
 *
 *  * Electron desktop: typed IPC through `window.valorAPI` (main process owns
 *    the SQLite database, file dialogs, and filesystem access). Audio, cover
 *    art, and wallpapers are addressed through the app-controlled `valor://`
 *    protocol -- full media files never enter IndexedDB or userData.
 *  * Browser (existing build): unchanged IndexedDB + localStorage behavior via
 *    valorDb.ts, so the browser build and its data are preserved.
 */

const isElectron =
  typeof window !== 'undefined' && !!(window as unknown as { valorAPI?: ValorAPI }).valorAPI;
const api = (window as unknown as { valorAPI?: ValorAPI }).valorAPI;

export { isElectron };

export function nextRequestId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/* ---------------------------------------------------------------- tracks */

export interface LibraryTrack {
  id: string;
  source: 'imported' | 'mock';
  fileName: string;
  filePath?: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  durationLabel: string;
  mimeType: string;
  fileSize: number;
  lastModified: number;
  addedAt: number;
  coverUrl?: string;
  audioUrl?: string;
  isAvailable: boolean;
}

export function trackDurationLabel(sec: number): string {
  return sec > 0 ? formatTime(sec) : '--:--';
}

function electronTrackUrl(track: TrackRow): string {
  return `valor://track/audio/${encodeURIComponent(track.filePath)}`;
}

function electronCoverUrl(trackId: string): string {
  return `valor://cover/${trackId}`;
}

export async function getLibraryTracks(): Promise<LibraryTrack[]> {
  if (isElectron && api) {
    const { tracks } = await api.getTracks();
    return tracks.map((track) => ({
      id: track.id,
      source: 'imported' as const,
      fileName: track.fileName,
      filePath: track.filePath,
      title: track.title,
      artist: track.artist,
      album: track.album,
      durationSec: track.durationSec,
      durationLabel: trackDurationLabel(track.durationSec),
      mimeType: track.mimeType,
      fileSize: track.fileSize,
      lastModified: track.lastModified,
      addedAt: track.addedAt,
      coverUrl: track.coverPath ? electronCoverUrl(track.id) : undefined,
      audioUrl: track.filePath ? electronTrackUrl(track) : undefined,
      isAvailable: track.isAvailable,
    }));
  }

  // Browser path: unchanged IndexedDB behavior.
  const records = await getAllStoredTracks();
  return records.map((record) => {
    let coverUrl: string | undefined;
    if (record.coverBlob) {
      coverUrl = URL.createObjectURL(record.coverBlob);
    }
    return {
      id: record.id,
      source: 'imported' as const,
      fileName: record.fileName,
      title: record.title,
      artist: record.artist,
      album: record.album,
      durationSec: record.durationSec,
      durationLabel: trackDurationLabel(record.durationSec),
      mimeType: record.mimeType,
      fileSize: record.fileSize,
      lastModified: record.lastModified,
      addedAt: record.addedAt,
      coverUrl,
      audioUrl: URL.createObjectURL(record.audioBlob),
      isAvailable: true,
    };
  });
}

export async function pickAudioFiles(): Promise<string[]> {
  if (isElectron && api) {
    const { filePaths } = await api.pickAudioFiles();
    return filePaths;
  }
  return [];
}

export async function pickFile(accept: string): Promise<string[]> {
  if (isElectron && api) {
    const { filePaths } = await api.pickFile(accept);
    return filePaths;
  }
  return [];
}

export async function pickFolder(): Promise<string | null> {
  if (isElectron && api) {
    const { folderPath } = await api.pickFolder();
    return folderPath;
  }
  return null;
}

export async function pickWallpaper(): Promise<{ filePath: string; kind: 'image' | 'video'; fileName: string } | null> {
  if (isElectron && api) {
    const result = await api.pickWallpaper();
    if (!result.filePath || !result.kind || !result.fileName) return null;
    return { filePath: result.filePath, kind: result.kind, fileName: result.fileName };
  }
  return null;
}

export interface ImportSummary {
  imported: number;
  duplicates: number;
  nonAudio: number;
  failed: number;
  errors: string[];
}

type ImportProgress = { current: number; total: number; fileName: string };

export async function importFiles(
  paths: string[],
  onProgress?: (p: ImportProgress) => void,
  requestId?: string,
): Promise<ImportSummary> {
  if (isElectron && api) {
    return importFilesElectron(paths, requestId ?? nextRequestId('imp'), onProgress);
  }
  return { imported: 0, duplicates: 0, nonAudio: 0, failed: 0, errors: [] };
}

function importFilesElectron(
  paths: string[],
  requestId: string,
  onProgress?: (p: ImportProgress) => void,
): Promise<ImportSummary> {
  return new Promise((resolve) => {
    const unsub = api!.onIpcEvent('import:progress', (p) =>
      onProgress?.(p as ImportProgress),
    );
    void api!
      .importFiles({ paths, requestId })
      .then((result) => {
        unsub();
        resolve(result as unknown as ImportSummary);
      })
      .catch((err) => {
        unsub();
        resolve({
          imported: 0,
          duplicates: 0,
          nonAudio: 0,
          failed: 1,
          errors: [err instanceof Error ? err.message : 'Import failed.'],
        });
      });
  });
}

export async function importFolder(
  folderPath: string,
  onProgress?: (p: ImportProgress) => void,
  requestId?: string,
): Promise<ImportSummary> {
  if (isElectron && api) {
    return new Promise((resolve) => {
      const unsub = api!.onIpcEvent('import:progress', (p) =>
        onProgress?.(p as ImportProgress),
      );
      void api
        .importFolder({ folderPath, requestId: requestId ?? nextRequestId('impf') })
        .then((result) => {
          unsub();
          resolve(result as unknown as ImportSummary);
        })
        .catch((err) => {
          unsub();
          resolve({
            imported: 0,
            duplicates: 0,
            nonAudio: 0,
            failed: 1,
            errors: [err instanceof Error ? err.message : 'Folder import failed.'],
          });
        });
    });
  }
  return { imported: 0, duplicates: 0, nonAudio: 0, failed: 0, errors: [] };
}

export async function cancelOperation(requestId: string): Promise<void> {
  if (isElectron && api) {
    api.cancelOperation(requestId);
  }
}

export async function removeLibraryTrack(id: string): Promise<boolean> {
  if (isElectron && api) {
    const { removed } = await api.removeTrack({ id });
    return removed;
  }
  return false;
}

export async function locateLibraryTrack(id: string): Promise<string | null> {
  if (isElectron && api) {
    const { filePath } = await api.locateTrack({ id });
    return filePath ?? null;
  }
  return null;
}

export async function updateTrackDuration(id: string, durationSec: number): Promise<boolean> {
  if (isElectron && api) {
    const { ok } = await api.updateDuration({ id, durationSec });
    return ok;
  }
  return false;
}

/* ------------------------------------------------------------- preferences */

export async function getAppPreferences(): Promise<Preferences> {
  if (isElectron && api) {
    const { preferences } = await api.getPreferences();
    return preferences;
  }
  return (loadPreferences() as unknown) as Preferences;
}

export async function saveAppPreferences(patch: Partial<Preferences>): Promise<Preferences> {
  if (isElectron && api) {
    const { preferences } = await api.savePreferences({ patch });
    return preferences;
  }
  const current = (loadPreferences() as unknown) as Preferences;
  const next = { ...current, ...patch };
  savePreferences(next as ValorPreferences);
  return next;
}

/* ------------------------------------------------------------- wallpaper */

export async function getAppWallpaper(): Promise<{
  url: string | null;
  kind: 'image' | 'video';
  fileName: string | null;
} | null> {
  if (isElectron && api) {
    const { wallpaper } = await api.getWallpaper();
    if (!wallpaper?.filePath) return null;
    return {
      url: `valor://wallpaper`,
      kind: wallpaper.kind,
      fileName: wallpaper.fileName ?? null,
    };
  }
  const stored = await getStoredWallpaper();
  if (!stored) return null;
  const url = URL.createObjectURL(stored.blob);
  return { url, kind: stored.kind, fileName: stored.fileName };
}

export async function saveAppWallpaper(filePath: string): Promise<boolean> {
  if (isElectron && api) {
    const { ok } = await api.saveWallpaper({ filePath });
    return ok;
  }
  return false;
}

export async function clearAppWallpaper(): Promise<void> {
  if (isElectron && api) {
    await api.clearWallpaper();
    return;
  }
  await clearStoredWallpaper();
}

/* ------------------------------------------------------------- listening */

export async function recordListeningSegment(segment: {
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  trackAlbum: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
}): Promise<void> {
  if (isElectron && api) {
    await api.recordSegment(segment);
  }
}

export async function getAppListeningStats(): Promise<ListeningStats> {
  if (isElectron && api) {
    const { stats } = await api.getListeningStats();
    return stats;
  }
  return {
    todaySec: 0,
    weekSec: 0,
    monthSec: 0,
    totalSec: 0,
    topTracks: [],
  };
}

/* ------------------------------------------------------------- migration */

export async function importBrowserLibrary(
  jsonPath: string,
  destinationFolder: string,
  onProgress?: (p: ProgressEvent) => void,
  requestId?: string,
): Promise<ImportBrowserExportResult> {
  if (isElectron && api) {
    const unsub = api.onIpcEvent('migration:progress', (p) => onProgress?.(p as ProgressEvent));
    try {
      return (await api.importBrowserExport({
        jsonPath,
        destinationFolder,
        requestId: requestId ?? nextRequestId('mig'),
      })) as ImportBrowserExportResult;
    } finally {
      unsub();
    }
  }
  return {
    imported: 0,
    duplicates: 0,
    failed: 0,
    errors: ['Desktop build required for migration.'],
    wallpaper: false,
    preferences: false,
  };
}

export interface ProgressEvent {
  current: number;
  total: number;
  fileName: string;
}

/* ------------------------------------------------------------- browser-only export */

export async function exportBrowserLibrary(): Promise<Blob | null> {
  if (isElectron) return null;
  const records = await getAllStoredTracks();
  const wallpaper = await getStoredWallpaper();
  const prefs = loadPreferences();
  const tracks = await Promise.all(
    records.map(async (record) => ({
      id: record.id,
      fileName: record.fileName,
      title: record.title,
      artist: record.artist,
      album: record.album,
      durationSec: record.durationSec,
      mimeType: record.mimeType,
      fileSize: record.fileSize,
      lastModified: record.lastModified,
      addedAt: record.addedAt,
      fingerprint: record.fingerprint,
      audioBlob: record.audioBlob ? await arrayBufferToBase64(record.audioBlob) : undefined,
      coverBlob: record.coverBlob ? await arrayBufferToBase64(record.coverBlob) : undefined,
      coverMimeType: record.coverMimeType,
    })),
  );
  const exportData = {
    exportVersion: 1,
    exportedAt: Date.now(),
    tracks,
    wallpaper: wallpaper
      ? {
          fileName: wallpaper.fileName,
          kind: wallpaper.kind,
          mimeType: wallpaper.mimeType,
          fileSize: wallpaper.fileSize,
          updatedAt: wallpaper.updatedAt,
          blob: await arrayBufferToBase64(wallpaper.blob),
        }
      : undefined,
    preferences: prefs,
  };
  return new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
}

async function arrayBufferToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
