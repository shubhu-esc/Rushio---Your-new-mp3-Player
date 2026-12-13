export interface FolderGroup {
  name: string;
  count: number;
}

interface FoldersPanelProps {
  folders: FolderGroup[];
  selected: string | null;
  onSelect: (name: string | null) => void;
}

/** Import sources (folder names, "Individual imports", "YouTube"…), never full paths. */
export function FoldersPanel({ folders, selected, onSelect }: FoldersPanelProps) {
  const total = folders.reduce((n, f) => n + f.count, 0);
  return (
    <section className="folders-panel" aria-label="Folders">
      <h2 className="tool-title">Folders</h2>
      {folders.length === 0 ? (
        <p className="folders-empty">Imported folders appear here.</p>
      ) : (
        <ul className="folders-list">
          {[{ name: null, label: 'All music', count: total }, ...folders.map((f) => ({ name: f.name, label: f.name, count: f.count }))].map(
            (f) => (
              <li key={f.name ?? '*'}>
                <button
                  type="button"
                  className={`folder-row ${selected === f.name ? 'is-active' : ''}`}
                  aria-pressed={selected === f.name}
                  onClick={() => onSelect(f.name)}
                  title={f.label}
                >
                  <span className="folder-name">{f.label}</span>
                  <span className="folder-count">{f.count}</span>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
