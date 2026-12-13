import { graphFor } from './equalizer';

/**
 * Crossfade without a second player in the app: when a track is about to end, a short-lived
 * "tail" element takes over the last seconds of the outgoing track (same file, same position,
 * same level, through the same EQ and limiter) and fades out, while the main <audio> element
 * moves on to the next track and fades in. Any user action (pause, seek, another track)
 * cancels it at once.
 */

interface Tail {
  el: HTMLAudioElement;
  nodes: AudioNode[];
  timer: number;
  onVolume: () => void;
}

let tail: Tail | null = null;

/** Equal-power curves: the sum of both sides stays at constant loudness. */
const curve = (fadeIn: boolean) =>
  Float32Array.from({ length: 64 }, (_, i) => {
    const x = i / 63;
    return fadeIn ? Math.sin((x * Math.PI) / 2) : Math.cos((x * Math.PI) / 2);
  });

function stopTail(): void {
  if (!tail) return;
  const t = tail;
  tail = null;
  window.clearTimeout(t.timer);
  t.el.pause();
  t.el.removeAttribute('src');
  t.el.load();
  t.nodes.forEach((n) => n.disconnect());
}

export const isCrossfading = () => tail !== null;

/**
 * Starts the outgoing tail at the main element's position. Resolves true once it is playing;
 * the caller then switches the main element to the next track and calls fadeInMain.
 */
export async function startTail(main: HTMLAudioElement, sec: number): Promise<boolean> {
  const g = graphFor(main);
  if (!g || !main.currentSrc) return false;
  stopTail();
  const el = new Audio();
  el.crossOrigin = 'anonymous';
  el.preload = 'auto';
  el.src = main.currentSrc;
  el.volume = main.volume;
  const source = g.ctx.createMediaElementSource(el);
  const level = g.ctx.createGain();
  level.gain.value = g.level.gain.value; // the outgoing track keeps its own leveling
  const fade = g.ctx.createGain();
  source.connect(level).connect(fade).connect(g.pre);
  const onVolume = () => (el.volume = main.volume);
  main.addEventListener('volumechange', onVolume);
  tail = { el, nodes: [source, level, fade], timer: 0, onVolume };
  const mine = tail;

  const ready = await new Promise<boolean>((resolve) => {
    const timeout = window.setTimeout(() => resolve(false), 2000);
    el.addEventListener('canplay', () => {
      window.clearTimeout(timeout);
      resolve(true);
    }, { once: true });
    el.addEventListener('error', () => resolve(false), { once: true });
  });
  if (!ready || tail !== mine || main.paused) {
    main.removeEventListener('volumechange', onVolume);
    if (tail === mine) stopTail();
    return false;
  }
  el.currentTime = main.currentTime;
  try {
    await el.play();
  } catch {
    main.removeEventListener('volumechange', onVolume);
    if (tail === mine) stopTail();
    return false;
  }
  if (tail !== mine) return false;
  const now = g.ctx.currentTime;
  fade.gain.cancelScheduledValues(now);
  fade.gain.setValueCurveAtTime(curve(false), now, sec);
  mine.timer = window.setTimeout(() => {
    main.removeEventListener('volumechange', onVolume);
    if (tail === mine) stopTail();
  }, sec * 1000 + 300);
  return true;
}

/** Main element: silent until its new track actually plays, then fades in. */
export function fadeInMain(main: HTMLAudioElement, sec: number): void {
  const g = graphFor(main);
  if (!g) return;
  const now = g.ctx.currentTime;
  g.fade.gain.cancelScheduledValues(now);
  g.fade.gain.setValueAtTime(0, now);
  main.addEventListener(
    'playing',
    () => {
      const t = g.ctx.currentTime;
      g.fade.gain.cancelScheduledValues(t);
      g.fade.gain.setValueCurveAtTime(curve(true), t, sec);
    },
    { once: true },
  );
}

/** Stops any tail immediately and puts the main element back at full level. */
export function cancelCrossfade(main: HTMLAudioElement): void {
  if (tail) main.removeEventListener('volumechange', tail.onVolume);
  stopTail();
  const g = graphFor(main);
  if (!g) return;
  const now = g.ctx.currentTime;
  g.fade.gain.cancelScheduledValues(now);
  g.fade.gain.setValueAtTime(1, now);
}
