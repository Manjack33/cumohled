/**
 * Measured frame drift (notes: STATS-PANEL.md "Measured timing"). Two clocks
 * decide how often a frame is repeated or dropped while frames follow the
 * sound: the screen's refresh and the sound card's playback rate. Both are
 * measured here against the system's steady clock, once a second while the
 * stats panel is open, by a straight line fitted through the samples:
 *
 * - the screen: refreshes against time, from `vblank_sample` (vblank.rs:
 *   DXGI's vertical blank on Windows, the kernel's DRM count on Linux);
 * - the sound: mpv's `audio-pts` against the page's clock — how many seconds
 *   of film the sound card plays per second.
 *
 * Repeats per second = screen Hz ÷ refreshes per frame − film fps × sound
 * rate. Each fit carries its own standard error, so the panel says a measured
 * figure only once it is known to the precision it is shown at, and says
 * "under 1 every …" where the drift is too slow to tell from zero yet.
 * Vendor-neutral: clocks and arithmetic, nothing a GPU maker supplies.
 */

/** A least-squares line through (x, y), kept as running sums. */
export class LineFit {
  private n = 0;
  private x0 = 0;
  private y0 = 0;
  private sx = 0;
  private sy = 0;
  private sxx = 0;
  private sxy = 0;
  private syy = 0;
  private last: { x: number; y: number } | null = null;

  add(x: number, y: number): void {
    if (this.n === 0) {
      // Offsets from the first point keep the sums small and precise.
      this.x0 = x;
      this.y0 = y;
    }
    const dx = x - this.x0;
    const dy = y - this.y0;
    this.n += 1;
    this.sx += dx;
    this.sy += dy;
    this.sxx += dx * dx;
    this.sxy += dx * dy;
    this.syy += dy * dy;
    this.last = { x, y };
  }

  reset(): void {
    this.n = 0;
    this.sx = this.sy = this.sxx = this.sxy = this.syy = 0;
    this.last = null;
  }

  get count(): number {
    return this.n;
  }

  get lastPoint(): { x: number; y: number } | null {
    return this.last;
  }

  /** How far along x the samples reach. */
  get spanX(): number {
    return this.last ? this.last.x - this.x0 : 0;
  }

  private get dxx(): number {
    return this.sxx - (this.sx * this.sx) / this.n;
  }

  /** The slope; null until two points apart. */
  get slope(): number | null {
    if (this.n < 2 || this.dxx <= 0) return null;
    return (this.sxy - (this.sx * this.sy) / this.n) / this.dxx;
  }

  /** The slope's standard error; null until three points. */
  get slopeError(): number | null {
    const b = this.slope;
    if (b === null || this.n < 3) return null;
    const dyy = this.syy - (this.sy * this.sy) / this.n;
    const dxy = this.sxy - (this.sx * this.sy) / this.n;
    const residual = Math.max(0, dyy - b * dxy);
    return Math.sqrt(residual / (this.n - 2) / this.dxx);
  }

  /** Where the line puts y at x. */
  at(x: number): number | null {
    const b = this.slope;
    if (b === null) return null;
    const mx = this.sx / this.n;
    const my = this.sy / this.n;
    return this.y0 + my + b * (x - this.x0 - mx);
  }
}

/** Seconds per block for `BlockFit`'s spread. */
export const BLOCK_SECONDS = 15;

/**
 * A line fit that also keeps the slope of each 15 s block. The fit's own
 * standard error assumes the samples scatter evenly about a straight line; a
 * clock whose reported position wanders (PipeWire's delay estimate on the
 * Linux test PC: +348 ppm in one run, -539 in the next) breaks that, and the
 * error would claim a precision there is not. The blocks' spread is the
 * honest bound: the error is at least their standard error, and there is
 * none until two blocks are whole.
 */
export class BlockFit extends LineFit {
  private block = new LineFit();
  private slopes: number[] = [];

  override add(x: number, y: number): void {
    super.add(x, y);
    this.block.add(x, y);
    if (this.block.spanX >= BLOCK_SECONDS) {
      const b = this.block.slope;
      if (b !== null) this.slopes.push(b);
      this.block = new LineFit();
      // The block's end is the next one's start, so no time goes uncounted.
      this.block.add(x, y);
    }
  }

  override reset(): void {
    super.reset();
    this.block = new LineFit();
    this.slopes = [];
  }

  /** The larger of the fit's error and the blocks'; null until two blocks. */
  get honestError(): number | null {
    const k = this.slopes.length;
    const own = this.slopeError;
    if (k < 2 || own === null) return null;
    const mean = this.slopes.reduce((a, b) => a + b, 0) / k;
    const sd = Math.sqrt(this.slopes.reduce((a, b) => a + (b - mean) ** 2, 0) / (k - 1));
    return Math.max(own, sd / Math.sqrt(k));
  }
}

export interface ClockReading {
  /** Refreshes per second, measured; null until known. */
  screenHz: number | null;
  screenError: number | null;
  /** Seconds of film the sound card plays per second of the system clock. */
  soundRate: number | null;
  soundError: number | null;
  /** Seconds measured: the shorter of the two clocks' spans. */
  seconds: number;
}

/**
 * One film's clocks. A seek, a pause, a speed change or a jump in either
 * clock starts that clock's line again: a line through a discontinuity
 * measures the discontinuity.
 */
export class FilmClocks {
  readonly screen = new BlockFit();
  readonly sound = new BlockFit();
  /** Windows gives no refresh count: refreshes so far, counted from time. */
  private screenCount = 0;
  private screenHzSeen: number | null = null;
  /** Samples in a row that did not fit the line: one is a late wake-up or a slow read, three a real jump. */
  private screenMisses = 0;
  private soundMisses = 0;

  /**
   * A refresh sample: `t` in seconds, `count` the system's own refresh count
   * where it has one; `reportedHz` to count refreshes from time where not.
   */
  addScreen(t: number, count: number | null, reportedHz: number | null): void {
    if (reportedHz !== this.screenHzSeen) {
      // A mode change: the old line belongs to another rate.
      this.screen.reset();
      this.screenHzSeen = reportedHz;
    }
    const last = this.screen.lastPoint;
    const hz = this.screen.slope ?? reportedHz;
    if (count === null) {
      if (!hz) return;
      if (last) {
        const refreshes = (t - last.x) * hz;
        const whole = Math.round(refreshes);
        // Far from a whole refresh means the rate is not what we think.
        if (whole < 1 || Math.abs(refreshes - whole) > 0.25) {
          if (++this.screenMisses < MISSES) return;
          console.info(`clocks: the screen's line starts again (${refreshes.toFixed(2)} refreshes)`);
          this.screen.reset();
          this.screenCount = 0;
        } else {
          this.screenCount += whole;
        }
      } else {
        this.screenCount = 0;
      }
      this.screenMisses = 0;
      this.screen.add(t, this.screenCount);
      return;
    }
    if (last && hz) {
      const expected = (t - last.x) * hz;
      if (count < last.y || Math.abs(count - last.y - expected) > 0.5) {
        if (++this.screenMisses < MISSES) return;
        console.info(`clocks: the screen's count jumped (${count - last.y} for ${expected.toFixed(1)})`);
        this.screen.reset();
      }
    }
    this.screenMisses = 0;
    this.screen.add(t, count);
  }

  /** A sound sample: `t` on the page's clock, `pts` mpv's `audio-pts`. */
  addSound(t: number, pts: number | null, playing: boolean): void {
    if (pts === null) {
      this.sound.reset();
      return;
    }
    // Paused or buffering: left out. On playing again the line's prediction
    // is off by the pause, and the misses below start it again.
    if (!playing) return;
    const predicted = this.sound.at(t);
    const last = this.sound.lastPoint;
    const off =
      predicted !== null
        ? Math.abs(pts - predicted)
        : last
          ? Math.abs(pts - last.y - (t - last.x))
          : 0;
    // 50 ms: a read's delay is a few; a seek or a stall is far more. One
    // such sample is left out (the page was busy); three in a row are a jump.
    if (off > 0.05) {
      if (++this.soundMisses < MISSES) return;
      console.info(`clocks: the sound's line starts again (${(off * 1000).toFixed(0)} ms off)`);
      this.sound.reset();
    }
    this.soundMisses = 0;
    this.sound.add(t, pts);
  }

  /** Said in app.log when both clocks are measured 30 s, then 2 min, 8 min…, so a run's log shows it. */
  private tellAt = 30;

  reading(): ClockReading {
    const r = this.readingNow();
    if (r.screenHz !== null && r.soundRate !== null && r.seconds >= this.tellAt) {
      this.tellAt *= 4;
      console.info(
        `clocks: measured over ${Math.round(r.seconds)} s: screen ${r.screenHz.toFixed(5)} ± ${(r.screenError ?? 0).toFixed(5)} Hz, sound clock ${((r.soundRate - 1) * 1e6).toFixed(1)} ± ${((r.soundError ?? 0) * 1e6).toFixed(1)} ppm`
      );
    }
    return r;
  }

  private readingNow(): ClockReading {
    return {
      screenHz: this.screen.honestError !== null ? this.screen.slope : null,
      screenError: this.screen.honestError,
      soundRate: this.sound.honestError !== null ? this.sound.slope : null,
      soundError: this.sound.honestError,
      seconds: Math.min(this.screen.spanX, this.sound.spanX),
    };
  }
}

const MISSES = 3;

export interface MeasuredDrift {
  /** Positive: frames repeated; negative: dropped. Per second. */
  perSecond: number;
  /** One standard error of `perSecond`. */
  error: number;
  seconds: number;
  screenHz: number;
  /** The sound card's clock against the system's, as a fraction (+0.00001 = 10 ppm fast). */
  soundOffset: number;
}

/**
 * The drift the two clocks make at `step` refreshes per frame, with its
 * error; null until both are measured for at least `minSeconds`.
 */
export function measuredDrift(
  r: ClockReading,
  filmFps: number,
  step: number,
  minSeconds = 30
): MeasuredDrift | null {
  if (r.screenHz === null || r.soundRate === null || r.seconds < minSeconds) return null;
  const perSecond = r.screenHz / step - filmFps * r.soundRate;
  const error = Math.hypot((r.screenError ?? 0) / step, filmFps * (r.soundError ?? 0));
  return {
    perSecond,
    error,
    seconds: r.seconds,
    screenHz: r.screenHz,
    soundOffset: r.soundRate - 1,
  };
}

// ---- the panel's sampler: one film at a time ----

let clocks: { key: string; c: FilmClocks } | null = null;

/** The clocks for the film `key` names (its path), new when the film changes. */
export function clocksFor(key: string): FilmClocks {
  if (!clocks || clocks.key !== key) clocks = { key, c: new FilmClocks() };
  return clocks.c;
}

/** For tests, and when the player closes. */
export function forgetClocks(): void {
  clocks = null;
}
