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
  /** The screen's mode as mpv reports it ("3840 × 2160 at 23.976 Hz, HDR"); a change is an event. */
  display?: string | null;
  /** The sound output: device and what goes to it ("wasapi · 7.1 · E-AC-3 untouched"). */
  sound?: string | null;
  /** `audio-device`, compared only: another device with the same output is still a change. */
  soundDevice?: string | null;
  /** D6's level (stepDown.ts) and the newest rung's words, so a step is an event. */
  step?: { level: number; label: string } | null;
  /** Seconds read ahead (`demuxer-cache-duration`), and whether mpv paused to wait for it. */
  cacheS?: number | null;
  buffering?: boolean | null;
  /** All render passes against the time between refreshes (1 = a whole refresh). */
  renderShare?: number | null;
}

/** Something that happened between two reads: when, where in the film, what, and why. */
export interface TimingEvent {
  t: number;
  /** Film position at the read that saw it; null where mpv gave none. */
  pos: number | null;
  kind: 'dropped' | 'late' | 'display' | 'sound' | 'stepDown' | 'stepUp';
  /** Frames, for drops and late frames; 0 for the others. */
  count: number;
  /** The film was jumped in just before: drops while seeking are expected. */
  seek: boolean;
  /**
   * For drops and late frames, the likeliest cause seen around it, in a few
   * words ("seek", "display mode change"); null when none was seen — the
   * panel then says so rather than guess.
   * For the others, what it changed to.
   */
  why: string | null;
}

/** A jump in film position this much larger than the clock moved is a seek. */
const SEEK_JUMP_S = 2.5;
/** Read-ahead under this is "waiting for the file", a cause of drops. */
const STARVED_S = 0.5;
/** The GPU's work this close to a whole refresh makes late frames likely. */
const RENDER_TIGHT = 0.9;

const changed = (a: string | null | undefined, b: string | null | undefined) =>
  a != null && b != null && a !== b;

/**
 * Where the drop and late counters rose between reads, and where the screen
 * mode, the sound output or the step-down level changed. A counter that went
 * down (mpv resets them on a new file) starts again from there. A drop is
 * given the likeliest cause seen in the same or the read before: a seek (a
 * jump in the film), a mode or sound change, a step down, the file not read
 * ahead, the GPU near a whole refresh — in that order, the first seen.
 */
export function timingEvents(samples: readonly GraphSample[]): TimingEvent[] {
  const events: TimingEvent[] = [];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    const prev = i >= 2 ? samples[i - 2] : null;
    const pos = b.pos ?? null;
    const jumped = (x: GraphSample, y: GraphSample) =>
      x.pos != null && y.pos != null && Math.abs(y.pos - x.pos - (y.t - x.t)) > SEEK_JUMP_S;
    const seek = jumped(a, b) || (prev !== null && jumped(prev, a));
    const displayNow = changed(a.display, b.display);
    const soundNow = changed(a.sound, b.sound) || changed(a.soundDevice, b.soundDevice);
    const levelA = a.step?.level ?? null;
    const levelB = b.step?.level ?? null;
    const stepNow = levelA !== null && levelB !== null && levelA !== levelB;
    if (displayNow) events.push({ t: b.t, pos, kind: 'display', count: 0, seek, why: b.display ?? null });
    if (soundNow) {
      const other = changed(a.soundDevice, b.soundDevice) ? ' (another device)' : '';
      events.push({ t: b.t, pos, kind: 'sound', count: 0, seek, why: b.sound ? b.sound + other : null });
    }
    if (stepNow) {
      const down = (levelB as number) > (levelA as number);
      const label = down ? b.step?.label : a.step?.label;
      events.push({ t: b.t, pos, kind: down ? 'stepDown' : 'stepUp', count: 0, seek, why: label || null });
    }
    for (const kind of ['dropped', 'late'] as const) {
      const before = a[kind];
      const now = b[kind];
      if (before == null || now == null || now <= before) continue;
      events.push({ t: b.t, pos, kind, count: now - before, seek, why: causeOf(prev, a, b, seek) });
    }
  }
  return events;
}

/** The likeliest cause of a drop seen at `b` (with the reads before), or null. */
function causeOf(prev: GraphSample | null, a: GraphSample, b: GraphSample, seek: boolean): string | null {
  if (seek) return 'seek';
  const around = (pick: (x: GraphSample, y: GraphSample) => boolean) =>
    pick(a, b) || (prev !== null && pick(prev, a));
  if (around((x, y) => changed(x.display, y.display))) return 'display mode change';
  if (around((x, y) => changed(x.sound, y.sound) || changed(x.soundDevice, y.soundDevice))) {
    return 'sound output change';
  }
  if (around((x, y) => x.step?.level != null && y.step?.level != null && x.step.level !== y.step.level)) {
    return 'stepping down';
  }
  if (b.buffering === true || a.buffering === true) return 'waiting for the file';
  if ((b.cacheS != null && b.cacheS < STARVED_S) || (a.cacheS != null && a.cacheS < STARVED_S)) {
    return 'file not read ahead';
  }
  const tight = (x: GraphSample) => x.renderShare != null && x.renderShare >= RENDER_TIGHT;
  if (tight(b) || tight(a)) return 'GPU near a whole refresh';
  return null;
}

/** A film position as h:mm:ss (or m:ss under an hour). */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** One event in words: "Dropped 1 frame at 1:12:04 (seek)". */
export function describeEvent(e: TimingEvent): string {
  const at = e.pos === null ? '' : ` at ${clock(e.pos)}`;
  const frames = `${e.count} ${e.count === 1 ? 'frame' : 'frames'}`;
  const cause = e.why ? ` (${e.why})` : ' (no cause seen)';
  switch (e.kind) {
    case 'dropped':
      return `Dropped ${frames}${at}${cause}`;
    case 'late':
      return `${frames[0].toUpperCase()}${frames.slice(1)} late${at}${cause}`;
    case 'display':
      return `Display changed${at}${e.why ? `: ${e.why}` : ''}`;
    case 'sound':
      return `Sound output changed${at}${e.why ? `: ${e.why}` : ''}`;
    case 'stepDown':
      return `Stepped down${at}${e.why ? `: ${e.why}` : ''}`;
    case 'stepUp':
      return `Stepped back up${at}${e.why ? `: ${e.why} undone` : ''}`;
  }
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
