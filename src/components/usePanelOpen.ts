import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Expanded/collapsed state shared by every panel with the same id, remembered across launches. */
export function usePanelOpen(id: string, initial = false): [boolean, () => void] {
  const key = `valor:panel:${id}`;
  const open = useSyncExternalStore(subscribe, () => (localStorage.getItem(key) ?? (initial ? '1' : '0')) === '1');
  const toggle = () => {
    localStorage.setItem(key, open ? '0' : '1');
    listeners.forEach((l) => l());
  };
  return [open, toggle];
}
