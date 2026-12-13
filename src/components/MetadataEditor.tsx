import { useEffect, useState } from 'react';
import type { MetadataField, TrackMetadata } from '../storage/storageService';
import { getTrackMetadata, saveTrackMetadata } from '../storage/storageService';

type TextField = Exclude<MetadataField, 'gainDb'>;

const FIELDS: Array<{ key: TextField; label: string; maxLength: number; inputMode?: 'numeric' }> = [
  { key: 'title', label: 'Title', maxLength: 300 },
  { key: 'artist', label: 'Artist', maxLength: 300 },
  { key: 'album', label: 'Album', maxLength: 300 },
  { key: 'year', label: 'Year', maxLength: 4, inputMode: 'numeric' },
  { key: 'genre', label: 'Genre', maxLength: 300 },
  { key: 'trackNo', label: 'Track number', maxLength: 3, inputMode: 'numeric' },
];

const text = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));

/** Edits Valor's library entry only; the audio file and its tags are never changed. */
export function MetadataEditor({ trackId, onClose, onSaved }: { trackId: string; onClose: () => void; onSaved: () => void }) {
  const [meta, setMeta] = useState<TrackMetadata | null>(null);
  const [values, setValues] = useState<Record<TextField, string>>({ title: '', artist: '', album: '', year: '', genre: '', trackNo: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getTrackMetadata(trackId)
      .then((m) => {
        setMeta(m);
        setValues(Object.fromEntries(FIELDS.map(({ key }) => [key, text(m.edits[key] ?? m.original[key])])) as Record<TextField, string>);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not read this track.'));
  }, [trackId]);

  const save = async () => {
    if (!meta) return;
    setBusy(true);
    setError('');
    try {
      // A field equal to the file's value (or empty) is stored as "not edited".
      const edits = Object.fromEntries(
        FIELDS.map(({ key }) => [key, values[key].trim() === '' || values[key].trim() === text(meta.original[key]) ? null : values[key].trim()]),
      );
      await saveTrackMetadata(trackId, edits);
      onSaved();
      onClose();
    } catch (err) {
      setError((err instanceof Error ? err.message : 'Could not save.').replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
      setBusy(false);
    }
  };

  return (
    <div className="now-playing-backdrop" onClick={onClose}>
      <form
        className="name-dialog meta-editor"
        role="dialog"
        aria-modal="true"
        aria-label="Edit song details"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h3>Edit song details</h3>
        <p className="name-dialog-hint">Changes are saved in Valor's library only. The audio file is never modified.</p>
        {!meta && !error && <p className="name-dialog-hint">Loading…</p>}
        {meta &&
          FIELDS.map(({ key, label, maxLength, inputMode }, i) => {
            const original = text(meta.original[key]);
            const changed = values[key].trim() !== original;
            return (
              <label key={key} className="meta-field">
                <span>{label}</span>
                <div className="meta-field-row">
                  <input
                    autoFocus={i === 0}
                    value={values[key]}
                    maxLength={maxLength}
                    inputMode={inputMode}
                    placeholder={original ? undefined : 'Not in the file'}
                    onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="meta-revert"
                    disabled={!changed}
                    title={original ? `File value: ${original}` : 'The file has no value for this field'}
                    onClick={() => setValues((v) => ({ ...v, [key]: original }))}
                  >
                    Revert
                  </button>
                </div>
              </label>
            );
          })}
        {error && (
          <p className="name-dialog-hint meta-error" role="alert">
            {error}
          </p>
        )}
        <div className="name-dialog-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="is-primary" disabled={!meta || busy}>
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
