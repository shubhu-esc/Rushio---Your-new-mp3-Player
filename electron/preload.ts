import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { ProgressEvent, ValorAPI } from './lib/valor-api-types';

// Only these specific operations are exposed; no raw ipcRenderer, fs or Node APIs.
const api: ValorAPI = {
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  chooseLibraryFolder: () => ipcRenderer.invoke('app:chooseLibraryFolder'),
  openLibraryFolder: () => ipcRenderer.invoke('app:openLibraryFolder'),
  getTracks: () => ipcRenderer.invoke('library:getTracks'),
  importFiles: (requestId) => ipcRenderer.invoke('library:importFiles', requestId),
  importFolder: (requestId) => ipcRenderer.invoke('library:importFolder', requestId),
  downloadYouTube: (requestId, url) => ipcRenderer.invoke('library:downloadYouTube', requestId, url),
  downloadSpotify: (requestId, link) => ipcRenderer.invoke('library:downloadSpotify', requestId, link),
  importPaths: (requestId, paths) => ipcRenderer.invoke('library:importPaths', requestId, paths),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  undoRemoveTrack: (token) => ipcRenderer.invoke('library:undoRemove', token),
  getTrackMetadata: (trackId) => ipcRenderer.invoke('library:getMetadata', trackId),
  saveTrackMetadata: (trackId, edits) => ipcRenderer.invoke('library:saveMetadata', trackId, edits),
  getTrackDetails: (trackId) => ipcRenderer.invoke('library:trackDetails', trackId),
  getReplayGain: (trackId) => ipcRenderer.invoke('library:replayGain', trackId),
  getLyrics: (trackId) => ipcRenderer.invoke('library:lyrics', trackId),
  exportPlaylist: (playlistId) => ipcRenderer.invoke('playlists:export', playlistId),
  importPlaylist: () => ipcRenderer.invoke('playlists:import'),
  getCloseToTray: () => ipcRenderer.invoke('app:getCloseToTray'),
  setCloseToTray: (on) => ipcRenderer.invoke('app:setCloseToTray', on),
  onTrayAction: (listener) => {
    const handler = (_e: unknown, action: string) => listener(action);
    ipcRenderer.on('valor:tray', handler);
    return () => {
      ipcRenderer.off('valor:tray', handler);
    };
  },
  getSpotifyStatus: () => ipcRenderer.invoke('spotify:status'),
  connectSpotify: (clientId) => ipcRenderer.invoke('spotify:connect', clientId),
  cancelSpotifyConnect: () => ipcRenderer.invoke('spotify:cancelConnect'),
  disconnectSpotify: () => ipcRenderer.invoke('spotify:disconnect'),
  cancelOperation: (requestId) => ipcRenderer.send('valor:cancel', requestId),
  removeTrack: (id) => ipcRenderer.invoke('library:removeTrack', id),
  relinkTrack: (id) => ipcRenderer.invoke('library:relinkTrack', id),
  updateDuration: (id, durationSec) => ipcRenderer.invoke('library:updateDuration', id, durationSec),
  setFavorite: (id, favorite) => ipcRenderer.invoke('library:setFavorite', id, favorite),
  chooseAlbumArt: (albumKey) => ipcRenderer.invoke('art:choose', albumKey),
  resetAlbumArt: (albumKey) => ipcRenderer.invoke('art:reset', albumKey),
  getArtworkDataUrl: (trackId) => ipcRenderer.invoke('art:dataUrl', trackId),
  getPlaylists: () => ipcRenderer.invoke('playlists:list'),
  createPlaylist: (name) => ipcRenderer.invoke('playlists:create', name),
  renamePlaylist: (id, name) => ipcRenderer.invoke('playlists:rename', id, name),
  deletePlaylist: (id) => ipcRenderer.invoke('playlists:delete', id),
  setPlaylistTracks: (id, trackIds) => ipcRenderer.invoke('playlists:setTracks', id, trackIds),
  getPlayerState: () => ipcRenderer.invoke('player:getState'),
  savePlayerState: (state) => ipcRenderer.invoke('player:saveState', state),
  savePlayerStateSync: (state) => {
    ipcRenderer.sendSync('player:saveStateSync', state);
  },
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
