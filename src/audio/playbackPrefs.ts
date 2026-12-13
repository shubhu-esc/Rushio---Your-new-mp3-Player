import { useSyncExternalStore } from 'react';
import { getAppPreferences, saveAppPreferences } from '../storage/storageService';

/** Volume leveling and crossfade settings, shared by Settings and the player. */
export interface PlaybackPrefs {
  leveling: boolean;
  crossfadeSec: number;
}

let prefs: PlaybackPrefs = { leveling: false, crossfadeSec: 0 };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getPlayback = () => prefs;

export function loadPlayback(): void {
  void getAppPreferences().then((p) => {
    if (p.playback) {
      prefs = { ...prefs, ...p.playback };
      emit();
    }
  });
}

export function setPlayback(patch: Partial<PlaybackPrefs>): void {
  prefs = { ...prefs, ...patch };
  emit();
  void saveAppPreferences({ playback: prefs });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const usePlayback = () => useSyncExternalStore(subscribe, getPlayback);
