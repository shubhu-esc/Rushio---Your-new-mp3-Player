/**
 * Six-band equalizer on the app's single <audio> element via Web Audio:
 * audio → level (volume leveling) → fade (crossfade) → pre-gain (headroom)
 *       → low shelf → 4 peaking → high shelf → limiter → speakers.
 * A crossfade's outgoing "tail" player joins at the fade stage, so EQ and limiter apply to both.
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

export interface Graph {
  ctx: AudioContext;
  level: GainNode;
  fade: GainNode;
  pre: GainNode;
  filters: BiquadFilterNode[];
  limiter: DynamicsCompressorNode;
}

const graphs = new WeakMap<HTMLAudioElement, Graph>();

export function graphFor(audio: HTMLAudioElement): Graph | null {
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
  const level = ctx.createGain();
  const fade = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  setLimiterParams(limiter, false);
  const chain: AudioNode[] = [source, level, fade, pre, ...filters, limiter, ctx.destination];
  for (let i = 1; i < chain.length; i += 1) chain[i - 1].connect(chain[i]);
  // The context starts suspended until a user gesture; resume whenever playback starts.
  audio.addEventListener('play', () => void ctx.resume());
  if (!audio.paused) void ctx.resume();
  const graph = { ctx, level, fade, pre, filters, limiter };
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

/** Off: ratio 1 (passes everything unchanged). On: a brick-wall-like limiter just under full scale. */
function setLimiterParams(l: DynamicsCompressorNode, on: boolean): void {
  l.threshold.value = on ? -1 : 0;
  l.knee.value = 0;
  l.ratio.value = on ? 20 : 1;
  l.attack.value = 0.002;
  l.release.value = 0.15;
}

/**
 * The Web Audio compressor adds automatic make-up gain: (1 / gain at 0 dBFS)^0.6. With threshold -1 dB
 * and ratio 20 that is 0.95 dB × 0.6 = +0.57 dB, which leveling takes back so levels match the tags.
 */
export const LIMITER_MAKEUP_DB = 0.57;

/** Volume leveling: the current track's gain in dB, with the safety limiter on while leveling is used. */
export function setTrackLevel(audio: HTMLAudioElement, db: number, limiterOn: boolean): boolean {
  const g = graphFor(audio);
  if (!g) return false;
  g.level.gain.setTargetAtTime(10 ** ((db - (limiterOn ? LIMITER_MAKEUP_DB : 0)) / 20), g.ctx.currentTime, 0.03);
  setLimiterParams(g.limiter, limiterOn);
  return true;
}

/** Leveling gain for a track: ReplayGain (never boosted past its peak) plus the user's adjustment. */
export function levelDb(rg: { gainDb: number; peak: number | null } | null | undefined, userDb: number | null | undefined): number {
  let db = rg?.gainDb ?? 0;
  if (rg?.peak && rg.peak > 0) db = Math.min(db, -20 * Math.log10(rg.peak));
  db += userDb ?? 0;
  return Math.max(-24, Math.min(12, db));
}
