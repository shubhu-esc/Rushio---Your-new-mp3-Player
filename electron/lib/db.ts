import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs from 'sql.js';
import type {
  ListeningSegment,
  ListeningStats,
  PlayerState,
  Playlist,
  Preferences,
  TrackRow,
} from './valor-api-types';

/**
 * Valor desktop database (SQLite via sql.js, WebAssembly, no native build).
 *
 * Runs only in the main process. The whole database lives in memory and is
 * written to <userData>/valor/valor.db after every change, via a temp file +
 * rename so a crash can never leave a half-written database.
 *
 * Only metadata lives here: track records and paths, settings, the wallpaper
 * reference and listening segments. Audio, video and wallpaper files live in
 * the managed media folder; cover art lives in a regenerable cache folder.
 *
 * Schema versioning: bump SCHEMA_VERSION and add a step to MIGRATIONS. Before
 * migrating an existing database a backup copy (valor.db.bak-v<old>) is made.
 */

export const SCHEMA_VERSION = 7;

type SqlStatic = Awaited<ReturnType<typeof initSqlJs>>;
type Database = InstanceType<SqlStatic['Database']>;
type SqlValue = string | number | null;

let db: Database | null = null;
let dbPath = '';

const DEFAULT_PREFS: Preferences = {
  themeId: 'deep-moss',
  contrastMode: 'standard',
  stillOverride: null,
  wallpaperDimming: 50,
  panelOpacity: 100,
  density: 'comfortable',
  accentColor: null,
  vinylColor: null,
  volume: 0.8,
  equalizer: { enabled: true, preset: 'flat', gains: [0, 0, 0, 0, 0, 0] },
  playback: { leveling: false, crossfadeSec: 0 },
  trackLanguages: {},
};

const MIGRATIONS: Record<number, string> = {
  1: `
    CREATE TABLE tracks (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL DEFAULT 'imported',
      file_path TEXT NOT NULL,
      file_name TEXT NOT NULL,
      fingerprint TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      artist TEXT NOT NULL DEFAULT 'Unknown Artist',
      album TEXT NOT NULL DEFAULT 'Unknown Album',
      duration_sec INTEGER NOT NULL DEFAULT 0,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      last_modified INTEGER NOT NULL,
      added_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      cover_path TEXT,
      cover_mime_type TEXT,
      is_available INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE wallpaper (
      id TEXT PRIMARY KEY DEFAULT 'active',
      file_path TEXT, file_name TEXT, kind TEXT, mime_type TEXT,
      file_size INTEGER, updated_at INTEGER
    );
    CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE listening_segments (
      id TEXT PRIMARY KEY,
      track_id TEXT NOT NULL,
      track_title TEXT NOT NULL,
      track_artist TEXT NOT NULL,
      track_album TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT NOT NULL,
      duration_sec REAL NOT NULL,
      session_id TEXT NOT NULL
    );
    CREATE INDEX idx_segments_track ON listening_segments(track_id);
    CREATE INDEX idx_segments_started ON listening_segments(started_at);
  `,
  2: ``, // historical no-op step from the prototype
  3: `
    ALTER TABLE tracks ADD COLUMN content_hash TEXT;
    ALTER TABLE tracks ADD COLUMN is_managed INTEGER NOT NULL DEFAULT 0;
    CREATE INDEX idx_tracks_hash ON tracks(content_hash);
  `,
  4: `
    ALTER TABLE tracks ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE album_art (album_key TEXT PRIMARY KEY, cover_path TEXT NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE playlists (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE playlist_tracks (
      playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      position INTEGER NOT NULL
    );
    CREATE INDEX idx_playlist_tracks ON playlist_tracks(playlist_id, position);
  `,
  // Where a track was imported from (folder name, "Individual imports", "YouTube"…), stored so the
  // Folders list keeps working after the original folder is moved or renamed.
  5: `
    ALTER TABLE tracks ADD COLUMN import_group TEXT;
  `,
  // User corrections, kept apart from the imported values so each field can be reverted.
  // NULL = not edited. Audio files and their tags are never rewritten.
  6: `
    CREATE TABLE track_edits (
      track_id TEXT PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
      title TEXT, artist TEXT, album TEXT, year TEXT, genre TEXT, track_no INTEGER
    );
  `,
  // Per-track volume adjustment (dB) for volume leveling. Playback only; files are never changed.
  7: `
    ALTER TABLE track_edits ADD COLUMN gain_db REAL;
  `,
};

export async function initDb(dataDir: string): Promise<void> {
  flushDb();
  dbPath = path.join(dataDir, 'valor.db');
  fs.mkdirSync(dataDir, { recursive: true });
  const SQL = await initSqlJs({
    locateFile: (file: string) => path.join(path.dirname(require.resolve('sql.js')), file),
  });
  const exists = fs.existsSync(dbPath);
  db = new SQL.Database(exists ? fs.readFileSync(dbPath) : undefined);
  db.run('PRAGMA foreign_keys = ON;');
  migrate(exists);
}

function migrate(existed: boolean): void {
  const database = getDb();
  database.run('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);');
  const from = Number(one<{ version: number }>('SELECT MAX(version) AS version FROM schema_version')?.version ?? 0);
  if (from > SCHEMA_VERSION) {
    throw new Error(
      `This Valor database was created by a newer version (schema ${from}). Update Valor to open it.`,
    );
  }
  if (from === SCHEMA_VERSION) return;
  if (existed && from > 0) {
    fs.copyFileSync(dbPath, `${dbPath}.bak-v${from}`);
  }
  for (let v = from + 1; v <= SCHEMA_VERSION; v += 1) {
    database.run('BEGIN;');
    try {
      if (MIGRATIONS[v].trim()) database.exec(MIGRATIONS[v]);
      database.run('DELETE FROM schema_version;');
      database.run('INSERT INTO schema_version (version) VALUES (?);', [v]);
      database.run('COMMIT;');
    } catch (err) {
      database.run('ROLLBACK;');
      throw err;
    }
  }
  persist();
}

function getDb(): Database {
  if (!db) throw new Error('Valor database is not initialized.');
  return db;
}

export function getDbPath(): string {
  return dbPath;
}

let persistTimer: NodeJS.Timeout | null = null;

/** Writes the database to disk now (temp file + rename, so it is never half-written). */
export function flushDb(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = null;
  if (!db || !dbPath) return;
  const tmp = `${dbPath}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(db.export()));
  fs.renameSync(tmp, dbPath);
}

// Batches writes (a large import changes the database once per file); main.ts flushes on quit.
function persist(): void {
  if (!persistTimer) persistTimer = setTimeout(flushDb, 300);
}

function rows<T>(sql: string, params: SqlValue[] = []): T[] {
  const stmt = getDb().prepare(sql);
  try {
    stmt.bind(params);
    const out: T[] = [];
    while (stmt.step()) out.push(stmt.getAsObject() as T);
    return out;
  } finally {
    stmt.free();
  }
}

function one<T>(sql: string, params: SqlValue[] = []): T | undefined {
  return rows<T>(sql, params)[0];
}

function exec(sql: string, params: SqlValue[] = []): number {
  const database = getDb();
  database.run(sql, params);
  return database.getRowsModified();
}

/* ---------------------------------------------------------------- tracks */

interface TrackDbRow {
  id: string;
  file_path: string;
  file_name: string;
  title: string;
  artist: string;
  album: string;
  duration_sec: number;
  mime_type: string;
  file_size: number;
  added_at: number;
  cover_path: string | null;
  is_managed: number;
  is_favorite: number;
  import_group: string | null;
  year: string | null;
  genre: string | null;
  track_no: number | null;
  gain_db: number | null;
}

/** Same key the UI uses to group albums: album + artist, case-insensitive. */
export function albumKey(album: string, artist: string): string {
  return `album:${album.trim().toLowerCase()}::${artist.trim().toLowerCase()}`;
}

/**
 * Album-level artwork, so every track of an album shows the same cover:
 * 1. the user's override for the album, else
 * 2. the embedded art of the album's earliest-imported track that has art, else
 * 3. none (the UI shows a neutral fallback, never the Valor logo).
 */
export function getTracks(): TrackRow[] {
  const raw = rows<TrackDbRow>(
    `SELECT t.id, t.file_path, t.file_name,
            COALESCE(e.title, t.title) AS title, COALESCE(e.artist, t.artist) AS artist,
            COALESCE(e.album, t.album) AS album, e.year, e.genre, e.track_no, e.gain_db,
            t.duration_sec, t.mime_type, t.file_size, t.added_at, t.cover_path, t.is_managed,
            t.is_favorite, t.import_group
     FROM tracks t LEFT JOIN track_edits e ON e.track_id = t.id
     ORDER BY t.added_at ASC, t.rowid ASC`,
  );
  const overrides = new Map(
    rows<{ album_key: string; updated_at: number }>('SELECT album_key, updated_at FROM album_art').map((r) => [r.album_key, r.updated_at]),
  );
  const lastPlayed = new Map(
    rows<{ track_id: string; last: string }>(
      'SELECT track_id, MAX(ended_at) AS last FROM listening_segments WHERE duration_sec > 0 GROUP BY track_id',
    ).map((r) => [r.track_id, Date.parse(r.last) || 0]),
  );
  const albumCover = new Map<string, string>(); // albumKey -> track id whose embedded art represents the album
  const hasArt = new Map<string, boolean>();
  for (const r of raw) {
    const ok = Boolean(r.cover_path) && fs.existsSync(r.cover_path as string);
    hasArt.set(r.id, ok);
    const key = albumKey(r.album, r.artist);
    if (ok && !albumCover.has(key)) albumCover.set(key, r.id);
  }
  return raw.map((r) => {
    const key = albumKey(r.album, r.artist);
    const override = overrides.get(key);
    const coverTrack = albumCover.get(key);
    return {
      id: r.id,
      filePath: r.file_path,
      fileName: r.file_name,
      title: r.title,
      artist: r.artist,
      album: r.album,
      albumKey: key,
      durationSec: Number(r.duration_sec) || 0,
      mimeType: r.mime_type,
      fileSize: Number(r.file_size) || 0,
      addedAt: Number(r.added_at) || 0,
      lastPlayedAt: lastPlayed.get(r.id) ?? null,
      hasCover: hasArt.get(r.id) ?? false,
      artUrl: override
        ? `valor://album-art/${encodeURIComponent(key)}?v=${override}`
        : coverTrack
          ? `valor://cover/${encodeURIComponent(coverTrack)}`
          : null,
      artSource: override ? 'override' : coverTrack ? 'embedded' : 'none',
      isFavorite: r.is_favorite === 1,
      importGroup: r.import_group || OTHER_GROUP,
      year: r.year ?? null,
      genre: r.genre ?? null,
      trackNo: r.track_no ?? null,
      gainDb: r.gain_db ?? null,
      isManaged: r.is_managed === 1,
      isAvailable: fs.existsSync(r.file_path),
    };
  });
}

export function setFavorite(id: string, favorite: boolean): boolean {
  const changed = exec('UPDATE tracks SET is_favorite = ? WHERE id = ?', [favorite ? 1 : 0, id]);
  persist();
  return changed > 0;
}

export function albumExists(key: string): boolean {
  return getTracks().some((t) => t.albumKey === key);
}

export function getAlbumArtPath(key: string): string | null {
  return one<{ cover_path: string }>('SELECT cover_path FROM album_art WHERE album_key = ?', [key])?.cover_path ?? null;
}

/** Returns the previous override file (if any) so the caller can delete it. */
export function setAlbumArt(key: string, coverPath: string): string | null {
  const previous = getAlbumArtPath(key);
  exec(
    `INSERT INTO album_art (album_key, cover_path, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(album_key) DO UPDATE SET cover_path = excluded.cover_path, updated_at = excluded.updated_at`,
    [key, coverPath, Date.now()],
  );
  persist();
  return previous;
}

export function clearAlbumArt(key: string): string | null {
  const previous = getAlbumArtPath(key);
  exec('DELETE FROM album_art WHERE album_key = ?', [key]);
  persist();
  return previous;
}

/* ------------------------------------------------------------- playlists */

export function getPlaylists(): Playlist[] {
  const items = rows<{ playlist_id: string; track_id: string }>(
    'SELECT playlist_id, track_id FROM playlist_tracks ORDER BY playlist_id, position',
  );
  return rows<{ id: string; name: string; created_at: number; updated_at: number }>(
    'SELECT id, name, created_at, updated_at FROM playlists ORDER BY created_at ASC',
  ).map((p) => ({
    id: p.id,
    name: p.name,
    createdAt: Number(p.created_at),
    updatedAt: Number(p.updated_at),
    trackIds: items.filter((i) => i.playlist_id === p.id).map((i) => i.track_id),
  }));
}

export function createPlaylist(name: string): string {
  const id = crypto.randomUUID();
  const now = Date.now();
  exec('INSERT INTO playlists (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [id, name, now, now]);
  persist();
  return id;
}

export function renamePlaylist(id: string, name: string): boolean {
  const changed = exec('UPDATE playlists SET name = ?, updated_at = ? WHERE id = ?', [name, Date.now(), id]);
  persist();
  return changed > 0;
}

/** Deletes only the playlist and its entries; tracks and files are untouched. */
export function deletePlaylist(id: string): boolean {
  const changed = exec('DELETE FROM playlists WHERE id = ?', [id]);
  persist();
  return changed > 0;
}

/** Replaces a playlist's ordered contents (used for add, remove and reorder). Unknown track ids are dropped. */
export function setPlaylistTracks(id: string, trackIds: string[]): boolean {
  if (!one('SELECT 1 AS x FROM playlists WHERE id = ?', [id])) return false;
  const known = new Set(rows<{ id: string }>('SELECT id FROM tracks').map((r) => r.id));
  const database = getDb();
  database.run('BEGIN;');
  try {
    database.run('DELETE FROM playlist_tracks WHERE playlist_id = ?', [id]);
    trackIds.filter((t) => known.has(t)).forEach((t, i) => {
      database.run('INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)', [id, t, i]);
    });
    database.run('UPDATE playlists SET updated_at = ? WHERE id = ?', [Date.now(), id]);
    database.run('COMMIT;');
  } catch (err) {
    database.run('ROLLBACK;');
    throw err;
  }
  persist();
  return true;
}

export function getTrackPaths(id: string): { filePath: string; coverPath: string | null; isManaged: boolean } | undefined {
  const r = one<{ file_path: string; cover_path: string | null; is_managed: number }>(
    'SELECT file_path, cover_path, is_managed FROM tracks WHERE id = ?',
    [id],
  );
  return r ? { filePath: r.file_path, coverPath: r.cover_path, isManaged: r.is_managed === 1 } : undefined;
}

export function hasContentHash(hash: string): boolean {
  return Boolean(one('SELECT 1 AS x FROM tracks WHERE content_hash = ?', [hash]));
}

export interface NewTrack {
  filePath: string;
  fileName: string;
  contentHash: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  mimeType: string;
  fileSize: number;
  lastModified: number;
  coverPath: string | null;
  coverMimeType: string | null;
  importGroup?: string;
}

export const INDIVIDUAL_GROUP = 'Individual imports';
export const OTHER_GROUP = 'Other imports';

/** Import label for a track already in the library, from where its copy sits under Valor's Music folder. */
export function groupFromPath(filePath: string, musicRoot: string): string {
  const rel = path.relative(musicRoot, path.dirname(filePath));
  if (rel.startsWith('..') || path.isAbsolute(rel)) return OTHER_GROUP;
  const parts = rel.split(path.sep).filter(Boolean);
  if (parts.length === 0) return INDIVIDUAL_GROUP;
  if (parts[0].toLowerCase() === 'spotify') return parts[1] ? `Spotify · ${parts[1]}` : 'Spotify';
  return parts[0];
}

/** One-time fill for tracks imported before import groups were stored. Never touches files. */
export function backfillImportGroups(musicRoot: string): number {
  const missing = rows<{ id: string; file_path: string }>('SELECT id, file_path FROM tracks WHERE import_group IS NULL');
  for (const r of missing) exec('UPDATE tracks SET import_group = ? WHERE id = ?', [groupFromPath(r.file_path, musicRoot), r.id]);
  if (missing.length) persist();
  return missing.length;
}

export function insertTrack(t: NewTrack): string {
  const id = crypto.randomUUID();
  const now = Date.now();
  exec(
    `INSERT INTO tracks (id, source, file_path, file_name, fingerprint, title, artist, album,
       duration_sec, mime_type, file_size, last_modified, added_at, updated_at, cover_path,
       cover_mime_type, is_available, content_hash, is_managed, import_group)
     VALUES (?, 'imported', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?)`,
    [
      id, t.filePath, t.fileName, `sha256:${t.contentHash}`, t.title, t.artist, t.album,
      Math.round(t.durationSec), t.mimeType, t.fileSize, t.lastModified, now, now,
      t.coverPath, t.coverMimeType, t.contentHash, t.importGroup || OTHER_GROUP,
    ],
  );
  persist();
  return id;
}

export function replaceTrackFile(id: string, t: Pick<NewTrack, 'filePath' | 'fileName' | 'contentHash' | 'fileSize' | 'lastModified'>): boolean {
  const changed = exec(
    `UPDATE tracks SET file_path = ?, file_name = ?, fingerprint = ?, content_hash = ?, file_size = ?,
       last_modified = ?, is_managed = 1, updated_at = ? WHERE id = ?`,
    [t.filePath, t.fileName, `sha256:${t.contentHash}`, t.contentHash, t.fileSize, t.lastModified, Date.now(), id],
  );
  persist();
  return changed > 0;
}

/* ------------------------------------------------------- metadata edits */

export const EDIT_FIELDS = ['title', 'artist', 'album', 'year', 'genre', 'trackNo', 'gainDb'] as const;
export const GAIN_MIN_DB = -12;
export const GAIN_MAX_DB = 6;
export type EditField = (typeof EDIT_FIELDS)[number];
export type TrackEdits = Partial<Record<EditField, string | number | null>>;
const EDIT_COLUMN: Record<EditField, string> = { title: 'title', artist: 'artist', album: 'album', year: 'year', genre: 'genre', trackNo: 'track_no', gainDb: 'gain_db' };

/** Validates edits from the UI. A field set to null (or '') reverts to the imported value. */
export function sanitizeEdits(input: unknown): TrackEdits {
  const p = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: TrackEdits = {};
  for (const f of EDIT_FIELDS) {
    if (!(f in p)) continue;
    const raw = p[f];
    const v = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
    if (raw === null || v === '') out[f] = null;
    else if (f === 'year') {
      if (!/^\d{4}$/.test(v)) throw new Error('Year must be four digits, like 1999.');
      out.year = v;
    } else if (f === 'gainDb') {
      const n = Number(v);
      if (!Number.isFinite(n) || n < GAIN_MIN_DB || n > GAIN_MAX_DB) throw new Error(`Volume adjustment must be between ${GAIN_MIN_DB} and +${GAIN_MAX_DB} dB.`);
      out.gainDb = n === 0 ? null : Math.round(n * 2) / 2;
    } else if (f === 'trackNo') {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 999) throw new Error('Track number must be a whole number from 1 to 999.');
      out.trackNo = n;
    } else {
      if (v.length > 300) throw new Error('Text fields can be at most 300 characters.');
      out[f] = v;
    }
  }
  return out;
}

export function getTrackEdits(id: string): Record<EditField, string | number | null> {
  const r = one<Record<string, string | number | null>>('SELECT * FROM track_edits WHERE track_id = ?', [id]);
  return Object.fromEntries(EDIT_FIELDS.map((f) => [f, r?.[EDIT_COLUMN[f]] ?? null])) as Record<EditField, string | number | null>;
}

/** Imported title/artist/album (what Valor read when the file was added). */
export function getImportedText(id: string): { title: string; artist: string; album: string } | null {
  return one<{ title: string; artist: string; album: string }>('SELECT title, artist, album FROM tracks WHERE id = ?', [id]) ?? null;
}

export function saveTrackEdits(id: string, edits: TrackEdits): boolean {
  if (!one('SELECT 1 AS x FROM tracks WHERE id = ?', [id])) return false;
  const merged = { ...getTrackEdits(id), ...edits };
  // An edit equal to the imported value is no edit at all.
  const imported = getImportedText(id);
  for (const f of ['title', 'artist', 'album'] as const) if (merged[f] === imported?.[f]) merged[f] = null;
  if (EDIT_FIELDS.every((f) => merged[f] === null)) exec('DELETE FROM track_edits WHERE track_id = ?', [id]);
  else {
    exec(
      `INSERT INTO track_edits (track_id, title, artist, album, year, genre, track_no, gain_db) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(track_id) DO UPDATE SET title = excluded.title, artist = excluded.artist, album = excluded.album,
         year = excluded.year, genre = excluded.genre, track_no = excluded.track_no, gain_db = excluded.gain_db`,
      [id, merged.title, merged.artist, merged.album, merged.year, merged.genre, merged.trackNo, merged.gainDb],
    );
  }
  persist();
  return true;
}

/* ---------------------------------------------------- remove with undo */

export interface TrackSnapshot {
  track: Record<string, unknown>;
  edits: Record<string, unknown> | null;
  playlists: Array<Record<string, unknown>>;
}

/** Everything a library entry owns in the database, so a removal can be undone exactly. */
export function snapshotTrack(id: string): TrackSnapshot | null {
  const track = one<Record<string, unknown>>('SELECT * FROM tracks WHERE id = ?', [id]);
  if (!track) return null;
  return {
    track,
    edits: one<Record<string, unknown>>('SELECT * FROM track_edits WHERE track_id = ?', [id]) ?? null,
    playlists: rows<Record<string, unknown>>('SELECT * FROM playlist_tracks WHERE track_id = ?', [id]),
  };
}

const insertRow = (table: string, row: Record<string, unknown>) => {
  const cols = Object.keys(row);
  exec(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => row[c] as never));
};

/** Puts a removed entry back (same id, favorites, edits and playlist positions). False if it is already back. */
export function restoreTrack(snap: TrackSnapshot): boolean {
  if (one('SELECT 1 AS x FROM tracks WHERE id = ? OR content_hash = ?', [snap.track.id as string, snap.track.content_hash as string])) return false;
  const database = getDb();
  database.run('BEGIN;');
  try {
    insertRow('tracks', snap.track);
    if (snap.edits) insertRow('track_edits', snap.edits);
    for (const pt of snap.playlists) {
      if (one('SELECT 1 AS x FROM playlists WHERE id = ?', [pt.playlist_id as string])) insertRow('playlist_tracks', pt);
    }
    database.run('COMMIT;');
  } catch (err) {
    database.run('ROLLBACK;');
    throw err;
  }
  persist();
  return true;
}

export function deleteTrack(id: string): boolean {
  const changed = exec('DELETE FROM tracks WHERE id = ?', [id]);
  persist();
  return changed > 0;
}

export function updateTrackDuration(id: string, durationSec: number): void {
  exec('UPDATE tracks SET duration_sec = ?, updated_at = ? WHERE id = ? AND duration_sec = 0', [
    Math.round(durationSec),
    Date.now(),
    id,
  ]);
  persist();
}

/* ------------------------------------------------------------- wallpaper */

export interface WallpaperDbRow {
  filePath: string;
  fileName: string;
  kind: 'image' | 'video';
  updatedAt: number;
}

export function getWallpaperRow(): WallpaperDbRow | null {
  const r = one<{ file_path: string | null; file_name: string | null; kind: string | null; updated_at: number | null }>(
    "SELECT file_path, file_name, kind, updated_at FROM wallpaper WHERE id = 'active'",
  );
  if (!r?.file_path) return null;
  return {
    filePath: r.file_path,
    fileName: r.file_name ?? path.basename(r.file_path),
    kind: r.kind === 'video' ? 'video' : 'image',
    updatedAt: Number(r.updated_at) || 0,
  };
}

export function setWallpaperRow(row: { filePath: string; kind: 'image' | 'video'; mimeType: string; fileSize: number }): void {
  exec(
    `INSERT INTO wallpaper (id, file_path, file_name, kind, mime_type, file_size, updated_at)
     VALUES ('active', ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET file_path = excluded.file_path, file_name = excluded.file_name,
       kind = excluded.kind, mime_type = excluded.mime_type, file_size = excluded.file_size,
       updated_at = excluded.updated_at`,
    [row.filePath, path.basename(row.filePath), row.kind, row.mimeType, row.fileSize, Date.now()],
  );
  persist();
}

export function clearWallpaperRow(): void {
  exec("DELETE FROM wallpaper WHERE id = 'active'");
  persist();
}

/* ------------------------------------------------------------- settings */

/** App-level settings (not UI preferences), e.g. the managed library folder. */
export function getSetting(key: string): string | null {
  const r = one<{ value: string }>('SELECT value FROM preferences WHERE key = ?', [`setting:${key}`]);
  return r ? (JSON.parse(r.value) as string) : null;
}

export function setSetting(key: string, value: string): void {
  exec(
    'INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [`setting:${key}`, JSON.stringify(value)],
  );
  persist();
}

export function getPreferences(): Preferences {
  const prefs: Record<string, unknown> = { ...DEFAULT_PREFS };
  for (const r of rows<{ key: string; value: string }>('SELECT key, value FROM preferences')) {
    if (!(r.key in DEFAULT_PREFS)) continue;
    try {
      prefs[r.key] = JSON.parse(r.value);
    } catch {
      // ignore a corrupt value; the default stays in place
    }
  }
  return prefs as unknown as Preferences;
}

/** Validates every field: the patch comes from the renderer or a migration file. */
export function sanitizePreferences(input: unknown): Partial<Preferences> {
  const p = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: Partial<Preferences> = {};
  const num = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;
  if (typeof p.themeId === 'string' && ['koi-amber', 'deep-moss', 'crimson-slate'].includes(p.themeId)) out.themeId = p.themeId;
  if (p.contrastMode === 'standard' || p.contrastMode === 'high') out.contrastMode = p.contrastMode;
  if (p.stillOverride === null || typeof p.stillOverride === 'boolean') out.stillOverride = p.stillOverride;
  if (num(p.wallpaperDimming, 0, 100) !== undefined) out.wallpaperDimming = num(p.wallpaperDimming, 0, 100);
  if (num(p.panelOpacity, 40, 100) !== undefined) out.panelOpacity = num(p.panelOpacity, 40, 100);
  if (p.density === 'compact' || p.density === 'comfortable') out.density = p.density;
  if (p.accentColor === null || (typeof p.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(p.accentColor))) out.accentColor = p.accentColor;
  if (p.vinylColor === null || (typeof p.vinylColor === 'string' && /^#[0-9a-f]{6}$/i.test(p.vinylColor))) out.vinylColor = p.vinylColor;
  if (num(p.volume, 0, 1) !== undefined) out.volume = num(p.volume, 0, 1);
  if (p.equalizer && typeof p.equalizer === 'object') {
    const e = p.equalizer as Record<string, unknown>;
    const gains = Array.isArray(e.gains) ? e.gains : [];
    out.equalizer = {
      enabled: e.enabled !== false,
      preset: typeof e.preset === 'string' && /^[a-z]{1,20}$/.test(e.preset) ? e.preset : 'custom',
      gains: [0, 1, 2, 3, 4, 5].map((i) => Math.round(num(gains[i], -12, 12) ?? 0)),
    };
  }
  if (p.playback && typeof p.playback === 'object') {
    const b = p.playback as Record<string, unknown>;
    out.playback = { leveling: b.leveling === true, crossfadeSec: [0, 2, 4, 6].includes(b.crossfadeSec as number) ? (b.crossfadeSec as number) : 0 };
  }
  if (p.trackLanguages && typeof p.trackLanguages === 'object' && !Array.isArray(p.trackLanguages)) {
    // Track ids are uuids; anything else, any other language, or an absurd count is dropped.
    const langs: Preferences['trackLanguages'] = {};
    for (const [id, lang] of Object.entries(p.trackLanguages as Record<string, unknown>).slice(0, 100_000)) {
      if (/^[A-Za-z0-9_-]{1,80}$/.test(id) && (lang === 'nepali' || lang === 'english' || lang === 'hindi')) langs[id] = lang;
    }
    out.trackLanguages = langs;
  }
  return out;
}

export function setPreferences(patch: Partial<Preferences>): Preferences {
  for (const [key, value] of Object.entries(sanitizePreferences(patch))) {
    exec(
      'INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, JSON.stringify(value)],
    );
  }
  persist();
  return getPreferences();
}

/* ----------------------------------------------------------- listening */

const sessionId = crypto.randomUUID();

export function recordSegment(s: ListeningSegment): void {
  exec(
    `INSERT INTO listening_segments (id, track_id, track_title, track_artist, track_album,
       started_at, ended_at, duration_sec, session_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), s.trackId, s.trackTitle, s.trackArtist, s.trackAlbum, s.startedAt, s.endedAt, s.durationSec, sessionId],
  );
  persist();
}

/** Local calendar date key, e.g. 2026-12-13. */
export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Monday of the week containing d (weeks run Monday to Sunday). */
export function startOfWeek(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7));
  return r;
}

export function computeStats(
  segs: Array<{ track_id: string; track_title: string; track_artist: string; track_album: string; started_at: string; duration_sec: number }>,
  now: Date,
): ListeningStats {
  const today = dateKey(now);
  const weekStart = dateKey(startOfWeek(now));
  const monthStart = dateKey(new Date(now.getFullYear(), now.getMonth(), 1));
  const days: ListeningStats['days'] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    days.push({ date: dateKey(d), label: d.toLocaleDateString(undefined, { weekday: 'short' }), seconds: 0 });
  }
  const byDay = new Map(days.map((d) => [d.date, d]));
  const byTrack = new Map<string, ListeningStats['topTracks'][number]>();
  const stats = { todaySec: 0, weekSec: 0, monthSec: 0, totalSec: 0 };

  for (const s of segs) {
    const sec = Number(s.duration_sec);
    if (!(sec > 0)) continue;
    const key = dateKey(new Date(s.started_at));
    stats.totalSec += sec;
    if (key === today) stats.todaySec += sec;
    if (key >= weekStart && key <= today) stats.weekSec += sec;
    if (key >= monthStart && key <= today) stats.monthSec += sec;
    const day = byDay.get(key);
    if (day) day.seconds += sec;
    const t = byTrack.get(s.track_id);
    if (t) t.seconds += sec;
    else byTrack.set(s.track_id, { trackId: s.track_id, title: s.track_title, artist: s.track_artist, album: s.track_album, seconds: sec });
  }
  const topTracks = [...byTrack.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 10);
  return { ...stats, days, topTracks };
}

export function getListeningStats(): ListeningStats {
  return computeStats(
    rows('SELECT track_id, track_title, track_artist, track_album, started_at, duration_sec FROM listening_segments'),
    new Date(),
  );
}

/* ----------------------------------------------------------- player state */

export function getPlayerState(): PlayerState | null {
  const raw = getSetting('playerState');
  if (!raw) return null;
  try {
    return sanitizePlayerState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function setPlayerState(state: PlayerState): void {
  setSetting('playerState', JSON.stringify(state));
}

/** Validates player state coming from the renderer. */
export function sanitizePlayerState(input: unknown): PlayerState {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const ids = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 100).slice(0, 5000) : [];
  const items = ids(s.items);
  const index = Number.isInteger(s.index) ? Math.min(Math.max(Number(s.index), -1), items.length - 1) : -1;
  const pos = Number(s.positionSec);
  return {
    items,
    index,
    original: Array.isArray(s.original) ? ids(s.original) : null,
    shuffle: s.shuffle === true,
    repeat: s.repeat === 'all' || s.repeat === 'one' ? s.repeat : 'off',
    positionSec: Number.isFinite(pos) && pos > 0 && pos < 86400 ? pos : 0,
  };
}

/** File behind a track's album-level artwork (override or the album's embedded cover). */
export function getAlbumArtFile(trackId: string): string | null {
  const t = getTracks().find((x) => x.id === trackId);
  if (!t?.artUrl) return null;
  if (t.artSource === 'override') return getAlbumArtPath(t.albumKey);
  const coverTrackId = decodeURIComponent(t.artUrl.slice('valor://cover/'.length));
  return getTrackPaths(coverTrackId)?.coverPath ?? null;
}

/** True when the library already has a song with this title and artist (case-insensitive). */
export function hasTitleArtist(title: string, artist: string): boolean {
  return Boolean(
    one('SELECT 1 AS x FROM tracks WHERE lower(trim(title)) = lower(trim(?)) AND lower(trim(artist)) = lower(trim(?))', [title, artist]),
  );
}

export function deleteSetting(key: string): void {
  exec('DELETE FROM preferences WHERE key = ?', [`setting:${key}`]);
  persist();
}
