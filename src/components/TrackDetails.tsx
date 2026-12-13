import { useEffect, useRef, useState } from 'react';
import { setPlayback, usePlayback } from '../audio/playbackPrefs';
import { getTrackDetails, saveTrackMetadata, type TrackDetails as Details } from '../storage/storageService';

const mb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const channels = (n: number) => (n === 1 ? 'Mono' : n === 2 ? 'Stereo' : `${n} channels`);
const db = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;

/** Technical facts about one song, plus its volume adjustment for leveling. Values the file does not state are left out. */
export function TrackDetails({
  trackId,
  title,
  gainDb,
  onClose,
  onGainSaved,
}: {
  trackId: string;
  title: string;
  gainDb: number | null;
  onClose: () => void;
  onGainSaved: () => void;
}) {
  const [d, setD] = useState<Details | null>(null);
  const [error, setError] = useState('');
  const [gain, setGain] = useState(gainDb ?? 0);
  const saveTimer = useRef<number | undefined>(undefined);
  const playback = usePlayback();

  useEffect(() => {
    void getTrackDetails(trackId)
      .then(setD)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not read this file.'));
  }, [trackId]);

  const saveGain = (v: number) => {
    setGain(v);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void saveTrackMetadata(trackId, { gainDb: v === 0 ? null : v })
        .then(onGainSaved)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the adjustment.'));
    }, 250);
  };

  const rows: Array<[string, string | undefined]> = d
    ? [
        ['Format', d.format],
        ['Codec', d.codec],
        ['Bitrate', d.bitrateKbps ? `${d.bitrateKind === 'average' ? '≈ ' : ''}${d.bitrateKbps} kbps${d.bitrateKind === 'average' ? ' (average)' : ''}` : undefined],
        ['Sample rate', d.sampleRate ? `${(d.sampleRate / 1000).toFixed(d.sampleRate % 1000 ? 1 : 0)} kHz` : undefined],
        ['Channels', d.channels ? channels(d.channels) : undefined],
        ['Bit depth', d.bitsPerSample ? `${d.bitsPerSample}-bit` : undefined],
        ['File size', d.fileSize ? mb(d.fileSize) : undefined],
        ['ReplayGain', d.replayGainDb !== undefined ? `${db(d.replayGainDb)}${d.replayGainPeak ? `, peak ${d.replayGainPeak.toFixed(2)}` : ''}` : undefined],
      ]
    : [];

  return (
    <div className="now-playing-backdrop" onClick={onClose}>
      <div
        className="name-dialog track-details"
        role="dialog"
        aria-modal="true"
        aria-label={`Track details: ${title}`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <h3>Track details</h3>
        <p className="name-dialog-hint track-details-title">{title}</p>
        {!d && !error && <p className="name-dialog-hint">Reading file…</p>}
        {d && (
          <dl className="track-details-list">
            {rows
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            <div>
              <dt>Location</dt>
              <dd className="track-details-path">
                {d.filePath}
                <small>{!d.available ? 'File missing' : d.isManaged ? "Valor's copy in its media folder" : 'Original file (not copied by Valor)'}</small>
              </dd>
            </div>
          </dl>
        )}

        <div className="track-details-gain">
          <label htmlFor="track-gain">
            Volume adjustment <strong>{db(gain)}</strong>
          </label>
          <div className="track-details-gain-row">
            <input
              id="track-gain"
              type="range"
              min={-12}
              max={6}
              step={0.5}
              value={gain}
              onChange={(e) => saveGain(Number(e.target.value))}
            />
            <button type="button" className="meta-revert" disabled={gain === 0} onClick={() => saveGain(0)}>
              Reset
            </button>
          </div>
          <p className="name-dialog-hint">
            {playback.leveling ? (
              'Used by volume leveling while this song plays. The file is not changed.'
            ) : (
              <>
                Volume leveling is off, so this has no effect yet.{' '}
                <button type="button" className="link-button" onClick={() => setPlayback({ leveling: true })}>
                  Turn on leveling
                </button>
              </>
            )}
          </p>
        </div>

        {error && (
          <p className="name-dialog-hint meta-error" role="alert">
            {error}
          </p>
        )}
        <div className="name-dialog-actions">
          <button type="button" className="is-primary" autoFocus onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
