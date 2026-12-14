import { useEffect, useRef, useState } from 'react';
import { FEATURED, SHELVES, fetchShelf, relayUrl, searchStations, type Shelf, type Station } from '../radio/stations';
import { VinylDisc } from './VinylDisc';
import { CloseIcon, HeartIcon, PauseIcon, PlayIcon, SearchIcon } from './Icons';
import './NowPlaying.css';
import './RadioPanel.css';

export type RadioState = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

interface RadioPanelProps {
  station: Station | null;
  state: RadioState;
  favorites: Station[];
  volume: number;
  onPlay: (station: Station) => void;
  onToggle: () => void;
  onStop: () => void;
  onToggleFavorite: (station: Station) => void;
  onVolume: (volume: number) => void;
  onClose: () => void;
}

// Shelves stay loaded for the session, so reopening rushio.fm is instant.
const shelfCache = new Map<string, Station[]>();

const eyebrow: Record<RadioState, string> = {
  idle: 'Pick a station',
  loading: 'Tuning in…',
  playing: 'On air',
  paused: 'Paused',
  error: 'Station unavailable',
};

function hue(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

function StationArt({ station }: { station: Station }) {
  const [broken, setBroken] = useState(false);
  if (station.favicon && !broken) {
    return <img className="fm-art-img" src={relayUrl('radio-art', station.favicon)} alt="" loading="lazy" onError={() => setBroken(true)} />;
  }
  const initials = station.name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const h = hue(station.name);
  return (
    <span className="fm-art-mono" style={{ background: `linear-gradient(140deg, hsl(${h} 46% 34%), hsl(${(h + 40) % 360} 52% 16%))` }}>
      {initials || 'FM'}
    </span>
  );
}

function Bars({ live }: { live: boolean }) {
  return (
    <span className={`fm-bars ${live ? 'is-live' : ''}`} aria-hidden="true">
      <i /><i /><i /><i />
    </span>
  );
}

function StationCard({ station, index, current, live, onPlay }: { station: Station; index: number; current: boolean; live: boolean; onPlay: () => void }) {
  return (
    <button
      type="button"
      className={`fm-card ${current ? 'is-current' : ''}`}
      style={{ '--i': Math.min(index, 12) } as React.CSSProperties}
      onClick={onPlay}
      title={`Play ${station.name}`}
    >
      <span className="fm-card-art">
        <StationArt station={station} />
        <span className="fm-card-play">{current && live ? <Bars live /> : <PlayIcon size={16} />}</span>
      </span>
      <strong>{station.name}</strong>
      <small>{station.subtitle}</small>
    </button>
  );
}

function Row({ title, stations, props, grid = false }: { title: string; stations: Station[]; props: RadioPanelProps; grid?: boolean }) {
  return (
    <section className={`fm-row ${grid ? 'is-grid' : ''}`}>
      <h3>{title}</h3>
      <div className="fm-strip">
        {stations.map((st, i) => (
          <StationCard
            key={st.id}
            station={st}
            index={i}
            current={props.station?.id === st.id}
            live={props.state === 'playing'}
            onPlay={() => props.onPlay(st)}
          />
        ))}
      </div>
    </section>
  );
}

function ShelfRow({ shelf, props }: { shelf: Shelf; props: RadioPanelProps }) {
  const [stations, setStations] = useState<Station[] | null>(() => shelfCache.get(shelf.id) ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (shelfCache.has(shelf.id)) return;
    const ctrl = new AbortController();
    setFailed(false);
    fetchShelf(shelf, ctrl.signal)
      .then((list) => {
        shelfCache.set(shelf.id, list);
        setStations(list);
      })
      .catch(() => !ctrl.signal.aborted && setFailed(true));
    return () => ctrl.abort();
  }, [shelf, attempt]);

  if (stations?.length === 0) return null;
  if (stations) return <Row title={shelf.title} stations={stations} props={props} />;
  return (
    <section className="fm-row">
      <h3>{shelf.title}</h3>
      {failed ? (
        <p className="fm-note">
          Couldn't reach the radio directory.{' '}
          <button type="button" className="np-link" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </button>
        </p>
      ) : (
        <div className="fm-strip" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="fm-card fm-skeleton" style={{ '--i': i } as React.CSSProperties}>
              <span className="fm-card-art" />
              <span className="fm-skel-line" />
              <span className="fm-skel-line is-short" />
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

export function RadioPanel(props: RadioPanelProps) {
  const { station, state, favorites } = props;
  const closeRef = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<'explore' | 'favorites'>('explore');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Station[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => closeRef.current?.focus(), []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      searchStations(q, ctrl.signal)
        .then(setResults)
        .catch(() => !ctrl.signal.aborted && setResults([]))
        .finally(() => !ctrl.signal.aborted && setSearching(false));
    }, 350);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const isFav = Boolean(station && favorites.some((f) => f.id === station.id));
  const live = state === 'playing';

  return (
    <div className="now-playing-backdrop fm-backdrop" onClick={props.onClose}>
      <section className="now-playing fm-panel" role="dialog" aria-modal="true" aria-label="rushio.fm radio" onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} type="button" className="np-close" onClick={props.onClose} aria-label="Close rushio.fm">
          <CloseIcon size={16} />
        </button>

        <aside className="fm-now">
          <div className="fm-brand">
            <span className={`fm-dot ${live ? 'is-live' : ''}`} />
            <span>
              rushio<b>.fm</b>
            </span>
          </div>
          <p className="fm-tagline">Live stations from around the world.</p>

          <div className={`fm-vinyl ${live ? 'is-live' : ''}`}>
            <VinylDisc spinning={live} coverUrl={station?.favicon && relayUrl('radio-art', station.favicon)} variant="rings" size="100%" />
            {station && !station.favicon && (
              <span className="fm-vinyl-label">
                <StationArt station={station} />
              </span>
            )}
          </div>

          <div className="fm-details" aria-live="polite">
            <span className={`np-eyebrow fm-eyebrow is-${state}`}>
              {live && <Bars live />}
              {eyebrow[state]}
            </span>
            <h2 title={station?.name}>{station?.name ?? 'rushio.fm'}</h2>
            <p>{state === 'error' ? 'This stream is offline or blocked. Try another station.' : station?.subtitle ?? 'Jazz from Tokyo, indie from Seattle, news from London.'}</p>
          </div>

          <div className="np-controls">
            <button
              type="button"
              className={`np-toggle ${isFav ? 'is-on' : ''}`}
              onClick={() => station && props.onToggleFavorite(station)}
              disabled={!station}
              aria-pressed={isFav}
              aria-label={isFav ? 'Remove from favorite stations' : 'Add to favorite stations'}
              title={isFav ? 'Saved' : 'Save station'}
            >
              <HeartIcon size={15} filled={isFav} />
            </button>
            <button
              type="button"
              className="np-play"
              onClick={() => (station ? props.onToggle() : props.onPlay(FEATURED[0]))}
              aria-label={live || state === 'loading' ? 'Pause radio' : 'Play radio'}
            >
              {live || state === 'loading' ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
            </button>
            <button type="button" className="np-btn fm-stop" onClick={props.onStop} disabled={!station} aria-label="Stop radio" title="Stop">
              <span />
            </button>
          </div>

          <label className="fm-volume">
            <span>Vol</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(props.volume * 100)}
              onChange={(e) => props.onVolume(Number(e.target.value) / 100)}
              aria-label="Volume"
            />
          </label>
        </aside>

        <div className="fm-browse">
          <div className="fm-browse-head">
            <label className="fm-search">
              <SearchIcon size={15} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search stations worldwide"
                aria-label="Search stations"
              />
            </label>
            <div className="np-tabs" role="tablist" aria-label="Stations">
              <button type="button" role="tab" aria-selected={tab === 'explore'} className={tab === 'explore' ? 'is-on' : ''} onClick={() => setTab('explore')}>
                Explore
              </button>
              <button type="button" role="tab" aria-selected={tab === 'favorites'} className={tab === 'favorites' ? 'is-on' : ''} onClick={() => setTab('favorites')}>
                Saved · {favorites.length}
              </button>
            </div>
          </div>

          <div className="fm-scroll" key={results ? 'search' : tab}>
            {query.trim().length >= 2 ? (
              searching && !results ? (
                <p className="fm-note">Searching…</p>
              ) : results && results.length > 0 ? (
                <Row title={`Results for “${query.trim()}”`} stations={results} props={props} grid />
              ) : (
                <p className="fm-note">No stations found.</p>
              )
            ) : tab === 'favorites' ? (
              favorites.length > 0 ? (
                <Row title="Saved stations" stations={favorites} props={props} grid />
              ) : (
                <p className="fm-note">Tap the heart while a station plays to save it here.</p>
              )
            ) : (
              <>
                <Row title="World famous" stations={FEATURED} props={props} />
                {SHELVES.map((shelf) => (
                  <ShelfRow key={shelf.id} shelf={shelf} props={props} />
                ))}
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
