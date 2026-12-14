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
  /** Album grouping key (album + artist, case-insensitive). */
  albumKey: string;
  durationSec: number;
  mimeType: string;
  fileSize: number;
  addedAt: number;
  /** End of the latest real listening segment (ms), or null if never played. */
  lastPlayedAt: number | null;
  /** The file itself has embedded art. */
  hasCover: boolean;
  /** Album-level artwork URL (override or embedded), null when the album has none. */
  artUrl: string | null;
  artSource: 'override' | 'embedded' | 'none';
  isFavorite: boolean;
  /** Import source: the imported folder's name, "Individual imports", "YouTube", "Spotify · <list>"… */
  importGroup: string;
  /** Only set when the user entered them in the metadata editor. */
  year: string | null;
  genre: string | null;
  trackNo: number | null;
  /** Per-track volume adjustment in dB (volume leveling); null = none. */
  gainDb: number | null;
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
  /** Extra information for the user, e.g. a Spotify playlist that was only partly readable. */
  note?: string;
  /** Per-file outcome (file name only, never the path). */
  files?: Array<{ name: string; status: 'imported' | 'duplicate' | 'unsupported' | 'failed'; message?: string }>;
}

export interface Preferences {
  themeId: string;
  contrastMode: string;
  stillOverride: boolean | null;
  wallpaperDimming: number; // 0-100
  panelOpacity: number; // 40-100
  density: 'compact' | 'comfortable';
  accentColor: string | null;
  vinylColor: string | null;
  volume: number; // 0-1
  /** 6-band equalizer: on/off, preset id (or 'custom') and band gains in dB (-12..12). */
  equalizer: { enabled: boolean; preset: string; gains: number[] };
  /** Volume leveling (ReplayGain + per-track adjustment) and crossfade on automatic track changes (0 = off). */
  playback: { leveling: boolean; crossfadeSec: number };
  /** Songs whose language the user set by hand (track id -> language); others are guessed. */
  trackLanguages: Record<string, 'nepali' | 'english' | 'hindi'>;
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

export interface PlaylistImportResult {
  playlistId: string;
  name: string;
  matched: number;
  /** Entries that could not be resolved to a library song, as written in the file. */
  unmatched: string[];
}

export interface RemoveTrackResult {
  removed: boolean;
  deletedCopy: boolean;
  cancelled: boolean;
  error?: string;
  /** Set when only the library entry was removed; pass to undoRemoveTrack within 2 minutes. */
  undoToken?: string;
}

export type MetadataField = 'title' | 'artist' | 'album' | 'year' | 'genre' | 'trackNo' | 'gainDb';

export interface TrackDetails {
  format?: string;
  codec?: string;
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
  bitrateKbps?: number;
  bitrateKind?: 'constant' | 'average';
  fileSize?: number;
  filePath: string;
  isManaged: boolean;
  available: boolean;
  replayGainDb?: number;
  replayGainPeak?: number;
}
export interface TrackMetadata {
  /** The user's corrections; null = not edited. */
  edits: Record<MetadataField, string | number | null>;
  /** What revert goes back to: imported title/artist/album, and year/genre/track number from the file's tags. */
  original: Record<MetadataField, string | number | null>;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

/** Queue and position, restored after a restart. */
export interface PlayerState {
  items: string[];
  index: number;
  /** Queue order before shuffle was turned on, restored when it is turned off. */
  original: string[] | null;
  shuffle: boolean;
  repeat: RepeatMode;
  positionSec: number;
}

/** Optional Spotify sign-in, used only to read whole playlists. Tokens never reach the UI. */
export interface SpotifyStatus {
  clientId: string;
  connected: boolean;
  account: string | null;
  /** Must be added exactly as a Redirect URI in the user's Spotify developer app. */
  redirectUri: string;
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
  /** Downloads a YouTube video, or every video of a playlist link, as MP3 with the user's yt-dlp + ffmpeg and imports it. Cancel with cancelOperation. */
  downloadYouTube: (requestId: string, url: string) => Promise<ImportResult>;
  /** Spotify song/album/playlist: reads the track list and downloads matching audio from YouTube. */
  downloadSpotify: (requestId: string, link: string) => Promise<ImportResult>;
  /** Paths of files dropped on the window (from getPathForFile), through the normal importer. */
  importPaths: (requestId: string, paths: string[]) => Promise<ImportResult>;
  /** The real path of a dropped File (Electron webUtils); '' for non-file items. */
  getPathForFile: (file: File) => string;
  undoRemoveTrack: (token: string) => Promise<{ restored: boolean; error?: string }>;
  getTrackMetadata: (trackId: string) => Promise<TrackMetadata>;
  /** null for a field reverts it. Audio files are never modified. */
  saveTrackMetadata: (trackId: string, edits: Partial<Record<MetadataField, string | number | null>>) => Promise<boolean>;
  getTrackDetails: (trackId: string) => Promise<TrackDetails>;
  /** ReplayGain from the file's tags (read once per session); null when untagged or unreadable. */
  getReplayGain: (trackId: string) => Promise<{ gainDb: number; peak: number | null } | null>;
  /** Lyrics from the file, a .lrc next to it, or LRCLIB; null when none were found. */
  getLyrics: (trackId: string) => Promise<{ text: string; source: 'file' | 'lrc' | 'online' } | null>;
  exportPlaylist: (playlistId: string) => Promise<{ saved: boolean; path?: string; count?: number }>;
  importPlaylist: () => Promise<PlaylistImportResult | null>;
  getCloseToTray: () => Promise<boolean>;
  setCloseToTray: (on: boolean) => Promise<boolean>;
  /** Tray menu commands: 'playPause' | 'next'. */
  onTrayAction: (listener: (action: string) => void) => () => void;
  getSpotifyStatus: () => Promise<SpotifyStatus>;
  /** Opens Spotify's sign-in page in the browser and waits (up to 5 minutes) for approval. */
  connectSpotify: (clientId: string) => Promise<SpotifyStatus>;
  cancelSpotifyConnect: () => Promise<void>;
  disconnectSpotify: () => Promise<SpotifyStatus>;
  cancelOperation: (requestId: string) => void;
  /** Asks for confirmation in a native dialog, then removes the entry (and optionally Valor's copy). */
  removeTrack: (id: string) => Promise<RemoveTrackResult>;
  /** Opens a file dialog to replace a missing track's file. */
  relinkTrack: (id: string) => Promise<boolean>;
  updateDuration: (id: string, durationSec: number) => Promise<void>;
  setFavorite: (id: string, favorite: boolean) => Promise<void>;
  /** Opens an image dialog and sets it as the album's artwork. False when cancelled. Never touches music files. */
  chooseAlbumArt: (albumKey: string) => Promise<boolean>;
  resetAlbumArt: (albumKey: string) => Promise<void>;
  /** Album artwork of a track as a data: URL (for Windows media controls), or null. */
  getArtworkDataUrl: (trackId: string) => Promise<string | null>;

  getPlaylists: () => Promise<Playlist[]>;
  createPlaylist: (name: string) => Promise<string>;
  renamePlaylist: (id: string, name: string) => Promise<void>;
  deletePlaylist: (id: string) => Promise<void>;
  setPlaylistTracks: (id: string, trackIds: string[]) => Promise<void>;

  getPlayerState: () => Promise<PlayerState | null>;
  savePlayerState: (state: PlayerState) => Promise<void>;
  /** Synchronous variant used while the window is closing. */
  savePlayerStateSync: (state: PlayerState) => void;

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
