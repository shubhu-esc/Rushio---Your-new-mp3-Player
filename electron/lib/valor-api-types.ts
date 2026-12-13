/**
 * Shared, typed surface between the Electron main process (preload bridge) and
 * the React renderer. Interfaces only: the runtime bridge lives in
 * electron/preload.ts and the renderer consumes `window.valorAPI`.
 *
 * The renderer never passes file paths to the main process. Every file or
 * folder Valor reads is chosen through a native dialog opened by the main
 * process itself.
 */

export interface TrackRow {
  id: string;
  /** Absolute path of Valor's managed copy (or a legacy linked file). */
  filePath: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  mimeType: string;
  fileSize: number;
  addedAt: number;
  hasCover: boolean;
  /** True when the file is a copy Valor made inside its managed folder. */
  isManaged: boolean;
  isAvailable: boolean;
}

export interface ImportResult {
  imported: number;
  duplicates: number;
  unsupported: number;
  failed: number;
  cancelled: boolean;
  errors: string[];
}

export interface Preferences {
  themeId: string;
  contrastMode: string;
  stillOverride: boolean | null;
  wallpaperDimming: number; // 0-100
  panelOpacity: number; // 40-100
  density: 'compact' | 'comfortable';
  accentColor: string | null;
  volume: number; // 0-1
}

export interface WallpaperInfo {
  kind: 'image' | 'video';
  fileName: string;
  /** Changes whenever the wallpaper changes, for cache-busting valor:// URLs. */
  version: number;
  /** The managed copy no longer exists on disk. */
  missing: boolean;
}

export interface AppInfo {
  version: string;
  libraryFolder: string;
  defaultLibraryFolder: string;
  dataFolder: string;
  databasePath: string;
  coverCacheFolder: string;
}

export interface ListeningSegment {
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  trackAlbum: string;
  startedAt: string; // ISO-8601
  endedAt: string; // ISO-8601
  durationSec: number; // audio seconds actually played
}

export interface ListeningStats {
  todaySec: number;
  weekSec: number; // Monday to Sunday, local calendar
  monthSec: number;
  totalSec: number;
  /** Last 7 local days, oldest first. */
  days: Array<{ date: string; label: string; seconds: number }>;
  topTracks: Array<{
    trackId: string;
    title: string;
    artist: string;
    album: string;
    seconds: number;
  }>;
}

export interface MigrationResult extends ImportResult {
  total: number;
  wallpaper: boolean;
  preferences: boolean;
  /** True only when every track was imported or already present and nothing was cancelled. */
  complete: boolean;
}

export interface ProgressEvent {
  requestId: string;
  current: number;
  total: number;
  fileName: string;
}

export interface RemoveTrackResult {
  removed: boolean;
  deletedCopy: boolean;
  cancelled: boolean;
  error?: string;
}

export interface ValorAPI {
  getAppInfo: () => Promise<AppInfo>;
  /** Opens a folder dialog; returns updated info, or null if cancelled. */
  chooseLibraryFolder: () => Promise<AppInfo | null>;
  openLibraryFolder: () => Promise<void>;

  getTracks: () => Promise<TrackRow[]>;
  /** Opens a file dialog and imports the chosen files. Null when cancelled. */
  importFiles: (requestId: string) => Promise<ImportResult | null>;
  /** Opens a folder dialog and imports the folder recursively. Null when cancelled. */
  importFolder: (requestId: string) => Promise<ImportResult | null>;
  cancelOperation: (requestId: string) => void;
  /** Asks for confirmation in a native dialog, then removes the entry (and optionally Valor's copy). */
  removeTrack: (id: string) => Promise<RemoveTrackResult>;
  /** Opens a file dialog to replace a missing track's file. */
  relinkTrack: (id: string) => Promise<boolean>;
  updateDuration: (id: string, durationSec: number) => Promise<void>;

  getPreferences: () => Promise<Preferences>;
  savePreferences: (patch: Partial<Preferences>) => Promise<Preferences>;

  getWallpaper: () => Promise<WallpaperInfo | null>;
  /** Opens a file dialog, copies the file into the Wallpapers folder. Null when cancelled. */
  chooseWallpaper: () => Promise<{ wallpaper: WallpaperInfo | null; error?: string } | null>;
  clearWallpaper: () => Promise<void>;

  recordSegment: (segment: ListeningSegment) => Promise<void>;
  /** Synchronous variant used while the window is closing. */
  flushSegment: (segment: ListeningSegment) => boolean;
  getListeningStats: () => Promise<ListeningStats>;

  /** Opens dialogs to choose a browser export folder and confirm the destination. Null when cancelled. */
  migrateBrowserExport: (requestId: string) => Promise<MigrationResult | null>;

  onProgress: (listener: (event: ProgressEvent) => void) => () => void;
}
