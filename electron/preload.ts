import { contextBridge, ipcRenderer } from 'electron';
import type { ProgressEvent, ValorAPI } from './lib/valor-api-types';

// Only these specific operations are exposed; no raw ipcRenderer, fs or Node APIs.
const api: ValorAPI = {
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  chooseLibraryFolder: () => ipcRenderer.invoke('app:chooseLibraryFolder'),
  openLibraryFolder: () => ipcRenderer.invoke('app:openLibraryFolder'),
  getTracks: () => ipcRenderer.invoke('library:getTracks'),
  importFiles: (requestId) => ipcRenderer.invoke('library:importFiles', requestId),
  importFolder: (requestId) => ipcRenderer.invoke('library:importFolder', requestId),
  cancelOperation: (requestId) => ipcRenderer.send('valor:cancel', requestId),
  removeTrack: (id) => ipcRenderer.invoke('library:removeTrack', id),
  relinkTrack: (id) => ipcRenderer.invoke('library:relinkTrack', id),
  updateDuration: (id, durationSec) => ipcRenderer.invoke('library:updateDuration', id, durationSec),
  getPreferences: () => ipcRenderer.invoke('settings:get'),
  savePreferences: (patch) => ipcRenderer.invoke('settings:save', patch),
  getWallpaper: () => ipcRenderer.invoke('wallpaper:get'),
  chooseWallpaper: () => ipcRenderer.invoke('wallpaper:choose'),
  clearWallpaper: () => ipcRenderer.invoke('wallpaper:clear'),
  recordSegment: (segment) => ipcRenderer.invoke('listening:record', segment),
  flushSegment: (segment) => ipcRenderer.sendSync('listening:flush', segment) === true,
  getListeningStats: () => ipcRenderer.invoke('listening:stats'),
  migrateBrowserExport: (requestId) => ipcRenderer.invoke('migration:run', requestId),
  onProgress: (listener) => {
    const handler = (_e: unknown, payload: ProgressEvent) => listener(payload);
    ipcRenderer.on('valor:progress', handler);
    return () => {
      ipcRenderer.off('valor:progress', handler);
    };
  },
};

contextBridge.exposeInMainWorld('valorAPI', api);
