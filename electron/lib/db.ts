import fs from 'node:fs';
import path from 'node:path';
import sqlInit from 'sql.js';

/**
 * Valor desktop local database.
 *
 * Powered by sql.js (pure JavaScript/WebAssembly SQLite). Runs only in the
 * Electron main process. The renderer never touches the database file or the
 * filesystem directly; all access goes through typed IPC handlers in main.ts.
 *
 * Database location: <userData>/valor/valor.db -- an app-specific subfolder of
 * Electron's userData directory. Full audio/video files are never stored here
 * or in any browser storage: only file paths, metadata, cover-art cache
 * references, settings, and listening segments.
 *
 * Schema versioning: bump SCHEMA_VERSION and add a migration step in migrate()
 * whenever the schema changes, so existing user libraries survive updates.
 */

export const SCHEMA_VERSION = 2;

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

export interface WallpaperRow {
  filePath?: string;
  fileName?: string;
  kind: 'image' | 'video';
  mimeType?: string;
  fileSize?: number;
  updatedAt?: number;
}

export interface Preferences {
  themeId: string;
  contrastMode: string;
  stillOverride: boolean | null;
  wallpaperDimming: number;   // 0-100
  panelOpacity: number;       // 0-100
  density: 'compact' | 'comfortable';
  accentColor?: string | null;
}

export interface ListeningSegmentInput {
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  trackAlbum: string;
  startedAt: string; // ISO-8601 local time
  endedAt: string;   // ISO-8601 local time
  durationSec: number; // actual seconds played (pauses / seek jumps excluded)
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

const USER_DATA_SUBFOLDER = 'valor';
const DB_FILE_NAME = 'valor.db';
const DEFAULT_PREFS: Preferences = {
  themeId: 'koi-amber',
  contrastMode: 'standard',
  stillOverride: null,
  wallpaperDimming: 50,
  panelOpacity: 100,
  density: 'comfortable',
  accentColor: null,
};

let dbInstance: SqlDatabase | null = null;
let dbPath = '';

type SqlApi = Awaited<ReturnType<typeof sqlInit>>;
type SqlDatabase = InstanceType<NonNullable<SqlApi['Database']>>;

export async function initDb(userDataDir: string): Promise<void> {
  dbPath = path.join(userDataDir, USER_DATA_SUBFOLDER, DB_FILE_NAME);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const api = await sqlInit();
  const exists = fs.existsSync(dbPath);
  const data = exists ? fs.readFileSync(dbPath) : undefined;
  const database = new api.Database(data);
  dbInstance = database;

  migrate(database);
  if (!exists) {
    persist(database);
  }
}

export function getDb(): SqlDatabase {
  if (!dbInstance) {
    throw new Error('Valor database is not initialized.');
  }
  return dbInstance;
}

export function getDbPath(): string {
  return dbPath;
}

function persist(database: SqlDatabase): void {
  if (!dbPath) return;
  fs.writeFileSync(dbPath, Buffer.from(database.export()));
}

function run(database: SqlDatabase, sql: string, params: unknown[] = []): { changes: number } {
  const stmt = database.prepare(sql);
  try {
    const result = stmt.run(params);
    return { changes: result.changes ?? 0 };
  } finally {
    stmt.free();
  }
}

function all<T = unknown>(
  database: SqlDatabase,
  sql: string,
  params: unknown[] = [],
): T[] {
  const stmt = database.prepare(sql);
  try {
    return (stmt.all(params) as unknown[]) as T[];
  } finally {
    stmt.free();
  }
}

function get<T = unknown>(
  database: SqlDatabase,
  sql: string,
  params: unknown[] = [],
): T | undefined {
  const stmt = database.prepare(sql);
  try {
    return (stmt.get(params) as unknown) as T | undefined;
  } finally {
    stmt.free();
  }
}

function migrate(database: SqlDatabase): void {
  run(database, `
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY
    );
  `);

  const current = get<{ version: number }>(database, 'SELECT version FROM schema_version LIMIT 1');
  const from = current?.version ?? 0;

  if (from < 1) {
    run(database, `DELETE FROM schema_version`);
    run(database, `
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
    `);
    run(database, `CREATE INDEX IF NOT EXISTS idx_tracks_fingerprint ON tracks(fingerprint);`);
    run(database, `CREATE INDEX IF NOT EXISTS idx_tracks_added_at ON tracks(added_at);`);
    run(database, `
      CREATE TABLE wallpaper (
        id TEXT PRIMARY KEY DEFAULT 'active',
        file_path TEXT,
        file_name TEXT,
        kind TEXT,
        mime_type TEXT,
        file_size INTEGER,
        updated_at INTEGER
      );
    `);
    run(database, `
      CREATE TABLE preferences (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    run(database, `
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
    `);
    run(database, `CREATE INDEX IF NOT EXISTS idx_segments_track ON listening_segments(track_id);`);
    run(database, `CREATE INDEX IF NOT EXISTS idx_segments_started ON listening_segments(started_at);`);
    run(database, `INSERT INTO schema_version (version) VALUES (1);`);
  }

  if (from < 2) {
    // Future migrations go here. Each block runs at most once per database.
    run(database, `UPDATE schema_version SET version = 2 WHERE version = 1;`);
  }
}

/* ---------------------------------------------------------------- tracks */

export function getTracks(): TrackRow[] {
  const database = getDb();
  const rows = all<{
    id: string;
    file_path: string;
    file_name: string;
    fingerprint: string;
    title: string;
    artist: string;
    album: string;
    duration_sec: number;
    mime_type: string;
    file_size: number;
    last_modified: number;
    added_at: number;
    updated_at: number;
    cover_path: string | null;
    cover_mime_type: string | null;
    is_available: number;
  }>(database, `
    SELECT id, file_path, file_name, fingerprint, title, artist, album,
           duration_sec, mime_type, file_size, last_modified, added_at,
           updated_at, cover_path, cover_mime_type, is_available
    FROM tracks
    ORDER BY added_at ASC;
  `);

  return rows.map((row) => ({
    id: row.id,
    source: 'imported',
    filePath: row.file_path,
    fileName: row.file_name,
    fingerprint: row.fingerprint,
    title: row.title,
    artist: row.artist,
    album: row.album,
    durationSec: row.duration_sec,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    lastModified: row.last_modified,
    addedAt: row.added_at,
    updatedAt: row.updated_at,
    coverPath: row.cover_path ?? undefined,
    coverMimeType: row.cover_mime_type ?? undefined,
    isAvailable: row.is_available === 1,
  }));
}

export function getCoverPath(trackId: string): string | undefined {
  const database = getDb();
  const row = get<{ cover_path: string | null }>(
    database,
    `SELECT cover_path FROM tracks WHERE id = ?;`,
    [trackId],
  );
  return row?.cover_path ?? undefined;
}

export type ImportedTrackInput = Omit<
  TrackRow,
  'id' | 'isAvailable' | 'source' | 'addedAt' | 'updatedAt' | 'fingerprint'
> & { id?: string; fingerprint?: string };

export function importTracks(inputs: ImportedTrackInput[]): TrackRow[] {
  if (inputs.length === 0) return [];
  const database = getDb();
  const now = Date.now();
  const created: TrackRow[] = [];

  const insertSql = `
    INSERT INTO tracks
      (id, file_path, file_name, fingerprint, title, artist, album, duration_sec,
       mime_type, file_size, last_modified, added_at, updated_at, cover_path,
       cover_mime_type, is_available)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1);
  `;

  for (const input of inputs) {
    const id = input.id ?? crypto.randomUUID();
    const fingerprint =
      input.fingerprint ?? buildFingerprint(input.filePath, input.fileSize, input.lastModified);
    try {
      run(database, insertSql, [
        id,
        input.filePath,
        input.fileName,
        fingerprint,
        input.title,
        input.artist,
        input.album,
        input.durationSec ?? 0,
        input.mimeType,
        input.fileSize,
        input.lastModified,
        now,
        now,
        input.coverPath ?? null,
        input.coverMimeType ?? null,
      ]);
      created.push({
        id,
        source: 'imported',
        filePath: input.filePath,
        fileName: input.fileName,
        fingerprint,
        title: input.title,
        artist: input.artist,
        album: input.album,
        durationSec: input.durationSec ?? 0,
        mimeType: input.mimeType,
        fileSize: input.fileSize,
        lastModified: input.lastModified,
        addedAt: now,
        updatedAt: now,
        coverPath: input.coverPath,
        coverMimeType: input.coverMimeType,
        isAvailable: true,
      });
    } catch {
      // UNIQUE fingerprint violation -> duplicate, skip silently.
    }
  }

  persist(database);
  return created;
}

export function removeTrack(id: string): boolean {
  const database = getDb();
  const { changes } = run(database, `DELETE FROM tracks WHERE id = ?;`, [id]);
  persist(database);
  return changes > 0;
}

export function updateTrackPath(
  id: string,
  newPath: string,
  stat: { size: number; mtime: number },
): boolean {
  const database = getDb();
  const fingerprint = buildFingerprint(newPath, stat.size, stat.mtime);
  const { changes } = run(
    database,
    `UPDATE tracks SET file_path = ?, file_name = ?, fingerprint = ?, file_size = ?,
     last_modified = ?, updated_at = ?, is_available = 1 WHERE id = ?;`,
    [
      newPath,
      path.basename(newPath),
      fingerprint,
      stat.size,
      stat.mtime,
      Date.now(),
      id,
    ],
  );
  persist(database);
  return changes > 0;
}

export function setTrackAvailable(id: string, available: boolean): void {
  const database = getDb();
  run(database, `UPDATE tracks SET is_available = ? WHERE id = ?;`, [available ? 1 : 0, id]);
  persist(database);
}

export function updateTrackDuration(
  id: string,
  durationSec: number,
  size: number,
  mtime: number,
): boolean {
  const database = getDb();
  const { changes } = run(
    database,
    `UPDATE tracks SET duration_sec = ?, file_size = ?, last_modified = ?, updated_at = ? WHERE id = ?;`,
    [durationSec, size, mtime, Date.now(), id],
  );
  persist(database);
  return changes > 0;
}

export function refreshAvailability(): void {
  const database = getDb();
  const rows = all<{ id: string; file_path: string }>(
    database,
    `SELECT id, file_path FROM tracks;`,
  );
  for (const row of rows) {
    setTrackAvailable(row.id, fs.existsSync(row.file_path));
  }
}

/* ------------------------------------------------------------- wallpaper */

export function getWallpaper(): WallpaperRow | null {
  const database = getDb();
  const row = get<{
    file_path: string | null;
    file_name: string | null;
    kind: string | null;
    mime_type: string | null;
    file_size: number | null;
    updated_at: number | null;
  }>(database, `SELECT file_path, file_name, kind, mime_type, file_size, updated_at FROM wallpaper WHERE id = 'active';`);
  if (!row) return null;
  return {
    filePath: row.file_path ?? undefined,
    fileName: row.file_name ?? undefined,
    kind: (row.kind as 'image' | 'video') ?? 'image',
    mimeType: row.mime_type ?? undefined,
    fileSize: row.file_size ?? undefined,
    updatedAt: row.updated_at ?? undefined,
  };
}

export function setWallpaper(row: {
  filePath: string;
  fileName: string;
  kind: 'image' | 'video';
  mimeType: string;
  fileSize: number;
  updatedAt: number;
}): void {
  const database = getDb();
  run(
    database,
    `INSERT INTO wallpaper (id, file_path, file_name, kind, mime_type, file_size, updated_at)
     VALUES ('active', ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       file_path = excluded.file_path,
       file_name = excluded.file_name,
       kind = excluded.kind,
       mime_type = excluded.mime_type,
       file_size = excluded.file_size,
       updated_at = excluded.updated_at;`,
    [row.filePath, row.fileName, row.kind, row.mimeType, row.fileSize, row.updatedAt],
  );
  persist(database);
}

export function clearWallpaper(): void {
  const database = getDb();
  run(database, `DELETE FROM wallpaper WHERE id = 'active';`);
  persist(database);
}

/* ------------------------------------------------------------- preferences */

export function getPreferences(): Preferences {
  const database = getDb();
  const rows = all<{ key: string; value: string }>(database, `SELECT key, value FROM preferences;`);
  const stored: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      stored[row.key] = JSON.parse(row.value);
    } catch {
      // ignore corrupt preference values
    }
  }
  return { ...DEFAULT_PREFS, ...stored } as Preferences;
}

export function setPreferences(patch: Partial<Preferences>): Preferences {
  const database = getDb();
  const current = getPreferences();
  const next = { ...current, ...patch };
  for (const [key, value] of Object.entries(next)) {
    run(
      database,
      `INSERT INTO preferences (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
      [key, JSON.stringify(value)],
    );
  }
  persist(database);
  return next;
}

/* ----------------------------------------------------------- listening */

let sessionId: string | null = null;
function getSessionId(): string {
  if (!sessionId) {
    sessionId = crypto.randomUUID();
  }
  return sessionId;
}

export function recordSegment(segment: ListeningSegmentInput): void {
  const database = getDb();
  run(
    database,
    `INSERT INTO listening_segments
       (id, track_id, track_title, track_artist, track_album, started_at, ended_at, duration_sec, session_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      crypto.randomUUID(),
      segment.trackId,
      segment.trackTitle,
      segment.trackArtist,
      segment.trackAlbum,
      segment.startedAt,
      segment.endedAt,
      segment.durationSec,
      getSessionId(),
    ],
  );
  persist(database);
}

export function getListeningStats(): ListeningStats {
  const database = getDb();
  const now = new Date();
  const todayKey = dateKey(now);
  const weekStart = startOfWeek(now); // Monday
  const monthStart = startOfMonth(now);

  const rows = all<{
    track_id: string;
    track_title: string;
    track_artist: string;
    track_album: string;
    started_at: string;
    duration_sec: number;
  }>(database, `SELECT track_id, track_title, track_artist, track_album, started_at, duration_sec FROM listening_segments WHERE duration_sec > 0;`);

  const todaySec = sumByDayKey(rows, todayKey);
  const weekSec = sumByRangeKeys(rows, dateKey(weekStart), todayKey);
  const monthSec = sumByRangeKeys(rows, dateKey(monthStart), todayKey);
  const totalSec = rows.reduce((sum, r) => sum + r.duration_sec, 0);

  const byTrack = new Map<
    string,
    { title: string; artist: string; album: string; durationSec: number }
  >();
  for (const row of rows) {
    const existing = byTrack.get(row.track_id);
    if (existing) {
      existing.durationSec += row.duration_sec;
    } else {
      byTrack.set(row.track_id, {
        title: row.track_title,
        artist: row.track_artist,
        album: row.track_album,
        durationSec: row.duration_sec,
      });
    }
  }
  const topTracks = Array.from(byTrack.entries())
    .map(([trackId, info]) => ({ trackId, ...info }))
    .sort((a, b) => b.durationSec - a.durationSec)
    .slice(0, 10);

  return { todaySec, weekSec, monthSec, totalSec, topTracks };
}

function startOfWeek(d: Date): Date {
  // Weeks run Monday through Sunday.
  const result = new Date(d);
  const day = result.getDay(); // 0 = Sunday
  const mondayOffset = day === 0 ? -6 : 1 - day;
  result.setDate(result.getDate() + mondayOffset);
  result.setHours(0, 0, 0, 0);
  return result;
}

function startOfMonth(d: Date): Date {
  const result = new Date(d);
  result.setDate(1);
  result.setHours(0, 0, 0, 0);
  return result;
}

function dateKey(d: Date): string {
  // Local calendar date (the definition of "today/this week/this month" used by
  // the listening dashboard).
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function rowDateKey(isoUtc: string): string {
  return dateKey(new Date(isoUtc));
}

function sumByDayKey(
  rows: { started_at: string; duration_sec: number }[],
  todayKey: string,
): number {
  return rows.reduce((sum, row) => {
    return rowDateKey(row.started_at) === todayKey ? sum + row.duration_sec : sum;
  }, 0);
}

function sumByRangeKeys(
  rows: { started_at: string; duration_sec: number }[],
  startKey: string,
  endKey: string,
): number {
  return rows.reduce((sum, row) => {
    const day = rowDateKey(row.started_at);
    return day >= startKey && day <= endKey ? sum + row.duration_sec : sum;
  }, 0);
}

/**
 * Stable duplicate fingerprint: normalized absolute path + file size +
 * modification time (mtimeMs). Normalization lower-cases the path and collapses
 * separators so the same file reached through different casing is detected as a
 * duplicate. Documented in docs/STORAGE.md.
 *
 * Note: this differs from the browser prototype's fingerprint
 * (name.lowercase() :: size :: lastModified) because desktop imports are
 * addressed by their stable local path rather than by a File object.
 */
export function buildFingerprint(filePath: string, size: number, mtime: number): string {
  const normalized = path.normalize(filePath).toLowerCase();
  return `${normalized}::${size}::${mtime}`;
}
