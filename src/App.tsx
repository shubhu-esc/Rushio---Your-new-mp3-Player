import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseAudioFile } from './audio/metadataParser';
import { CompactPlayer, type PlayerTrackSummary } from './components/CompactPlayer';
import { CoverArt } from './components/CoverArt';
import {
  ArtistIcon,
  ChevronRightIcon,
  CloseIcon,
  DiscIcon,
  ExpandIcon,
  HomeIcon,
  KoiIcon,
  MusicNoteIcon,
  PlayIcon,
  SearchIcon,
  SettingsIcon,
  TrashIcon,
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
import type { Preferences } from '../electron/lib/valor-api-types';
import {
  getLibraryTracks,
  isElectron,
  pickAudioFiles,
  pickFile,
  pickFolder,
  pickWallpaper,
  importFiles as serviceImportFiles,
  importFolder as serviceImportFolder,
  cancelOperation as serviceCancelImport,
  removeLibraryTrack,
  locateLibraryTrack,
  getAppPreferences,
  saveAppPreferences,
  getAppWallpaper,
  saveAppWallpaper,
  clearAppWallpaper,
  recordListeningSegment,
  importBrowserLibrary,
  exportBrowserLibrary,
  nextRequestId,
  type ImportSummary,
  type LibraryTrack as StoredLibraryTrack,
} from './storage/storageService';
import {
  AUDIO_ACCEPT_ATTR,
  detectWallpaperKind,
  getFileExtension,
  isSupportedAudioFile,
  probeWallpaperFile,
} from './utils/mediaSupport';
import './App.css';

interface LibraryTrack extends PlayerTrackSummary {
  albumId: string;
  artistId: string;
  codecTag: string;
  fileName?: string;
  isAvailable?: boolean;
  filePath?: string;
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
}

interface ImportedTrackView {
  record: StoredTrackBase;
  coverUrl?: string;
}

function tracksToViews(tracks: StoredLibraryTrack[]): ImportedTrackView[] {
  return tracks.map((track) => ({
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
      lastModified: track.lastModified,
      addedAt: track.addedAt,
      coverUrl: track.coverUrl,
      audioUrl: track.audioUrl,
      isAvailable: track.isAvailable,
    },
    coverUrl: track.coverUrl,
  }));
}

interface ImportProgressState {
  current: number;
  total: number;
  fileName: string;
}

interface StatusBanner {
  tone: 'info' | 'error';
  message: string;
  details?: string[];
}

const ARTWORK_VARIANTS: MockTrack['artworkVariant'][] = [
  'blaze',
  'koi-wave',
  'amber-grid',
  'moss-rings',
  'crimson-prism',
  'slate-horizon',
];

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
    (browserPrefs.themeId ?? 'koi-amber') as ThemeId,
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importRequestId, setImportRequestId] = useState<string | null>(null);
  const [migrationProgress, setMigrationProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const [migrationResult, setMigrationResult] = useState<{
    imported: number;
    duplicates: number;
    failed: number;
    wallpaper: boolean;
    preferences: boolean;
  } | null>(null);
  const [migrationRequestId, setMigrationRequestId] = useState<string | null>(null);

  const [importedViews, setImportedViews] = useState<ImportedTrackView[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [importProgress, setImportProgress] = useState<ImportProgressState | null>(null);
  const [statusBanner, setStatusBanner] = useState<StatusBanner | null>(null);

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

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);
  const wallpaperUrlRef = useRef<string | null>(null);
  const coverUrlsRef = useRef<string[]>([]);
  // Tracks the listening segment currently in progress. Only real playback time
  // counts: pauses, seek jumps, and play-button clicks without audio are not
  // recorded as listening time.
  const listeningRef = useRef<{
    trackId: string;
    startedAtSec: number;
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
    if (accentColor) {
      root.style.setProperty('--accent-custom', accentColor);
    } else {
      root.style.removeProperty('--accent-custom');
    }
    void saveAppPreferences({
      themeId,
      contrastMode,
      stillOverride,
      wallpaperDimming,
      panelOpacity,
      density,
      accentColor,
    });
  }, [
    themeId,
    contrastMode,
    stillOverride,
    wallpaperDimming,
    panelOpacity,
    density,
    accentColor,
  ]);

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
          setThemeId((prefs.themeId ?? 'koi-amber') as ThemeId);
          setContrastMode((prefs.contrastMode ?? 'standard') as ContrastMode);
          setStillOverride(prefs.stillOverride ?? null);
          setWallpaperDimming(prefs.wallpaperDimming ?? 50);
          setPanelOpacity(prefs.panelOpacity ?? 100);
          setDensity((prefs.density ?? 'comfortable') as 'compact' | 'comfortable');
          setAccentColor(prefs.accentColor ?? null);
        }

        if (isElectronApp) {
          const [tracks, storedWallpaper] = await Promise.all([
            getLibraryTracks(),
            getAppWallpaper(),
          ]);
          nextViews = tracksToViews(tracks);
          if (storedWallpaper && storedWallpaper.url) {
            wallpaper = {
              url: storedWallpaper.url,
              kind: storedWallpaper.kind,
              fileName: storedWallpaper.fileName ?? '',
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
      return importedViews.map(({ record, coverUrl }, index) => ({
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
        coverUrl,
        audioUrl: record.audioUrl,
        artworkVariant: ARTWORK_VARIANTS[index % ARTWORK_VARIANTS.length],
        accentHex: '#eb9338',
        fileName: record.fileName,
        isAvailable: record.isAvailable ?? true,
        filePath: record.filePath,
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

  const filteredTracks = useMemo(() => {
    return libraryTracks.filter((track) => {
      if (selectedAlbumFilter && track.albumId !== selectedAlbumFilter) return false;
      if (selectedArtistFilter && track.artistId !== selectedArtistFilter) return false;
      if (!normalizedQuery) return true;
      return (
        track.title.toLowerCase().includes(normalizedQuery) ||
        track.artistName.toLowerCase().includes(normalizedQuery) ||
        track.albumTitle.toLowerCase().includes(normalizedQuery) ||
        (track.fileName?.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });
  }, [libraryTracks, normalizedQuery, selectedAlbumFilter, selectedArtistFilter]);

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

  // Helper to load and optionally play a real imported audio record
  const loadAudioForTrack = useCallback(
    (trackId: string, shouldPlay: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;

      const found = importedViews.find((v) => v.record.id === trackId);
      if (!found) {
        // Mock track: never pretend to play local audio
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        if (activeAudioUrlRef.current) {
          URL.revokeObjectURL(activeAudioUrlRef.current);
          activeAudioUrlRef.current = null;
        }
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
    [importedViews],
  );

  const handleSelectTrack = (track: LibraryTrack) => {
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

    if (selectedTrackId === track.id) {
      const audio = audioRef.current;
      if (!audio) return;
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

    setSelectedTrackId(track.id);
    loadAudioForTrack(track.id, true);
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
      setSelectedTrackId(firstImported.id);
      loadAudioForTrack(firstImported.id, true);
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
    audio.currentTime = timeSec;
    setCurrentTimeSec(timeSec);
  };

  const handleStepTrack = useCallback(
    (direction: -1 | 1) => {
      const pool = filteredTracks.length > 0 ? filteredTracks : libraryTracks;
      if (pool.length === 0) return;

      if (!activeTrack) {
        const first = pool[0];
        setSelectedTrackId(first.id);
        loadAudioForTrack(first.id, first.source === 'imported');
        return;
      }

      const idx = pool.findIndex((t) => t.id === activeTrack.id);
      const safeIdx = idx >= 0 ? idx : 0;
      const nextTrack = pool[(safeIdx + direction + pool.length) % pool.length];
      setSelectedTrackId(nextTrack.id);
      loadAudioForTrack(nextTrack.id, nextTrack.source === 'imported');
    },
    [activeTrack, filteredTracks, libraryTracks, loadAudioForTrack],
  );

  // Audio element event listeners
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      setCurrentTimeSec(audio.currentTime || 0);
    };
    const listeningPayload = (segment: {
      trackId: string;
      startedAtSec: number;
      endedAtSec: number;
    }) => ({
      trackId: segment.trackId,
      trackTitle: activeTrack?.title ?? '',
      trackArtist: activeTrack?.artistName ?? '',
      trackAlbum: activeTrack?.albumTitle ?? '',
      startedAt: new Date(segment.startedAtSec * 1000).toISOString(),
      endedAt: new Date(segment.endedAtSec * 1000).toISOString(),
      durationSec: Math.max(0, segment.endedAtSec - segment.startedAtSec),
    });

    const endListeningSegment = (endedAtSec: number) => {
      const segment = listeningRef.current;
      if (!segment) return;
      listeningRef.current = null;
      const payload = listeningPayload({ ...segment, endedAtSec });
      if (payload.durationSec > 0) {
        void recordListeningSegment(payload);
      }
    };

    const startListeningSegment = () => {
      if (!activeTrack || activeTrack.source !== 'imported' || !activeTrack.isAvailable) {
        return;
      }
      endListeningSegment(Date.now() / 1000);
      listeningRef.current = {
        trackId: activeTrack.id,
        startedAtSec: Date.now() / 1000,
      };
    };

    const onEnded = () => {
      setIsPlaying(false);
      endListeningSegment(Date.now() / 1000);
      handleStepTrack(1);
    };
    const onPause = () => {
      setIsPlaying(false);
      endListeningSegment(Date.now() / 1000);
    };
    const onPlay = () => {
      setIsPlaying(true);
      startListeningSegment();
    };
    const onSeeking = () => {
      // A seek jump is not listening time: close the open segment at the
      // seek position; a new segment starts when playback resumes.
      endListeningSegment(Date.now() / 1000);
    };
    const onError = () => {
      setIsPlaying(false);
      listeningRef.current = null;
      setStatusBanner({
        tone: 'error',
        message: 'The active audio file could not be played or is unreadable.',
      });
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('seeking', onSeeking);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('seeking', onSeeking);
      audio.removeEventListener('error', onError);
    };
  }, [handleStepTrack]);

  // Best-effort flush of the current listening segment when the window closes.
  useEffect(() => {
    const onBeforeUnload = () => {
      const segment = listeningRef.current;
      const audio = audioRef.current;
      if (!segment || !audio) return;
      listeningRef.current = null;
      const durationSec = Math.max(0, Date.now() / 1000 - segment.startedAtSec);
      if (durationSec <= 0) return;
      const payload = {
        trackId: segment.trackId,
        trackTitle: activeTrack?.title ?? '',
        trackArtist: activeTrack?.artistName ?? '',
        trackAlbum: activeTrack?.albumTitle ?? '',
        startedAt: new Date(segment.startedAtSec * 1000).toISOString(),
        endedAt: new Date().toISOString(),
        durationSec,
      };
      if (isElectronApp) {
        window.valorAPI.flushListening(payload);
      } else {
        void recordListeningSegment(payload);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [activeTrack, isElectronApp]);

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

  const handleImportPaths = async (paths: string[], fromFolder: boolean) => {
    if (paths.length === 0) return;
    setImportProgress(null);
    const requestId = nextRequestId(fromFolder ? 'impf' : 'imp');
    setImportRequestId(requestId);
    let summary: ImportSummary;
    try {
      if (fromFolder) {
        summary = await serviceImportFolder(
          paths[0],
          (p) => setImportProgress({ current: p.current, total: p.total, fileName: p.fileName }),
          requestId,
        );
      } else {
        summary = await serviceImportFiles(
          paths,
          (p) => setImportProgress({ current: p.current, total: p.total, fileName: p.fileName }),
          requestId,
        );
      }
    } finally {
      setImportProgress(null);
      if (importRequestId === requestId) setImportRequestId(null);
    }

    if (isElectronApp) {
      await refreshLibrary();
    }

    const summaryParts: string[] = [];
    if (summary.imported > 0) {
      summaryParts.push(
        `Imported ${summary.imported} track${summary.imported === 1 ? '' : 's'}`,
      );
    }
    if (summary.duplicates > 0) {
      summaryParts.push(`${summary.duplicates} duplicate(s) skipped`);
    }
    if (summary.nonAudio > 0) {
      summaryParts.push(`${summary.nonAudio} non-audio skipped`);
    }
    if (summary.failed > 0) {
      summaryParts.push(`${summary.failed} failed`);
    }
    setStatusBanner({
      tone: summary.failed > 0 ? 'error' : 'info',
      message: summaryParts.join(' · ') || 'Import finished.',
      details: summary.errors.length > 0 ? summary.errors.slice(0, 5) : undefined,
    });
  };

  const refreshLibrary = useCallback(async () => {
    if (!isElectronApp) return;
    const tracks = await getLibraryTracks();
    setImportedViews(tracksToViews(tracks));
  }, []);

  const handleRemoveTrack = async (trackId: string) => {
    const target = importedViews.find((v) => v.record.id === trackId);
    if (!target) return;

    try {
      if (isElectronApp) {
        await removeLibraryTrack(trackId);
      } else {
        await deleteStoredTrack(trackId);
        if (target.coverUrl) {
          URL.revokeObjectURL(target.coverUrl);
          coverUrlsRef.current = coverUrlsRef.current.filter((u) => u !== target.coverUrl);
        }
      }
      setImportedViews((prev) => prev.filter((v) => v.record.id !== trackId));

      if (selectedTrackId === trackId) {
        const audio = audioRef.current;
        if (audio) {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        }
        if (!isElectronApp && activeAudioUrlRef.current) {
          URL.revokeObjectURL(activeAudioUrlRef.current);
          activeAudioUrlRef.current = null;
        }
        setSelectedTrackId(null);
        setIsPlaying(false);
        setCurrentTimeSec(0);
      }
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
    const filePath = await locateLibraryTrack(trackId);
    if (!filePath) return;
    void refreshLibrary();
  };

  const handlePickWallpaper = async () => {
    if (!isElectronApp) return;
    setWallpaperError(null);
    const selected = await pickWallpaper();
    if (!selected) return;

    setWallpaperBusy(true);
    try {
      await saveAppWallpaper(selected.filePath);
      const stored = await getAppWallpaper();
      if (!stored || !stored.url) {
        throw new Error('Wallpaper was not saved.');
      }
      wallpaperUrlRef.current = stored.url;
      setCustomWallpaperWithNonce({
        url: stored.url,
        kind: stored.kind,
        fileName: stored.fileName ?? '',
      });
    } catch (err) {
      setWallpaperError(
        err instanceof Error
          ? err.message
          : `Could not load "${selected.fileName}" as a wallpaper.`,
      );
    } finally {
      setWallpaperBusy(false);
    }
  };

  const handleExportBrowserLibrary = async () => {
    const blob = await exportBrowserLibrary();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `valor-library-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handleImportBrowserLibrary = async () => {
    const jsonPaths = await pickFile('.json');
    if (jsonPaths.length === 0) return;
    const folderPath = await pickFolder();
    if (!folderPath) return;

    const requestId = nextRequestId('mig');
    setMigrationRequestId(requestId);
    setMigrationProgress({ current: 0, total: 0, fileName: '' });
    setMigrationResult(null);
    try {
      const result = await importBrowserLibrary(
        jsonPaths[0],
        folderPath,
        (p) => setMigrationProgress({ current: p.current, total: p.total, fileName: p.fileName }),
        requestId,
      );
      setMigrationResult(result);
    } finally {
      setMigrationProgress(null);
      if (migrationRequestId === requestId) setMigrationRequestId(null);
    }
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

  const renderTrackCard = (track: LibraryTrack) => {
    const isCurrent = activeTrack?.id === track.id;
    const isUnavailable = track.source === 'imported' && !track.isAvailable;
    return (
      <div
        key={track.id}
        className={`track-card-wrap ${isCurrent ? 'is-active' : ''}${
          isUnavailable ? ' is-unavailable' : ''
        }`}
      >
        <button
          type="button"
          className={`track-card ${isCurrent ? 'is-active' : ''}${
            isUnavailable ? ' is-unavailable' : ''
          }`}
          onClick={() => handleSelectTrack(track)}
          aria-label={isUnavailable ? `${track.title} — file not located` : undefined}
        >
          <div className="track-card-art">
            <CoverArt
              variant={track.artworkVariant}
              accentHex={track.accentHex}
              coverUrl={track.coverUrl}
              alt={`${track.albumTitle} cover`}
              size={48}
            />
            <span className="track-play-overlay" aria-hidden="true">
              <PlayIcon size={14} />
            </span>
          </div>
          <div className="track-card-meta">
            <strong>{track.title}</strong>
            <span>
              {isUnavailable ? 'File not located · ' : ''}
              {track.artistName} · {track.albumTitle}
            </span>
            {isUnavailable && (
              <span className="track-unavailable" role="alert">
                Audio file moved or deleted — use Locate to re-link
              </span>
            )}
          </div>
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
            ) : (
              <button
                type="button"
                className="track-remove-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleRemoveTrack(track.id);
                }}
                aria-label={`Remove ${track.title} from Valor library`}
                title="Remove from Valor library (keeps file on device)"
              >
                <TrashIcon size={13} />
              </button>
            )}
          </div>
        </button>
      </div>
    );
  };

  const sectionLabel =
    activeNav === 'home'
      ? 'HOME OVERVIEW'
      : activeNav === 'albums'
        ? 'ALBUMS'
        : activeNav === 'artists'
          ? 'ARTISTS'
          : 'TRACKS';

  return (
    <div className="app-shell">
      <audio ref={audioRef} preload="metadata" />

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
        onWallpaperError={handleWallpaperRuntimeError}
      />

      {/* Left cropped signature red vinyl hero */}
      <div className="hero-vinyl-stage" aria-hidden="true">
        <div className="hero-vinyl-wrap">
          <VinylDisc
            variant="blaze"
            spinning={isPlaying && activeTrack?.source === 'imported' && !stillBackground}
          />
        </div>
      </div>

      {/* Main glassmorphic workspace */}
      <main className="main-stage">
        {/* Top brand badge */}
        <header className="brand-header">
          <div className="brand-pill" aria-label="Valor local music player">
            <span className="brand-pill-logo">VALOR</span>
            <span className="brand-pill-tag">
              {isUsingDemoFallback ? 'DEMO FALLBACK' : 'LOCAL LIBRARY'}
            </span>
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
              <KoiIcon size={14} />
              <span>{stillBackground ? 'Still Mode' : 'Live Motion'}</span>
            </button>
          </div>
        </header>

        {/* Dual feature showcase cards (Albums & Songs) */}
        <section className="showcase-grid" aria-label="Quick collections">
          <article
            className={`showcase-card ${activeNav === 'albums' ? 'is-focused' : ''}`}
            onClick={() => handleSwitchNav('albums')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSwitchNav('albums');
              }
            }}
          >
            <div className="showcase-card-top">
              <span className="showcase-meta">
                {libraryAlbums.length} {isUsingDemoFallback ? 'Demo Albums' : 'Albums'}
              </span>
              <span className="showcase-expand" aria-hidden="true">
                <ExpandIcon size={13} />
              </span>
            </div>

            <div className="showcase-vinyl-preview">
              <VinylDisc variant="blaze" />
            </div>

            <div className="showcase-card-bottom">
              <span
                className={`showcase-label-pill ${activeNav === 'albums' ? 'is-amber' : ''}`}
              >
                Albums
              </span>
            </div>
          </article>

          <article
            className={`showcase-card ${activeNav === 'songs' ? 'is-focused' : ''}`}
            onClick={() => handleSwitchNav('songs')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSwitchNav('songs');
              }
            }}
          >
            <div className="showcase-card-top">
              <span className="showcase-meta">
                {libraryTracks.length} {isUsingDemoFallback ? 'Demo Tracks' : 'Tracks'}
              </span>
              <span className="showcase-expand" aria-hidden="true">
                <ExpandIcon size={13} />
              </span>
            </div>

            <div className="showcase-vinyl-preview">
              <VinylDisc variant="blaze" />
            </div>

            <div className="showcase-card-bottom">
              <span
                className={`showcase-label-pill ${activeNav === 'songs' ? 'is-amber' : ''}`}
              >
                Songs
              </span>
            </div>
          </article>
        </section>

        {/* Valor Deck: displays selected track details + cover art or library status */}
        <button
          type="button"
          className="featured-strip"
          onClick={() => handleSwitchNav(activeTrack ? 'songs' : 'home')}
        >
          <div className="featured-strip-left">
            <CoverArt
              variant={activeTrack?.artworkVariant ?? 'blaze'}
              accentHex={activeTrack?.accentHex}
              coverUrl={activeTrack?.coverUrl}
              alt={activeTrack ? `${activeTrack.albumTitle} artwork` : ''}
              size={40}
              round={!activeTrack?.coverUrl}
            />
            <div className="featured-strip-text">
              <strong>
                {activeTrack ? activeTrack.title : 'VALOR DECK'}
              </strong>
              <span>
                {activeTrack
                  ? `${activeTrack.artistName} · ${activeTrack.albumTitle} · ${activeTrack.durationLabel}${
                      activeTrack.source === 'mock' ? ' · Demo Track' : ''
                    }`
                  : isUsingDemoFallback
                    ? 'Demo Library Active · Import MP3 or audio files to play locally'
                    : `${importedViews.length} local track${importedViews.length === 1 ? '' : 's'} stored offline`}
              </span>
            </div>
          </div>
          <span className="featured-strip-arrow" aria-hidden="true">
            <ChevronRightIcon size={16} />
          </span>
        </button>

        {/* Bottom-middle Navigation + Search + Import Toolbar */}
        <section className="toolbar-row" aria-label="Library navigation and actions">
          <nav className="nav-pills" aria-label="Primary library sections">
            <button
              type="button"
              className={`nav-pill-btn ${activeNav === 'home' ? 'is-active' : ''}`}
              onClick={() => handleSwitchNav('home')}
            >
              <HomeIcon size={14} />
              <span>HOME</span>
            </button>
            <button
              type="button"
              className={`nav-pill-btn ${activeNav === 'songs' ? 'is-active' : ''}`}
              onClick={() => handleSwitchNav('songs')}
            >
              <MusicNoteIcon size={14} />
              <span>SONGS</span>
            </button>
            <button
              type="button"
              className={`nav-pill-btn ${activeNav === 'albums' ? 'is-active' : ''}`}
              onClick={() => handleSwitchNav('albums')}
            >
              <DiscIcon size={14} />
              <span>ALBUMS</span>
            </button>
            <button
              type="button"
              className={`nav-pill-btn ${activeNav === 'artists' ? 'is-active' : ''}`}
              onClick={() => handleSwitchNav('artists')}
            >
              <ArtistIcon size={14} />
              <span>ARTISTS</span>
            </button>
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

          <div className="import-actions">
            <button
              type="button"
              className="import-btn is-primary"
              disabled={Boolean(importProgress)}
              onClick={() => {
                if (isElectronApp) {
                  void pickAudioFiles().then((paths) =>
                    void handleImportPaths(paths, false),
                  );
                } else {
                  fileInputRef.current?.click();
                }
              }}
            >
              IMPORT MUSIC
            </button>
            <button
              type="button"
              className="import-btn"
              disabled={Boolean(importProgress)}
              onClick={() => {
                if (isElectronApp) {
                  void pickFolder().then((folderPath) => {
                    if (folderPath) {
                      void handleImportPaths([folderPath], true);
                    }
                  });
                } else {
                  folderInputRef.current?.click();
                }
              }}
            >
              IMPORT FOLDER
            </button>
          </div>
        </section>

        {/* Import Progress Indicator */}
        {importProgress && (
          <div className="import-progress-banner" role="status" aria-live="polite">
            <div className="import-progress-top">
              <span>
                Importing {importProgress.current} of {importProgress.total}:{' '}
                <strong>{importProgress.fileName}</strong>
              </span>
              <span>
                {Math.round((importProgress.current / importProgress.total) * 100)}%
              </span>
            </div>
            <div className="import-progress-bar">
              <div
                className="import-progress-fill"
                style={{
                  width: `${Math.round((importProgress.current / importProgress.total) * 100)}%`,
                }}
              />
            </div>
            {isElectronApp && importRequestId && (
              <button
                type="button"
                className="import-cancel-btn"
                onClick={() => {
                  serviceCancelImport(importRequestId);
                  setImportProgress(null);
                  setImportRequestId(null);
                }}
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
              <strong>Demo Library:</strong> Your local library is empty, so sample tracks are
              shown as a fallback. Import MP3 or local audio files to listen.
            </span>
          </div>
        )}

        {/* Section Header + Library Content */}
        <section className="library-section" aria-label={sectionLabel}>
          <div className="library-section-header">
            <div className="library-section-title">
              <span className="section-dot" aria-hidden="true" />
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

            <span className="library-count">
              {activeNav === 'albums'
                ? `${filteredAlbums.length} ${isUsingDemoFallback ? 'demo albums' : 'albums'}`
                : activeNav === 'artists'
                  ? `${filteredArtists.length} ${isUsingDemoFallback ? 'demo artists' : 'artists'}`
                  : `${filteredTracks.length} ${isUsingDemoFallback ? 'demo tracks' : 'tracks'}`}
            </span>
          </div>

          {libraryLoading ? (
            <div className="empty-state">
              <p>Loading local library...</p>
            </div>
          ) : (
            <>
              {/* HOME VIEW */}
              {activeNav === 'home' && (
                <div className="home-view-stack">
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
                            {album.trackCount} {album.source === 'mock' ? 'demo tracks' : 'tracks'}
                          </small>
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="tracks-grid">
                    {filteredTracks.slice(0, 6).map(renderTrackCard)}
                  </div>
                </div>
              )}

              {/* SONGS VIEW */}
              {activeNav === 'songs' && (
                <>
                  {filteredTracks.length === 0 ? (
                    <div className="empty-state">
                      <p>No music found</p>
                      <button
                        type="button"
                        className="empty-reset-btn"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedAlbumFilter(null);
                          setSelectedArtistFilter(null);
                        }}
                      >
                        Reset filters
                      </button>
                    </div>
                  ) : (
                    <div className="tracks-grid">
                      {filteredTracks.map(renderTrackCard)}
                    </div>
                  )}
                </>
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
                              {album.source === 'mock' ? 'demo tracks' : 'tracks'}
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
            </>
          )}
        </section>
      </main>

      {/* Right-edge floating action rail */}
      <aside className="right-utility-rail" aria-label="Quick tools">
        <button
          type="button"
          className="utility-circle-btn"
          onClick={() => searchInputRef.current?.focus()}
          aria-label="Focus search"
          title="Focus search"
        >
          <SearchIcon size={17} />
        </button>
        <button
          type="button"
          className={`utility-circle-btn ${settingsOpen ? 'is-active' : ''}`}
          onClick={() => setSettingsOpen(true)}
          aria-label="Open Valor settings and wallpaper picker"
          title="Settings & Wallpaper"
        >
          <SettingsIcon size={17} />
        </button>
        <button
          type="button"
          className={`utility-circle-btn ${stillBackground ? 'is-active' : ''}`}
          onClick={() => setStillOverride(!stillBackground)}
          aria-label={stillBackground ? 'Enable background motion' : 'Use still background mode'}
          title={stillBackground ? 'Enable background motion' : 'Use still background mode'}
        >
          <KoiIcon size={17} />
        </button>
      </aside>

      {/* Bottom-right Compact Player */}
      <CompactPlayer
        activeTrack={activeTrack}
        isPlaying={isPlaying}
        currentTimeSec={currentTimeSec}
        stillBackground={stillBackground}
        onTogglePlay={handleTogglePlay}
        onSeek={handleSeek}
        onPrev={() => handleStepTrack(-1)}
        onNext={() => handleStepTrack(1)}
        onJumpToSongs={() => handleSwitchNav('songs')}
        onLocate={
          selectedTrackId ? () => void handleLocateTrack(selectedTrackId) : undefined
        }
      />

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
        wallpaper={{
          fileName: customWallpaper?.fileName ?? null,
          kind: customWallpaper?.kind ?? null,
        }}
        wallpaperBusy={wallpaperBusy}
        wallpaperError={wallpaperError}
        migrationProgress={migrationProgress}
        migrationResult={migrationResult}
        onClose={() => setSettingsOpen(false)}
        onSelectTheme={setThemeId}
        onToggleStillBackground={(still) => setStillOverride(still)}
        onSelectContrast={setContrastMode}
        onUpdatePreferences={(patch) => void saveAppPreferences(patch)}
        onSelectWallpaperFile={(file) => void handleSelectWallpaperFile(file)}
        onPickWallpaper={() => void handlePickWallpaper()}
        onRestoreDefaultWallpaper={() => void handleRestoreDefaultWallpaper()}
        onExportBrowserLibrary={handleExportBrowserLibrary}
        onImportBrowserLibrary={handleImportBrowserLibrary}
        onCancelMigration={() => {
          if (migrationRequestId) {
            void serviceCancelImport(migrationRequestId);
            setMigrationProgress(null);
          }
        }}
        onDismissMigrationResult={() => setMigrationResult(null)}
      />
    </div>
  );
}

export default App;
