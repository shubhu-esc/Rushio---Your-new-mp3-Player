import { useState } from 'react';
import { formatTime, type MockTrack } from '../data/mockLibrary';
import {
  ChevronDownIcon,
  MusicNoteIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  ShuffleIcon,
} from './Icons';
import { CoverArt } from './CoverArt';
import { VinylDisc } from './VinylDisc';
import './CompactPlayer.css';

export interface PlayerTrackSummary {
  id: string;
  source: 'imported' | 'mock';
  title: string;
  artistName: string;
  albumTitle: string;
  durationSec: number;
  durationLabel: string;
  artworkVariant: MockTrack['artworkVariant'];
  accentHex: string;
  coverUrl?: string;
  isAvailable?: boolean;
}

interface CompactPlayerProps {
  activeTrack: PlayerTrackSummary | null;
  isPlaying: boolean;
  currentTimeSec: number;
  stillBackground: boolean;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  volume: number;
  onVolumeChange: (volume: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onJumpToSongs: () => void;
  onOpenNowPlaying: () => void;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onLocate?: () => void;
}

export function CompactPlayer({
  activeTrack,
  isPlaying,
  currentTimeSec,
  stillBackground,
  onTogglePlay,
  onSeek,
  volume,
  onVolumeChange,
  onPrev,
  onNext,
  onJumpToSongs,
  onOpenNowPlaying,
  shuffle,
  repeat,
  onToggleShuffle,
  onCycleRepeat,
  onLocate,
}: CompactPlayerProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);

  const coverUrl = activeTrack?.coverUrl;
  const showCoverImage = Boolean(coverUrl && failedCoverUrl !== coverUrl);

  const durationSec = activeTrack ? activeTrack.durationSec : 0;
  const clampedTime = durationSec > 0 ? Math.min(currentTimeSec, durationSec) : 0;
  const progressPercent = durationSec > 0 ? (clampedTime / durationSec) * 100 : 0;
  const isRealTrack = activeTrack?.source === 'imported';
  const isUnavailable = activeTrack?.source === 'imported' && !activeTrack?.isAvailable;

  return (
    <aside
      className={`compact-player ${collapsed ? 'is-collapsed' : ''}${
        isUnavailable ? ' is-unavailable' : ''
      }`}
      aria-label="Valor compact music player"
    >
      <button
        type="button"
        className="compact-player-disc"
        onClick={activeTrack ? (isUnavailable ? onLocate : onTogglePlay) : onJumpToSongs}
        aria-label={
          activeTrack
            ? isUnavailable
              ? `Locate ${activeTrack.title}`
              : isRealTrack
                ? isPlaying
                  ? `Pause ${activeTrack.title}`
                  : `Play ${activeTrack.title}`
                : `Demo track preview: ${activeTrack.title}`
            : 'Browse songs'
        }
        title={
          activeTrack
            ? `${activeTrack.title} — ${activeTrack.artistName} (${activeTrack.albumTitle})`
            : 'No music playing'
        }
      >
        {activeTrack ? (
          showCoverImage && coverUrl ? (
            <img
              src={coverUrl}
              alt={`${activeTrack.albumTitle} cover`}
              className={`compact-player-cover-img ${
                isPlaying && !stillBackground ? 'is-spinning' : ''
              }`}
              onError={() => setFailedCoverUrl(coverUrl)}
            />
          ) : isRealTrack || isUnavailable ? (
            // Real music without artwork gets the neutral placeholder, never the Valor vinyl.
            <CoverArt variant="fallback" size={96} round alt={activeTrack.albumTitle} className="compact-player-cover-img" />
          ) : (
            <div className="compact-player-disc-inner">
              <VinylDisc
                variant={activeTrack.artworkVariant === 'blaze' ? 'blaze' : 'rings'}
                bodyColor={activeTrack.accentHex}
                spinning={isPlaying && !stillBackground}
              />
            </div>
          )
        ) : (
          <div className="compact-player-idle-badge">
            <MusicNoteIcon size={34} />
          </div>
        )}
      </button>

      <div className="compact-player-capsule">
        <div className="compact-player-header">
          <div className="compact-player-dots" aria-hidden="true">
            <span className={isPlaying && isRealTrack ? 'is-lit' : ''} />
            <span className={isPlaying && isRealTrack ? 'is-lit' : ''} />
            <span className={activeTrack ? 'is-lit' : ''} />
            <span />
          </div>

          <button
            type="button"
            className="compact-player-collapse"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand compact player' : 'Collapse compact player'}
            aria-expanded={!collapsed}
          >
            <ChevronDownIcon size={14} />
          </button>
        </div>

        <div className="compact-player-meta">
          <div className="compact-player-title" title={activeTrack?.title ?? 'No music playing'}>
            {activeTrack ? activeTrack.title : 'No music playing'}
          </div>
          {!collapsed && (
            <div
              className="compact-player-subtitle"
              title={
                activeTrack
                  ? `${activeTrack.artistName} · ${activeTrack.albumTitle}`
                  : undefined
              }
            >
              {activeTrack
                ? isUnavailable
                  ? 'File not located — re-link in the library'
                  : isRealTrack
                    ? `${activeTrack.artistName} · ${activeTrack.albumTitle}`
                    : `${activeTrack.artistName} · Demo only (no local audio)`
                : 'Import or select a track to play'}
            </div>
          )}
        </div>

        {!collapsed && (
          <>
            <div className="compact-player-progress">
              <div className="compact-player-slider-wrap">
                <div
                  className="compact-player-slider-fill"
                  style={{ width: `${progressPercent}%` }}
                />
                <input
                  type="range"
                  min={0}
                  max={durationSec > 0 ? Math.floor(durationSec) : 100}
                  step={1}
                  value={durationSec > 0 ? Math.floor(clampedTime) : 0}
                  disabled={!activeTrack || !isRealTrack || durationSec <= 0}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Track playback position"
                />
              </div>
              <div className="compact-player-times">
                <span>{formatTime(clampedTime)}</span>
                <span>{activeTrack ? activeTrack.durationLabel : '0:00'}</span>
              </div>
            </div>

            <div className="compact-player-controls">
              <button
                type="button"
                className={`compact-ctrl-btn compact-mode-btn${shuffle ? ' is-on' : ''}`}
                onClick={onToggleShuffle}
                aria-pressed={shuffle}
                aria-label="Shuffle"
                title={shuffle ? 'Shuffle on' : 'Shuffle off'}
              >
                <ShuffleIcon size={12} />
              </button>
              <button
                type="button"
                className={`compact-ctrl-btn${isUnavailable ? ' disabled' : ''}`}
                disabled={isUnavailable}
                onClick={isUnavailable ? undefined : onPrev}
                aria-label="Previous track"
                title="Previous track"
              >
                <PrevIcon size={13} />
              </button>

              <button
                type="button"
                className={`compact-play-btn${isUnavailable ? ' disabled' : ''}`}
                disabled={isUnavailable}
                onClick={isUnavailable ? undefined : onTogglePlay}
                aria-label={
                  activeTrack && !isRealTrack
                    ? 'Demo track cannot play local audio'
                    : isUnavailable
                      ? 'Audio file not located'
                      : isPlaying
                        ? 'Pause'
                        : 'Play'
                }
                title={
                  activeTrack && !isRealTrack
                    ? 'Demo track (import a local audio file for real playback)'
                    : isUnavailable
                      ? 'Audio file was moved or deleted'
                      : isPlaying
                        ? 'Pause'
                        : 'Play'
                }
              >
                {isPlaying && isRealTrack && !isUnavailable ? (
                  <PauseIcon size={14} />
                ) : (
                  <PlayIcon size={14} />
                )}
              </button>

              {isUnavailable && onLocate ? (
                <button
                  type="button"
                  className="compact-ctrl-btn"
                  onClick={onLocate}
                  aria-label="Locate missing audio file"
                  title="Locate missing audio file"
                >
                  <span style={{ fontSize: 13, fontWeight: 700 }}>L</span>
                </button>
              ) : null}

              <button
                type="button"
                className={`compact-ctrl-btn${isUnavailable ? ' disabled' : ''}`}
                disabled={isUnavailable}
                onClick={isUnavailable ? undefined : onNext}
                aria-label="Next track"
                title="Next track"
              >
                <NextIcon size={13} />
              </button>

              <button
                type="button"
                className={`compact-ctrl-btn compact-mode-btn${repeat !== 'off' ? ' is-on' : ''}`}
                onClick={onCycleRepeat}
                aria-label={repeat === 'off' ? 'Repeat off' : repeat === 'all' ? 'Repeat all' : 'Repeat one'}
                title={repeat === 'off' ? 'Repeat off' : repeat === 'all' ? 'Repeat all' : 'Repeat one'}
              >
                <RepeatIcon size={12} one={repeat === 'one'} />
              </button>

              <button
                type="button"
                className="compact-ctrl-btn compact-queue-btn"
                onClick={onOpenNowPlaying}
                aria-label="Open Now Playing and queue"
                title="Now Playing & queue"
              >
                <QueueIcon size={14} />
              </button>
            </div>

            <label className="compact-player-volume">
              <span>{volume === 0 ? 'Muted' : 'Vol'}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(volume * 100)}
                onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                aria-label="Volume"
                aria-valuetext={`${Math.round(volume * 100)}%`}
              />
              <span aria-hidden="true">{Math.round(volume * 100)}%</span>
            </label>
          </>
        )}
      </div>
    </aside>
  );
}
