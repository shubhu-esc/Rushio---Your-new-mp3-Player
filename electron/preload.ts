import { contextBridge, ipcRenderer } from 'electron';
import type { ValorAPI } from './lib/valor-api-types';

const API: ValorAPI = {
  pickAudioFiles: () => ipcRenderer.invoke('dialog:pickAudioFiles', {}),
  pickFile: (accept) => ipcRenderer.invoke('dialog:pickFile', { accept }),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder', {}),
  pickWallpaper: () => ipcRenderer.invoke('dialog:pickWallpaper', {}),
  getTracks: () => ipcRenderer.invoke('library:getTracks', {}),
  importFiles: (args) => ipcRenderer.invoke('library:importFiles', args),
  importFolder: (args) => ipcRenderer.invoke('library:importFolder', args),
  cancelOperation: (requestId) =>
    void ipcRenderer.send('library:importCancel', requestId),
  removeTrack: (args) => ipcRenderer.invoke('library:removeTrack', args),
  locateTrack: (args) => ipcRenderer.invoke('library:locateTrack', args),
  updateDuration: (args) => ipcRenderer.invoke('library:updateDuration', args),
  getPreferences: () => ipcRenderer.invoke('settings:getPreferences', {}),
  savePreferences: (args) => ipcRenderer.invoke('settings:savePreferences', args),
  getWallpaper: () => ipcRenderer.invoke('wallpaper:getWallpaper', {}),
  saveWallpaper: (args) => ipcRenderer.invoke('wallpaper:saveWallpaper', args),
  clearWallpaper: () => ipcRenderer.invoke('wallpaper:clearWallpaper', {}),
  recordSegment: (args) => ipcRenderer.invoke('listening:recordSegment', args),
  flushListening: (args) =>
    ipcRenderer.sendSync('listening:flushSegment', args) as unknown as boolean,
  getListeningStats: () => ipcRenderer.invoke('listening:getListeningStats', {}),
  importBrowserExport: (args) =>
    ipcRenderer.invoke('migration:importBrowserExport', args),
  onIpcEvent: (channel, listener) => {
    const handler = (_event: unknown, payload: unknown) => {
      listener(payload);
    };
    ipcRenderer.on(channel, handler);
    return () => void ipcRenderer.off(channel, handler);
  },
};

contextBridge.exposeInMainWorld('valorAPI', API);

declare global {
  interface Window {
    valorAPI: ValorAPI;
  }
}
