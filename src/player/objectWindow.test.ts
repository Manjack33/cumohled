import { describe, expect, it } from 'vitest';
import { dotRadius, momentAt, needsRead, project, REFILL_BEFORE, type ObjectWindow } from './objectWindow';
import { hasSoundObjects, tabsOf } from './statsView';
import type { StatGroup } from './stats';

const win = (from: number, to: number): ObjectWindow => ({
  from,
  to,
  objects: 1,
  beds: 0,
  moments: [0, 1, 2].map((i) => ({ t: from + i, p: [[i, 0, 0, 0]] })),
});

describe('the Sound objects window', () => {
  it('reads when there is nothing, near the end, or after a seek back', () => {
    expect(needsRead(null, 5)).toBe(true);
    expect(needsRead(win(10, 20), 12)).toBe(false);
    expect(needsRead(win(10, 20), 20 - REFILL_BEFORE + 0.1)).toBe(true);
    expect(needsRead(win(10, 20), 3)).toBe(true);
    expect(needsRead(win(10, 20), 300)).toBe(true);
  });

  it('draws the last moment at or before the playhead', () => {
    const m = win(10, 20).moments;
    expect(momentAt(m, 9.9)).toBeNull();
    expect(momentAt(m, 10)?.t).toBe(10);
    expect(momentAt(m, 11.5)?.t).toBe(11);
    expect(momentAt(m, 99)?.t).toBe(12);
    expect(momentAt([], 5)).toBeNull();
  });

  it('sizes a dot by its loudness, never to nothing', () => {
    expect(dotRadius(0)).toBeCloseTo(4);
    expect(dotRadius(-20)).toBeLessThan(dotRadius(-6));
    expect(dotRadius(-120)).toBeGreaterThan(1);
    expect(dotRadius(6)).toBeCloseTo(4);
  });
});

describe('the Sound objects tab', () => {
  const groups = (track: string, codec: string): StatGroup[] => [
    { heading: 'Audio', rows: [{ label: 'Codec', value: codec }] },
    { heading: 'Tracks', rows: [{ label: 'Sound track', value: track }] },
  ];

  it('is there for TrueHD and Dolby Digital Plus, named Atmos or not (the file answers)', () => {
    expect(hasSoundObjects(groups('English · Dolby TrueHD + Dolby Atmos 7.1', 'truehd'))).toBe(true);
    expect(hasSoundObjects(groups('English · 7.1 · TrueHD', 'truehd'))).toBe(true);
    expect(hasSoundObjects(groups('English · Dolby Digital Plus + Dolby Atmos', 'eac3'))).toBe(true);
    expect(hasSoundObjects(groups('English · 5.1 · Dolby Digital', 'ac3'))).toBe(false);
    expect(hasSoundObjects(groups('English · DTS:X', 'dts'))).toBe(false);
  });

  it('comes after Sound, though it has no rows', () => {
    const ids = tabsOf(groups('English · Dolby TrueHD + Dolby Atmos 7.1', 'truehd')).map((t) => t.id);
    expect(ids.indexOf('objects')).toBe(ids.indexOf('sound') + 1);
    expect(tabsOf(groups('English · AAC', 'aac')).map((t) => t.id)).not.toContain('objects');
  });
});

describe('the room in perspective', () => {
  const at = (x: number, y: number, z: number) => project(x, y, z, 160, 100);

  it('puts left on the left, the ceiling above the floor, and the screen further away', () => {
    expect(at(-1, 0, 0).x).toBeLessThan(at(1, 0, 0).x);
    expect(at(0, 0, 1).y).toBeLessThan(at(0, 0, 0).y);
    expect(at(0, 1, 0).depth).toBeGreaterThan(at(0, -1, 0).depth);
    expect(at(0, 1, 0).scale).toBeLessThan(at(0, -1, 0).scale);
  });

  it('draws the front floor edge higher than the back one, as seen from behind', () => {
    expect(at(0, 1, 0).y).toBeLessThan(at(0, -1, 0).y);
  });
});
