import { useEffect, useRef, useState, type RefObject } from 'react';
import { applyEq, DEFAULT_EQ, EQ_BANDS, EQ_MAX_DB, EQ_PRESETS, sanitizeEq, type EqSettings } from '../audio/equalizer';
import { getAppPreferences, saveAppPreferences } from '../storage/storageService';
import { ChevronDownIcon } from './Icons';
import { usePanelOpen } from './usePanelOpen';
import './Equalizer.css';

interface EqualizerProps {
  audioRef: RefObject<HTMLAudioElement | null>;
}

const fmt = (db: number) => `${db > 0 ? '+' : ''}${db} dB`;

export function Equalizer({ audioRef }: EqualizerProps) {
  const [eq, setEq] = useState<EqSettings>(DEFAULT_EQ);
  const loaded = useRef(false);
  const [open, toggle] = usePanelOpen('equalizer');

  useEffect(() => {
    void getAppPreferences().then((p) => {
      const saved = p.equalizer;
      if (saved) setEq(sanitizeEq(saved));
      loaded.current = true;
    });
  }, []);

  // Apply to the live audio graph, and save (debounced) once the saved settings are in.
  useEffect(() => {
    if (audioRef.current) applyEq(audioRef.current, eq);
    if (!loaded.current) return;
    const t = window.setTimeout(() => void saveAppPreferences({ equalizer: eq }), 400);
    return () => window.clearTimeout(t);
  }, [eq, audioRef]);

  const setBand = (i: number, db: number) =>
    setEq((s) => {
      const gains = s.gains.map((g, j) => (j === i ? db : g));
      const match = Object.entries(EQ_PRESETS).find(([, p]) => p.gains.every((g, j) => g === gains[j]));
      return { ...s, gains, preset: match ? match[0] : 'custom' };
    });

  return (
    <section className={`eq-panel ${eq.enabled ? '' : 'is-bypassed'} ${open ? 'is-open' : ''}`} aria-label="Equalizer">
      <div className="eq-head">
        <button type="button" className="tool-head" aria-expanded={open} onClick={toggle}>
          <h2 className="tool-title">Equalizer</h2>
          <span className="tool-summary">{EQ_PRESETS[eq.preset]?.label ?? 'Custom'}</span>
          <ChevronDownIcon size={14} className="tool-chevron" />
        </button>
        <label className="eq-switch" title={eq.enabled ? 'Turn equalizer off (bypass)' : 'Turn equalizer on'}>
          <input
            type="checkbox"
            role="switch"
            checked={eq.enabled}
            onChange={(e) => setEq((s) => ({ ...s, enabled: e.target.checked }))}
          />
          <span aria-hidden="true" />
          {eq.enabled ? 'On' : 'Off'}
        </label>
      </div>
      {open && (
      <>
      <div className="eq-controls">
        <select
          className="eq-preset"
          aria-label="Equalizer preset"
          value={eq.preset}
          onChange={(e) => {
            const p = EQ_PRESETS[e.target.value];
            if (p) setEq((s) => ({ ...s, preset: e.target.value, gains: [...p.gains] }));
          }}
        >
          {Object.entries(EQ_PRESETS).map(([id, p]) => (
            <option key={id} value={id}>
              {p.label}
            </option>
          ))}
          {eq.preset === 'custom' && <option value="custom">Custom</option>}
        </select>
        <button
          type="button"
          className="eq-reset"
          disabled={eq.preset === 'flat'}
          onClick={() => setEq((s) => ({ ...s, preset: 'flat', gains: [...EQ_PRESETS.flat.gains] }))}
        >
          Reset to flat
        </button>
      </div>
      <div className="eq-bands">
        {EQ_BANDS.map((b, i) => (
          <label key={b.hz} className="eq-band">
            <span className="eq-band-value">{fmt(eq.gains[i])}</span>
            <input
              type="range"
              min={-EQ_MAX_DB}
              max={EQ_MAX_DB}
              step={1}
              value={eq.gains[i]}
              disabled={!eq.enabled}
              aria-label={`${b.label} Hz`}
              aria-valuetext={fmt(eq.gains[i])}
              onChange={(e) => setBand(i, Number(e.target.value))}
            />
            <span className="eq-band-label">{b.label}</span>
          </label>
        ))}
      </div>
      </>
      )}
    </section>
  );
}
