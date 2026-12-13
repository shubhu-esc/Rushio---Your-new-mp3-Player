export type NavSection = 'home' | 'songs' | 'albums' | 'artists' | 'playlists';

export interface MockTrack {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  albumId: string;
  albumTitle: string;
  durationSec: number;
  durationLabel: string;
  trackNumber: number;
  codecTag: string;
  artworkVariant: 'fallback' | 'blaze' | 'koi-wave' | 'amber-grid' | 'moss-rings' | 'crimson-prism' | 'slate-horizon';
  accentHex: string;
}

export interface MockAlbum {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  year: string;
  trackCount: number;
  artworkVariant: MockTrack['artworkVariant'];
  accentHex: string;
}

export interface MockArtist {
  id: string;
  name: string;
  genre: string;
  albumCount: number;
  trackCount: number;
  accentHex: string;
  artworkVariant: MockTrack['artworkVariant'];
}

export const MOCK_ALBUMS: MockAlbum[] = [
  {
    id: 'alb-pond-echoes',
    title: 'Pond Echoes (Demo)',
    artistId: 'art-kuro-fujita',
    artistName: 'Kuro Fujita',
    year: '2026',
    trackCount: 3,
    artworkVariant: 'blaze',
    accentHex: '#ef0d0d',
  },
  {
    id: 'alb-lantern-drift',
    title: 'Lantern Drift',
    artistId: 'art-moss-arcade',
    artistName: 'Moss Arcade',
    year: '2025',
    trackCount: 3,
    artworkVariant: 'koi-wave',
    accentHex: '#eb9338',
  },
  {
    id: 'alb-warm-spindle',
    title: 'Warm Spindle Vol. 1',
    artistId: 'art-amber-relay',
    artistName: 'Amber Relay',
    year: '2026',
    trackCount: 2,
    artworkVariant: 'amber-grid',
    accentHex: '#d97b29',
  },
  {
    id: 'alb-night-garden',
    title: 'Night Garden Studies',
    artistId: 'art-sable-reed',
    artistName: 'Sable Reed',
    year: '2024',
    trackCount: 2,
    artworkVariant: 'moss-rings',
    accentHex: '#5cd6b2',
  },
];

export const MOCK_ARTISTS: MockArtist[] = [
  {
    id: 'art-kuro-fujita',
    name: 'Kuro Fujita',
    genre: 'Ambient Tape',
    albumCount: 1,
    trackCount: 3,
    accentHex: '#ef0d0d',
    artworkVariant: 'blaze',
  },
  {
    id: 'art-moss-arcade',
    name: 'Moss Arcade',
    genre: 'Downtempo Synth',
    albumCount: 1,
    trackCount: 3,
    accentHex: '#eb9338',
    artworkVariant: 'koi-wave',
  },
  {
    id: 'art-amber-relay',
    name: 'Amber Relay',
    genre: 'Lo-Fi Beats',
    albumCount: 1,
    trackCount: 2,
    accentHex: '#d97b29',
    artworkVariant: 'amber-grid',
  },
  {
    id: 'art-sable-reed',
    name: 'Sable Reed',
    genre: 'Acoustic Sketch',
    albumCount: 1,
    trackCount: 2,
    accentHex: '#5cd6b2',
    artworkVariant: 'moss-rings',
  },
];

export const MOCK_TRACKS: MockTrack[] = [
  {
    id: 'trk-01',
    title: 'Red Vinyl Prelude',
    artistId: 'art-kuro-fujita',
    artistName: 'Kuro Fujita',
    albumId: 'alb-pond-echoes',
    albumTitle: 'Pond Echoes (Demo)',
    durationSec: 204,
    durationLabel: '3:24',
    trackNumber: 1,
    codecTag: 'MOCK · 24-bit',
    artworkVariant: 'blaze',
    accentHex: '#ef0d0d',
  },
  {
    id: 'trk-02',
    title: 'Still Water Grooves',
    artistId: 'art-kuro-fujita',
    artistName: 'Kuro Fujita',
    albumId: 'alb-pond-echoes',
    albumTitle: 'Pond Echoes (Demo)',
    durationSec: 251,
    durationLabel: '4:11',
    trackNumber: 2,
    codecTag: 'MOCK · 24-bit',
    artworkVariant: 'blaze',
    accentHex: '#ef0d0d',
  },
  {
    id: 'trk-03',
    title: 'Cedar Dusk Loop',
    artistId: 'art-kuro-fujita',
    artistName: 'Kuro Fujita',
    albumId: 'alb-pond-echoes',
    albumTitle: 'Pond Echoes (Demo)',
    durationSec: 178,
    durationLabel: '2:58',
    trackNumber: 3,
    codecTag: 'MOCK · 16-bit',
    artworkVariant: 'crimson-prism',
    accentHex: '#e03e3e',
  },
  {
    id: 'trk-04',
    title: 'Golden Scale',
    artistId: 'art-moss-arcade',
    artistName: 'Moss Arcade',
    albumId: 'alb-lantern-drift',
    albumTitle: 'Lantern Drift',
    durationSec: 229,
    durationLabel: '3:49',
    trackNumber: 1,
    codecTag: 'MOCK · 24-bit',
    artworkVariant: 'koi-wave',
    accentHex: '#eb9338',
  },
  {
    id: 'trk-05',
    title: 'Ripple Horizon',
    artistId: 'art-moss-arcade',
    artistName: 'Moss Arcade',
    albumId: 'alb-lantern-drift',
    albumTitle: 'Lantern Drift',
    durationSec: 263,
    durationLabel: '4:23',
    trackNumber: 2,
    codecTag: 'MOCK · 24-bit',
    artworkVariant: 'koi-wave',
    accentHex: '#eb9338',
  },
  {
    id: 'trk-06',
    title: 'Paper Bridge',
    artistId: 'art-moss-arcade',
    artistName: 'Moss Arcade',
    albumId: 'alb-lantern-drift',
    albumTitle: 'Lantern Drift',
    durationSec: 192,
    durationLabel: '3:12',
    trackNumber: 3,
    codecTag: 'MOCK · 16-bit',
    artworkVariant: 'slate-horizon',
    accentHex: '#d49446',
  },
  {
    id: 'trk-07',
    title: 'Needle Drop Sketch',
    artistId: 'art-amber-relay',
    artistName: 'Amber Relay',
    albumId: 'alb-warm-spindle',
    albumTitle: 'Warm Spindle Vol. 1',
    durationSec: 165,
    durationLabel: '2:45',
    trackNumber: 1,
    codecTag: 'MOCK · 16-bit',
    artworkVariant: 'amber-grid',
    accentHex: '#d97b29',
  },
  {
    id: 'trk-08',
    title: 'Late Crate Flip',
    artistId: 'art-amber-relay',
    artistName: 'Amber Relay',
    albumId: 'alb-warm-spindle',
    albumTitle: 'Warm Spindle Vol. 1',
    durationSec: 215,
    durationLabel: '3:35',
    trackNumber: 2,
    codecTag: 'MOCK · 24-bit',
    artworkVariant: 'amber-grid',
    accentHex: '#d97b29',
  },
  {
    id: 'trk-09',
    title: 'Moss Stone Study',
    artistId: 'art-sable-reed',
    artistName: 'Sable Reed',
    albumId: 'alb-night-garden',
    albumTitle: 'Night Garden Studies',
    durationSec: 242,
    durationLabel: '4:02',
    trackNumber: 1,
    codecTag: 'MOCK · 24-bit',
    artworkVariant: 'moss-rings',
    accentHex: '#5cd6b2',
  },
  {
    id: 'trk-10',
    title: 'Courtyard Rain (Mock)',
    artistId: 'art-sable-reed',
    artistName: 'Sable Reed',
    albumId: 'alb-night-garden',
    albumTitle: 'Night Garden Studies',
    durationSec: 188,
    durationLabel: '3:08',
    trackNumber: 2,
    codecTag: 'MOCK · 16-bit',
    artworkVariant: 'moss-rings',
    accentHex: '#5cd6b2',
  },
];

export function formatTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
