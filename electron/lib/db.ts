import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs from 'sql.js';
import type {
  ListeningSegment,
  ListeningStats,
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

export const SCHEMA_VERSION = 3;

type SqlStatic = Awaited<ReturnType<typeof initSqlJs>>;
type Database = InstanceType<SqlStatic['Database']>;
type SqlValue = string | number | null;

let db: Database | null = null;
let dbPath = '';

const DEFAULT_PREFS: Preferences = {
  themeId: 'koi-amber',
  contrastMode: 'standard',
  stillOverride: null,
  wallpaperDimming: 50,
  panelOpacity: 100,
  density: 'comfortable',
  accentColor: null,
  volume: 0.8,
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
};

export async function initDb(dataDir: string): Promise<void> {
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

function persist(): void {
  const tmp = `${dbPath}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(getDb().export()));
  fs.renameSync(tmp, dbPath);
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
}

export function getTracks(): TrackRow[] {
  return rows<TrackDbRow>(
    `SELECT id, file_path, file_name, title, artist, album, duration_sec, mime_type,
            file_size, added_at, cover_path, is_managed
     FROM tracks ORDER BY added_at ASC, rowid ASC`,
  ).map((r) => ({
    id: r.id,
    filePath: r.file_path,
    fileName: r.file_name,
    title: r.title,
    artist: r.artist,
    album: r.album,
    durationSec: Number(r.duration_sec) || 0,
    mimeType: r.mime_type,
    fileSize: Number(r.file_size) || 0,
    addedAt: Number(r.added_at) || 0,
    hasCover: Boolean(r.cover_path),
    isManaged: r.is_managed === 1,
    isAvailable: fs.existsSync(r.file_path),
  }));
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
}

export function insertTrack(t: NewTrack): string {
  const id = crypto.randomUUID();
  const now = Date.now();
  exec(
    `INSERT INTO tracks (id, source, file_path, file_name, fingerprint, title, artist, album,
       duration_sec, mime_type, file_size, last_modified, added_at, updated_at, cover_path,
       cover_mime_type, is_available, content_hash, is_managed)
     VALUES (?, 'imported', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1)`,
    [
      id, t.filePath, t.fileName, `sha256:${t.contentHash}`, t.title, t.artist, t.album,
      Math.round(t.durationSec), t.mimeType, t.fileSize, t.lastModified, now, now,
      t.coverPath, t.coverMimeType, t.contentHash,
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
  if (num(p.volume, 0, 1) !== undefined) out.volume = num(p.volume, 0, 1);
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
