import { useSyncExternalStore } from 'react';
import { getAppPreferences, saveAppPreferences } from '../storage/storageService';
import type { SongLanguage } from './language';

/** Languages the user set by hand, by track id. Saved with the app preferences. */
let overrides: Record<string, SongLanguage> = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function loadLanguageOverrides(): void {
  void getAppPreferences().then((p) => {
    if (p.trackLanguages) {
      overrides = { ...p.trackLanguages, ...overrides };
      emit();
    }
  });
}

/** null goes back to the automatic guess. */
export function setTrackLanguage(trackId: string, language: SongLanguage | null): void {
  const next = { ...overrides };
  if (language) next[trackId] = language;
  else delete next[trackId];
  overrides = next;
  emit();
  void saveAppPreferences({ trackLanguages: overrides });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useLanguageOverrides = () => useSyncExternalStore(subscribe, () => overrides);
