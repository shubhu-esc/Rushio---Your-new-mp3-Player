import { useId } from 'react';

interface VinylDiscProps {
  className?: string;
  spinning?: boolean;
  bodyColor?: string;
  bodyDarkColor?: string;
  accentColor?: string;
  variant?: 'blaze' | 'geometric' | 'rings';
  size?: number | string;
  /** Cover art shown as the round centre label; without it the stamp design is drawn. */
  coverUrl?: string;
}

export function VinylDisc({
  className = '',
  spinning = false,
  bodyColor = 'var(--vinyl-body)',
  bodyDarkColor = 'var(--vinyl-body-dark)',
  accentColor = '#111111',
  variant = 'blaze',
  size = '100%',
  coverUrl,
}: VinylDiscProps) {
  const labelClip = `vinyl-label-${useId()}`;
  return (
    <svg
      viewBox="0 0 400 400"
      width={size}
      height={size}
      className={className}
      // Always animated, only paused: stopping and starting never snaps the record back to 0°.
      style={{ animation: 'vinyl-spin 14s linear infinite', animationPlayState: spinning ? 'running' : 'paused' }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="vinylSheen" cx="35%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.02" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.28" />
        </radialGradient>
        <linearGradient id="vinylDiagonalLight" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="48%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="52%" stopColor="#ffffff" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
        </linearGradient>
      </defs>

      {/* Outer disc */}
      <circle cx="200" cy="200" r="196" fill={bodyColor} />
      <circle cx="200" cy="200" r="196" fill="url(#vinylDiagonalLight)" />
      <circle
        cx="200"
        cy="200"
        r="195"
        fill="none"
        stroke={bodyDarkColor}
        strokeWidth="3"
      />

      {/* Vinyl concentric grooves */}
      {[178, 166, 154, 142, 130, 118, 106].map((r) => (
        <circle
          key={r}
          cx="200"
          cy="200"
          r={r}
          fill="none"
          stroke={bodyDarkColor}
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />
      ))}

      {/* Subtle specular sheen */}
      <circle cx="200" cy="200" r="190" fill="url(#vinylSheen)" />

      {coverUrl && (
        <g>
          <clipPath id={labelClip}>
            <circle cx="200" cy="200" r="100" />
          </clipPath>
          <circle cx="200" cy="200" r="102" fill={accentColor} />
          <image
            href={coverUrl}
            x="100"
            y="100"
            width="200"
            height="200"
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${labelClip})`}
          />
          <circle cx="200" cy="200" r="100" fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="3" />
          {/* Spindle hole with a small paper ring, like a real pressing. */}
          <circle cx="200" cy="200" r="13" fill="var(--vinyl-label)" />
          <circle cx="200" cy="200" r="7.5" fill="#171717" />
        </g>
      )}

      {/* Center stamp graphic */}
      {!coverUrl && variant === 'blaze' && (
        <g transform="rotate(-14 200 200)">
          {/* Signature black circle accent near top-right */}
          <circle cx="296" cy="96" r="22" fill={accentColor} />

          {/* Bold black zig-zag framed label stamp */}
          <path
            d="M112,110 L282,110 C292,110 298,116 298,126 L298,274 C298,284 292,290 282,290 L112,290 L142,262 L112,232 L142,200 L112,168 L142,138 Z"
            fill={accentColor}
          />
          <path
            d="M128,122 L278,122 C283,122 286,125 286,130 L286,270 C286,275 283,278 278,278 L128,278 L156,252 L128,225 L156,200 L128,175 L156,148 Z"
            fill="var(--vinyl-label)"
          />
          {/* Inner corner notches */}
          <polygon points="286,122 252,154 286,184" fill={accentColor} />
          <polygon points="286,216 252,246 286,278" fill={accentColor} />
          <polygon points="276,132 258,154 276,174" fill="var(--vinyl-label)" />
          <polygon points="276,226 258,246 276,268" fill="var(--vinyl-label)" />
        </g>
      )}

      {!coverUrl && variant === 'geometric' && (
        <g>
          <circle cx="200" cy="200" r="82" fill="var(--vinyl-label)" />
          <polygon points="200,136 254,232 146,232" fill={accentColor} opacity="0.88" />
        </g>
      )}

      {!coverUrl && variant === 'rings' && (
        <g>
          <circle cx="200" cy="200" r="84" fill="var(--vinyl-label)" />
          <circle cx="200" cy="200" r="56" fill="none" stroke={accentColor} strokeWidth="8" />
        </g>
      )}

      {/* Center white circle & spindle hole */}
      {!coverUrl && (
        <>
          <circle cx="200" cy="200" r="54" fill="var(--vinyl-label)" />
          <circle cx="200" cy="200" r="54" fill="none" stroke="rgba(0,0,0,0.08)" strokeWidth="2" />
          <circle cx="200" cy="200" r="7.5" fill="#171717" />
        </>
      )}
    </svg>
  );
}
