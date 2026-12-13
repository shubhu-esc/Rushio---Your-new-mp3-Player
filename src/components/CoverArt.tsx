import { useState } from 'react';
import type { MockTrack } from '../data/mockLibrary';
import { VinylDisc } from './VinylDisc';

interface CoverArtProps {
  variant: MockTrack['artworkVariant'];
  accentHex?: string;
  coverUrl?: string;
  alt?: string;
  size?: number;
  round?: boolean;
  className?: string;
}

export function CoverArt({
  variant,
  accentHex = '#eb9338',
  coverUrl,
  alt = '',
  size = 56,
  round = false,
  className = '',
}: CoverArtProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (coverUrl && failedUrl !== coverUrl) {
    return (
      <img
        src={coverUrl}
        alt={alt}
        width={size}
        height={size}
        className={className}
        onError={() => setFailedUrl(coverUrl)}
        style={{
          width: size,
          height: size,
          borderRadius: round ? '50%' : 12,
          objectFit: 'cover',
          display: 'block',
          flexShrink: 0,
          backgroundColor: '#141310',
        }}
      />
    );
  }

  if (variant === 'fallback') {
    // Neutral placeholder for music without artwork: clearly not real cover art, and not the Valor logo.
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        className={className}
        style={{ borderRadius: round ? '50%' : 12, display: 'block', flexShrink: 0 }}
        role="img"
        aria-label={alt ? `${alt} (no artwork)` : 'No artwork'}
      >
        <defs>
          <linearGradient id="valor-fallback-art" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2c3533" />
            <stop offset="1" stopColor="#151a19" />
          </linearGradient>
        </defs>
        <rect width="100" height="100" fill="url(#valor-fallback-art)" />
        <rect x="6" y="6" width="88" height="88" rx="8" fill="none" stroke="#f7f4ec" strokeOpacity="0.14" strokeDasharray="4 4" />
        <path d="M58 28 v34 a9 9 0 1 1 -6 -8.5 V34 l-16 4 v28 a9 9 0 1 1 -6 -8.5 V33 z" fill="#f7f4ec" opacity="0.42" />
        {size >= 64 && (
          <text x="50" y="90" textAnchor="middle" fontSize="8" letterSpacing="1.5" fill="#f7f4ec" opacity="0.45" fontFamily="Segoe UI, sans-serif">
            NO ARTWORK
          </text>
        )}
      </svg>
    );
  }

  if (variant === 'blaze') {
    return (
      <div
        className={className}
        style={{
          width: size,
          height: size,
          borderRadius: round ? '50%' : 12,
          overflow: 'hidden',
          background: 'radial-gradient(circle at 35% 30%, #2b1d19 0%, #12100e 100%)',
          display: 'grid',
          placeItems: 'center',
          padding: Math.max(4, Math.round(size * 0.08)),
          flexShrink: 0,
        }}
      >
        <VinylDisc variant="blaze" />
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={className}
      style={{
        borderRadius: round ? '50%' : 12,
        display: 'block',
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <rect width="100" height="100" fill="#141310" />
      {variant === 'koi-wave' && (
        <>
          <circle cx="72" cy="28" r="34" fill={accentHex} opacity="0.28" />
          <path d="M0,62 Q28,44 54,60 T100,56 L100,100 L0,100 Z" fill={accentHex} opacity="0.72" />
          <path d="M0,76 Q32,62 60,76 T100,72 L100,100 L0,100 Z" fill="#f7f4ec" opacity="0.22" />
          <circle cx="34" cy="34" r="14" fill="#f7f4ec" opacity="0.88" />
        </>
      )}
      {variant === 'amber-grid' && (
        <>
          <rect x="12" y="12" width="34" height="34" rx="6" fill={accentHex} opacity="0.85" />
          <rect x="54" y="12" width="34" height="34" rx="17" fill="#f7f4ec" opacity="0.82" />
          <rect x="12" y="54" width="76" height="34" rx="8" fill={accentHex} opacity="0.32" />
          <circle cx="30" cy="71" r="7" fill="#f7f4ec" opacity="0.9" />
        </>
      )}
      {variant === 'moss-rings' && (
        <>
          <circle cx="50" cy="50" r="40" fill="none" stroke={accentHex} strokeWidth="6" opacity="0.7" />
          <circle cx="50" cy="50" r="24" fill="none" stroke="#f7f4ec" strokeWidth="4" opacity="0.7" />
          <circle cx="50" cy="50" r="9" fill={accentHex} />
        </>
      )}
      {variant === 'crimson-prism' && (
        <>
          <polygon points="50,10 90,84 10,84" fill={accentHex} opacity="0.82" />
          <polygon points="50,28 74,74 26,74" fill="#141310" opacity="0.86" />
          <circle cx="50" cy="58" r="8" fill="#f7f4ec" />
        </>
      )}
      {variant === 'slate-horizon' && (
        <>
          <rect x="0" y="56" width="100" height="44" fill={accentHex} opacity="0.4" />
          <circle cx="50" cy="46" r="22" fill={accentHex} opacity="0.9" />
          <rect x="16" y="72" width="68" height="4" rx="2" fill="#f7f4ec" opacity="0.6" />
        </>
      )}
    </svg>
  );
}
