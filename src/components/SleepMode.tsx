import { useEffect, useRef, useState } from 'react';
import { CloseIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon } from './Icons';
import { VinylDisc } from './VinylDisc';
import './SleepMode.css';

interface SleepModeProps {
  title: string | null;
  artist: string | null;
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  coverUrl?: string;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onWake: () => void;
}

/** Sleep mode: the whole window becomes one turning record. Controls fade out while the mouse rests. */
export function SleepMode({ title, artist, isPlaying, currentTimeSec, durationSec, coverUrl, onTogglePlay, onPrev, onNext, onWake }: SleepModeProps) {
  const [resting, setResting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef(0);
  const root = useRef<HTMLDivElement>(null);

  const wake = () => {
    setLeaving(true);
    window.setTimeout(onWake, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320);
  };

  useEffect(() => {
    const stir = () => {
      setResting(false);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setResting(true), 3000);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') wake();
      stir();
    };
    stir();
    root.current?.focus();
    window.addEventListener('mousemove', stir);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('mousemove', stir);
      window.removeEventListener('keydown', onKey);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- set up once; wake only reads stable props
  }, []);

  const progress = durationSec > 0 ? Math.min(1, currentTimeSec / durationSec) : 0;

  return (
    <div
      ref={root}
      tabIndex={-1}
      className={`sleep-mode ${resting ? 'is-resting' : ''} ${leaving ? 'is-leaving' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Sleep mode"
    >
      <button type="button" className="sleep-wake" onClick={wake}>
        <CloseIcon size={13} /> Wake up
      </button>

      <div className="sleep-record">
        <div className="sleep-record-glow" aria-hidden="true" />
        <VinylDisc variant="blaze" spinning={isPlaying} className="sleep-disc" coverUrl={coverUrl} />
      </div>

      <div className="sleep-info">
        <p className="sleep-title">{title ?? 'Nothing playing'}</p>
        {artist && <p className="sleep-artist">{artist}</p>}
        <div className="sleep-progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${progress})` }} />
        </div>
      </div>

      <div className="sleep-controls">
        <button type="button" onClick={onPrev} aria-label="Previous track">
          <PrevIcon size={16} />
        </button>
        <button type="button" className="sleep-play" onClick={onTogglePlay} aria-label={isPlaying ? 'Pause' : 'Play'} disabled={!title}>
          {isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
        </button>
        <button type="button" onClick={onNext} aria-label="Next track">
          <NextIcon size={16} />
        </button>
      </div>

      <p className="sleep-hint">Press Esc or click Wake up to return</p>
    </div>
  );
}
