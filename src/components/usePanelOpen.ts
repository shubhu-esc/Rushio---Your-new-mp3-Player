import { useState } from 'react';

/** Expanded/collapsed state of a side panel, remembered across launches. */
export function usePanelOpen(id: string, initial = false): [boolean, () => void] {
  const key = `valor:panel:${id}`;
  const [open, setOpen] = useState(() => {
    const saved = localStorage.getItem(key);
    return saved === null ? initial : saved === '1';
  });
  const toggle = () =>
    setOpen((o) => {
      localStorage.setItem(key, o ? '0' : '1');
      return !o;
    });
  return [open, toggle];
}
