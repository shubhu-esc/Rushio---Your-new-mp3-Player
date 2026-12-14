import { LANGUAGES, type SongLanguage } from './language.ts';

export interface MixTrack {
  id: string;
  source: 'imported' | 'mock';
  isAvailable?: boolean;
  isFavorite: boolean;
  addedAt: number;
  lastPlayedAt: number | null;
  durationSec: number;
}

export interface Mix<T extends MixTrack> {
  id: string;
  title: string;
  subtitle: string;
  tracks: T[];
}

const MAX = 30;
const DAY = 86_400_000;

// Stable per-day shuffle: the mix changes daily but not on every render.
function dailyShuffle<T extends MixTrack>(list: T[], salt: string, now: number): T[] {
  const day = Math.floor(now / DAY);
  const key = (id: string) => {
    let h = 2166136261;
    for (const c of `${salt}:${day}:${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  };
  return [...list].sort((a, b) => key(a.id) - key(b.id));
}

export function buildMixes<T extends MixTrack>(
  all: T[],
  languageOf: (id: string) => SongLanguage | null | undefined,
  topTrackIds: string[],
  now = Date.now(),
): Mix<T>[] {
  const tracks = all.filter((t) => t.source === 'imported' && t.isAvailable !== false);
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const played = tracks
    .filter((t) => t.lastPlayedAt)
    .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));

  const forYou = [
    ...new Set([
      ...topTrackIds.filter((id) => byId.has(id)),
      ...tracks.filter((t) => t.isFavorite).map((t) => t.id),
      ...played.map((t) => t.id),
    ]),
  ].map((id) => byId.get(id)!);

  const mixes: Mix<T>[] = [
    { id: 'for-you', title: 'Music for you', subtitle: 'Your most played and favorites', tracks: forYou },
    {
      id: 'fresh',
      title: 'Fresh mix',
      subtitle: "Songs you haven't played lately",
      tracks: dailyShuffle(
        tracks.filter((t) => !t.lastPlayedAt || now - t.lastPlayedAt > 14 * DAY),
        'fresh',
        now,
      ),
    },
    {
      id: 'added',
      title: 'Recently added',
      subtitle: 'Newest in your library',
      tracks: [...tracks].sort((a, b) => b.addedAt - a.addedAt),
    },
    { id: 'repeat', title: 'On repeat', subtitle: 'What you played last', tracks: played },
    { id: 'favorites', title: 'Favorites', subtitle: 'Songs you hearted', tracks: tracks.filter((t) => t.isFavorite) },
    ...LANGUAGES.map(({ id, label }) => ({
      id: `lang-${id}`,
      title: `${label} mix`,
      subtitle: `A daily shuffle of your ${label} songs`,
      tracks: dailyShuffle(tracks.filter((t) => languageOf(t.id) === id), id, now),
    })),
    {
      id: 'quick',
      title: 'Quick hits',
      subtitle: 'Under 3½ minutes',
      tracks: dailyShuffle(tracks.filter((t) => t.durationSec > 0 && t.durationSec < 210), 'quick', now),
    },
    { id: 'shuffle', title: 'Shuffle everything', subtitle: 'Your whole library, mixed', tracks: dailyShuffle(tracks, 'all', now) },
  ];

  return mixes
    .map((m) => ({ ...m, tracks: m.tracks.slice(0, m.id === 'shuffle' ? undefined : MAX) }))
    .filter((m) => m.tracks.length >= 2);
}
