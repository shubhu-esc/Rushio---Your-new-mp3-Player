import type { ListeningStats } from '../storage/storageService';
import './ListeningDashboard.css';

function formatListening(sec: number): string {
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${total % 60}s`;
}

export function ListeningDashboard({ stats }: { stats: ListeningStats | null }) {
  if (!stats) return null;
  const maxDay = Math.max(1, ...stats.days.map((d) => d.seconds));
  const maxTrack = Math.max(1, ...stats.topTracks.map((t) => t.seconds));
  const tiles = [
    { label: 'Today', value: stats.todaySec },
    { label: 'This week', value: stats.weekSec, hint: 'Monday to Sunday' },
    { label: 'This month', value: stats.monthSec },
  ];

  return (
    <section className="listening-dashboard" aria-labelledby="listening-title">
      <div className="listening-head">
        <h3 id="listening-title">Listening</h3>
        <span>Counts only time real audio was playing</span>
      </div>

      <div className="listening-tiles">
        {tiles.map((t) => (
          <div key={t.label} className="listening-tile" title={t.hint}>
            <span>{t.label}</span>
            <strong>{formatListening(t.value)}</strong>
          </div>
        ))}
      </div>

      <div className="listening-panels">
        <div className="listening-week" aria-label="Listening time, last 7 days">
          {stats.days.map((d) => (
            <div key={d.date} className="listening-day" title={`${d.date}: ${formatListening(d.seconds)}`}>
              <div className="listening-day-track">
                <div className="listening-day-bar" style={{ height: `${(d.seconds / maxDay) * 100}%` }} />
              </div>
              <span>{d.label}</span>
            </div>
          ))}
        </div>

        <ol className="listening-top" aria-label="Top tracks by listening time">
          {stats.topTracks.length === 0 ? (
            <li className="listening-empty">Play an imported track to start your history.</li>
          ) : (
            stats.topTracks.slice(0, 5).map((t) => (
              <li key={t.trackId}>
                <div className="listening-top-text">
                  <strong>{t.title}</strong>
                  <span>{t.artist}</span>
                </div>
                <div className="listening-top-bar" aria-hidden="true">
                  <div style={{ width: `${(t.seconds / maxTrack) * 100}%` }} />
                </div>
                <span className="listening-top-time">{formatListening(t.seconds)}</span>
              </li>
            ))
          )}
        </ol>
      </div>
    </section>
  );
}
