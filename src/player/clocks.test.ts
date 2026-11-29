import { describe, expect, it } from 'vitest';
import { FilmClocks, LineFit, measuredDrift } from './clocks';
import { describeDrift, describeMeasuredDrift, describeRefresh, hzDigits } from './stats';

/** A repeatable wobble in [-1, 1]: a read's delay, without Math.random. */
const wobble = (i: number) => Math.sin(i * 12.9898) * 0.5 + Math.sin(i * 78.233) * 0.5;

describe('LineFit', () => {
  it('finds the slope and how sure it is', () => {
    const f = new LineFit();
    for (let i = 0; i < 100; i++) f.add(1000 + i, 5 + 2 * i + wobble(i) * 0.001);
    expect(f.slope).toBeCloseTo(2, 4);
    expect(f.slopeError!).toBeGreaterThan(0);
    expect(f.slopeError!).toBeLessThan(1e-4);
    expect(f.spanX).toBe(99);
  });
  it('says nothing from one point', () => {
    const f = new LineFit();
    f.add(1, 1);
    expect(f.slope).toBeNull();
    expect(f.slopeError).toBeNull();
  });
});

describe('FilmClocks', () => {
  const screenHz = 23.976;
  const sound = 1 + 12e-6; // 12 ppm fast

  /** A minute of samples, once a second, with read jitter. */
  function run(c: FilmClocks, seconds: number, counted: boolean, start = 0) {
    for (let i = start; i < start + seconds; i++) {
      const t = 5000 + i + wobble(i) * 0.0004;
      // Windows: the sample lands on a refresh, a wake-up later.
      const refresh = Math.round(t * screenHz);
      const tv = refresh / screenHz + Math.abs(wobble(i + 7)) * 0.0003;
      c.addScreen(tv, counted ? refresh : null, 24);
      c.addSound(t + 0.0015 * wobble(i + 3), 100 + (t - 5000) * sound, true);
    }
  }

  it('measures the screen from refresh counts (Linux) and from time alone (Windows)', () => {
    for (const counted of [true, false]) {
      const c = new FilmClocks();
      run(c, 120, counted);
      const r = c.reading();
      expect(r.screenHz!).toBeCloseTo(screenHz, 5);
      expect(r.soundRate! - 1).toBeCloseTo(12e-6, 5);
      expect(r.seconds).toBeGreaterThan(110);
    }
  });

  it('starts the sound line again after a seek or a pause', () => {
    const c = new FilmClocks();
    run(c, 60, true);
    expect(c.sound.count).toBe(60);
    // One sample far off is left out (a busy page); three in a row are a seek.
    c.addSound(5060, 900, true);
    expect(c.sound.count).toBe(60);
    c.addSound(5061, 901, true);
    c.addSound(5062, 902, true);
    expect(c.sound.count).toBe(1);
    c.addSound(5063, 902, false); // paused: left out
    expect(c.sound.count).toBe(1);
    c.addSound(5064, null, true); // no sound at all
    expect(c.sound.count).toBe(0);
  });

  it('starts the screen line again on a mode change', () => {
    const c = new FilmClocks();
    run(c, 30, true);
    c.addScreen(9000, 1, 60);
    expect(c.screen.count).toBe(1);
  });

  it('leaves out one late sample of the screen', () => {
    const c = new FilmClocks();
    run(c, 30, false);
    const n = c.screen.count;
    c.addScreen(5030 + 0.4 / 24, null, 24); // between two refreshes
    expect(c.screen.count).toBe(n);
  });
});

describe('a wandering clock', () => {
  it('is not trusted beyond what its blocks agree on', () => {
    const c = new FilmClocks();
    // The sound's position wanders ±20 ms over a minute, as PipeWire's did.
    for (let i = 0; i < 120; i++) {
      const t = 5000 + i;
      c.addScreen(t, Math.round(t * 60), 60);
      c.addSound(t, 100 + i + 0.02 * Math.sin(i / 9), true);
    }
    const r = c.reading();
    // The blocks disagree by far more than the fit alone claims.
    expect(r.soundError!).toBeGreaterThan(1e-4);
    expect(r.soundError!).toBeGreaterThan(3 * c.sound.slopeError!);
    // So no repeat rate is claimed: only how slow it is at most.
    expect(describeMeasuredDrift(r, 24, 2.5)!.value).toMatch(/^under 1 frame every/);
  });

  it('has no error until two blocks are whole', () => {
    const c = new FilmClocks();
    for (let i = 0; i < 25; i++) c.addSound(5000 + i, 100 + i, true);
    expect(c.reading().soundRate).toBeNull();
    for (let i = 25; i < 32; i++) c.addSound(5000 + i, 100 + i, true);
    expect(c.reading().soundRate).toBeCloseTo(1, 6);
  });
});

describe('measured drift', () => {
  const film = 24000 / 1001;
  const reading = (screenHz: number, soundRate: number, err = 1e-7, seconds = 300) => ({
    screenHz,
    screenError: err,
    soundRate,
    soundError: err / 24,
    seconds,
  });

  it('waits until both clocks are measured long enough', () => {
    expect(measuredDrift(reading(24, 1, 1e-7, 10), film, 1)).toBeNull();
    // Until then the forecast stands and says it is measuring.
    const r = describeDrift(film, 24, 'audio', 7200, null, reading(24, 1, 1e-7, 10))!;
    expect(r.note).toMatch(/forecast/);
    expect(r.note).toMatch(/measuring both clocks \(10 s of 30\)/);
  });

  it('measures the 24 Hz-for-23.976 repeat, and names the mode that removes it', () => {
    const r = describeMeasuredDrift(reading(24.0001, 1), film, 1)!;
    expect(r.value).toBe('1 frame repeated every 42 s');
    expect(r.note).toMatch(/^measured over 5 min/);
    expect(r.note).toMatch(/23\.976 Hz mode would remove it/);
    expect(r.warn).toBe(true);
  });

  it('puts the sound card in: a screen at the film rate, a sound clock 12 ppm fast', () => {
    const r = describeMeasuredDrift(reading(film, 1 + 12e-6), film, 1)!;
    // 23.976 × 12e-6 ≈ 2.9e-4 frames a second: dropped (frames come faster).
    expect(r.value).toBe('1 frame dropped every 58 min');
    expect(r.note).toMatch(/0\.0012 % fast/);
    expect(r.note).not.toMatch(/mode would remove/);
  });

  it('says how slow at most when the drift cannot be told from zero', () => {
    const r = describeMeasuredDrift(reading(film, 1, 1e-5), film, 1)!;
    expect(r.value).toMatch(/^under 1 frame every /);
    expect(r.warn).toBeFalsy();
  });

  it('takes over from the forecast once measured', () => {
    const r = describeDrift(film, 24, 'audio', 7200, null, reading(24.0001, 1))!;
    expect(r.note).toMatch(/^measured/);
  });
});

describe('the refresh row with a measured screen clock', () => {
  it('says measured, to the precision known', () => {
    expect(describeRefresh(24, null, null, { hz: 23.97602, error: 2e-5 }).note).toMatch(
      /measured 23\.97602 Hz from the screen's own refreshes/
    );
    expect(hzDigits(null)).toBe(3);
    expect(hzDigits(1e-9)).toBe(6);
  });
});
