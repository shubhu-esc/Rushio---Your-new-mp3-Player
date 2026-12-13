/**
 * Shared, typed surface between the Electron main process (preload bridge) and
 * the React renderer. These are interfaces only -- the runtime bridge lives in
 * electron/preload.ts and the renderer consumes `window.valorAPI`.
 */

export interface TrackRow {
  id: string;
  source: 'imported';
  filePath: string;
  fileName: string;
  fingerprint: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  mimeType: string;
  fileSize: number;
  lastModified: number;
  addedAt: number;
  updatedAt: number;
  coverPath?: string;
  coverMimeType?: string;
  isAvailable: boolean;
}

export interface ImportResult {
  imported: number;
  duplicates: number;
  nonAudio: number;
  failed: number;
  errors: string[];
}

export interface Preferences {
  themeId: string;
  contrastMode: string;
  stillOverride: boolean | null;
  wallpaperDimming: number; // 0-100
  panelOpacity: number; // 0-100
  density: 'compact' | 'comfortable';
  accentColor?: string | null;
}

export interface WallpaperRow {
  filePath?: string;
  fileName?: string;
  kind: 'image' | 'video';
  mimeType?: string;
  fileSize?: number;
  updatedAt?: number;
}

export interface PickWallpaperResult {
  filePath: string | null;
  kind: 'image' | 'video' | null;
  fileName: string | null;
}

export interface SaveWallpaperResult {
  ok: boolean;
  wallpaper: WallpaperRow | null;
}

export interface ListeningStats {
  todaySec: number;
  weekSec: number;
  monthSec: number;
  totalSec: number;
  topTracks: Array<{
    trackId: string;
    title: string;
    artist: string;
    album: string;
    durationSec: number;
  }>;
}

export interface ImportBrowserExportResult {
  imported: number;
  duplicates: number;
  failed: number;
  errors: string[];
  wallpaper: boolean;
  preferences: boolean;
}

export interface ProgressEvent {
  current: number;
  total: number;
  fileName: string;
}

export interface ValorAPI {
  pickAudioFiles: () => Promise<{ filePaths: string[] }>;
  pickFile: (accept: string) => Promise<{ filePaths: string[] }>;
  pickFolder: () => Promise<{ folderPath: string | null }>;
  pickWallpaper: () => Promise<PickWallpaperResult>;
  getTracks: () => Promise<{ tracks: TrackRow[] }>;
  importFiles: (args: { paths: string[]; requestId: string }) => Promise<ImportResult>;
  importFolder: (args: { folderPath: string; requestId: string }) => Promise<ImportResult>;
  removeTrack: (args: { id: string }) => Promise<{ removed: boolean }>;
  locateTrack: (args: { id: string }) => Promise<{ filePath: string | null }>;
  updateDuration: (args: { id: string; durationSec: number }) => Promise<{ ok: boolean }>;
  getPreferences: () => Promise<{ preferences: Preferences }>;
  savePreferences: (args: { patch: Partial<Preferences> }) => Promise<{ preferences: Preferences }>;
  getWallpaper: () => Promise<{ wallpaper: WallpaperRow | null }>;
  saveWallpaper: (args: { filePath: string }) => Promise<SaveWallpaperResult>;
  clearWallpaper: () => Promise<{ ok: boolean }>;
  recordSegment: (args: {
    trackId: string;
    trackTitle: string;
    trackArtist: string;
    trackAlbum: string;
    startedAt: string;
    endedAt: string;
    durationSec: number;
  }) => Promise<{ ok: boolean }>;
  // Best-effort synchronous flush used on app shutdown (beforeunload).
  flushListening: (args: {
    trackId: string;
    trackTitle: string;
    trackArtist: string;
    trackAlbum: string;
    startedAt: string;
    endedAt: string;
    durationSec: number;
  }) => boolean;
  getListeningStats: () => Promise<{ stats: ListeningStats }>;
  importBrowserExport: (args: {
    jsonPath: string;
    destinationFolder: string;
    requestId: string;
  }) => Promise<ImportBrowserExportResult>;
  cancelOperation: (requestId: string) => void;
  onIpcEvent: (channel: string, listener: (payload: unknown) => void) => () => void;
}
