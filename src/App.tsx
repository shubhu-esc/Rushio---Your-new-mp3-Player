import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseAudioFile } from './audio/metadataParser';
import { CompactPlayer, type PlayerTrackSummary } from './components/CompactPlayer';
import { CoverArt } from './components/CoverArt';
import {
  ArtistIcon,
  CloseIcon,
  DiscIcon,
  HeartIcon,
  HomeIcon,
  RadioIcon,
  MoreIcon,
  MusicNoteIcon,
  PlayIcon,
  PlaylistIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
} from './components/Icons';
import {
  KoiPondBackground,
  type ActiveWallpaper,
} from './components/KoiPondBackground';
import {
  SettingsModal,
  type ContrastMode,
  type ThemeId,
} from './components/SettingsModal';
import { VinylDisc } from './components/VinylDisc';
import { NameDialog, NowPlaying, type SleepTimer } from './components/NowPlaying';
import { RadioPanel, type RadioState } from './components/RadioPanel';
import { loadFavoriteStations, relayUrl, saveFavoriteStations, type Station } from './radio/stations';
import {
  addToQueue,
  clearUpcoming,
  currentId,
  cycleRepeat,
  EMPTY_QUEUE,
  move as moveInQueue,
  playNext,
  prune,
  removeAt,
  setShuffle,
  startQueue,
  step,
  type QueueState,
} from './player/queue';
import {
  formatTime,
  MOCK_ALBUMS,
  MOCK_ARTISTS,
  MOCK_TRACKS,
  type MockTrack,
  type NavSection,
} from './data/mockLibrary';
import {
  clearStoredWallpaper,
  deleteStoredTrack,
  getAllStoredTracks,
  getStoredWallpaper,
  loadPreferences,
  putStoredTracks,
  saveStoredWallpaper,
  type StoredTrackRecord,
} from './storage/valorDb';
import {
  isElectron,
  getDesktopTracks,
  getDesktopWallpaper,
  chooseDesktopWallpaper,
  importFiles as serviceImportFiles,
  importFolder as serviceImportFolder,
  downloadFromYouTube,
  downloadFromSpotify,
  cancelOperation as serviceCancelImport,
  removeLibraryTrack,
  undoRemoveTrack,
  getReplayGain,
  exportPlaylistFile,
  importPlaylistFile,
  importPaths as serviceImportPaths,
  getPathForFile,
  onTrayAction,
  relinkTrack,
  updateTrackDuration,
  getAppPreferences,
  saveAppPreferences,
  clearAppWallpaper,
  recordListeningSegment,
  flushListeningSegment,
  getAppListeningStats,
  getAppInfo,
  chooseLibraryFolder,
  openLibraryFolder,
  migrateBrowserExport,
  exportBrowserLibrary,
  canExportBrowserLibrary,
  nextRequestId,
  mediaUrl,
  wallpaperUrl,
  setTrackFavorite,
  chooseAlbumArt,
  resetAlbumArt,
  getArtworkDataUrl,
  getPlaylists,
  createPlaylist,
  renamePlaylist,
  deletePlaylist,
  setPlaylistTracks,
  getPlayerState,
  savePlayerState,
  type Playlist,
  type AppInfo,
  type DesktopTrack,
  type ImportResult,
  type ListeningStats,
  type MigrationResult,
  type Preferences,
} from './storage/storageService';
import { ListeningDashboard } from './components/ListeningDashboard';
import {
  AUDIO_ACCEPT_ATTR,
  detectWallpaperKind,
  getFileExtension,
  isSupportedAudioFile,
  probeWallpaperFile,
} from './utils/mediaSupport';
import { Equalizer } from './components/Equalizer';
import { FoldersPanel } from './components/FoldersPanel';
import { IncrementalList } from './components/IncrementalList';
import { MetadataEditor } from './components/MetadataEditor';
import { TrackDetails } from './components/TrackDetails';
import { SleepMode } from './components/SleepMode';
import { ChatHelper } from './components/ChatHelper';
import { matchTracks, parseIntent } from './assistant/intent';
import { detectLanguage, LANGUAGES, type SongLanguage } from './library/language';
import { loadLanguageOverrides, setTrackLanguage, useLanguageOverrides } from './library/languagePrefs';
import { buildMixes } from './library/mixes';
import { levelDb, setTrackLevel } from './audio/equalizer';
import { cancelCrossfade, fadeInMain, startTail } from './audio/crossfade';
import { getPlayback, loadPlayback, setPlayback, usePlayback } from './audio/playbackPrefs';
import './App.css';

interface LibraryTrack extends PlayerTrackSummary {
  albumId: string;
  artistId: string;
  codecTag: string;
  fileName?: string;
  isAvailable?: boolean;
  filePath?: string;
  isFavorite: boolean;
  addedAt: number;
  lastPlayedAt: number | null;
  artSource: 'override' | 'embedded' | 'none';
  importGroup?: string;
}

interface LibraryAlbum {
  id: string;
  source: 'imported' | 'mock';
  title: string;
  artistId: string;
  artistName: string;
  year: string;
  trackCount: number;
  artworkVariant: MockTrack['artworkVariant'];
  accentHex: string;
  coverUrl?: string;
}

interface LibraryArtist {
  id: string;
  source: 'imported' | 'mock';
  name: string;
  genre: string;
  albumCount: number;
  trackCount: number;
  artworkVariant: MockTrack['artworkVariant'];
  accentHex: string;
  coverUrl?: string;
}

interface StoredTrackBase {
  id: string;
  fingerprint: string;
  fileName: string;
  filePath?: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  mimeType: string;
  fileSize: number;
  lastModified: number;
  addedAt: number;
  coverUrl?: string;
  audioUrl?: string;
  coverBlob?: Blob;
  audioBlob?: Blob;
  isAvailable?: boolean;
  albumKey?: string;
  isFavorite?: boolean;
  lastPlayedAt?: number | null;
  artSource?: 'override' | 'embedded' | 'none';
  importGroup?: string;
  gainDb?: number | null;
}

interface ImportedTrackView {
  record: StoredTrackBase;
  coverUrl?: string;
}

function tracksToViews(tracks: DesktopTrack[]): ImportedTrackView[] {
  return tracks.map((track) => {
    // Album-level art chosen by the main process (override, else the album's embedded cover).
    const cover = track.artUrl ?? undefined;
    return {
      record: {
        id: track.id,
        fingerprint: '',
        fileName: track.fileName,
        filePath: track.filePath,
        title: track.title,
        artist: track.artist,
        album: track.album,
        durationSec: track.durationSec,
        mimeType: track.mimeType,
        fileSize: track.fileSize,
        lastModified: 0,
        addedAt: track.addedAt,
        coverUrl: cover,
        audioUrl: mediaUrl(track.id),
        isAvailable: track.isAvailable,
        albumKey: track.albumKey,
        isFavorite: track.isFavorite,
        lastPlayedAt: track.lastPlayedAt,
        artSource: track.artSource,
        importGroup: track.importGroup,
        gainDb: track.gainDb,
      },
      coverUrl: cover,
    };
  });
}

function summarizeImport(r: ImportResult): string {
  const parts = [`Imported ${r.imported} track${r.imported === 1 ? '' : 's'}`];
  if (r.duplicates) parts.push(`${r.duplicates} duplicate${r.duplicates === 1 ? '' : 's'} skipped`);
  if (r.unsupported) parts.push(`${r.unsupported} unsupported`);
  if (r.failed) parts.push(`${r.failed} failed`);
  if (r.cancelled) parts.push('cancelled');
  return parts.join(' · ');
}

interface ImportProgressState {
  current: number;
  total: number;
  fileName: string;
  /** Single download: show a percentage instead of "n of m". */
  percentOnly?: boolean;
}

interface StatusBanner {
  tone: 'info' | 'error';
  message: string;
  details?: string[];
  action?: { label: string; run: () => void };
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

function buildFingerprint(file: File): string {
  return `${file.name.toLowerCase()}::${file.size}::${file.lastModified}`;
}

function formatCodecTag(fileName: string, mimeType: string): string {
  const ext = getFileExtension(fileName).replace('.', '').toUpperCase();
  if (ext) return ext;
  if (mimeType.includes('mpeg')) return 'MP3';
  if (mimeType.includes('mp4')) return 'M4A';
  if (mimeType.includes('flac')) return 'FLAC';
  if (mimeType.includes('ogg')) return 'OGG';
  if (mimeType.includes('wav')) return 'WAV';
  return 'AUDIO';
}

type SongFilter = 'all' | 'favorites' | 'recent-added' | 'recent-played';
type SortKey = 'library' | 'title' | 'artist' | 'album' | 'duration' | 'added';

interface NameDialogState {
  title: string;
  initial: string;
  confirmLabel: string;
  hint?: string;
  placeholder?: string;
  maxLength?: number;
  onSubmit: (name: string) => void;
}

const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

function makeSlugId(prefix: string, raw: string): string {
  return `${prefix}:${raw.trim().toLowerCase()}`;
}

export function App() {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [isElectronApp] = useState<boolean>(isElectron);
  const [activeNav, setActiveNav] = useState<NavSection>('songs');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);

  // Seed browser preferences synchronously so the theme does not flash on load.
  // Electron preferences are loaded asynchronously in the hydration effect below.
  const browserPrefs = useMemo(
    () =>
      isElectronApp
        ? {}
        : ((loadPreferences() as unknown) as Partial<Preferences>),
    [isElectronApp],
  );

  const [themeId, setThemeId] = useState<ThemeId>(
    (browserPrefs.themeId ?? 'deep-moss') as ThemeId,
  );
  const [contrastMode, setContrastMode] = useState<ContrastMode>(
    (browserPrefs.contrastMode ?? 'standard') as ContrastMode,
  );
  const [stillOverride, setStillOverride] = useState<boolean | null>(
    browserPrefs.stillOverride ?? null,
  );
  const [wallpaperDimming, setWallpaperDimming] = useState<number>(
    browserPrefs.wallpaperDimming ?? 50,
  );
  const [panelOpacity, setPanelOpacity] = useState<number>(
    browserPrefs.panelOpacity ?? 100,
  );
  const [density, setDensity] = useState<'compact' | 'comfortable'>(
    browserPrefs.density ?? 'comfortable',
  );
  const [accentColor, setAccentColor] = useState<string | null>(
    browserPrefs.accentColor ?? null,
  );
  const [vinylColor, setVinylColor] = useState<string | null>(browserPrefs.vinylColor ?? null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importRequestId, setImportRequestId] = useState<string | null>(null);
  const importRequestIdRef = useRef<string | null>(null);
  useEffect(() => {
    importRequestIdRef.current = importRequestId;
  }, [importRequestId]);
  const [migrationProgress, setMigrationProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const [migrationResult, setMigrationResult] = useState<MigrationResult | null>(null);
  const [migrationRequestId, setMigrationRequestId] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [volume, setVolume] = useState<number>(browserPrefs.volume ?? 0.8);
  const radioRef = useRef<HTMLAudioElement>(null);
  const [radioOpen, setRadioOpen] = useState(false);
  const [radioStation, setRadioStation] = useState<Station | null>(null);
  const [radioState, setRadioState] = useState<RadioState>('idle');
  const [favoriteStations, setFavoriteStations] = useState<Station[]>(loadFavoriteStations);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [listeningStats, setListeningStats] = useState<ListeningStats | null>(null);
  const [prefsLoaded, setPrefsLoaded] = useState(!isElectronApp);

  const [importedViews, setImportedViews] = useState<ImportedTrackView[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [importProgress, setImportProgress] = useState<ImportProgressState | null>(null);
  const [statusBanner, setStatusBanner] = useState<StatusBanner | null>(null);
  const [editTrackId, setEditTrackId] = useState<string | null>(null);
  const [detailsTrackId, setDetailsTrackId] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);

  const [customWallpaper, setCustomWallpaper] = useState<ActiveWallpaper | null>(null);
  const [wallpaperNonce, setWallpaperNonce] = useState(0);

  const setCustomWallpaperWithNonce = useCallback(
    (wallpaper: ActiveWallpaper | null) => {
      setCustomWallpaper(wallpaper);
      setWallpaperNonce((n) => n + 1);
    },
    [],
  );
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);

  const [selectedAlbumFilter, setSelectedAlbumFilter] = useState<string | null>(null);
  const [selectedArtistFilter, setSelectedArtistFilter] = useState<string | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<SongLanguage | null>(null);
  const languageOverrides = useLanguageOverrides();

  // One play queue for the whole app; queueRef is updated together with state so
  // handlers that run in the same tick see the latest queue.
  const [queue, setQueue] = useState<QueueState>(EMPTY_QUEUE);
  const queueRef = useRef<QueueState>(EMPTY_QUEUE);
  const commitQueue = useCallback((q: QueueState) => {
    queueRef.current = q;
    setQueue(q);
  }, []);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [songFilter, setSongFilter] = useState<SongFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('library');
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [sleepMode, setSleepMode] = useState(false);
  // Songs tab layout: the compact list, or the earlier glass cards. Remembered on this PC.
  const [listMode, setListModeState] = useState<'list' | 'cards'>(() =>
    localStorage.getItem('valor:listMode') === 'cards' ? 'cards' : 'list',
  );
  const setListMode = (mode: 'list' | 'cards') => {
    localStorage.setItem('valor:listMode', mode);
    setListModeState(mode);
  };
  const [sleepTimer, setSleepTimer] = useState<SleepTimer>(null);
  const sleepTimerRef = useRef<SleepTimer>(null);
  const [nameDialog, setNameDialog] = useState<NameDialogState | null>(null);
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const pendingSeekRef = useRef<{ id: string; sec: number } | null>(null);
  const playerRestoredRef = useRef(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** Saves the queue and position (restored on next launch, without autoplay). Reads refs only. */
  const persistPlayer = useCallback((sync = false) => {
    if (!playerRestoredRef.current) return; // never overwrite the saved state before it was restored
    const audio = audioRef.current;
    const positionSec = pendingSeekRef.current?.sec ?? (audio?.getAttribute('src') ? audio.currentTime : 0);
    savePlayerState({ ...queueRef.current, positionSec }, sync);
  }, []);
  const activeAudioUrlRef = useRef<string | null>(null);
  const wallpaperUrlRef = useRef<string | null>(null);
  const coverUrlsRef = useRef<string[]>([]);
  // Tracks the listening segment currently in progress. Only real playback time
  // counts: pauses, seek jumps, and play-button clicks without audio are not
  // recorded as listening time.
  const listeningRef = useRef<{
    trackId: string;
    title: string;
    artist: string;
    album: string;
    startedAt: string;
    playedSec: number;
    lastPos: number;
  } | null>(null);

  const stillBackground = stillOverride ?? prefersReducedMotion;

  // Enable directory attribute on folder input cleanly
  useEffect(() => {
    const input = folderInputRef.current;
    if (!input) return;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
  }, []);

  // Apply + persist appearance preferences
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', themeId);
    root.setAttribute('data-contrast', contrastMode);
    root.setAttribute('data-density', density);
    root.style.setProperty('--panel-opacity', String(panelOpacity / 100));
    root.style.setProperty('--wallpaper-dimming', String(wallpaperDimming / 100));
    // A custom accent replaces the theme's whole accent family, not just one token.
    const accentVars: Record<string, string> = accentColor
      ? {
          '--accent-custom': accentColor,
          '--accent-primary': accentColor,
          '--accent-bright': `color-mix(in srgb, ${accentColor} 78%, white)`,
          '--accent-gradient': `linear-gradient(135deg, color-mix(in srgb, ${accentColor} 80%, white) 0%, color-mix(in srgb, ${accentColor} 82%, black) 100%)`,
          '--accent-glow': `color-mix(in srgb, ${accentColor} 34%, transparent)`,
          '--border-accent': `color-mix(in srgb, ${accentColor} 65%, transparent)`,
        }
      : { '--accent-custom': '', '--accent-primary': '', '--accent-bright': '', '--accent-gradient': '', '--accent-glow': '', '--border-accent': '' };
    if (vinylColor) {
      root.style.setProperty('--vinyl-body', vinylColor);
      root.style.setProperty('--vinyl-body-dark', `color-mix(in srgb, ${vinylColor} 55%, black)`);
    } else {
      root.style.removeProperty('--vinyl-body');
      root.style.removeProperty('--vinyl-body-dark');
    }
    for (const [name, value] of Object.entries(accentVars)) {
      if (value) root.style.setProperty(name, value);
      else root.style.removeProperty(name);
    }
    if (audioRef.current) audioRef.current.volume = volume;
    if (radioRef.current) radioRef.current.volume = volume;
    // Never write defaults over saved settings before they have been loaded.
    if (!prefsLoaded) return;
    const timer = window.setTimeout(() => {
      void saveAppPreferences({
        themeId,
        contrastMode,
        stillOverride,
        wallpaperDimming,
        panelOpacity,
        density,
        accentColor,
        vinylColor,
        volume,
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    themeId,
    contrastMode,
    stillOverride,
    wallpaperDimming,
    panelOpacity,
    density,
    accentColor,
    vinylColor,
    volume,
    prefsLoaded,
  ]);

  useEffect(() => {
    const dock = document.querySelector<HTMLElement>('.compact-player');
    if (!dock) return;
    const ro = new ResizeObserver(() => {
      // Player height + its 20px bottom offset + a small gap: rows scroll above this band, never under the player.
      const band = dock.offsetHeight + 32;
      document.documentElement.style.setProperty('--dock-band', `${band}px`);
      document.documentElement.style.setProperty('--dock-space', `${band + 16}px`);
    });
    ro.observe(dock);
    return () => ro.disconnect();
  }, []);

  // Startup milestones for timing (read with performance.getEntriesByType('mark')); no runtime cost.
  useEffect(() => {
    performance.mark('valor:first-render');
    loadPlayback();
    loadLanguageOverrides();
  }, []);

  /* ----- volume leveling: ReplayGain from the file (read once, cached) + the user's per-track adjustment */
  const playback = usePlayback();
  const selectedTrackIdRef = useRef<string | null>(null);
  const replayGainRef = useRef(new Map<string, { gainDb: number; peak: number | null } | null>());
  const gainOf = useCallback((id: string) => importedViews.find((v) => v.record.id === id)?.record.gainDb ?? null, [importedViews]);
  /** Applies the level for a track now if its ReplayGain is known, else as soon as it has been read. */
  const applyLevel = useCallback(
    (id: string | null) => {
      const audio = audioRef.current;
      if (!audio || !id) return;
      if (!getPlayback().leveling) {
        setTrackLevel(audio, 0, false);
        return;
      }
      const cache = replayGainRef.current;
      if (cache.has(id) || !isElectronApp) {
        setTrackLevel(audio, levelDb(cache.get(id), gainOf(id)), true);
        return;
      }
      void getReplayGain(id).then((rg) => {
        cache.set(id, rg);
        if (selectedTrackIdRef.current === id) setTrackLevel(audio, levelDb(rg, gainOf(id)), true);
      });
    },
    [gainOf, isElectronApp],
  );
  /** Reads the next song's ReplayGain ahead of time so a crossfade starts at the right level. */
  const prefetchLevel = useCallback(
    (id: string | null | undefined) => {
      if (id && isElectronApp && getPlayback().leveling && !replayGainRef.current.has(id)) {
        void getReplayGain(id).then((rg) => replayGainRef.current.set(id, rg));
      }
    },
    [isElectronApp],
  );
  /** Set while the main element switches tracks for a crossfade (its pause/seek events are not user actions). */
  const crossfadeSwitchRef = useRef(false);
  const crossfadeFromRef = useRef<string | null>(null);
  useEffect(() => {
    if (!libraryLoading) performance.mark('valor:library-ready');
  }, [libraryLoading]);

  // Hydrate preferences, library, and wallpaper on startup.
  // Electron: SQLite-backed service (paths only, no media blobs in IndexedDB).
  // Browser: unchanged IndexedDB + localStorage behavior via valorDb.
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      try {
        let nextViews: ImportedTrackView[];
        let wallpaper: ActiveWallpaper | null = null;

        const prefs: Partial<Preferences> = isElectronApp
          ? await getAppPreferences()
          : ((browserPrefs as unknown) as Partial<Preferences>);

        if (!cancelled) {
          setThemeId((prefs.themeId ?? 'deep-moss') as ThemeId);
          setContrastMode((prefs.contrastMode ?? 'standard') as ContrastMode);
          setStillOverride(prefs.stillOverride ?? null);
          setWallpaperDimming(prefs.wallpaperDimming ?? 50);
          setPanelOpacity(prefs.panelOpacity ?? 100);
          setDensity((prefs.density ?? 'comfortable') as 'compact' | 'comfortable');
          setAccentColor(prefs.accentColor ?? null);
          setVinylColor(prefs.vinylColor ?? null);
          setVolume(typeof prefs.volume === 'number' ? prefs.volume : 0.8);
          setPrefsLoaded(true);
        }

        if (isElectronApp) {
          const [tracks, storedWallpaper, info, stats, lists] = await Promise.all([
            getDesktopTracks(),
            getDesktopWallpaper(),
            getAppInfo(),
            getAppListeningStats(),
            getPlaylists(),
          ]);
          nextViews = tracksToViews(tracks);
          if (!cancelled) {
            setAppInfo(info);
            setListeningStats(stats);
            setPlaylists(lists);
          }
          if (storedWallpaper?.missing) {
            setWallpaperError(
              `The saved wallpaper "${storedWallpaper.fileName}" is missing from Valor's Wallpapers folder, so the default pond is shown.`,
            );
          } else if (storedWallpaper) {
            wallpaper = {
              url: wallpaperUrl(storedWallpaper),
              kind: storedWallpaper.kind,
              fileName: storedWallpaper.fileName,
            };
          }
        } else {
          // Browser: unchanged IndexedDB behavior with blob URLs.
          const [storedTracks, storedWallpaper] = await Promise.all([
            getAllStoredTracks(),
            getStoredWallpaper(),
          ]);
          nextViews = storedTracks.map((record) => {
            let coverUrl: string | undefined;
            if (record.coverBlob) {
              coverUrl = URL.createObjectURL(record.coverBlob);
              coverUrlsRef.current.push(coverUrl);
            }
            return { record, coverUrl };
          });
          if (storedWallpaper) {
            const url = URL.createObjectURL(storedWallpaper.blob);
            wallpaperUrlRef.current = url;
            wallpaper = {
              url,
              kind: storedWallpaper.kind,
              fileName: storedWallpaper.fileName,
            };
          }
        }

        if (cancelled) return;

        setImportedViews(nextViews);
        if (wallpaper) {
          wallpaperUrlRef.current = wallpaper.url;
          setCustomWallpaperWithNonce(wallpaper);
        }
      } catch (err) {
        if (!cancelled) {
          setPrefsLoaded(!isElectronApp); // desktop: keep saved settings safe if loading failed
          setStatusBanner({
            tone: 'error',
            message:
              err instanceof Error
                ? `Could not open local storage: ${err.message}`
                : 'Could not open local storage.',
          });
        }
      } finally {
        if (!cancelled) {
          setLibraryLoading(false);
        }
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
      // valor:// protocol URLs and file-served media do not need revocation,
      // but blob URLs from the browser build do.
      if (activeAudioUrlRef.current && !isElectronApp) {
        URL.revokeObjectURL(activeAudioUrlRef.current);
      }
      if (wallpaperUrlRef.current && !isElectronApp) {
        URL.revokeObjectURL(wallpaperUrlRef.current);
      }
      for (const url of coverUrlsRef.current) {
        if (!isElectronApp) {
          URL.revokeObjectURL(url);
        }
      }
      coverUrlsRef.current = [];
    };
  }, [isElectronApp]);

  // Build unified library (real imported tracks, or clearly identified demo fallback when empty)
  const isUsingDemoFallback = importedViews.length === 0;

  const libraryTracks: LibraryTrack[] = useMemo(() => {
    if (!isUsingDemoFallback) {
      // Album-level cover: a track without its own art shows its album's art.
      const albumCovers = new Map<string, string>();
      for (const { record, coverUrl } of importedViews) {
        const key = makeSlugId('album', `${record.album}::${record.artist}`);
        if (coverUrl && !albumCovers.has(key)) albumCovers.set(key, coverUrl);
      }
      return importedViews.map(({ record, coverUrl }) => ({
        id: record.id,
        source: 'imported',
        title: record.title,
        artistId: makeSlugId('artist', record.artist),
        artistName: record.artist,
        albumId: makeSlugId('album', `${record.album}::${record.artist}`),
        albumTitle: record.album,
        durationSec: record.durationSec,
        durationLabel: record.durationSec > 0 ? formatTime(record.durationSec) : '--:--',
        codecTag: formatCodecTag(record.fileName, record.mimeType),
        coverUrl: coverUrl ?? albumCovers.get(makeSlugId('album', `${record.album}::${record.artist}`)),
        audioUrl: record.audioUrl,
        // Imported music never borrows the Valor vinyl logo: no art means the neutral fallback.
        artworkVariant: 'fallback' as const,
        accentHex: '#eb9338',
        fileName: record.fileName,
        isAvailable: record.isAvailable ?? true,
        filePath: record.filePath,
        isFavorite: record.isFavorite ?? false,
        addedAt: record.addedAt,
        lastPlayedAt: record.lastPlayedAt ?? null,
        artSource: record.artSource ?? (coverUrl ? 'embedded' : 'none'),
        importGroup: record.importGroup,
      }));
    }

    return MOCK_TRACKS.map((track) => ({
      id: track.id,
      source: 'mock',
      title: track.title,
      artistId: track.artistId,
      artistName: track.artistName,
      albumId: track.albumId,
      albumTitle: track.albumTitle,
      durationSec: track.durationSec,
      durationLabel: track.durationLabel,
      codecTag: 'DEMO',
      artworkVariant: track.artworkVariant,
      accentHex: track.accentHex,
      isFavorite: false,
      addedAt: 0,
      lastPlayedAt: null,
      artSource: 'none' as const,
    }));
  }, [importedViews, isUsingDemoFallback]);

  const libraryAlbums: LibraryAlbum[] = useMemo(() => {
    if (!isUsingDemoFallback) {
      const map = new Map<string, LibraryAlbum>();
      for (const track of libraryTracks) {
        const existing = map.get(track.albumId);
        if (existing) {
          existing.trackCount += 1;
          if (!existing.coverUrl && track.coverUrl) {
            existing.coverUrl = track.coverUrl;
          }
        } else {
          map.set(track.albumId, {
            id: track.albumId,
            source: 'imported',
            title: track.albumTitle,
            artistId: track.artistId,
            artistName: track.artistName,
            year: 'Local',
            trackCount: 1,
            artworkVariant: track.artworkVariant,
            accentHex: track.accentHex,
            coverUrl: track.coverUrl,
          });
        }
      }
      return Array.from(map.values());
    }

    return MOCK_ALBUMS.map((album) => ({
      id: album.id,
      source: 'mock',
      title: album.title,
      artistId: album.artistId,
      artistName: album.artistName,
      year: album.year,
      trackCount: album.trackCount,
      artworkVariant: album.artworkVariant,
      accentHex: album.accentHex,
    }));
  }, [isUsingDemoFallback, libraryTracks]);

  const libraryArtists: LibraryArtist[] = useMemo(() => {
    if (!isUsingDemoFallback) {
      const map = new Map<string, LibraryArtist & { albumSet: Set<string> }>();
      for (const track of libraryTracks) {
        const existing = map.get(track.artistId);
        if (existing) {
          existing.trackCount += 1;
          existing.albumSet.add(track.albumId);
          existing.albumCount = existing.albumSet.size;
          if (!existing.coverUrl && track.coverUrl) {
            existing.coverUrl = track.coverUrl;
          }
        } else {
          map.set(track.artistId, {
            id: track.artistId,
            source: 'imported',
            name: track.artistName,
            genre: 'Local Artist',
            albumCount: 1,
            trackCount: 1,
            artworkVariant: track.artworkVariant,
            accentHex: track.accentHex,
            coverUrl: track.coverUrl,
            albumSet: new Set([track.albumId]),
          });
        }
      }
      return Array.from(map.values()).map(({ albumSet: _unused, ...artist }) => artist);
    }

    return MOCK_ARTISTS.map((artist) => ({
      id: artist.id,
      source: 'mock',
      name: artist.name,
      genre: artist.genre,
      albumCount: artist.albumCount,
      trackCount: artist.trackCount,
      artworkVariant: artist.artworkVariant,
      accentHex: artist.accentHex,
    }));
  }, [isUsingDemoFallback, libraryTracks]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Each song's language: the user's choice, else the offline guess from its title, artist, album and file name.
  const trackLanguage = useMemo(() => {
    const map = new Map<string, SongLanguage | null>();
    for (const t of libraryTracks) if (t.source === 'imported') map.set(t.id, languageOverrides[t.id] ?? detectLanguage(t));
    return map;
  }, [libraryTracks, languageOverrides]);

  const languageGroups = useMemo(
    () => LANGUAGES.map((l) => ({ ...l, count: [...trackLanguage.values()].filter((v) => v === l.id).length })),
    [trackLanguage],
  );

  const filteredTracks = useMemo(() => {
    return libraryTracks.filter((track) => {
      if (selectedLanguage && trackLanguage.get(track.id) !== selectedLanguage) return false;
      if (selectedAlbumFilter && track.albumId !== selectedAlbumFilter) return false;
      if (selectedArtistFilter && track.artistId !== selectedArtistFilter) return false;
      if (selectedFolder && track.importGroup !== selectedFolder) return false;
      if (!normalizedQuery) return true;
      return (
        track.title.toLowerCase().includes(normalizedQuery) ||
        track.artistName.toLowerCase().includes(normalizedQuery) ||
        track.albumTitle.toLowerCase().includes(normalizedQuery) ||
        (track.fileName?.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });
  }, [libraryTracks, normalizedQuery, selectedAlbumFilter, selectedArtistFilter, selectedFolder, selectedLanguage, trackLanguage]);

  const folderGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of libraryTracks) if (t.importGroup) counts.set(t.importGroup, (counts.get(t.importGroup) ?? 0) + 1);
    return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => byText(a.name, b.name));
  }, [libraryTracks]);

  const songTracks = useMemo(() => {
    let list = filteredTracks;
    if (songFilter === 'favorites') list = list.filter((t) => t.isFavorite);
    if (songFilter === 'recent-played') {
      return list
        .filter((t) => t.lastPlayedAt)
        .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
        .slice(0, 50);
    }
    if (songFilter === 'recent-added') return [...list].sort((a, b) => b.addedAt - a.addedAt).slice(0, 50);
    if (sortKey === 'library') return list;
    const sorted = [...list];
    if (sortKey === 'title') sorted.sort((a, b) => byText(a.title, b.title));
    if (sortKey === 'artist') sorted.sort((a, b) => byText(a.artistName, b.artistName) || byText(a.albumTitle, b.albumTitle));
    if (sortKey === 'album') sorted.sort((a, b) => byText(a.albumTitle, b.albumTitle) || byText(a.title, b.title));
    if (sortKey === 'duration') sorted.sort((a, b) => a.durationSec - b.durationSec);
    if (sortKey === 'added') sorted.sort((a, b) => b.addedAt - a.addedAt);
    return sorted;
  }, [filteredTracks, songFilter, sortKey]);

  const homeMixes = useMemo(
    () => buildMixes(filteredTracks, (id) => trackLanguage.get(id), listeningStats?.topTracks.map((t) => t.trackId) ?? []),
    [filteredTracks, trackLanguage, listeningStats],
  );

  const activePlaylist = playlists.find((pl) => pl.id === activePlaylistId) ?? null;
  const trackById = useMemo(() => new Map(libraryTracks.map((t) => [t.id, t])), [libraryTracks]);
  const playlistTracks = useMemo(
    () =>
      (activePlaylist?.trackIds ?? [])
        .map((id) => trackById.get(id))
        .filter((t): t is LibraryTrack => Boolean(t)),
    [activePlaylist, trackById],
  );

  const filteredAlbums = useMemo(() => {
    if (!normalizedQuery) return libraryAlbums;
    return libraryAlbums.filter(
      (album) =>
        album.title.toLowerCase().includes(normalizedQuery) ||
        album.artistName.toLowerCase().includes(normalizedQuery),
    );
  }, [libraryAlbums, normalizedQuery]);

  const filteredArtists = useMemo(() => {
    if (!normalizedQuery) return libraryArtists;
    return libraryArtists.filter(
      (artist) =>
        artist.name.toLowerCase().includes(normalizedQuery) ||
        artist.genre.toLowerCase().includes(normalizedQuery),
    );
  }, [libraryArtists, normalizedQuery]);

  const activeTrack: LibraryTrack | null = useMemo(() => {
    if (!selectedTrackId) return null;
    return libraryTracks.find((t) => t.id === selectedTrackId) ?? null;
  }, [libraryTracks, selectedTrackId]);

  const activeTrackRef = useRef<LibraryTrack | null>(null);
  useEffect(() => {
    activeTrackRef.current = activeTrack;
  }, [activeTrack]);

  // Closes the open listening segment and stores the seconds of audio that
  // actually played (pauses and seek jumps are never counted).
  const endListening = useCallback((sync = false) => {
    const seg = listeningRef.current;
    listeningRef.current = null;
    if (!seg || seg.playedSec < 1) return;
    const payload = {
      trackId: seg.trackId,
      trackTitle: seg.title,
      trackArtist: seg.artist,
      trackAlbum: seg.album,
      startedAt: seg.startedAt,
      endedAt: new Date().toISOString(),
      durationSec: Math.round(seg.playedSec * 10) / 10,
    };
    if (sync) {
      flushListeningSegment(payload);
      return;
    }
    void recordListeningSegment(payload).catch(() => {});
    const playedAt = Date.now();
    setImportedViews((prev) =>
      prev.map((v) => (v.record.id === seg.trackId ? { ...v, record: { ...v.record, lastPlayedAt: playedAt } } : v)),
    );
  }, []);

  const applyDuration = useCallback(
    (id: string, sec: number) => {
      setImportedViews((prev) =>
        prev.map((v) =>
          v.record.id === id && v.record.durationSec <= 0
            ? { ...v, record: { ...v.record, durationSec: sec } }
            : v,
        ),
      );
      if (isElectronApp) void updateTrackDuration(id, sec).catch(() => {});
    },
    [isElectronApp],
  );

  // Helper to load and optionally play a real imported audio record
  const loadAudioForTrack = useCallback(
    (trackId: string, shouldPlay: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;
      endListening();

      const found = importedViews.find((v) => v.record.id === trackId);
      if (!found) {
        // Mock track: never pretend to play local audio
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        if (activeAudioUrlRef.current && !isElectronApp) {
          URL.revokeObjectURL(activeAudioUrlRef.current);
        }
        activeAudioUrlRef.current = null;
        setIsPlaying(false);
        setCurrentTimeSec(0);
        return;
      }

      if (!isElectronApp && activeAudioUrlRef.current) {
        URL.revokeObjectURL(activeAudioUrlRef.current);
      }

      const src = isElectronApp
        ? found.record.audioUrl
        : URL.createObjectURL(found.record.audioBlob!);
      if (!src) {
        setStatusBanner({
          tone: 'error',
          message: `Could not play "${found.record.title}": no audio source available.`,
        });
        return;
      }
      activeAudioUrlRef.current = src;
      if (crossfadeSwitchRef.current) fadeInMain(audio, getPlayback().crossfadeSec);
      else cancelCrossfade(audio);
      crossfadeFromRef.current = null;
      selectedTrackIdRef.current = trackId;
      applyLevel(trackId);
      audio.src = src;
      audio.currentTime = 0;
      setCurrentTimeSec(0);

      if (shouldPlay) {
        void audio
          .play()
          .then(() => {
            setIsPlaying(true);
          })
          .catch((err) => {
            setIsPlaying(false);
            setStatusBanner({
              tone: 'error',
              message:
                err instanceof Error
                  ? `Could not play "${found.record.title}": ${err.message}`
                  : `Could not play "${found.record.title}".`,
            });
          });
      } else {
        setIsPlaying(false);
      }
    },
    [importedViews, endListening, isElectronApp, applyLevel],
  );

  const playQueue = useCallback(
    (q: QueueState, autoplay = true) => {
      commitQueue(q);
      const id = currentId(q);
      if (!id) return;
      setSelectedTrackId(id);
      loadAudioForTrack(id, autoplay);
    },
    [commitQueue, loadAudioForTrack],
  );

  const stopAtEnd = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentTimeSec(0);
  }, []);

  const handleSelectTrack = (track: LibraryTrack, context?: LibraryTrack[]) => {
    if (track.source === 'mock') {
      setSelectedTrackId(track.id);
      loadAudioForTrack(track.id, false);
      setStatusBanner({
        tone: 'info',
        message: `"${track.title}" is a demo track with no local audio file. Import an MP3 or audio file to play real music.`,
      });
      return;
    }

    if (track.source === 'imported' && !track.isAvailable) {
      setSelectedTrackId(track.id);
      setStatusBanner({
        tone: 'error',
        message: `"${track.title}" is not available — the audio file was moved or deleted. Use Locate on the track row to re-link it, or remove it from the library.`,
      });
      return;
    }

    if (selectedTrackId === track.id && audioRef.current?.getAttribute('src')) {
      const audio = audioRef.current;
      if (isPlaying) {
        audio.pause();
        setIsPlaying(false);
      } else {
        void audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
      return;
    }

    // Playing from a list queues that list (as shown) starting at this song.
    const ids = (context ?? songTracks).filter((t) => t.source === 'imported').map((t) => t.id);
    playQueue(startQueue(queueRef.current, ids, track.id));
  };

  // A song starting pauses the radio, so the two never play over each other.
  useEffect(() => {
    if (isPlaying && radioRef.current && !radioRef.current.paused) radioRef.current.pause();
  }, [isPlaying]);

  const radioSrc = (station: Station) => relayUrl('radio', station.url);

  const stopRadio = () => {
    const radio = radioRef.current;
    setRadioState('idle');
    if (!radio) return;
    radio.pause();
    radio.removeAttribute('src');
    radio.load();
  };

  // Closing rushio.fm turns the radio off.
  const closeRadio = () => {
    stopRadio();
    setRadioOpen(false);
  };

  const handlePlayStation = (station: Station) => {
    const radio = radioRef.current;
    if (!radio) return;
    if (radioStation?.id === station.id && radioState !== 'idle' && radioState !== 'error') {
      handleToggleRadio();
      return;
    }
    if (isPlaying) audioRef.current?.pause();
    // Fully unload the old station before tuning the new one.
    radio.pause();
    radio.removeAttribute('src');
    radio.load();
    setRadioStation(station);
    setRadioState('loading');
    const src = radioSrc(station);
    radio.src = src;
    radio.volume = volume;
    radio.play().catch(() => radio.getAttribute('src') === src && setRadioState('error'));
  };

  const handleToggleRadio = () => {
    const radio = radioRef.current;
    if (!radio || !radioStation) return;
    if (radioState === 'playing' || radioState === 'loading') {
      radio.pause();
      return;
    }
    if (isPlaying) audioRef.current?.pause();
    // Resume at the live edge, not where the buffer stopped.
    radio.removeAttribute('src');
    radio.load();
    radio.src = radioSrc(radioStation);
    setRadioState('loading');
    radio.play().catch(() => setRadioState('error'));
  };

  const handleTogglePlay = () => {
    if (!activeTrack) {
      const firstImported = libraryTracks.find((t) => t.source === 'imported');
      if (!firstImported) {
        setStatusBanner({
          tone: 'info',
          message: 'No local audio tracks imported yet. Use Import Music or Import Folder to play local files.',
        });
        return;
      }
      const ids = songTracks.filter((t) => t.source === 'imported').map((t) => t.id);
      playQueue(startQueue(queueRef.current, ids.length ? ids : [firstImported.id], ids[0] ?? firstImported.id));
      return;
    }

    if (activeTrack.source === 'mock') {
      setStatusBanner({
        tone: 'info',
        message: `"${activeTrack.title}" is a demo placeholder. Import local MP3 or audio files for real playback.`,
      });
      return;
    }

    if (activeTrack.source === 'imported' && !activeTrack.isAvailable) {
      setStatusBanner({
        tone: 'error',
        message: `"${activeTrack.title}" is not available — the audio file was moved or deleted. Use Locate on the track row to re-link it.`,
      });
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.getAttribute('src')) {
      loadAudioForTrack(activeTrack.id, true);
      return;
    }
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      void audio
        .play()
        .then(() => setIsPlaying(true))
        .catch((err) => {
          setIsPlaying(false);
          setStatusBanner({
            tone: 'error',
            message:
              err instanceof Error
                ? `Playback error: ${err.message}`
                : 'Unable to play selected track.',
          });
        });
    }
  };

  const handleSeek = (timeSec: number) => {
    const audio = audioRef.current;
    if (!audio || !activeTrack || activeTrack.source !== 'imported') return;
    cancelCrossfade(audio);
    audio.currentTime = timeSec;
    setCurrentTimeSec(timeSec);
  };

  /** Next/previous through the queue. `auto` = the track ended by itself. */
  const handleStepTrack = useCallback(
    (direction: -1 | 1, auto = false) => {
      const audio = audioRef.current;
      const q = queueRef.current;
      if (q.items.length === 0) {
        const pool = libraryTracks;
        if (pool.length === 0) return;
        if (pool[0].source === 'mock') {
          // Demo library: move the preview selection, never pretend to play.
          const idx = activeTrack ? pool.findIndex((t) => t.id === activeTrack.id) : -1;
          const nextTrack = pool[(idx + direction + pool.length) % pool.length];
          setSelectedTrackId(nextTrack.id);
          loadAudioForTrack(nextTrack.id, false);
          return;
        }
        const ids = pool.filter((t) => t.source === 'imported').map((t) => t.id);
        const start = activeTrack && ids.includes(activeTrack.id) ? activeTrack.id : ids[0];
        if (start) playQueue(startQueue(q, ids, start));
        return;
      }
      // Previous restarts the current song when more than 3 seconds in.
      if (direction === -1 && !auto && audio && audio.currentTime > 3) {
        audio.currentTime = 0;
        setCurrentTimeSec(0);
        return;
      }
      const next = step(q, direction, auto);
      if (!next) {
        stopAtEnd();
        return;
      }
      playQueue(next, true);
    },
    [activeTrack, libraryTracks, loadAudioForTrack, playQueue, stopAtEnd],
  );

  // Audio element event listeners (one <audio> element for the whole app)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const maybeCrossfade = () => {
      const sec = getPlayback().crossfadeSec;
      if (!sec || audio.paused || !isElectronApp || crossfadeFromRef.current === audio.src) return;
      const d = audio.duration;
      if (!Number.isFinite(d) || d < sec * 2 + 1 || d - audio.currentTime > sec + 0.3) return;
      if (sleepTimerRef.current?.kind === 'track') return; // that timer stops at the end of this song
      const q = queueRef.current;
      const next = step(q, 1, true);
      const nextId = next ? currentId(next) : null;
      if (!nextId || nextId === currentId(q)) return; // end of queue or repeat-one: no crossfade
      crossfadeFromRef.current = audio.src;
      const from = audio.src;
      prefetchLevel(nextId);
      void startTail(audio, sec).then((ok) => {
        if (!ok) return; // falls back to the normal end-of-track change
        if (audio.src !== from || audio.paused || audio.ended) {
          cancelCrossfade(audio);
          return;
        }
        crossfadeSwitchRef.current = true;
        handleStepTrack(1, true);
        audio.addEventListener('playing', () => (crossfadeSwitchRef.current = false), { once: true });
      });
    };

    const onTimeUpdate = () => {
      setCurrentTimeSec(audio.currentTime || 0);
      maybeCrossfade();
      const track = activeTrackRef.current;
      if (audio.paused || !track || track.source !== 'imported') return;
      const seg = listeningRef.current;
      if (!seg || seg.trackId !== track.id) {
        endListening();
        listeningRef.current = {
          trackId: track.id,
          title: track.title,
          artist: track.artistName,
          album: track.albumTitle,
          startedAt: new Date().toISOString(),
          playedSec: 0,
          lastPos: audio.currentTime,
        };
        return;
      }
      const delta = audio.currentTime - seg.lastPos;
      if (delta > 0 && delta < 2) seg.playedSec += delta; // larger jumps are seeks
      seg.lastPos = audio.currentTime;
    };
    const onSeeked = () => {
      if (listeningRef.current) listeningRef.current.lastPos = audio.currentTime;
    };
    const onEnded = () => {
      setIsPlaying(false);
      endListening();
      if (sleepTimerRef.current?.kind === 'track') {
        sleepTimerRef.current = null;
        setSleepTimer(null);
        stopAtEnd();
        return;
      }
      handleStepTrack(1, true);
    };
    const onSeeking = () => {
      if (!crossfadeSwitchRef.current) cancelCrossfade(audio);
    };
    const onPause = () => {
      if (!crossfadeSwitchRef.current) cancelCrossfade(audio);
      setIsPlaying(false);
      endListening();
      persistPlayer();
    };
    const onPlay = () => setIsPlaying(true);
    const onLoadedMetadata = () => {
      const pending = pendingSeekRef.current;
      if (pending && audio.src.endsWith(encodeURIComponent(pending.id))) {
        pendingSeekRef.current = null;
        if (pending.sec < (audio.duration || Infinity)) {
          audio.currentTime = pending.sec;
          setCurrentTimeSec(pending.sec);
        }
      }
      const track = activeTrackRef.current;
      if (!track || track.source !== 'imported' || track.durationSec > 0) return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        applyDuration(track.id, audio.duration);
      }
    };
    const onError = () => {
      if (!audio.getAttribute('src')) return; // cleared on purpose
      setIsPlaying(false);
      listeningRef.current = null;
      const title = activeTrackRef.current?.title ?? 'This track';
      setStatusBanner({
        tone: 'error',
        message: `"${title}" could not be played: the file is missing, unreadable, or in a format this PC cannot decode.`,
      });
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('seeked', onSeeked);
    audio.addEventListener('seeking', onSeeking);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('seeked', onSeeked);
      audio.removeEventListener('seeking', onSeeking);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('error', onError);
    };
  }, [handleStepTrack, endListening, applyDuration, stopAtEnd, persistPlayer, isElectronApp, prefetchLevel]);

  // Re-level when leveling is switched or the current song's adjustment changes.
  const currentGain = selectedTrackId ? gainOf(selectedTrackId) : null;
  useEffect(() => {
    applyLevel(selectedTrackId);
  }, [applyLevel, selectedTrackId, playback.leveling, currentGain]);
  useEffect(() => {
    if (playback.crossfadeSec === 0 && audioRef.current) cancelCrossfade(audioRef.current);
  }, [playback.crossfadeSec]);

  // Saves the queue and position (restored on next launch, without autoplay).
  useEffect(() => {
    const t = window.setTimeout(() => persistPlayer(), 400);
    return () => window.clearTimeout(t);
  }, [queue, persistPlayer]);
  useEffect(() => {
    if (!isPlaying) return;
    const t = window.setInterval(() => persistPlayer(), 15000);
    return () => window.clearInterval(t);
  }, [isPlaying, persistPlayer]);

  // Restore the last queue and track once the library is loaded.
  useEffect(() => {
    if (libraryLoading || playerRestoredRef.current) return;
    void getPlayerState()
      .then((saved) => {
        if (!saved || isUsingDemoFallback) return;
        const valid = new Set(importedViews.map((v) => v.record.id));
        const savedId = saved.items[saved.index] ?? null;
        const q = prune(
          { items: saved.items, index: saved.index, original: saved.original, shuffle: saved.shuffle, repeat: saved.repeat },
          valid,
        );
        const id = currentId(q);
        commitQueue(q);
        if (!id) return;
        pendingSeekRef.current = id === savedId && saved.positionSec > 0 ? { id, sec: saved.positionSec } : null;
        setSelectedTrackId(id);
        loadAudioForTrack(id, false);
        if (pendingSeekRef.current) setCurrentTimeSec(pendingSeekRef.current.sec);
      })
      .catch(() => {})
      .finally(() => {
        playerRestoredRef.current = true;
      });
    // Runs once, after the first library load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryLoading]);

  // Drop removed tracks from the queue.
  useEffect(() => {
    if (!playerRestoredRef.current || isUsingDemoFallback) return;
    const valid = new Set(importedViews.map((v) => v.record.id));
    const q = queueRef.current;
    if (q.items.some((id) => !valid.has(id))) commitQueue(prune(q, valid));
  }, [importedViews, isUsingDemoFallback, commitQueue]);

  // Sleep timer (time based); "end of track" is handled in onEnded.
  useEffect(() => {
    sleepTimerRef.current = sleepTimer;
    if (sleepTimer?.kind !== 'time') return;
    const t = window.setTimeout(() => {
      audioRef.current?.pause();
      setSleepTimer(null);
      setStatusBanner({ tone: 'info', message: 'Sleep timer: playback paused.' });
    }, Math.max(0, sleepTimer.endsAt - Date.now()));
    return () => window.clearTimeout(t);
  }, [sleepTimer]);

  // Windows media keys / System Media Transport Controls via the Media Session API.
  const actionsRef = useRef({ toggle: () => {}, step: (_d: -1 | 1) => {}, seek: (_s: number) => {} });
  useEffect(() => {
    if (!isElectronApp) return;
    return onTrayAction((action) => {
      if (action === 'playPause') actionsRef.current.toggle();
      else if (action === 'next') actionsRef.current.step(1);
    });
  }, [isElectronApp]);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const a = () => actionsRef.current;
    ms.setActionHandler('play', () => audioRef.current?.paused && a().toggle());
    ms.setActionHandler('pause', () => audioRef.current && !audioRef.current.paused && a().toggle());
    ms.setActionHandler('previoustrack', () => a().step(-1));
    ms.setActionHandler('nexttrack', () => a().step(1));
    ms.setActionHandler('seekto', (d) => {
      if (typeof d.seekTime === 'number') a().seek(d.seekTime);
    });
  }, []);
  const msTrack = activeTrack?.source === 'imported' ? activeTrack : null;
  const [msId, msTitle, msArtist, msAlbum, msCover] = [
    msTrack?.id, msTrack?.title, msTrack?.artistName, msTrack?.albumTitle, msTrack?.coverUrl,
  ];
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!msId) {
      navigator.mediaSession.metadata = null;
      return;
    }
    const base = { title: msTitle, artist: msArtist, album: msAlbum };
    navigator.mediaSession.metadata = new MediaMetadata(base);
    if (!msCover) return;
    let cancelled = false;
    const withArt = (src: string) => {
      if (!cancelled) navigator.mediaSession.metadata = new MediaMetadata({ ...base, artwork: [{ src }] });
    };
    if (isElectronApp) void getArtworkDataUrl(msId).then((d) => d && withArt(d)).catch(() => {});
    else withArt(msCover);
    return () => {
      cancelled = true;
    };
  }, [msId, msTitle, msArtist, msAlbum, msCover, isElectronApp]);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : activeTrack ? 'paused' : 'none';
  }, [isPlaying, activeTrack]);

  // Keyboard shortcuts. Never act while the user types in a field.
  const shortcutRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => shortcutRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Flush the open listening segment synchronously when the window closes.
  useEffect(() => {
    const onBeforeUnload = () => {
      endListening(true);
      persistPlayer(true);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [endListening, persistPlayer]);

  // Refresh the dashboard numbers whenever playback stops or the view changes.
  useEffect(() => {
    if (!isElectronApp || isPlaying) return;
    const timer = window.setTimeout(() => {
      void getAppListeningStats().then(setListeningStats).catch(() => {});
    }, 400);
    return () => window.clearTimeout(timer);
  }, [isElectronApp, isPlaying, activeNav, selectedTrackId]);

  // Desktop: fill in durations the tags did not provide, one file at a time.
  useEffect(() => {
    if (!isElectronApp) return;
    const pending = importedViews.filter((v) => v.record.durationSec <= 0 && v.record.isAvailable && v.record.audioUrl);
    if (pending.length === 0) return;
    let stop = false;
    const probe = new Audio();
    probe.preload = 'metadata';
    void (async () => {
      for (const v of pending) {
        if (stop) break;
        const sec = await new Promise<number>((resolve) => {
          probe.onloadedmetadata = () => resolve(probe.duration);
          probe.onerror = () => resolve(0);
          probe.src = v.record.audioUrl!;
        });
        if (!stop && Number.isFinite(sec) && sec > 0) applyDuration(v.record.id, sec);
      }
      probe.removeAttribute('src');
    })();
    return () => {
      stop = true;
    };
    // Re-run only when the set of tracks changes, not when a duration is filled in.
  }, [isElectronApp, importedViews.length]);

  const handleImportFiles = async (fileList: FileList | null, fromFolder: boolean) => {
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    const existingFingerprints = new Set(importedViews.map((v) => v.record.fingerprint));

    const errors: string[] = [];
    let duplicatesSkipped = 0;
    let nonAudioSkipped = 0;

    const audioCandidates: File[] = [];
    for (const file of files) {
      if (!isSupportedAudioFile(file)) {
        if (fromFolder) {
          nonAudioSkipped += 1;
        } else {
          errors.push(`${file.name} — unsupported audio format`);
        }
        continue;
      }

      const fp = buildFingerprint(file);
      if (existingFingerprints.has(fp)) {
        duplicatesSkipped += 1;
        continue;
      }
      existingFingerprints.add(fp);
      audioCandidates.push(file);
    }

    if (audioCandidates.length === 0) {
      const parts: string[] = [];
      if (duplicatesSkipped > 0) parts.push(`${duplicatesSkipped} duplicate(s) already in library`);
      if (nonAudioSkipped > 0) parts.push(`${nonAudioSkipped} non-audio file(s) skipped`);
      if (errors.length > 0) parts.push(`${errors.length} unsupported file(s)`);

      setStatusBanner({
        tone: errors.length > 0 ? 'error' : 'info',
        message:
          parts.length > 0
            ? `No new tracks imported (${parts.join(' · ')}).`
            : 'No supported audio files found.',
        details: errors.length > 0 ? errors.slice(0, 5) : undefined,
      });
      return;
    }

    const newRecords: StoredTrackRecord[] = [];
    const baseTimestamp = Date.now();

    for (let i = 0; i < audioCandidates.length; i += 1) {
      const file = audioCandidates[i];
      setImportProgress({
        current: i + 1,
        total: audioCandidates.length,
        fileName: file.name,
      });

      try {
        const meta = await parseAudioFile(file);
        const audioBlob =
          meta.mimeType && file.type !== meta.mimeType
            ? new Blob([file], { type: meta.mimeType })
            : file;

        newRecords.push({
          id: `trk-${baseTimestamp}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          fingerprint: buildFingerprint(file),
          fileName: file.name,
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          durationSec: meta.durationSec,
          mimeType: meta.mimeType,
          fileSize: file.size,
          lastModified: file.lastModified,
          addedAt: baseTimestamp + i,
          audioBlob,
          coverBlob: meta.coverBlob,
          coverMimeType: meta.coverMimeType,
        });
      } catch (err) {
        errors.push(
          err instanceof Error ? err.message : `${file.name} — unreadable audio file`,
        );
      }
    }

    setImportProgress(null);

    if (newRecords.length > 0) {
      try {
        await putStoredTracks(newRecords);
        const createdViews: ImportedTrackView[] = newRecords.map((record) => {
          let coverUrl: string | undefined;
          if (record.coverBlob) {
            coverUrl = URL.createObjectURL(record.coverBlob);
            coverUrlsRef.current.push(coverUrl);
          }
          return { record, coverUrl };
        });

        setImportedViews((prev) => [...prev, ...createdViews]);

        // Clear mock-only selection if transitioning from demo fallback into real library
        if (isUsingDemoFallback || !selectedTrackId) {
          const first = createdViews[0].record;
          setSelectedTrackId(first.id);
          setActiveNav('songs');
          setSelectedAlbumFilter(null);
          setSelectedArtistFilter(null);
        }
      } catch (err) {
        errors.push(
          err instanceof Error
            ? `Failed to save tracks to browser storage: ${err.message}`
            : 'Failed to save tracks to browser storage.',
        );
      }
    }

    const summaryParts: string[] = [];
    if (newRecords.length > 0) {
      summaryParts.push(`Imported ${newRecords.length} track${newRecords.length === 1 ? '' : 's'}`);
    }
    if (duplicatesSkipped > 0) {
      summaryParts.push(`${duplicatesSkipped} duplicate${duplicatesSkipped === 1 ? '' : 's'} skipped`);
    }
    if (nonAudioSkipped > 0) {
      summaryParts.push(`${nonAudioSkipped} non-audio skipped`);
    }
    if (errors.length > 0) {
      summaryParts.push(`${errors.length} failed`);
    }

    setStatusBanner({
      tone: errors.length > 0 ? 'error' : 'info',
      message: summaryParts.join(' · ') || 'Import finished.',
      details: errors.length > 0 ? errors.slice(0, 5) : undefined,
    });
  };

  const refreshLibrary = useCallback(async () => {
    if (!isElectronApp) return;
    setImportedViews(tracksToViews(await getDesktopTracks()));
  }, [isElectronApp]);

  /** Drop / picker share this: run the import, refresh, report. Never starts playback. */
  const runDesktopImport = async (prefix: string, run: (id: string, onProgress: (p: { current: number; total: number; fileName: string }) => void) => Promise<ImportResult | null>) => {
    const requestId = nextRequestId(prefix);
    setImportRequestId(requestId);
    const onProgress = (p: { current: number; total: number; fileName: string }) =>
      setImportProgress({ current: p.current, total: p.total, fileName: p.fileName });
    let summary: ImportResult | null;
    try {
      summary = await run(requestId, onProgress);
    } catch (err) {
      summary = {
        imported: 0, duplicates: 0, unsupported: 0, failed: 1, cancelled: false,
        errors: [err instanceof Error ? err.message : 'Import failed.'],
      };
    } finally {
      setImportProgress(null);
      setImportRequestId(null);
    }
    if (!summary) return; // dialog cancelled
    await refreshLibrary();
    if (summary.imported > 0) {
      setActiveNav('songs');
      setSelectedAlbumFilter(null);
      setSelectedArtistFilter(null);
    }
    const files = summary.files ?? [];
    // Per-file list for small drops; the error list otherwise.
    const details =
      files.length > 0 && files.length <= 12
        ? files.map((f) => (f.status === 'imported' ? `✓ ${f.name}` : f.status === 'duplicate' ? `= ${f.name}: already in library` : `✗ ${f.message ?? f.name}`))
        : summary.errors.slice(0, 8);
    setStatusBanner({
      tone: summary.failed > 0 || summary.unsupported > 0 ? 'error' : 'info',
      message: `${summarizeImport(summary)}. Copies are saved in Valor's media folder; your originals are untouched.`,
      details: details.length > 0 ? details : undefined,
    });
  };

  const handleDesktopImport = (fromFolder: boolean) =>
    runDesktopImport(fromFolder ? 'impf' : 'imp', (id, onProgress) =>
      fromFolder ? serviceImportFolder(id, onProgress) : serviceImportFiles(id, onProgress),
    );

  // Files dragged in from Explorer. Folders are reported back by the main process (use Import Folder for those).
  useEffect(() => {
    if (!isElectronApp) return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth += 1;
      setDropActive(true);
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = importRequestIdRef.current ? 'none' : 'copy';
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDropActive(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDropActive(false);
      if (importRequestIdRef.current) {
        setStatusBanner({ tone: 'error', message: 'An import is already running. Drop the files again when it finishes.' });
        return;
      }
      const paths = Array.from(e.dataTransfer?.files ?? []).map(getPathForFile).filter(Boolean);
      if (paths.length === 0) {
        setStatusBanner({ tone: 'error', message: 'Nothing to import: drop audio files from File Explorer.' });
        return;
      }
      void runDesktopImport('drop', (id, onProgress) => serviceImportPaths(id, paths, onProgress));
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isElectronApp]);

  const handleYouTubeDownload = async (url: string) => {
    const requestId = nextRequestId('yt');
    const isPlaylist = /\/playlist\?/.test(url);
    setImportRequestId(requestId);
    setImportProgress(
      isPlaylist
        ? { current: 0, total: 0, fileName: 'Reading the YouTube playlist…' }
        : { current: 0, total: 100, fileName: 'Starting download…', percentOnly: true },
    );
    let summary: ImportResult;
    try {
      summary = await downloadFromYouTube(requestId, url, (p) =>
        setImportProgress({ current: p.current, total: p.total, fileName: p.fileName, percentOnly: !isPlaylist }),
      );
    } catch (err) {
      summary = { imported: 0, duplicates: 0, unsupported: 0, failed: 1, cancelled: false, errors: [errText(err)] };
    } finally {
      setImportProgress(null);
      setImportRequestId(null);
    }
    await refreshLibrary();
    if (summary.imported > 0) {
      setActiveNav('songs');
      setSelectedAlbumFilter(null);
      setSelectedArtistFilter(null);
      setSongFilter('recent-added');
    }
    const onlyError = summary.imported === 0 && summary.duplicates === 0 && summary.failed > 0;
    if (isPlaylist && !onlyError) {
      setStatusBanner({
        tone: summary.failed > 0 ? 'error' : 'info',
        message: `YouTube playlist: ${summarizeImport(summary).replace(/duplicates? skipped/, 'already in library')}${summary.note ? `. ${summary.note}` : ''}`,
        details: summary.errors.length > 0 ? summary.errors.slice(0, 8) : undefined,
      });
      return;
    }
    setStatusBanner(
      summary.cancelled
        ? { tone: 'info', message: 'YouTube download cancelled. Nothing was added.' }
        : summary.failed > 0
          ? { tone: 'error', message: summary.errors[0] ?? 'YouTube download failed.' }
          : summary.duplicates > 0
            ? { tone: 'info', message: 'That song is already in your library (same audio), so it was not added again.' }
            : { tone: 'info', message: "Downloaded as MP3 and added to your library (Valor's media folder, Music\\YouTube)." },
    );
  };

  const handleSpotifyDownload = async (link: string) => {
    const requestId = nextRequestId('sp');
    setImportRequestId(requestId);
    setImportProgress({ current: 0, total: 0, fileName: 'Reading the Spotify track list…' });
    let summary: ImportResult;
    try {
      summary = await downloadFromSpotify(requestId, link, (p) =>
        setImportProgress({ current: p.current, total: p.total, fileName: p.fileName }),
      );
    } catch (err) {
      summary = { imported: 0, duplicates: 0, unsupported: 0, failed: 1, cancelled: false, errors: [errText(err)] };
    } finally {
      setImportProgress(null);
      setImportRequestId(null);
    }
    await refreshLibrary();
    if (summary.imported > 0) {
      setActiveNav('songs');
      setSelectedAlbumFilter(null);
      setSelectedArtistFilter(null);
      setSongFilter('recent-added');
    }
    const onlyError = summary.imported === 0 && summary.duplicates === 0 && summary.failed > 0;
    setStatusBanner({
      tone: summary.failed > 0 ? 'error' : 'info',
      message: onlyError
        ? summary.errors[0] ?? 'Spotify download failed.'
        : `Spotify: ${summarizeImport(summary).replace(/duplicates? skipped/, 'already in library')}${summary.note ? `. ${summary.note}` : ''}`,
      details: !onlyError && summary.errors.length > 0 ? summary.errors.slice(0, 8) : undefined,
    });
  };

  const handleOpenSpotifyDialog = () =>
    setNameDialog({
      title: 'Add from Spotify (MP3)',
      initial: '',
      confirmLabel: 'Download',
      maxLength: 2000,
      placeholder: 'https://open.spotify.com/playlist/…',
      hint: 'Paste a Spotify song, album or playlist link (Share → Copy link). Spotify audio is protected, so Valor reads the song list from Spotify and downloads a matching recording from YouTube for each song, using yt-dlp and ffmpeg. Matches can occasionally be a different version. Songs already in your library are skipped. Large playlists take a while; you can cancel at any time. Only download music you have the right to keep.',
      onSubmit: (link) => void handleSpotifyDownload(link),
    });

  const handleOpenYouTubeDialog = () =>
    setNameDialog({
      title: 'Add from YouTube (MP3)',
      initial: '',
      confirmLabel: 'Download',
      maxLength: 2000,
      placeholder: 'https://www.youtube.com/watch?v=… or …/playlist?list=…',
      hint: 'Paste a link to one video, or a whole playlist (open the playlist and use Share → Copy link). Playlists download one song at a time; you can cancel at any time. Valor saves the audio as MP3 using yt-dlp and ffmpeg installed on this PC. Only download content you have the right to keep, such as your own uploads or Creative Commons music. Downloading may be against YouTube’s Terms of Service.',
      onSubmit: (url) => void handleYouTubeDownload(url),
    });

  const stopIfActive = (trackId: string) => {
    if (selectedTrackId !== trackId) return;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    if (!isElectronApp && activeAudioUrlRef.current) {
      URL.revokeObjectURL(activeAudioUrlRef.current);
    }
    activeAudioUrlRef.current = null;
    setSelectedTrackId(null);
    setIsPlaying(false);
    setCurrentTimeSec(0);
  };

  const handleRemoveTrack = async (trackId: string) => {
    const target = importedViews.find((v) => v.record.id === trackId);
    if (!target) return;

    try {
      if (isElectronApp) {
        // The main process asks for confirmation and offers deleting Valor's copy separately.
        if (selectedTrackId === trackId) audioRef.current?.pause();
        const result = await removeLibraryTrack(trackId);
        if (result.cancelled || !result.removed) {
          if (result.error) setStatusBanner({ tone: 'error', message: result.error });
          return;
        }
        stopIfActive(trackId);
        setImportedViews((prev) => prev.filter((v) => v.record.id !== trackId));
        const token = result.undoToken;
        setStatusBanner({
          tone: result.error ? 'error' : 'info',
          message:
            result.error ??
            (result.deletedCopy
              ? `Removed "${target.record.title}" and moved Valor's copy to the Recycle Bin. Your original file was not touched.`
              : `Removed "${target.record.title}" from the library. The audio file was not deleted.`),
          action: token
            ? {
                label: 'Undo',
                run: () =>
                  void undoRemoveTrack(token).then(async (r) => {
                    await refreshLibrary();
                    setStatusBanner(
                      r.restored
                        ? { tone: 'info', message: `Restored "${target.record.title}" with its favorites, playlists and edits.` }
                        : { tone: 'error', message: r.error ?? 'Could not undo.' },
                    );
                  }),
              }
            : undefined,
        });
        return;
      }
      await deleteStoredTrack(trackId);
      if (target.coverUrl) {
        URL.revokeObjectURL(target.coverUrl);
        coverUrlsRef.current = coverUrlsRef.current.filter((u) => u !== target.coverUrl);
      }
      stopIfActive(trackId);
      setImportedViews((prev) => prev.filter((v) => v.record.id !== trackId));
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        message:
          err instanceof Error
            ? `Could not remove track: ${err.message}`
            : 'Could not remove track from library.',
      });
    }
  };

  const handleLocateTrack = async (trackId: string) => {
    try {
      if (await relinkTrack(trackId)) await refreshLibrary();
    } catch (err) {
      setStatusBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not re-link the track.' });
    }
  };

  const handlePickWallpaper = async () => {
    if (!isElectronApp) return;
    setWallpaperError(null);
    setWallpaperBusy(true);
    try {
      const res = await chooseDesktopWallpaper();
      if (!res) return;
      if (res.error) throw new Error(res.error);
      if (res.wallpaper) {
        setCustomWallpaperWithNonce({
          url: wallpaperUrl(res.wallpaper),
          kind: res.wallpaper.kind,
          fileName: res.wallpaper.fileName,
        });
      }
    } catch (err) {
      setWallpaperError(err instanceof Error ? err.message : 'Could not use that file as a wallpaper.');
    } finally {
      setWallpaperBusy(false);
    }
  };

  const handleExportBrowserLibrary = async () => {
    setExportStatus('Choose a folder to save the export in…');
    try {
      const res = await exportBrowserLibrary((done, total) =>
        setExportStatus(`Exporting ${done} of ${total} tracks…`),
      );
      setExportStatus(
        res
          ? `Export complete: ${res.tracks} track(s) saved in the folder "${res.folderName}". Open the Valor desktop app and choose Settings → Import Browser Export. Your browser library is unchanged.`
          : null,
      );
    } catch (err) {
      setExportStatus(
        `Export failed: ${err instanceof Error ? err.message : 'unknown error'}. Your browser library is unchanged; you can try again.`,
      );
    }
  };

  const handleImportBrowserLibrary = async () => {
    const requestId = nextRequestId('mig');
    setMigrationRequestId(requestId);
    setMigrationResult(null);
    try {
      const result = await migrateBrowserExport(requestId, (p) =>
        setMigrationProgress({ current: p.current, total: p.total, fileName: p.fileName }),
      );
      if (result) {
        setMigrationResult(result);
        await refreshLibrary();
        if (result.preferences) {
          const prefs = await getAppPreferences();
          setThemeId((prefs.themeId ?? 'deep-moss') as ThemeId);
          setContrastMode((prefs.contrastMode ?? 'standard') as ContrastMode);
          setStillOverride(prefs.stillOverride ?? null);
        }
        if (result.wallpaper) {
          const wp = await getDesktopWallpaper();
          if (wp && !wp.missing) {
            setCustomWallpaperWithNonce({ url: wallpaperUrl(wp), kind: wp.kind, fileName: wp.fileName });
          }
        }
      }
    } catch (err) {
      setStatusBanner({ tone: 'error', message: err instanceof Error ? `Migration failed: ${err.message}` : 'Migration failed.' });
    } finally {
      setMigrationProgress(null);
      setMigrationRequestId(null);
    }
  };

  const handleChooseLibraryFolder = async () => {
    const info = await chooseLibraryFolder();
    if (info) setAppInfo(info);
  };

  const handleSelectWallpaperFile = async (file: File) => {
    if (isElectronApp) return; // desktop uses the file dialog above
    setWallpaperError(null);
    const kind = detectWallpaperKind(file);
    if (!kind) {
      setWallpaperError(
        `"${file.name}" is not a supported image or video format (use JPG, PNG, WebP, GIF, AVIF, MP4, WebM, or OGG).`,
      );
      return;
    }

    setWallpaperBusy(true);
    try {
      await probeWallpaperFile(file, kind);
      await saveStoredWallpaper({
        id: 'active',
        fileName: file.name,
        kind,
        mimeType: file.type || (kind === 'video' ? 'video/mp4' : 'image/png'),
        fileSize: file.size,
        updatedAt: Date.now(),
        blob: file,
      });

      const nextUrl = URL.createObjectURL(file);
      if (wallpaperUrlRef.current) {
        URL.revokeObjectURL(wallpaperUrlRef.current);
      }
      wallpaperUrlRef.current = nextUrl;

      setCustomWallpaperWithNonce({
        url: nextUrl,
        kind,
        fileName: file.name,
      });
    } catch (err) {
      setWallpaperError(
        err instanceof Error
          ? err.message
          : `Could not load "${file.name}" as a wallpaper.`,
      );
    } finally {
      setWallpaperBusy(false);
    }
  };

  const handleRestoreDefaultWallpaper = useCallback(async () => {
    setWallpaperBusy(true);
    setWallpaperError(null);
    try {
      if (isElectronApp) {
        await clearAppWallpaper();
      } else {
        await clearStoredWallpaper();
      }
      if (!isElectronApp && wallpaperUrlRef.current) {
        URL.revokeObjectURL(wallpaperUrlRef.current);
        wallpaperUrlRef.current = null;
      }
      setCustomWallpaperWithNonce(null);
    } catch (err) {
      setWallpaperError(
        err instanceof Error ? err.message : 'Could not clear saved wallpaper.',
      );
    } finally {
      setWallpaperBusy(false);
    }
  }, []);

  const handleWallpaperRuntimeError = useCallback(
    (message: string) => {
      setWallpaperError(message);
      setStatusBanner({ tone: 'error', message });
      if (isElectronApp) {
        void clearAppWallpaper().catch(() => {});
      } else {
        void clearStoredWallpaper().catch(() => {});
      }
      if (!isElectronApp && wallpaperUrlRef.current) {
        URL.revokeObjectURL(wallpaperUrlRef.current);
        wallpaperUrlRef.current = null;
      }
      setCustomWallpaperWithNonce(null);
    },
    [],
  );

  const handleOpenAlbum = (album: LibraryAlbum) => {
    setSelectedAlbumFilter(album.id);
    setSelectedArtistFilter(null);
    setActiveNav('songs');
  };

  const handleOpenArtist = (artist: LibraryArtist) => {
    setSelectedArtistFilter(artist.id);
    setSelectedAlbumFilter(null);
    setActiveNav('songs');
  };

  const handleSwitchNav = (nav: NavSection) => {
    setActiveNav(nav);
    if (nav !== 'songs') {
      setSelectedAlbumFilter(null);
      setSelectedArtistFilter(null);
    }
  };

  const activeAlbumObj = selectedAlbumFilter
    ? libraryAlbums.find((a) => a.id === selectedAlbumFilter) ?? null
    : null;
  const activeArtistObj = selectedArtistFilter
    ? libraryArtists.find((a) => a.id === selectedArtistFilter) ?? null
    : null;

  const handleSeekBy = (delta: number) => {
    const audio = audioRef.current;
    if (!audio || !audio.getAttribute('src')) return;
    const max = Number.isFinite(audio.duration) ? audio.duration : activeTrack?.durationSec ?? 0;
    handleSeek(Math.max(0, Math.min(max, audio.currentTime + delta)));
  };

  const handleShortcut = (e: KeyboardEvent) => {
    if (e.altKey || e.metaKey || e.defaultPrevented) return;
    const el = e.target instanceof HTMLElement ? e.target : null;
    const typing = Boolean(el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)));
    if (e.key === 'Escape') {
      if (menuKey) setMenuKey(null);
      else if (nowPlayingOpen) setNowPlayingOpen(false);
      else if (radioOpen) closeRadio();
      return;
    }
    if (!sleepMode && ((e.ctrlKey && e.key.toLowerCase() === 'f') || (!typing && !e.ctrlKey && e.key === '/'))) {
      e.preventDefault();
      setNowPlayingOpen(false);
      searchInputRef.current?.focus();
      return;
    }
    if (typing || nameDialog || settingsOpen || editTrackId || detailsTrackId || radioOpen) return;
    const onButton = Boolean(el && (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button'));
    if (e.key === ' ' && !e.ctrlKey && !onButton) {
      e.preventDefault();
      handleTogglePlay();
    } else if (e.ctrlKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      handleStepTrack(e.key === 'ArrowRight' ? 1 : -1);
    } else if (e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const delta = e.key === 'ArrowUp' ? 0.05 : -0.05;
      setVolume((v) => Math.round(Math.max(0, Math.min(1, v + delta)) * 100) / 100);
    } else if (!e.ctrlKey && !e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      handleSeekBy(e.key === 'ArrowRight' ? 5 : -5);
    }
  };

  // Latest handlers for the media-key and keyboard listeners registered once above.
  useEffect(() => {
    actionsRef.current = { toggle: handleTogglePlay, step: (d) => handleStepTrack(d), seek: handleSeek };
    shortcutRef.current = handleShortcut;
  });

  // Close the track menu on any outside click.
  useEffect(() => {
    if (!menuKey) return;
    const close = () => setMenuKey(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [menuKey]);

  const handleToggleFavorite = async (trackId: string) => {
    const track = trackById.get(trackId);
    if (!isElectronApp || !track || track.source !== 'imported') return;
    const apply = (fav: boolean) =>
      setImportedViews((prev) =>
        prev.map((v) => (v.record.id === trackId ? { ...v, record: { ...v.record, isFavorite: fav } } : v)),
      );
    apply(!track.isFavorite);
    try {
      await setTrackFavorite(trackId, !track.isFavorite);
    } catch (err) {
      apply(track.isFavorite);
      setStatusBanner({ tone: 'error', message: `Could not update favorites: ${errText(err)}` });
    }
  };

  // Ask Valor: one typed line becomes one player action, answered in plain words. Nothing leaves the PC.
  const answerChat = (text: string): string => {
    const intent = parseIntent(text);
    const playable = libraryTracks.filter((t) => t.source === 'imported' && t.isAvailable !== false);
    const now = activeTrack?.source === 'imported' ? activeTrack : null;
    switch (intent.kind) {
      case 'play': {
        const found = matchTracks(intent.query, playable);
        if (!found.length) return `Nothing in your library matches "${intent.query}".`;
        if (now?.id === found[0].id && isPlaying) return `"${found[0].title}" is already playing.`;
        handleSelectTrack(found[0], found);
        return found.length === 1
          ? `Playing "${found[0].title}" by ${found[0].artistName}.`
          : `Playing ${found.length} matches, starting with "${found[0].title}".`;
      }
      case 'pause':
        if (!isPlaying) return 'Nothing is playing right now.';
        handleTogglePlay();
        return 'Paused.';
      case 'resume':
        if (isPlaying) return 'Already playing.';
        if (!playable.length) return 'Import some music first, then I can play it.';
        handleTogglePlay();
        return now ? `Playing "${now.title}".` : 'Playing your songs.';
      case 'next':
      case 'previous':
        if (!now) return 'Nothing is playing right now.';
        handleStepTrack(intent.kind === 'next' ? 1 : -1);
        return intent.kind === 'next' ? 'Skipped to the next song.' : 'Back to the previous song.';
      case 'shuffle':
        commitQueue(setShuffle(queueRef.current, intent.on));
        return intent.on ? 'Shuffle is on.' : 'Shuffle is off.';
      case 'leveling':
        setPlayback({ leveling: intent.on });
        return intent.on ? 'Volume leveling is on.' : 'Volume leveling is off.';
      case 'crossfade':
        setPlayback({ crossfadeSec: intent.seconds });
        return intent.seconds ? `Crossfade set to ${intent.seconds} seconds.` : 'Crossfade is off.';
      case 'nowPlaying':
        return now ? `${isPlaying ? 'Playing' : 'Paused on'} "${now.title}" by ${now.artistName}, from ${now.albumTitle}.` : 'Nothing is playing right now.';
      case 'count':
        return `You have ${playable.length} ${playable.length === 1 ? 'song' : 'songs'} ready to play.`;
      case 'sleep':
        setSleepMode(true);
        return 'Sleep mode on. Press Esc to wake up.';
      case 'help':
        return [
          'play <song, artist or album>',
          'pause / resume / next / previous',
          "what's playing / how many songs",
          'shuffle on or off',
          'leveling on or off',
          'crossfade 2, 4, 6 or off',
          'sleep mode',
        ].join('\n');
      default:
        return 'I only understand player commands. Type "help" to see them.';
    }
  };

  const handleQueueTrack = (track: LibraryTrack, next: boolean) => {
    const q = queueRef.current;
    const updated = next ? playNext(q, track.id) : addToQueue(q, track.id);
    if (q.items.length === 0) playQueue(updated, true);
    else commitQueue(updated);
    setStatusBanner({ tone: 'info', message: next ? `"${track.title}" will play next.` : `Added "${track.title}" to the queue.` });
  };

  const playlistAction = async (action: () => Promise<unknown>, failure: string, success?: string) => {
    try {
      await action();
      setPlaylists(await getPlaylists());
      if (success) setStatusBanner({ tone: 'info', message: success });
    } catch (err) {
      setStatusBanner({ tone: 'error', message: `${failure}: ${errText(err)}` });
    }
  };

  /** .m3u8 / .m3u in: a new playlist of the songs that match the library; the rest is listed, nothing is changed on disk. */
  const handleImportPlaylistFile = async () => {
    try {
      const r = await importPlaylistFile();
      if (!r) return;
      setPlaylists(await getPlaylists());
      const unmatched = r.unmatched.length;
      setStatusBanner({
        tone: unmatched ? 'error' : 'info',
        message:
          r.matched === 0
            ? `No songs in that playlist are in your library, so no playlist was created (${unmatched} not found).`
            : `Imported "${r.name}" with ${r.matched} song${r.matched === 1 ? '' : 's'}${unmatched ? `. ${unmatched} not found in your library and skipped` : ''}.`,
        details: unmatched ? [...r.unmatched.slice(0, 12), ...(unmatched > 12 ? [`…and ${unmatched - 12} more`] : [])] : undefined,
      });
    } catch (err) {
      setStatusBanner({ tone: 'error', message: `Could not import the playlist: ${errText(err)}` });
    }
  };

  const handleExportPlaylistFile = async (pl: Playlist) => {
    try {
      const r = await exportPlaylistFile(pl.id);
      if (r.saved) setStatusBanner({ tone: 'info', message: `Exported "${pl.name}" (${r.count} song${r.count === 1 ? '' : 's'}) to ${r.path}` });
    } catch (err) {
      setStatusBanner({ tone: 'error', message: `Could not export the playlist: ${errText(err)}` });
    }
  };

  const handleNewPlaylist = (addTrackId?: string) =>
    setNameDialog({
      title: 'New playlist',
      initial: '',
      confirmLabel: 'Create',
      onSubmit: (name) =>
        void playlistAction(
          async () => {
            const id = await createPlaylist(name);
            if (addTrackId) await setPlaylistTracks(id, [addTrackId]);
            if (!addTrackId) setActivePlaylistId(id);
          },
          'Could not create the playlist',
          `Created playlist "${name}".`,
        ),
    });

  const handleRenamePlaylist = (pl: Playlist) =>
    setNameDialog({
      title: 'Rename playlist',
      initial: pl.name,
      confirmLabel: 'Rename',
      onSubmit: (name) => void playlistAction(() => renamePlaylist(pl.id, name), 'Could not rename the playlist'),
    });

  const handleDeletePlaylist = (pl: Playlist) => {
    if (!window.confirm(`Delete the playlist "${pl.name}"?\n\nOnly the playlist is deleted. The songs stay in your library and no files are touched.`)) return;
    setActivePlaylistId(null);
    void playlistAction(() => deletePlaylist(pl.id), 'Could not delete the playlist', `Deleted playlist "${pl.name}".`);
  };

  const editPlaylist = (pl: Playlist, ids: string[]) =>
    void playlistAction(() => setPlaylistTracks(pl.id, ids), 'Could not update the playlist');

  const handleAlbumArt = async (trackId: string, reset: boolean) => {
    const key = importedViews.find((v) => v.record.id === trackId)?.record.albumKey;
    if (!key) return;
    try {
      if (reset) await resetAlbumArt(key);
      else if (!(await chooseAlbumArt(key))) return;
      await refreshLibrary();
      setStatusBanner({
        tone: 'info',
        message: reset
          ? 'Album artwork reset to the artwork embedded in the music files.'
          : "Album artwork updated. A copy is kept in Valor's data folder; your music files are unchanged.",
      });
    } catch (err) {
      setStatusBanner({ tone: 'error', message: `Could not change the album artwork: ${errText(err)}` });
    }
  };

  const renderTrackMenu = (track: LibraryTrack, playlistCtx?: { pl: Playlist; index: number }) => {
    const playable = track.source === 'imported' && track.isAvailable;
    return (
      <div
        className="track-menu"
        role="menu"
        onClick={(e) => {
          e.stopPropagation();
          setMenuKey(null); // any item click closes the menu
        }}
      >
        {playable && (
          <>
            <button type="button" role="menuitem" onClick={() => handleQueueTrack(track, true)}>Play next</button>
            <button type="button" role="menuitem" onClick={() => handleQueueTrack(track, false)}>Add to queue</button>
          </>
        )}
        {isElectronApp && (
          <>
            <div className="track-menu-label">Add to playlist</div>
            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                role="menuitem"
                onClick={() =>
                  void playlistAction(
                    () => setPlaylistTracks(pl.id, [...pl.trackIds, track.id]),
                    'Could not add to the playlist',
                    `Added "${track.title}" to "${pl.name}".`,
                  )
                }
              >
                {pl.name}
              </button>
            ))}
            <button type="button" role="menuitem" onClick={() => handleNewPlaylist(track.id)}>
              <PlusIcon size={11} /> New playlist…
            </button>
            {playlistCtx && (
              <button
                type="button"
                role="menuitem"
                onClick={() => editPlaylist(playlistCtx.pl, playlistCtx.pl.trackIds.filter((_, i) => i !== playlistCtx.index))}
              >
                Remove from this playlist
              </button>
            )}
            <div className="track-menu-label">Language</div>
            <div className="track-menu-chips">
              {LANGUAGES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={trackLanguage.get(track.id) === l.id}
                  className={trackLanguage.get(track.id) === l.id ? 'is-active' : ''}
                  onClick={() => setTrackLanguage(track.id, l.id)}
                >
                  {l.label}
                </button>
              ))}
              {languageOverrides[track.id] && (
                <button type="button" role="menuitem" onClick={() => setTrackLanguage(track.id, null)} title="Go back to the automatic guess">
                  Auto
                </button>
              )}
            </div>
            <div className="track-menu-sep" />
            <button type="button" role="menuitem" onClick={() => setEditTrackId(track.id)}>
              Edit details…
            </button>
            <button type="button" role="menuitem" onClick={() => setDetailsTrackId(track.id)}>
              Track details…
            </button>
            <button type="button" role="menuitem" onClick={() => void handleAlbumArt(track.id, false)}>
              Change album artwork…
            </button>
            {track.artSource === 'override' && (
              <button type="button" role="menuitem" onClick={() => void handleAlbumArt(track.id, true)}>
                Reset album artwork
              </button>
            )}
            <button type="button" role="menuitem" onClick={() => void handleLocateTrack(track.id)}>
              Locate file…
            </button>
          </>
        )}
        <div className="track-menu-sep" />
        <button type="button" role="menuitem" className="is-danger" onClick={() => void handleRemoveTrack(track.id)}>
          Remove from library…
        </button>
      </div>
    );
  };

  const renderTrackCard = (
    track: LibraryTrack,
    index = 0,
    list?: LibraryTrack[],
    playlistCtx?: { pl: Playlist; index: number },
    cards = false,
  ) => {
    const rowKey = `${track.id}:${index}`;
    const isCurrent = activeTrack?.id === track.id;
    const isUnavailable = track.source === 'imported' && !track.isAvailable;
    return (
      <div
        key={rowKey}
        className={`track-card-wrap ${isCurrent ? 'is-active' : ''}${
          isUnavailable ? ' is-unavailable' : ''
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              handleSelectTrack(track, list);
            }
          }}
          className={`track-card ${isCurrent ? 'is-active' : ''}${
            isUnavailable ? ' is-unavailable' : ''
          }`}
          onClick={() => handleSelectTrack(track, list)}
          aria-label={isUnavailable ? `${track.title} — file not located` : undefined}
        >
          <div className="track-card-art">
            <CoverArt
              variant={track.artworkVariant}
              accentHex={track.accentHex}
              coverUrl={track.coverUrl}
              alt={`${track.albumTitle} cover`}
              size={cards ? 52 : 40}
            />
            <span className="track-play-overlay" aria-hidden="true">
              <PlayIcon size={14} />
            </span>
          </div>
          <div className="track-card-meta">
            <strong title={track.title}>{track.title}</strong>
            <span className="track-subline">
              {isUnavailable ? 'File not located · ' : ''}
              {track.artistName} · {track.albumTitle}
            </span>
            {isUnavailable && (
              <span className="track-unavailable" role="alert">
                Audio file moved or deleted — use Locate to re-link
              </span>
            )}
          </div>
          <span className="track-col track-col-artist" title={track.artistName}>{track.artistName}</span>
          <span className="track-col track-col-album" title={track.albumTitle}>{track.albumTitle}</span>
          <div className="track-card-right">
            <span className={`track-codec ${track.source === 'mock' ? 'is-demo' : ''}`}>
              {track.codecTag}
            </span>
            <span className="track-duration">{track.durationLabel}</span>
            {isUnavailable ? (
              <button
                type="button"
                className="track-locate-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleLocateTrack(track.id);
                }}
                aria-label={`Locate ${track.title}`}
                title="Locate the moved or deleted audio file"
              >
                Locate
              </button>
            ) : null}
          </div>
        </div>
        {track.source === 'imported' && (
          <div className="track-actions">
            {isElectronApp && (
              <button
                type="button"
                className={`track-action-btn ${track.isFavorite ? 'is-favorite' : ''}`}
                onClick={() => void handleToggleFavorite(track.id)}
                aria-pressed={track.isFavorite}
                aria-label={track.isFavorite ? `Remove ${track.title} from favorites` : `Add ${track.title} to favorites`}
                title={track.isFavorite ? 'Favorite' : 'Add to favorites'}
              >
                <HeartIcon size={13} filled={track.isFavorite} />
              </button>
            )}
            <button
              type="button"
              className="track-action-btn"
              onClick={(e) => {
                e.stopPropagation();
                setMenuKey(menuKey === rowKey ? null : rowKey);
              }}
              aria-haspopup="menu"
              aria-expanded={menuKey === rowKey}
              aria-label={`More actions for ${track.title}`}
              title="Play next, add to queue or playlist, artwork, remove"
            >
              <MoreIcon size={14} />
            </button>
            {menuKey === rowKey && renderTrackMenu(track, playlistCtx)}
          </div>
        )}
      </div>
    );
  };

  const trackListHead = (
    <div className="tracks-head" aria-hidden="true">
      <span />
      <span>Title</span>
      <span className="track-col-artist">Artist</span>
      <span className="track-col-album">Album</span>
      <span className="tracks-head-time">Time</span>
    </div>
  );

  const sectionLabel =
    activeNav === 'home'
      ? 'Home'
      : activeNav === 'albums'
        ? 'Albums'
        : activeNav === 'artists'
          ? 'Artists'
          : activeNav === 'playlists'
            ? 'Playlists'
            : 'Songs';

  return (
    <div className="app-shell">
      {/* crossOrigin: required for the equalizer (Web Audio) to process valor:// media */}
      <audio ref={audioRef} preload="metadata" crossOrigin="anonymous" />
      {/* Live radio has its own element: streams are endless and never join the song queue. */}
      <audio
        ref={radioRef}
        preload="none"
        onPlaying={() => setRadioState('playing')}
        onWaiting={() => setRadioState((st) => (st === 'idle' ? st : 'loading'))}
        onPause={() => setRadioState((st) => (st === 'idle' || st === 'error' ? st : 'paused'))}
        onError={() => radioRef.current?.getAttribute('src') && setRadioState('error')}
      />

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={AUDIO_ACCEPT_ATTR}
        className="sr-only-input"
        aria-label="Import local audio files"
        onChange={(e) => {
          const files = e.target.files;
          void handleImportFiles(files, false).finally(() => {
            if (e.target) e.target.value = '';
          });
        }}
      />

      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="sr-only-input"
        aria-label="Import local music folder"
        onChange={(e) => {
          const files = e.target.files;
          void handleImportFiles(files, true).finally(() => {
            if (e.target) e.target.value = '';
          });
        }}
      />

      <KoiPondBackground
        stillBackground={stillBackground}
        themeId={themeId}
        customWallpaper={customWallpaper}
        wallpaperNonce={wallpaperNonce}
        onWallpaperError={handleWallpaperRuntimeError}
      />

      {/* The red vinyl rests in the bottom-left corner; clicking it opens sleep mode. */}
      <div className="hero-vinyl-stage">
        <button
          type="button"
          className="hero-vinyl-wrap"
          onClick={() => setSleepMode(true)}
          aria-label="Open sleep mode"
          title="Sleep mode"
        >
          <VinylDisc
            variant="blaze"
            spinning={isPlaying && activeTrack?.source === 'imported' && !stillBackground}
            coverUrl={activeTrack?.source === 'imported' ? activeTrack.coverUrl : undefined}
          />
        </button>
      </div>

      {/* Main glassmorphic workspace */}
      <main className="main-stage">
        {/* Top brand badge */}
        <header className="brand-header">
          <div className="brand-wordmark">
            {/* Letters follow the wordmark colour, underline + dot follow the theme accent. */}
            <svg viewBox="370 208 541 174" role="img" aria-label="rushio">
              <g fill="currentColor">
                <path d="M375.67,340v-90h27v15c6-12,15.67-18,29-18,8.67,0,15.67,2.33,21,7l-12,25c-4.67-3.33-10-5-16-5-14.67,0-22,9-22,27v39h-27Z" />
                <path d="M456,250h27v51c0,12.67,5.67,19,17,19s17.33-6.33,18-19v-51h27v90h-26v-11c-6.67,9.33-16.33,14-29,14-22.67,0-34-13-34-39v-54Z" />
                <path d="M618.67,275c-8-6.67-17.33-10-28-10-7.33,0-11,2.33-11,7,0,4,5.67,7,17,9,22.67,4.67,34,15,34,31,0,20-13.33,30-40,30-17.33,0-31.33-5-42-15l15-18c8,7.33,17,11,27,11,8.67,0,13-2.33,13-7s-5.67-8-17-10c-22.67-4.67-34-15-34-31,0-19.33,12.67-29,38-29,16.67,0,30.33,4.33,41,13l-13,19Z" />
                <path d="M646.67,213h27v49c6.67-10,16.33-15,29-15,22,0,33,13,33,39v54h-27v-51c0-12.67-5.67-19-17-19s-17.33,6.33-18,19v51h-27v-127Z" />
                <path d="M752.67,250h27v90h-27v-90Zm0-31h27v22h-27v-22Z" />
                <path fillRule="evenodd" d="M837.67,247c-26.51,0-48,21.49-48,48s21.49,48,48,48,48-21.49,48-48-21.49-48-48-48Zm0,25c12.7,0,23,10.3,23,23s-10.3,23-23,23-23-10.3-23-23,10.3-23,23-23Z" />
              </g>
              <path d="M378,374H884" fill="none" stroke="var(--accent-bright)" strokeWidth="4" strokeLinecap="round" opacity=".8" />
              <circle cx="900.5" cy="374" r="5" fill="var(--accent-bright)" />
            </svg>
            <span className="brand-tagline">Skip the Ordinary</span>
          </div>

          <div className="header-status-pills">
            <button
              type="button"
              className="status-chip"
              onClick={() => setSettingsOpen(true)}
              title="Choose local wallpaper or theme"
            >
              <span>{customWallpaper ? 'Custom Wallpaper' : 'Wallpaper'}</span>
            </button>
            <button
              type="button"
              className="status-chip"
              onClick={() => setStillOverride(!stillBackground)}
              title="Toggle still-background mode"
            >
              <span>{stillBackground ? 'Still Mode' : 'Live Motion'}</span>
            </button>
            <button
              type="button"
              className={`status-chip status-chip-icon ${settingsOpen ? 'is-active' : ''}`}
              onClick={() => setSettingsOpen(true)}
              aria-label="Open Valor settings"
              title="Settings"
            >
              <SettingsIcon size={16} />
            </button>
          </div>
        </header>

        {/* Folders (import sources) + Equalizer */}
        <div className="top-tools">
          <FoldersPanel
            folders={folderGroups}
            selected={selectedFolder}
            languages={languageGroups}
            selectedLanguage={selectedLanguage}
            onSelectLanguage={(lang) => {
              setSelectedLanguage(lang);
              setSelectedFolder(null);
              setSelectedAlbumFilter(null);
              setSelectedArtistFilter(null);
              setSongFilter('all');
              setActiveNav('songs');
            }}
            onSelect={(name) => {
              setSelectedFolder(name);
              setSelectedLanguage(null);
              setSelectedAlbumFilter(null);
              setSelectedArtistFilter(null);
              setSongFilter('all');
              setActiveNav('songs');
            }}
          />
          <Equalizer audioRef={audioRef} />
        </div>

        {/* Bottom-middle Navigation + Search + Import Toolbar */}
        <section className="toolbar-row" aria-label="Library navigation and actions">
          <nav className="nav-pills" aria-label="Primary library sections">
            <button
              type="button"
              className={`nav-pill-btn ${activeNav === 'home' ? 'is-active' : ''}`}
              onClick={() => handleSwitchNav('home')}
            >
              <HomeIcon size={14} />
              <span>Home</span>
            </button>
            <button
              type="button"
              className={`nav-pill-btn ${activeNav === 'songs' ? 'is-active' : ''}`}
              onClick={() => handleSwitchNav('songs')}
            >
              <MusicNoteIcon size={14} />
              <span>Songs</span>
            </button>
            <button
              type="button"
              className={`nav-pill-btn ${activeNav === 'albums' ? 'is-active' : ''}`}
              onClick={() => handleSwitchNav('albums')}
            >
              <DiscIcon size={14} />
              <span>Albums</span>
            </button>
            <button
              type="button"
              className={`nav-pill-btn ${activeNav === 'artists' ? 'is-active' : ''}`}
              onClick={() => handleSwitchNav('artists')}
            >
              <ArtistIcon size={14} />
              <span>Artists</span>
            </button>
            {isElectronApp && (
              <button
                type="button"
                className={`nav-pill-btn ${activeNav === 'playlists' ? 'is-active' : ''}`}
                onClick={() => handleSwitchNav('playlists')}
              >
                <PlaylistIcon size={14} />
                <span>Playlists</span>
              </button>
            )}
          </nav>

          <div className="search-pill">
            <SearchIcon size={15} className="search-pill-icon" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search tracks, albums, or artists"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <CloseIcon size={13} />
              </button>
            )}
          </div>

        </section>

        {/* Import Progress Indicator */}
        {importProgress && (
          <div className="import-progress-banner" role="status" aria-live="polite">
            <div className="import-progress-top">
              <span>
                {importProgress.percentOnly
                  ? 'Downloading: '
                  : importProgress.total > 0
                    ? `Importing ${importProgress.current} of ${importProgress.total}: `
                    : ''}
                <strong>{importProgress.fileName}</strong>
              </span>
              <span>
                {importProgress.total > 0
                  ? `${Math.round((importProgress.current / importProgress.total) * 100)}%`
                  : ''}
              </span>
            </div>
            <div className="import-progress-bar">
              <div
                className="import-progress-fill"
                style={{
                  width: `${importProgress.total > 0 ? Math.round((importProgress.current / importProgress.total) * 100) : 0}%`,
                }}
              />
            </div>
            {isElectronApp && importRequestId && (
              <button
                type="button"
                className="import-cancel-btn"
                onClick={() => serviceCancelImport(importRequestId)}
                aria-label="Cancel import"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {/* Import / Playback Status & Error Banner */}
        {statusBanner && (
          <div
            className={`prototype-banner ${statusBanner.tone === 'error' ? 'is-error' : ''}`}
            role={statusBanner.tone === 'error' ? 'alert' : 'status'}
          >
            <div className="prototype-banner-body">
              <span>{statusBanner.message}</span>
              {statusBanner.action && (
                <button type="button" className="banner-action" onClick={statusBanner.action.run}>
                  {statusBanner.action.label}
                </button>
              )}
              {statusBanner.details && statusBanner.details.length > 0 && (
                <ul className="prototype-banner-details">
                  {statusBanner.details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              )}
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              aria-label="Dismiss message"
            >
              <CloseIcon size={14} />
            </button>
          </div>
        )}

        {/* Clear indicator when showing Demo Fallback */}
        {!libraryLoading && isUsingDemoFallback && (
          <div className="demo-fallback-strip">
            <span>
              <strong>Your library is empty.</strong> The tracks below are labelled DEMO and
              have no audio. Use <strong>Import Music</strong> or <strong>Import Folder</strong>{' '}
              to add MP3, FLAC, M4A, WAV or OGG files
              {isElectronApp ? ', or drag audio files from File Explorer onto this window (Valor copies them into its media folder)' : ''}.
            </span>
          </div>
        )}

        {/* Section Header + Library Content */}
        <section className="library-section" aria-label={sectionLabel}>
          <div className="library-section-header">
            <div className="library-section-title">
              <h2>{sectionLabel}</h2>
              {activeAlbumObj && (
                <button
                  type="button"
                  className="active-filter-chip"
                  onClick={() => setSelectedAlbumFilter(null)}
                >
                  Album: {activeAlbumObj.title} <CloseIcon size={12} />
                </button>
              )}
              {selectedFolder && (
                <button
                  type="button"
                  className="active-filter-chip"
                  onClick={() => setSelectedFolder(null)}
                >
                  Folder: {selectedFolder} <CloseIcon size={12} />
                </button>
              )}
              {selectedLanguage && (
                <button
                  type="button"
                  className="active-filter-chip"
                  onClick={() => setSelectedLanguage(null)}
                >
                  Language: {LANGUAGES.find((l) => l.id === selectedLanguage)?.label} <CloseIcon size={12} />
                </button>
              )}
              {activeArtistObj && (
                <button
                  type="button"
                  className="active-filter-chip"
                  onClick={() => setSelectedArtistFilter(null)}
                >
                  Artist: {activeArtistObj.name} <CloseIcon size={12} />
                </button>
              )}
            </div>

            <div className="import-actions" role="group" aria-label="Add music">
              <button
                type="button"
                className="import-btn is-primary"
                disabled={Boolean(importProgress)}
                onClick={() => {
                  if (isElectronApp) {
                    void handleDesktopImport(false);
                  } else {
                    fileInputRef.current?.click();
                  }
                }}
              >
                Import music
              </button>
              <button
                type="button"
                className="import-btn"
                disabled={Boolean(importProgress)}
                onClick={() => {
                  if (isElectronApp) {
                    void handleDesktopImport(true);
                  } else {
                    folderInputRef.current?.click();
                  }
                }}
              >
                Import folder
              </button>
              {isElectronApp && (
                <button
                  type="button"
                  className="import-btn"
                  disabled={Boolean(importProgress)}
                  onClick={handleOpenYouTubeDialog}
                  title="Download a YouTube video or a whole playlist as MP3 (needs yt-dlp and ffmpeg)"
                >
                  From YouTube
                </button>
              )}
              {isElectronApp && (
                <button
                  type="button"
                  className="import-btn"
                  disabled={Boolean(importProgress)}
                  onClick={handleOpenSpotifyDialog}
                  title="Download a Spotify song, album or playlist as MP3 (audio matched on YouTube; needs yt-dlp and ffmpeg)"
                >
                  From Spotify
                </button>
              )}
              <button
                type="button"
                className={`import-btn fm-launch ${radioState === 'playing' ? 'is-live' : ''}`}
                onClick={() => setRadioOpen(true)}
                title={radioStation && radioState !== 'idle' ? `rushio.fm · ${radioStation.name}` : 'Live radio from around the world'}
              >
                <RadioIcon size={14} />
                <span className="fm-launch-name">rushio<b>.fm</b></span>
                {radioState === 'playing' && <span className="fm-dot" aria-label="On air" />}
              </button>
            </div>
            <span className="library-count">
              {activeNav === 'playlists'
                ? `${playlists.length} playlist${playlists.length === 1 ? '' : 's'}`
                : activeNav === 'albums'
                ? `${filteredAlbums.length} ${isUsingDemoFallback ? 'demo albums' : 'albums'}`
                : activeNav === 'artists'
                  ? `${filteredArtists.length} ${isUsingDemoFallback ? 'demo artists' : 'artists'}`
                  : `${filteredTracks.length} ${isUsingDemoFallback ? 'demo ' : ''}track${filteredTracks.length === 1 ? '' : 's'}`}
            </span>
          </div>

          {libraryLoading ? (
            <div className="empty-state">
              <p>Loading local library...</p>
            </div>
          ) : (
            <div className="view-body" key={activeNav}>
              {/* HOME VIEW */}
              {activeNav === 'home' && (
                <div className="home-view-stack">
                  {isElectronApp && <ListeningDashboard stats={listeningStats} />}
                  {homeMixes.length > 0 ? (
                    <section className="home-mixes" aria-label="Mixes">
                      <h2 className="home-mixes-title">Made for you</h2>
                      <div className="home-subgrid">
                        {homeMixes.map((mix) => (
                          <button
                            key={mix.id}
                            type="button"
                            className="album-card mix-card"
                            onClick={() => handleSelectTrack(mix.tracks[0], mix.tracks)}
                            title={`Play ${mix.title}`}
                          >
                            <div className="mix-collage" aria-hidden="true">
                              {mix.tracks.slice(0, mix.tracks.length >= 4 ? 4 : 1).map((t, _i, shown) => (
                                <CoverArt
                                  key={t.id}
                                  variant={t.artworkVariant}
                                  accentHex={t.accentHex}
                                  coverUrl={t.coverUrl}
                                  alt=""
                                  size={shown.length === 4 ? 32 : 64}
                                />
                              ))}
                            </div>
                            <div className="album-card-info">
                              <strong>{mix.title}</strong>
                              <span>{mix.subtitle}</span>
                              <small>
                                {mix.tracks.length} songs
                              </small>
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  ) : (
                    <div className="home-subgrid">
                      {filteredAlbums.map((album) => (
                        <button
                          key={album.id}
                          type="button"
                          className="album-card"
                          onClick={() => handleOpenAlbum(album)}
                        >
                          <CoverArt
                            variant={album.artworkVariant}
                            accentHex={album.accentHex}
                            coverUrl={album.coverUrl}
                            alt={`${album.title} cover`}
                            size={64}
                          />
                          <div className="album-card-info">
                            <strong>{album.title}</strong>
                            <span>
                              {album.artistName} · {album.year}
                            </span>
                            <small>
                              {album.trackCount} {album.source === 'mock' ? 'demo ' : ''}{album.trackCount === 1 ? 'track' : 'tracks'}
                            </small>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="tracks-grid">
                    {trackListHead}
                    {filteredTracks.slice(0, 6).map((t, i, arr) => renderTrackCard(t, i, arr))}
                  </div>
                </div>
              )}

              {/* SONGS VIEW */}
              {activeNav === 'songs' && (
                <>
                  {!isUsingDemoFallback && (
                    <div className="songs-toolbar">
                      <div className="songs-filter" role="group" aria-label="Show">
                        {(
                          [
                            ['all', 'All songs'],
                            ...(isElectronApp ? [['favorites', 'Favorites']] : []),
                            ['recent-added', 'Recently added'],
                            ...(isElectronApp ? [['recent-played', 'Recently played']] : []),
                          ] as [SongFilter, string][]
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            className={`songs-filter-btn ${songFilter === id ? 'is-active' : ''}`}
                            aria-pressed={songFilter === id}
                            onClick={() => setSongFilter(id)}
                          >
                            {id === 'favorites' && <HeartIcon size={11} filled={songFilter === id} />} {label}
                          </button>
                        ))}
                      </div>
                      <label className="songs-sort">
                        Sort
                        <select
                          value={sortKey}
                          onChange={(e) => setSortKey(e.target.value as SortKey)}
                          disabled={songFilter === 'recent-added' || songFilter === 'recent-played'}
                        >
                          <option value="library">Library order</option>
                          <option value="title">Title</option>
                          <option value="artist">Artist</option>
                          <option value="album">Album</option>
                          <option value="duration">Duration</option>
                          <option value="added">Date added (newest)</option>
                        </select>
                      </label>
                      <div className="view-toggle" role="group" aria-label="Song layout">
                        {(['list', 'cards'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            className={listMode === mode ? 'is-active' : ''}
                            aria-pressed={listMode === mode}
                            onClick={() => setListMode(mode)}
                          >
                            {mode === 'list' ? 'List' : 'Cards'}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {songTracks.length === 0 ? (
                    <div className="empty-state">
                      <p>No music found</p>
                      <button
                        type="button"
                        className="empty-reset-btn"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedAlbumFilter(null);
                          setSelectedArtistFilter(null);
                          setSongFilter('all');
                        }}
                      >
                        Reset filters
                      </button>
                    </div>
                  ) : (
                    <div className={`tracks-grid ${listMode === 'cards' ? 'is-cards' : ''}`}>
                      {listMode === 'list' && trackListHead}
                      <IncrementalList
                        items={songTracks}
                        render={(t, i, arr) => renderTrackCard(t, i, arr, undefined, listMode === 'cards')}
                      />
                    </div>
                  )}
                </>
              )}

              {/* PLAYLISTS VIEW */}
              {activeNav === 'playlists' && (
                <div className="playlists-view">
                  {!activePlaylist ? (
                    <>
                      <div className="playlists-head">
                        <p>Playlists only reference songs in your library. Deleting a playlist never deletes music.</p>
                        <span className="playlists-head-actions">
                          {isElectronApp && (
                            <button type="button" className="playlist-btn" onClick={() => void handleImportPlaylistFile()}>
                              Import playlist…
                            </button>
                          )}
                          <button type="button" className="playlist-btn is-primary" onClick={() => handleNewPlaylist()}>
                            <PlusIcon size={12} /> New playlist
                          </button>
                        </span>
                      </div>
                      {playlists.length === 0 ? (
                        <div className="empty-state">
                          <p>No playlists yet. Create one, or use “⋯ → Add to playlist” on any song.</p>
                        </div>
                      ) : (
                        <div className="albums-grid">
                          {playlists.map((pl) => (
                            <button key={pl.id} type="button" className="album-card is-large" onClick={() => setActivePlaylistId(pl.id)}>
                              <span className="playlist-tile" aria-hidden="true">
                                <PlaylistIcon size={30} />
                              </span>
                              <div className="album-card-info">
                                <strong>{pl.name}</strong>
                                <small>
                                  {pl.trackIds.length} song{pl.trackIds.length === 1 ? '' : 's'}
                                </small>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="playlists-head">
                        <button type="button" className="playlist-btn" onClick={() => setActivePlaylistId(null)}>
                          ← All playlists
                        </button>
                        <h3>{activePlaylist.name}</h3>
                        <span className="library-count">{playlistTracks.length} song{playlistTracks.length === 1 ? '' : 's'}</span>
                        <span className="playlists-head-actions">
                          <button
                            type="button"
                            className="playlist-btn is-primary"
                            disabled={!playlistTracks.some((t) => t.isAvailable)}
                            onClick={() => {
                              const first = playlistTracks.find((t) => t.isAvailable);
                              if (first) handleSelectTrack(first, playlistTracks);
                            }}
                          >
                            <PlayIcon size={11} /> Play
                          </button>
                          <button type="button" className="playlist-btn" onClick={() => handleRenamePlaylist(activePlaylist)}>
                            Rename
                          </button>
                          {isElectronApp && (
                            <button
                              type="button"
                              className="playlist-btn"
                              disabled={activePlaylist.trackIds.length === 0}
                              onClick={() => void handleExportPlaylistFile(activePlaylist)}
                            >
                              Export…
                            </button>
                          )}
                          <button type="button" className="playlist-btn is-danger" onClick={() => handleDeletePlaylist(activePlaylist)}>
                            Delete
                          </button>
                        </span>
                      </div>
                      {playlistTracks.length === 0 ? (
                        <div className="empty-state">
                          <p>This playlist is empty. Use “⋯ → Add to playlist” on a song.</p>
                        </div>
                      ) : (
                        <div className="playlist-rows">
                          {playlistTracks.map((t, i, arr) => (
                            <div key={`${t.id}:${i}`} className="playlist-row">
                              <span className="playlist-order">
                                <button
                                  type="button"
                                  disabled={i === 0}
                                  aria-label={`Move ${t.title} up`}
                                  onClick={() => {
                                    const ids = [...activePlaylist.trackIds];
                                    [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
                                    editPlaylist(activePlaylist, ids);
                                  }}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  disabled={i === arr.length - 1}
                                  aria-label={`Move ${t.title} down`}
                                  onClick={() => {
                                    const ids = [...activePlaylist.trackIds];
                                    [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]];
                                    editPlaylist(activePlaylist, ids);
                                  }}
                                >
                                  ↓
                                </button>
                              </span>
                              {renderTrackCard(t, i, arr, { pl: activePlaylist, index: i })}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ALBUMS VIEW */}
              {activeNav === 'albums' && (
                <>
                  {filteredAlbums.length === 0 ? (
                    <div className="empty-state">
                      <p>No music found</p>
                      <button
                        type="button"
                        className="empty-reset-btn"
                        onClick={() => setSearchQuery('')}
                      >
                        Clear search
                      </button>
                    </div>
                  ) : (
                    <div className="albums-grid">
                      {filteredAlbums.map((album) => (
                        <button
                          key={album.id}
                          type="button"
                          className="album-card is-large"
                          onClick={() => handleOpenAlbum(album)}
                        >
                          <CoverArt
                            variant={album.artworkVariant}
                            accentHex={album.accentHex}
                            coverUrl={album.coverUrl}
                            alt={`${album.title} cover`}
                            size={86}
                          />
                          <div className="album-card-info">
                            <strong>{album.title}</strong>
                            <span>{album.artistName}</span>
                            <small>
                              {album.year} · {album.trackCount}{' '}
                              {album.source === 'mock' ? 'demo ' : ''}
                              {album.trackCount === 1 ? 'track' : 'tracks'}
                            </small>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* ARTISTS VIEW */}
              {activeNav === 'artists' && (
                <>
                  {filteredArtists.length === 0 ? (
                    <div className="empty-state">
                      <p>No music found</p>
                      <button
                        type="button"
                        className="empty-reset-btn"
                        onClick={() => setSearchQuery('')}
                      >
                        Clear search
                      </button>
                    </div>
                  ) : (
                    <div className="artists-grid">
                      {filteredArtists.map((artist) => (
                        <button
                          key={artist.id}
                          type="button"
                          className="artist-card"
                          onClick={() => handleOpenArtist(artist)}
                        >
                          <CoverArt
                            variant={artist.artworkVariant}
                            accentHex={artist.accentHex}
                            coverUrl={artist.coverUrl}
                            alt={artist.name}
                            size={72}
                            round
                          />
                          <div className="artist-card-info">
                            <strong>{artist.name}</strong>
                            <span>{artist.genre}</span>
                            <small>
                              {artist.albumCount} album{artist.albumCount === 1 ? '' : 's'} ·{' '}
                              {artist.trackCount} track{artist.trackCount === 1 ? '' : 's'}
                            </small>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      </main>

      {dropActive && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-target">
            <strong>Drop audio files to import</strong>
            <span>Valor copies them into its media folder. Folders: use Import Folder.</span>
          </div>
        </div>
      )}
      {!sleepMode && <ChatHelper answer={answerChat} />}
      {sleepMode && (
        <SleepMode
          title={activeTrack?.source === 'imported' ? activeTrack.title : null}
          artist={activeTrack?.source === 'imported' ? activeTrack.artistName : null}
          isPlaying={isPlaying}
          currentTimeSec={currentTimeSec}
          durationSec={activeTrack?.durationSec ?? 0}
          coverUrl={activeTrack?.source === 'imported' ? activeTrack.coverUrl : undefined}
          onTogglePlay={handleTogglePlay}
          onPrev={() => handleStepTrack(-1)}
          onNext={() => handleStepTrack(1)}
          onWake={() => setSleepMode(false)}
        />
      )}
      {detailsTrackId && (
        <TrackDetails
          trackId={detailsTrackId}
          title={importedViews.find((v) => v.record.id === detailsTrackId)?.record.title ?? ''}
          gainDb={gainOf(detailsTrackId)}
          onClose={() => setDetailsTrackId(null)}
          onGainSaved={() => void refreshLibrary()}
        />
      )}
      {editTrackId && (
        <MetadataEditor trackId={editTrackId} onClose={() => setEditTrackId(null)} onSaved={() => void refreshLibrary()} />
      )}

      {/* Bottom-right Compact Player */}
      <CompactPlayer
        activeTrack={activeTrack}
        isPlaying={isPlaying}
        currentTimeSec={currentTimeSec}
        onTogglePlay={handleTogglePlay}
        onSeek={handleSeek}
        volume={volume}
        onVolumeChange={setVolume}
        onPrev={() => handleStepTrack(-1)}
        onNext={() => handleStepTrack(1)}
        onJumpToSongs={() => handleSwitchNav('songs')}
        onOpenNowPlaying={() => setNowPlayingOpen(true)}
        shuffle={queue.shuffle}
        repeat={queue.repeat}
        onToggleShuffle={() => commitQueue(setShuffle(queueRef.current, !queueRef.current.shuffle))}
        onCycleRepeat={() => commitQueue({ ...queueRef.current, repeat: cycleRepeat(queueRef.current.repeat) })}
        onLocate={
          selectedTrackId ? () => void handleLocateTrack(selectedTrackId) : undefined
        }
      />

      {nowPlayingOpen && (
        <NowPlaying
          track={activeTrack}
          isFavorite={activeTrack?.isFavorite ?? false}
          canFavorite={isElectronApp && activeTrack?.source === 'imported'}
          isPlaying={isPlaying}
          currentTimeSec={currentTimeSec}
          shuffle={queue.shuffle}
          repeat={queue.repeat}
          queue={queue.items.map((id) => trackById.get(id)).filter((t): t is LibraryTrack => Boolean(t))}
          queueIndex={queue.index}
          sleepTimer={sleepTimer}
          onClose={() => setNowPlayingOpen(false)}
          onTogglePlay={handleTogglePlay}
          onPrev={() => handleStepTrack(-1)}
          onNext={() => handleStepTrack(1)}
          onSeek={handleSeek}
          onToggleShuffle={() => commitQueue(setShuffle(queueRef.current, !queueRef.current.shuffle))}
          onCycleRepeat={() => commitQueue({ ...queueRef.current, repeat: cycleRepeat(queueRef.current.repeat) })}
          onToggleFavorite={() => activeTrack && void handleToggleFavorite(activeTrack.id)}
          onPlayIndex={(i) => playQueue({ ...queueRef.current, index: i })}
          onMove={(from, to) => commitQueue(moveInQueue(queueRef.current, from, to))}
          onRemove={(i) => {
            const q = queueRef.current;
            const next = removeAt(q, i);
            if (i === q.index) {
              if (currentId(next)) playQueue(next, isPlaying);
              else {
                commitQueue(next);
                stopIfActive(q.items[i]);
              }
            } else commitQueue(next);
          }}
          onClearQueue={() => commitQueue(clearUpcoming(queueRef.current))}
          onSetSleep={(v) =>
            setSleepTimer(v === null ? null : v === 'track' ? { kind: 'track' } : { kind: 'time', endsAt: Date.now() + v * 60000 })
          }
        />
      )}

      {radioOpen && (
        <RadioPanel
          station={radioStation}
          state={radioState}
          favorites={favoriteStations}
          volume={volume}
          onPlay={handlePlayStation}
          onToggle={handleToggleRadio}
          onStop={stopRadio}
          onToggleFavorite={(st) => {
            const next = favoriteStations.some((f) => f.id === st.id)
              ? favoriteStations.filter((f) => f.id !== st.id)
              : [...favoriteStations, st];
            setFavoriteStations(next);
            saveFavoriteStations(next);
          }}
          onVolume={setVolume}
          onClose={closeRadio}
        />
      )}

      {nameDialog && (
        <NameDialog
          title={nameDialog.title}
          initial={nameDialog.initial}
          confirmLabel={nameDialog.confirmLabel}
          hint={nameDialog.hint}
          placeholder={nameDialog.placeholder}
          maxLength={nameDialog.maxLength}
          onCancel={() => setNameDialog(null)}
          onSubmit={(name) => {
            setNameDialog(null);
            nameDialog.onSubmit(name);
          }}
        />
      )}

      {/* Settings Dialog */}
      <SettingsModal
        open={settingsOpen}
        isElectron={isElectronApp}
        themeId={themeId}
        stillBackground={stillBackground}
        prefersReducedMotion={prefersReducedMotion}
        contrastMode={contrastMode}
        wallpaperDimming={wallpaperDimming}
        panelOpacity={panelOpacity}
        density={density}
        accentColor={accentColor}
        vinylColor={vinylColor}
        wallpaper={{
          fileName: customWallpaper?.fileName ?? null,
          kind: customWallpaper?.kind ?? null,
        }}
        wallpaperBusy={wallpaperBusy}
        wallpaperError={wallpaperError}
        migrationProgress={migrationProgress}
        migrationResult={migrationResult}
        appInfo={appInfo}
        exportStatus={exportStatus}
        canExport={canExportBrowserLibrary()}
        onChooseLibraryFolder={() => void handleChooseLibraryFolder()}
        onOpenLibraryFolder={() => void openLibraryFolder()}
        onClose={() => setSettingsOpen(false)}
        onSelectTheme={setThemeId}
        onToggleStillBackground={(still) => setStillOverride(still)}
        onSelectContrast={setContrastMode}
        onUpdatePreferences={(patch) => {
          if (patch.wallpaperDimming !== undefined) setWallpaperDimming(patch.wallpaperDimming);
          if (patch.panelOpacity !== undefined) setPanelOpacity(patch.panelOpacity);
          if (patch.density !== undefined) setDensity(patch.density);
          if (patch.accentColor !== undefined) setAccentColor(patch.accentColor ?? null);
          if (patch.vinylColor !== undefined) setVinylColor(patch.vinylColor ?? null);
        }}
        onSelectWallpaperFile={(file) => void handleSelectWallpaperFile(file)}
        onPickWallpaper={() => void handlePickWallpaper()}
        onRestoreDefaultWallpaper={() => void handleRestoreDefaultWallpaper()}
        onExportBrowserLibrary={handleExportBrowserLibrary}
        onImportBrowserLibrary={handleImportBrowserLibrary}
        onCancelMigration={() => {
          if (migrationRequestId) serviceCancelImport(migrationRequestId);
        }}
        onDismissMigrationResult={() => setMigrationResult(null)}
      />
    </div>
  );
}

export default App;
