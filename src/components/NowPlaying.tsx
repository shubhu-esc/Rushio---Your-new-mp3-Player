import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../data/mockLibrary';
import type { RepeatMode } from '../player/queue';
import { CoverArt } from './CoverArt';
import type { PlayerTrackSummary } from './CompactPlayer';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CloseIcon,
  HeartIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  RepeatIcon,
  ShuffleIcon,
} from './Icons';
import './NowPlaying.css';

export type SleepTimer = { kind: 'time'; endsAt: number } | { kind: 'track' } | null;

interface NowPlayingProps {
  track: PlayerTrackSummary | null;
  isFavorite: boolean;
  canFavorite: boolean;
  isPlaying: boolean;
  currentTimeSec: number;
  shuffle: boolean;
  repeat: RepeatMode;
  queue: PlayerTrackSummary[];
  queueIndex: number;
  sleepTimer: SleepTimer;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: () => void;
  onPlayIndex: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  onClearQueue: () => void;
  onSetSleep: (minutes: number | 'track' | null) => void;
}

const repeatLabel: Record<RepeatMode, string> = { off: 'Repeat off', all: 'Repeat all', one: 'Repeat one' };

export function NowPlaying(props: NowPlayingProps) {
  const { track, queue, queueIndex, sleepTimer } = props;
  const closeRef = useRef<HTMLButtonElement>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => closeRef.current?.focus(), []);
  useEffect(() => {
    if (sleepTimer?.kind !== 'time') return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [sleepTimer]);

  const duration = track?.durationSec ?? 0;
  const time = duration > 0 ? Math.min(props.currentTimeSec, duration) : 0;
  const isReal = track?.source === 'imported';
  const sleepText =
    sleepTimer?.kind === 'time'
      ? `Stops in ${formatTime(Math.max(0, (sleepTimer.endsAt - now) / 1000))}`
      : sleepTimer?.kind === 'track'
        ? 'Stops after this track'
        : 'Off';

  return (
    <div className="now-playing-backdrop" onClick={props.onClose}>
      <section
        className="now-playing"
        role="dialog"
        aria-modal="true"
        aria-label="Now playing"
        onClick={(e) => e.stopPropagation()}
      >
        <button ref={closeRef} type="button" className="np-close" onClick={props.onClose} aria-label="Close Now Playing">
          <CloseIcon size={16} />
        </button>

        <div className="np-main">
          <div className="np-art">
            {track ? (
              <CoverArt
                variant={track.artworkVariant}
                accentHex={track.accentHex}
                coverUrl={track.coverUrl}
                alt={`${track.albumTitle} cover`}
                size={260}
              />
            ) : (
              <CoverArt variant="fallback" size={260} />
            )}
          </div>

          <div className="np-details">
            <span className="np-eyebrow">{isReal ? (props.isPlaying ? 'Now playing' : 'Paused') : track ? 'Demo track' : 'Nothing playing'}</span>
            <h2 title={track?.title}>{track?.title ?? 'Nothing queued'}</h2>
            <p>{track ? `${track.artistName} · ${track.albumTitle}` : 'Pick a song to start a queue.'}</p>

            <div className="np-progress">
              <input
                type="range"
                min={0}
                max={duration > 0 ? Math.floor(duration) : 100}
                step={1}
                value={Math.floor(time)}
                disabled={!isReal || duration <= 0}
                onChange={(e) => props.onSeek(Number(e.target.value))}
                aria-label="Playback position"
                aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
              />
              <div className="np-times">
                <span>{formatTime(time)}</span>
                <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
              </div>
            </div>

            <div className="np-controls">
              <button
                type="button"
                className={`np-toggle ${props.shuffle ? 'is-on' : ''}`}
                onClick={props.onToggleShuffle}
                aria-pressed={props.shuffle}
                title={props.shuffle ? 'Shuffle on' : 'Shuffle off'}
                aria-label="Shuffle"
              >
                <ShuffleIcon size={16} />
              </button>
              <button type="button" className="np-btn" onClick={props.onPrev} aria-label="Previous track" title="Previous (Ctrl+←)">
                <PrevIcon size={16} />
              </button>
              <button
                type="button"
                className="np-play"
                onClick={props.onTogglePlay}
                aria-label={props.isPlaying ? 'Pause' : 'Play'}
                title="Play/pause (Space)"
              >
                {props.isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
              </button>
              <button type="button" className="np-btn" onClick={props.onNext} aria-label="Next track" title="Next (Ctrl+→)">
                <NextIcon size={16} />
              </button>
              <button
                type="button"
                className={`np-toggle ${props.repeat !== 'off' ? 'is-on' : ''}`}
                onClick={props.onCycleRepeat}
                aria-label={repeatLabel[props.repeat]}
                title={repeatLabel[props.repeat]}
              >
                <RepeatIcon size={16} one={props.repeat === 'one'} />
                {props.repeat === 'one' && <span className="np-badge">1</span>}
              </button>
            </div>

            <div className="np-row">
              {props.canFavorite && (
                <button
                  type="button"
                  className={`np-chip ${props.isFavorite ? 'is-on' : ''}`}
                  onClick={props.onToggleFavorite}
                  aria-pressed={props.isFavorite}
                >
                  <HeartIcon size={13} filled={props.isFavorite} /> {props.isFavorite ? 'Favorite' : 'Add to favorites'}
                </button>
              )}
              <label className="np-sleep">
                Sleep timer
                <select
                  value={sleepTimer?.kind === 'track' ? 'track' : ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    props.onSetSleep(v === '' ? null : v === 'track' ? 'track' : Number(v));
                  }}
                  aria-describedby="np-sleep-status"
                >
                  <option value="">{sleepTimer?.kind === 'time' ? 'Running…' : 'Off'}</option>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="45">45 minutes</option>
                  <option value="60">60 minutes</option>
                  <option value="track">End of this track</option>
                </select>
                <span id="np-sleep-status" className="np-sleep-status">{sleepText}</span>
                {sleepTimer && (
                  <button type="button" className="np-link" onClick={() => props.onSetSleep(null)}>
                    Cancel
                  </button>
                )}
              </label>
            </div>
          </div>
        </div>

        <div className="np-queue">
          <div className="np-queue-head">
            <h3>Queue · {queue.length} track{queue.length === 1 ? '' : 's'}</h3>
            <button type="button" className="np-link" onClick={props.onClearQueue} disabled={queue.length <= 1}>
              Clear queue
            </button>
          </div>
          {queue.length === 0 ? (
            <p className="np-empty">The queue is empty. Use “Play next” or “Add to queue” on any song.</p>
          ) : (
            <ol className="np-queue-list">
              {queue.map((t, i) => (
                <li key={`${t.id}-${i}`} className={i === queueIndex ? 'is-current' : i < queueIndex ? 'is-past' : ''}>
                  <button type="button" className="np-queue-item" onClick={() => props.onPlayIndex(i)} title={`Play ${t.title}`}>
                    <span className="np-queue-num">{i === queueIndex ? '▶' : i + 1}</span>
                    <span className="np-queue-meta">
                      <strong>{t.title}</strong>
                      <small>{t.artistName}</small>
                    </span>
                    <span className="np-queue-dur">{t.durationLabel}</span>
                  </button>
                  <span className="np-queue-actions">
                    <button type="button" onClick={() => props.onMove(i, i - 1)} disabled={i === 0} aria-label={`Move ${t.title} up`}>
                      <ArrowUpIcon />
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onMove(i, i + 1)}
                      disabled={i === queue.length - 1}
                      aria-label={`Move ${t.title} down`}
                    >
                      <ArrowDownIcon />
                    </button>
                    <button type="button" onClick={() => props.onRemove(i)} aria-label={`Remove ${t.title} from queue`}>
                      <CloseIcon size={11} />
                    </button>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}

/** Small text prompt; Electron does not implement window.prompt. */
export function NameDialog({
  title,
  initial,
  confirmLabel,
  hint,
  placeholder,
  maxLength = 120,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial: string;
  confirmLabel: string;
  hint?: string;
  placeholder?: string;
  maxLength?: number;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const trimmed = value.trim();
  return (
    <div className="now-playing-backdrop" onClick={onCancel}>
      <form
        className="name-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed) onSubmit(trimmed);
        }}
      >
        <h3>{title}</h3>
        {hint && <p className="name-dialog-hint">{hint}</p>}
        <input
          autoFocus
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onCancel()}
          aria-label={title}
        />
        <div className="name-dialog-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="is-primary" disabled={!trimmed}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
