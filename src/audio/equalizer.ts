/**
 * Six-band equalizer on the app's single <audio> element via Web Audio:
 * audio → pre-gain (headroom) → low shelf → 4 peaking → high shelf → speakers.
 * The graph is built once per element and never rewired; bypass sets every gain
 * to 0 dB, so switching tracks, presets or screens cannot interrupt playback.
 */

export const EQ_BANDS = [
  { hz: 60, label: '60', type: 'lowshelf' },
  { hz: 230, label: '230', type: 'peaking' },
  { hz: 910, label: '910', type: 'peaking' },
  { hz: 3600, label: '3.6k', type: 'peaking' },
  { hz: 8000, label: '8k', type: 'peaking' },
  { hz: 14000, label: '14k', type: 'highshelf' },
] as const;

export const EQ_MAX_DB = 12;

export const EQ_PRESETS: Record<string, { label: string; gains: number[] }> = {
  flat: { label: 'Flat', gains: [0, 0, 0, 0, 0, 0] },
  bass: { label: 'Bass boost', gains: [6, 4, 0, 0, 0, 0] },
  vocal: { label: 'Vocal', gains: [-2, -1, 2, 4, 2, 0] },
  treble: { label: 'Treble boost', gains: [0, 0, 0, 2, 4, 5] },
  rock: { label: 'Rock', gains: [4, 2, -1, 1, 3, 4] },
  acoustic: { label: 'Acoustic', gains: [2, 1, 1, 2, 2, 1] },
};

export interface EqSettings {
  enabled: boolean;
  /** A key of EQ_PRESETS, or 'custom' once a band is moved by hand. */
  preset: string;
  gains: number[];
}

export const DEFAULT_EQ: EqSettings = { enabled: true, preset: 'flat', gains: [...EQ_PRESETS.flat.gains] };

export function sanitizeEq(input: unknown): EqSettings {
  const p = (input && typeof input === 'object' ? input : {}) as Partial<EqSettings>;
  const gains = EQ_BANDS.map((_, i) => {
    const g = Array.isArray(p.gains) ? Number(p.gains[i]) : 0;
    return Number.isFinite(g) ? Math.max(-EQ_MAX_DB, Math.min(EQ_MAX_DB, Math.round(g))) : 0;
  });
  const preset = typeof p.preset === 'string' && (p.preset in EQ_PRESETS || p.preset === 'custom') ? p.preset : 'custom';
  return { enabled: p.enabled !== false, preset, gains };
}

/** Pre-gain in dB that keeps boosted bands from clipping: lower by the largest boost. */
export function headroomDb(s: EqSettings): number {
  if (!s.enabled) return 0;
  const boost = Math.max(0, ...s.gains);
  return boost > 0 ? -(boost + 1) : 0;
}

interface Graph {
  ctx: AudioContext;
  pre: GainNode;
  filters: BiquadFilterNode[];
}

const graphs = new WeakMap<HTMLAudioElement, Graph>();

function graphFor(audio: HTMLAudioElement): Graph | null {
  const existing = graphs.get(audio);
  if (existing) return existing;
  if (typeof AudioContext === 'undefined') return null;
  const ctx = new AudioContext();
  const source = ctx.createMediaElementSource(audio); // allowed once per element, hence the WeakMap
  const pre = ctx.createGain();
  const filters = EQ_BANDS.map((b) => {
    const f = ctx.createBiquadFilter();
    f.type = b.type;
    f.frequency.value = b.hz;
    if (b.type === 'peaking') f.Q.value = 1.1;
    return f;
  });
  const chain: AudioNode[] = [source, pre, ...filters];
  for (let i = 1; i < chain.length; i += 1) chain[i - 1].connect(chain[i]);
  filters[filters.length - 1].connect(ctx.destination);
  // The context starts suspended until a user gesture; resume whenever playback starts.
  audio.addEventListener('play', () => void ctx.resume());
  if (!audio.paused) void ctx.resume();
  const graph = { ctx, pre, filters };
  graphs.set(audio, graph);
  return graph;
}

/** Applies settings with a short ramp so changes don't click. */
export function applyEq(audio: HTMLAudioElement, s: EqSettings): boolean {
  const g = graphFor(audio);
  if (!g) return false;
  const t = g.ctx.currentTime;
  g.pre.gain.setTargetAtTime(10 ** (headroomDb(s) / 20), t, 0.03);
  g.filters.forEach((f, i) => f.gain.setTargetAtTime(s.enabled ? s.gains[i] : 0, t, 0.03));
  return true;
}
