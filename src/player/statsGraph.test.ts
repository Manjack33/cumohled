import { describe, expect, it } from 'vitest';
import {
  GRAPH_SAMPLES,
  brightnessGap,
  linePath,
  niceCeil,
  peakSource,
  pqNits,
  pushSample,
  totalBps,
  type GraphSample,
} from './statsGraph';

const blank: GraphSample = {
  t: 0,
  videoBps: null,
  audioBps: null,
  hdr: null,
  peakNits: null,
  averageNits: null,
  dvPeakNits: null,
  hdr10PlusPeakNits: null,
  measuring: null,
  screenPeak: null,
};
const at = (t: number, more: Partial<GraphSample> = {}): GraphSample => ({ ...blank, t, ...more });

describe('the graphs’ ring buffer', () => {
  it('keeps the newest samples and drops the oldest past the limit', () => {
    let b: GraphSample[] = [];
    for (let i = 0; i < GRAPH_SAMPLES + 25; i++) b = pushSample(b, at(i));
    expect(b).toHaveLength(GRAPH_SAMPLES);
    expect(b[0].t).toBe(25);
    expect(b[b.length - 1].t).toBe(GRAPH_SAMPLES + 24);
  });

  it('returns a new array each time (React state), leaving the old one alone', () => {
    const a = [at(0)];
    const b = pushSample(a, at(1), 2);
    expect(a).toHaveLength(1);
    expect(b.map((s) => s.t)).toEqual([0, 1]);
    expect(pushSample(b, at(2), 2).map((s) => s.t)).toEqual([1, 2]);
  });
});

describe('scaling', () => {
  it('rounds a scale top up to 1, 2 or 5 times a power of ten', () => {
    expect(niceCeil(0.8)).toBe(1);
    expect(niceCeil(1)).toBe(1);
    expect(niceCeil(1.2)).toBe(2);
    expect(niceCeil(380)).toBe(500);
    expect(niceCeil(600)).toBe(1000);
    expect(niceCeil(25_928_826)).toBe(50_000_000);
    expect(niceCeil(0)).toBe(1);
    expect(niceCeil(Number.NaN)).toBe(1);
  });

  it('draws values against the top, breaking the line where mpv said nothing', () => {
    const d = linePath(
      [
        { t: 0, v: 0 },
        { t: 5, v: 50 },
        { t: 6, v: null },
        { t: 10, v: 100 },
      ],
      0,
      10,
      100,
      100,
      50
    );
    expect(d).toBe('M0.0 50.0L50.0 25.0M100.0 0.0');
  });

  it('clips a value above the top to the top', () => {
    expect(linePath([{ t: 0, v: 500 }], 0, 1, 100, 10, 10)).toBe('M0.0 0.0');
  });

  it('reads PQ in nits, and nothing for nonsense', () => {
    expect(pqNits(0.508)).toBeCloseTo(100, -1);
    expect(pqNits(1)).toBeCloseTo(10000, 0);
    expect(pqNits(0)).toBeNull();
    expect(pqNits(null)).toBeNull();
    expect(pqNits(1.5)).toBeNull();
  });
});

describe('what the graphs say', () => {
  it('adds sound to video only when both were read', () => {
    expect(totalBps(at(0, { videoBps: 8e6, audioBps: 6e5 }))).toBe(8.6e6);
    expect(totalBps(at(0, { videoBps: 8e6 }))).toBeNull();
  });

  it('draws no brightness for an SDR film, and says why', () => {
    expect(brightnessGap([at(0, { hdr: false })])).toMatch(/SDR/);
  });

  it('draws nothing for HDR until mpv reports a brightness', () => {
    expect(brightnessGap([])).toBe('reading…');
    expect(brightnessGap([at(0, { hdr: true })])).toMatch(/no brightness/);
    expect(brightnessGap([at(0, { hdr: true, peakNits: 400 })])).toBeNull();
    expect(brightnessGap([at(0, { hdr: true, hdr10PlusPeakNits: 900 })])).toBeNull();
  });

  it('says the peak is measured only with peak detection on and no scene metadata', () => {
    expect(peakSource([at(0, { hdr: true, peakNits: 400, measuring: true })])).toMatch(/measured/);
    expect(
      peakSource([at(0, { hdr: true, peakNits: 400, measuring: true, dvPeakNits: 400 })])
    ).toMatch(/scene metadata/);
    expect(peakSource([at(0, { hdr: true, peakNits: 400, measuring: false })])).not.toMatch(
      /measured/
    );
  });
});
