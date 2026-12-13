import { setPlayback, usePlayback } from '../audio/playbackPrefs';

const CROSSFADE = [0, 2, 4, 6];

/** Settings → Playback: volume leveling and crossfade. Both are off by default. */
export function PlaybackSettings() {
  const p = usePlayback();
  return (
    <section className="settings-group">
      <h3>Playback</h3>
      <div className="settings-row">
        <div className="settings-row-info">
          <div className="settings-row-label">
            <span>Volume leveling</span>
          </div>
          <p className="settings-hint">
            Plays songs at a similar loudness using their ReplayGain tags, plus any adjustment set in a song's Track details.
            A limiter prevents clipping. Your files are not changed.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={p.leveling}
          aria-label="Volume leveling"
          className={`settings-switch ${p.leveling ? 'is-on' : ''}`}
          onClick={() => setPlayback({ leveling: !p.leveling })}
        >
          <span className="settings-switch-thumb" />
        </button>
      </div>
      <div className="settings-row">
        <div className="settings-row-info">
          <div className="settings-row-label">
            <span>Crossfade</span>
          </div>
          <p className="settings-hint">Blends the end of a song into the next when it changes by itself. Pausing, seeking and skipping never crossfade.</p>
        </div>
        <div className="settings-segmented" role="radiogroup" aria-label="Crossfade duration">
          {CROSSFADE.map((sec) => (
            <button
              key={sec}
              type="button"
              role="radio"
              aria-checked={p.crossfadeSec === sec}
              className={p.crossfadeSec === sec ? 'is-active' : ''}
              onClick={() => setPlayback({ crossfadeSec: sec })}
            >
              {sec === 0 ? 'Off' : `${sec} s`}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
