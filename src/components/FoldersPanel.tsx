import { ChevronDownIcon } from './Icons';
import { usePanelOpen } from './usePanelOpen';
import type { SongLanguage } from '../library/language';

export interface FolderGroup {
  name: string;
  count: number;
}

interface FoldersPanelProps {
  folders: FolderGroup[];
  selected: string | null;
  onSelect: (name: string | null) => void;
  languages: Array<{ id: SongLanguage; label: string; count: number }>;
  selectedLanguage: SongLanguage | null;
  onSelectLanguage: (lang: SongLanguage | null) => void;
}

/** Import sources (folder names, "Individual imports", "YouTube"…), never full paths. */
export function FoldersPanel({ folders, selected, onSelect, languages, selectedLanguage, onSelectLanguage }: FoldersPanelProps) {
  const total = folders.reduce((n, f) => n + f.count, 0);
  const [open, toggle] = usePanelOpen('top-tools');
  return (
    <section className={`folders-panel ${open ? 'is-open' : ''}`} aria-label="Folders">
      <button type="button" className="tool-head" aria-expanded={open} onClick={toggle}>
        <h2 className="tool-title">Folders</h2>
        <span className="tool-summary">{selected ?? languages.find((l) => l.id === selectedLanguage)?.label ?? (folders.length ? `All music · ${folders.length}` : 'None yet')}</span>
        <ChevronDownIcon size={14} className="tool-chevron" />
      </button>
      {!open ? null : folders.length === 0 ? (
        <p className="folders-empty">Imported folders appear here.</p>
      ) : (
        <ul className="folders-list">
          {[{ name: null, label: 'All music', count: total }, ...folders.map((f) => ({ name: f.name, label: f.name, count: f.count }))].map(
            (f) => (
              <li key={f.name ?? '*'}>
                <button
                  type="button"
                  className={`folder-row ${selected === f.name && (f.name || !selectedLanguage) ? 'is-active' : ''}`}
                  aria-pressed={selected === f.name && Boolean(f.name || !selectedLanguage)}
                  onClick={() => onSelect(f.name)}
                  title={f.label}
                >
                  <span className="folder-name">{f.label}</span>
                  <span className="folder-count">{f.count}</span>
                </button>
              </li>
            ),
          )}
          <li className="folders-subhead" aria-hidden="true">
            Languages
          </li>
          {languages.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                className={`folder-row ${selectedLanguage === l.id ? 'is-active' : ''}`}
                aria-pressed={selectedLanguage === l.id}
                onClick={() => onSelectLanguage(selectedLanguage === l.id ? null : l.id)}
                title={`${l.label} songs`}
              >
                <span className="folder-name">{l.label} music</span>
                <span className="folder-count">{l.count}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
