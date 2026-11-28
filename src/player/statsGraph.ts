/**
 * The stats panel's two graphs (PLAN phase 3): the bitrate, and an HDR film's
 * brightness against the screen's peak, over the last minutes. Pure: the
 * samples come from the panel's own once-a-second read (`readPlaybackStats`,
 * usePanels.ts), so nothing is sampled while the panel is closed, and a
 * sample holds only what mpv answered — a value it did not give stays null
 * and is drawn as a gap, never as a guess.
 */
import { pqToNits } from './dolbyVision';

/** One read of the panel, at `t` seconds (any clock that only goes forward). */
export interface GraphSample {
  t: number;
  /** `video-bitrate` / `audio-bitrate`, bits per second. */
  videoBps: number | null;
  audioBps: number | null;
  /** The source's transfer is HDR (PQ or HLG); null while mpv has not said. */
  hdr: boolean | null;
  /**
   * The picture's peak and average as mpv's renderer last had them,
   * `video-out-params/max-pq-y` and `avg-pq-y`, in nits. With peak detection
   * on and no scene metadata in the frame this is measured from the picture
   * (seen on a generated HDR10 clip: it follows the picture while the file's
   * own `video-params/max-pq-y` is empty).
   */
  peakNits: number | null;
  averageNits: number | null;
  /** The frame's own scene metadata as mpv passes it on: Dolby Vision L1 peak, HDR10+ scene peak (nits). */
  dvPeakNits: number | null;
  hdr10PlusPeakNits: number | null;
  /** `hdr-compute-peak` as mpv reports it. */
  measuring: boolean | null;
  /** The screen's peak: the equipment's answer, or the user's correction. */
  screenPeak: ScreenPeak | null;
  /** `avsync`, in milliseconds (sound ahead of the picture is positive). */
  avsyncMs?: number | null;
  /** Frames dropped so far, output + decoder (mpv's two counters). */
  dropped?: number | null;
  /** Frames shown late so far: `vo-delayed-frame-count` + `mistimed-frame-count`. */
  late?: number | null;
  /** `time-pos`: where in the film, so an event can say when. */
  pos?: number | null;
}

/** Something that went wrong between two reads: when, where in the film, and how many. */
export interface TimingEvent {
  t: number;
  /** Film position at the read that saw it; null where mpv gave none. */
  pos: number | null;
  kind: 'dropped' | 'late';
  count: number;
  /** The film was jumped in just before: drops while seeking are expected. */
  seek: boolean;
}

/** A jump in film position this much larger than the clock moved is a seek. */
const SEEK_JUMP_S = 2.5;

/**
 * Where the drop and late counters rose between reads. A counter that went
 * down (mpv resets them on a new file) starts again from there, and a rise
 * right after a jump in the film is marked as the seek it most likely was.
 */
export function timingEvents(samples: readonly GraphSample[]): TimingEvent[] {
  const events: TimingEvent[] = [];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    const jumped =
      a.pos != null && b.pos != null && Math.abs(b.pos - a.pos - (b.t - a.t)) > SEEK_JUMP_S;
    for (const kind of ['dropped', 'late'] as const) {
      const before = a[kind];
      const now = b[kind];
      if (before == null || now == null || now <= before) continue;
      events.push({ t: b.t, pos: b.pos ?? null, kind, count: now - before, seek: jumped });
    }
  }
  return events;
}

/** A film position as h:mm:ss (or m:ss under an hour). */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** One event in words: "1 frame dropped at 1:12:04, 42 s ago (seek)". */
export function describeEvent(e: TimingEvent, now: number): string {
  const what =
    e.kind === 'dropped'
      ? `${e.count} ${e.count === 1 ? 'frame' : 'frames'} dropped`
      : `${e.count} ${e.count === 1 ? 'frame' : 'frames'} late`;
  const where = e.pos === null ? '' : ` at ${clock(e.pos)}`;
  const ago = Math.max(0, Math.round(now - e.t));
  return `${what}${where}, ${ago} s ago${e.seek ? ' (right after a seek)' : ''}`;
}

/**
 * A scale for a value that goes either side of zero, like A/V sync: the
 * larger side rounded up, with a floor so a steady few milliseconds is drawn
 * as the near-flat line it is rather than filling the graph.
 */
export function signedTop(samples: readonly GraphSample[], pick: (s: GraphSample) => number | null, floor: number) {
  let max = floor;
  for (const s of samples) {
    const v = pick(s);
    if (v !== null && Number.isFinite(v)) max = Math.max(max, Math.abs(v));
  }
  return niceCeil(max);
}

export interface ScreenPeak {
  nits: number;
  /** Set by the user (Expert drawer); `reported` is what the screen itself said. */
  corrected: boolean;
  reported: number | null;
}

/** Five minutes at one sample a second. */
export const GRAPH_SAMPLES = 300;

/** The buffer with `s` added, the oldest dropped past `max`. A new array: React state. */
export function pushSample(
  buffer: readonly GraphSample[],
  s: GraphSample,
  max = GRAPH_SAMPLES
): GraphSample[] {
  const next = buffer.length >= max ? buffer.slice(buffer.length - max + 1) : buffer.slice();
  next.push(s);
  return next;
}

/** A PQ value (0–1) in nits, or null for nothing or nonsense. */
export function pqNits(pq: number | null): number | null {
  if (pq === null || !Number.isFinite(pq) || pq <= 0 || pq > 1) return null;
  return pqToNits(pq);
}

/** 1, 2 or 5 × a power of ten, at or above `v`: a scale top a person can read. */
export function niceCeil(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 5, 10]) if (m * p >= v * (1 - 1e-9)) return m * p;
  return 10 * p;
}

/**
 * An SVG path through the points that have a value, broken where one has
 * none. `t0`–`t1` spans the width, 0–`top` the height (y grows downward).
 */
export function linePath(
  points: readonly { t: number; v: number | null }[],
  t0: number,
  t1: number,
  top: number,
  width: number,
  height: number
): string {
  const span = t1 - t0 || 1;
  let d = '';
  let pen = false;
  for (const p of points) {
    if (p.v === null || !Number.isFinite(p.v)) {
      pen = false;
      continue;
    }
    const x = ((p.t - t0) / span) * width;
    const y = height - (Math.min(Math.max(p.v, 0), top) / top) * height;
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    pen = true;
  }
  return d;
}

/** The newest non-null value of a series, for the legend. */
export function latest<T>(samples: readonly GraphSample[], pick: (s: GraphSample) => T | null): T | null {
  for (let i = samples.length - 1; i >= 0; i--) {
    const v = pick(samples[i]);
    if (v !== null) return v;
  }
  return null;
}

/** Whether any sample has a value for this series. */
export function hasAny(samples: readonly GraphSample[], pick: (s: GraphSample) => number | null) {
  return samples.some((s) => pick(s) !== null);
}

/** Video + sound, only where both were read: a total that left one out would be wrong. */
export function totalBps(s: GraphSample): number | null {
  return s.videoBps !== null && s.audioBps !== null ? s.videoBps + s.audioBps : null;
}

/**
 * What the brightness graph says instead of a graph, or null to draw it.
 * Skrin never draws a number it did not read.
 */
export function brightnessGap(samples: readonly GraphSample[]): string | null {
  const hdr = latest(samples, (s) => s.hdr);
  if (hdr === null) return 'reading…';
  if (!hdr) return 'No brightness graph: this film is SDR, so it has no HDR brightness to show.';
  const any =
    hasAny(samples, (s) => s.peakNits) ||
    hasAny(samples, (s) => s.dvPeakNits) ||
    hasAny(samples, (s) => s.hdr10PlusPeakNits);
  if (!any) return 'mpv has reported no brightness for this film’s frames yet.';
  return null;
}

/**
 * Where the picture's peak line comes from, in words: measured, or the film's
 * own scene metadata, which libplacebo uses in place of measuring (R12-B2).
 */
export function peakSource(samples: readonly GraphSample[]): string {
  const s = samples[samples.length - 1];
  if (s && (s.dvPeakNits !== null || s.hdr10PlusPeakNits !== null)) {
    return 'as mpv uses it: the film’s own scene metadata';
  }
  if (s?.measuring === true) return 'measured from the picture by mpv';
  return 'as mpv reports it';
}
