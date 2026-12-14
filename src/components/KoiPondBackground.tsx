import { useEffect, useRef, useState } from 'react';
import defaultWallpaperUrl from '../assets/default-wallpaper.mp4';
import './KoiPondBackground.css';

/** Shown when no wallpaper is chosen. The animated koi pond is only the fallback if it cannot play. */
const DEFAULT_WALLPAPER: ActiveWallpaper = { url: defaultWallpaperUrl, kind: 'video', fileName: 'Default wallpaper' };

export interface ActiveWallpaper {
  url: string;
  kind: 'image' | 'video';
  fileName: string;
}

interface KoiPondBackgroundProps {
  stillBackground: boolean;
  themeId: string;
  customWallpaper: ActiveWallpaper | null;
  // Cache-busting nonce so the media element remounts when the wallpaper file
  // changes even though the valor://wallpaper scheme URL stays constant.
  wallpaperNonce: number;
  onWallpaperError: (message: string) => void;
}

interface KoiFish {
  x: number;
  y: number;
  angle: number;
  speed: number;
  scale: number;
  phase: number;
  turnRate: number;
  variant: 'calico' | 'gold' | 'ink' | 'cream';
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

export function KoiPondBackground({
  stillBackground,
  themeId,
  customWallpaper: chosenWallpaper,
  wallpaperNonce,
  onWallpaperError,
}: KoiPondBackgroundProps) {
  const [defaultFailed, setDefaultFailed] = useState(false);
  const isDefault = !chosenWallpaper;
  const customWallpaper = chosenWallpaper ?? (defaultFailed ? null : DEFAULT_WALLPAPER);
  const reportError = (message: string) => (isDefault ? setDefaultFailed(true) : onWallpaperError(message));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Respect still-background mode for video wallpapers by pausing or resuming playback
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !customWallpaper || customWallpaper.kind !== 'video') {
      return;
    }
    if (stillBackground) {
      video.pause();
    } else {
      void video.play().catch(() => {
        // Ignore autoplay promise rejection; muted inline videos normally succeed.
      });
    }
  }, [stillBackground, customWallpaper]);

  useEffect(() => {
    if (stillBackground || customWallpaper) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const rootStyles = getComputedStyle(document.documentElement);
    const koiOrange = rootStyles.getPropertyValue('--koi-orange').trim() || '#e36c24';
    const koiGold = rootStyles.getPropertyValue('--koi-gold').trim() || '#df9a36';
    const koiCream = rootStyles.getPropertyValue('--koi-cream').trim() || '#efe6d4';
    const koiInk = rootStyles.getPropertyValue('--koi-ink').trim() || '#1e2421';

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const fishes: KoiFish[] = [
      {
        x: width * 0.36,
        y: height * 0.42,
        angle: -1.15,
        speed: 0.42,
        scale: 1.05,
        phase: 0.2,
        turnRate: 0.0022,
        variant: 'calico',
      },
      {
        x: width * 0.62,
        y: height * 0.22,
        angle: 1.85,
        speed: 0.34,
        scale: 1.25,
        phase: 2.1,
        turnRate: -0.0018,
        variant: 'ink',
      },
      {
        x: width * 0.88,
        y: height * 0.35,
        angle: 2.4,
        speed: 0.38,
        scale: 1.18,
        phase: 4.0,
        turnRate: 0.0015,
        variant: 'gold',
      },
      {
        x: width * 0.54,
        y: height * 0.72,
        angle: -0.5,
        speed: 0.29,
        scale: 0.88,
        phase: 1.3,
        turnRate: -0.0021,
        variant: 'cream',
      },
    ];

    const ripples: Ripple[] = [
      { x: width * 0.45, y: height * 0.3, radius: 18, maxRadius: 140, alpha: 0.14 },
      { x: width * 0.78, y: height * 0.56, radius: 48, maxRadius: 170, alpha: 0.1 },
    ];

    let frameId = 0;
    let time = 0;

    const drawKoi = (fish: KoiFish) => {
      const sway = Math.sin(time * 0.045 + fish.phase) * 0.16;
      const tailSway = Math.sin(time * 0.055 + fish.phase - 1.1) * 12;

      ctx.save();
      ctx.translate(fish.x, fish.y);
      ctx.rotate(fish.angle + sway * 0.25);
      ctx.scale(fish.scale, fish.scale);

      ctx.save();
      ctx.translate(10, 18);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 68, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = 'rgba(245, 236, 218, 0.42)';
      ctx.beginPath();
      ctx.ellipse(8, -22 + sway * 6, 20, 9, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(8, 22 - sway * 6, 20, 9, 0.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle =
        fish.variant === 'gold'
          ? 'rgba(235, 165, 65, 0.52)'
          : fish.variant === 'ink'
            ? 'rgba(210, 216, 212, 0.44)'
            : 'rgba(242, 234, 218, 0.52)';
      ctx.beginPath();
      ctx.moveTo(-58, 0);
      ctx.quadraticCurveTo(-88, -24 + tailSway * 0.7, -112, -16 + tailSway);
      ctx.quadraticCurveTo(-92, tailSway * 0.3, -108, 16 + tailSway);
      ctx.quadraticCurveTo(-82, 22 + tailSway * 0.6, -58, 0);
      ctx.fill();

      const bodyColor =
        fish.variant === 'gold'
          ? koiGold
          : fish.variant === 'ink'
            ? '#7f8c86'
            : koiCream;

      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.moveTo(64, 0);
      ctx.bezierCurveTo(54, -24, -10, -25, -62, 0);
      ctx.bezierCurveTo(-10, 25, 54, 24, 64, 0);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.clip();
      if (fish.variant === 'calico') {
        ctx.fillStyle = koiOrange;
        ctx.beginPath();
        ctx.ellipse(28, -5, 22, 12, 0.2, 0, Math.PI * 2);
        ctx.ellipse(-14, 6, 20, 11, -0.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (fish.variant === 'ink') {
        ctx.fillStyle = koiInk;
        ctx.beginPath();
        ctx.ellipse(18, 4, 22, 14, -0.2, 0, Math.PI * 2);
        ctx.ellipse(-26, -4, 18, 11, 0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (fish.variant === 'gold') {
        ctx.fillStyle = koiOrange;
        ctx.beginPath();
        ctx.ellipse(22, 0, 26, 13, 0.1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = koiOrange;
        ctx.beginPath();
        ctx.ellipse(34, 0, 14, 10, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 250, 240, 0.35)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.quadraticCurveTo(-16, sway * 16, -44, tailSway * 0.2);
      ctx.stroke();

      ctx.restore();
    };

    const tick = () => {
      time += 1;
      ctx.clearRect(0, 0, width, height);

      const causticX = width * 0.55 + Math.sin(time * 0.004) * 60;
      const causticY = height * 0.32 + Math.cos(time * 0.003) * 40;
      const glow = ctx.createRadialGradient(causticX, causticY, 20, causticX, causticY, width * 0.55);
      glow.addColorStop(0, 'rgba(214, 168, 72, 0.11)');
      glow.addColorStop(0.5, 'rgba(72, 92, 42, 0.07)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      for (const fish of fishes) {
        fish.angle += fish.turnRate + Math.sin(time * 0.008 + fish.phase) * 0.0025;
        fish.x += Math.cos(fish.angle) * fish.speed;
        fish.y += Math.sin(fish.angle) * fish.speed;

        const margin = 150;
        if (fish.x < -margin) fish.x = width + margin;
        if (fish.x > width + margin) fish.x = -margin;
        if (fish.y < -margin) fish.y = height + margin;
        if (fish.y > height + margin) fish.y = -margin;

        drawKoi(fish);
      }

      for (const ripple of ripples) {
        ripple.radius += 0.28;
        const progress = ripple.radius / ripple.maxRadius;
        if (progress >= 1) {
          ripple.radius = 8;
          ripple.x = width * (0.25 + Math.random() * 0.65);
          ripple.y = height * (0.18 + Math.random() * 0.65);
        }
        ctx.strokeStyle = `rgba(242, 232, 205, ${(1 - progress) * ripple.alpha})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(ripple.x, ripple.y, ripple.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
    };
  }, [stillBackground, themeId, customWallpaper]);

  return (
    <div className="pond-backdrop" aria-hidden="true">
      <div className="pond-base-gradient" />

      {customWallpaper ? (
        customWallpaper.kind === 'video' ? (
          <video
            ref={videoRef}
            key={`${customWallpaper.url}?v=${wallpaperNonce}`}
            className="pond-custom-media"
            src={`${customWallpaper.url}?v=${wallpaperNonce}`}
            autoPlay={!stillBackground}
            muted
            loop
            playsInline
            onError={() =>
              reportError(
                `Saved video wallpaper "${customWallpaper.fileName}" could not be played. Restored the default wallpaper.`,
              )
            }
          />
        ) : (
          <img
            key={`${customWallpaper.url}?v=${wallpaperNonce}`}
            className="pond-custom-media"
            src={`${customWallpaper.url}?v=${wallpaperNonce}`}
            alt=""
            onError={() =>
              reportError(
                `Saved image wallpaper "${customWallpaper.fileName}" could not be loaded. Restored the default wallpaper.`,
              )
            }
          />
        )
      ) : stillBackground ? (
        <svg
          className="pond-still-svg"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <radialGradient id="stillCaustic" cx="58%" cy="28%" r="55%">
              <stop offset="0%" stopColor="var(--koi-gold)" stopOpacity="0.2" />
              <stop offset="55%" stopColor="var(--pond-warm)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--pond-deep)" stopOpacity="0" />
            </radialGradient>
            <filter id="pondSoftBlur" x="-10%" y="-10%" width="120%" height="120%">
              <feGaussianBlur stdDeviation="2.4" />
            </filter>
          </defs>
          <rect width="1440" height="900" fill="url(#stillCaustic)" />

          <g transform="translate(525 460) rotate(-78) scale(1.25)" filter="url(#pondSoftBlur)" opacity="0.72">
            <path d="M-85,0 Q-125,-26 -145,-12 Q-120,0 -142,14 Q-120,24 -85,0 Z" fill="var(--koi-cream)" opacity="0.6" />
            <path d="M80,0 C66,-28 -12,-28 -85,0 C-12,28 66,28 80,0 Z" fill="var(--koi-cream)" />
            <ellipse cx="32" cy="-5" rx="26" ry="13" fill="var(--koi-orange)" />
            <ellipse cx="-18" cy="6" rx="22" ry="12" fill="var(--koi-orange)" />
          </g>

          <g transform="translate(880 185) rotate(112) scale(1.45)" filter="url(#pondSoftBlur)" opacity="0.65">
            <path d="M-85,0 Q-125,-26 -145,-12 Q-120,0 -142,14 Q-120,24 -85,0 Z" fill="#9ea8a3" opacity="0.55" />
            <path d="M80,0 C66,-28 -12,-28 -85,0 C-12,28 66,28 80,0 Z" fill="#8b9690" />
            <ellipse cx="22" cy="4" rx="26" ry="14" fill="var(--koi-ink)" />
            <ellipse cx="-24" cy="-5" rx="20" ry="11" fill="var(--koi-ink)" />
          </g>

          <g transform="translate(1310 340) rotate(98) scale(1.5)" filter="url(#pondSoftBlur)" opacity="0.72">
            <path d="M-85,0 Q-125,-26 -145,-12 Q-120,0 -142,14 Q-120,24 -85,0 Z" fill="var(--koi-gold)" opacity="0.6" />
            <path d="M80,0 C66,-28 -12,-28 -85,0 C-12,28 66,28 80,0 Z" fill="var(--koi-cream)" />
            <ellipse cx="26" cy="0" rx="34" ry="15" fill="var(--koi-orange)" />
          </g>

          <circle cx="640" cy="280" r="95" fill="none" stroke="var(--koi-cream)" strokeOpacity="0.08" strokeWidth="1.5" />
          <circle cx="640" cy="280" r="145" fill="none" stroke="var(--koi-cream)" strokeOpacity="0.04" strokeWidth="1" />
          <circle cx="1110" cy="520" r="110" fill="none" stroke="var(--koi-cream)" strokeOpacity="0.06" strokeWidth="1.2" />
        </svg>
      ) : (
        <canvas ref={canvasRef} className="pond-canvas" />
      )}

      <div className={`pond-scrim ${customWallpaper ? 'has-custom-wallpaper' : ''}`} />
    </div>
  );
}
