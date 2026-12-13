export interface StoredTrackRecord {
  id: string;
  fingerprint: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  mimeType: string;
  fileSize: number;
  lastModified: number;
  addedAt: number;
  audioBlob: Blob;
  coverBlob?: Blob;
  coverMimeType?: string;
}

export interface StoredWallpaperRecord {
  id: 'active';
  fileName: string;
  kind: 'image' | 'video';
  mimeType: string;
  fileSize: number;
  updatedAt: number;
  blob: Blob;
}

export interface ValorPreferences {
  themeId: 'koi-amber' | 'deep-moss' | 'crimson-slate';
  contrastMode: 'standard' | 'high';
  stillOverride: boolean | null;
}

const DB_NAME = 'valor-local-db';
const DB_VERSION = 1;
const TRACKS_STORE = 'tracks';
const WALLPAPER_STORE = 'wallpaper';
const PREFS_KEY = 'valor:preferences:v1';

let dbPromise: Promise<IDBDatabase> | null = null;

function openValorDb(): Promise<IDBDatabase> {
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser runtime.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TRACKS_STORE)) {
        const tracks = db.createObjectStore(TRACKS_STORE, { keyPath: 'id' });
        tracks.createIndex('fingerprint', 'fingerprint', { unique: true });
        tracks.createIndex('addedAt', 'addedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(WALLPAPER_STORE)) {
        db.createObjectStore(WALLPAPER_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open local Valor storage.'));
    };
  });

  return dbPromise;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

export async function getAllStoredTracks(): Promise<StoredTrackRecord[]> {
  const db = await openValorDb();
  const tx = db.transaction(TRACKS_STORE, 'readonly');
  const store = tx.objectStore(TRACKS_STORE);
  const records = await requestToPromise<StoredTrackRecord[]>(store.getAll());
  await transactionDone(tx);
  return records.sort((a, b) => a.addedAt - b.addedAt);
}

export async function putStoredTracks(records: StoredTrackRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openValorDb();
  const tx = db.transaction(TRACKS_STORE, 'readwrite');
  const store = tx.objectStore(TRACKS_STORE);
  for (const record of records) {
    store.put(record);
  }
  await transactionDone(tx);
}

export async function deleteStoredTrack(id: string): Promise<void> {
  const db = await openValorDb();
  const tx = db.transaction(TRACKS_STORE, 'readwrite');
  tx.objectStore(TRACKS_STORE).delete(id);
  await transactionDone(tx);
}

export async function getStoredWallpaper(): Promise<StoredWallpaperRecord | null> {
  const db = await openValorDb();
  const tx = db.transaction(WALLPAPER_STORE, 'readonly');
  const record = await requestToPromise<StoredWallpaperRecord | undefined>(
    tx.objectStore(WALLPAPER_STORE).get('active'),
  );
  await transactionDone(tx);
  return record ?? null;
}

export async function saveStoredWallpaper(record: StoredWallpaperRecord): Promise<void> {
  const db = await openValorDb();
  const tx = db.transaction(WALLPAPER_STORE, 'readwrite');
  tx.objectStore(WALLPAPER_STORE).put(record);
  await transactionDone(tx);
}

export async function clearStoredWallpaper(): Promise<void> {
  const db = await openValorDb();
  const tx = db.transaction(WALLPAPER_STORE, 'readwrite');
  tx.objectStore(WALLPAPER_STORE).delete('active');
  await transactionDone(tx);
}

export function loadPreferences(): Partial<ValorPreferences> {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<ValorPreferences>;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function savePreferences(prefs: ValorPreferences): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-mode errors for UI preferences.
  }
}
