import { describe, expect, it } from 'vitest';
import { areaWords, dvGroups, dvNits, frameAt, needsRead, trimWords, type DvWindow } from './dvLive';
import { hasDolbyVision, hasHdr10Plus, tabsOf } from './statsView';

const win: DvWindow = {
  from: 10,
  to: 14,
  profile: 8,
  cm: '4.0',
  missed: 0,
  frames: [
    { t: 10, l1: [0.0001, 10.05, 130.2], l5: [0, 0, 42, 42] },
    { t: 12, l1: [0.0001, 17.7, 134], l2: [{ target: 100, slope: -0.079, offset: 0.003, power: -0.09, chroma: 0, saturation: -0.042, msWeight: 0 }] },
  ],
};

describe('live Dolby Vision', () => {
  it('picks the frame on screen', () => {
    expect(frameAt(win.frames, 9.9)).toBeNull();
    expect(frameAt(win.frames, 11.9)?.t).toBe(10);
    expect(frameAt(win.frames, 12)?.t).toBe(12);
  });

  it('reads ahead before the stretch runs out', () => {
    expect(needsRead(null, 0)).toBe(true);
    expect(needsRead(win, 11)).toBe(false);
    expect(needsRead(win, 12.6)).toBe(true);
    expect(needsRead(win, 5)).toBe(true);
  });

  it('says trims, areas and nits in words', () => {
    expect(trimWords(win.frames[1].l2![0])).toBe('slope −0.079 · offset +0.003 · power −0.090 · saturation −0.042');
    expect(trimWords({ target: 1000, slope: 0, offset: 0, power: 0, chroma: 0, saturation: 0, msWeight: 0 })).toMatch(/left as graded/);
    expect(areaWords([0, 0, 0, 0])).toBe('full frame');
    expect(areaWords([0, 0, 42, 42])).toBe('42 px bars top and bottom');
    expect(dvNits(0.0001)).toBe('0.0001');
    expect(dvNits(10.05)).toBe('10.1');
    expect(dvNits(130.2)).toBe('130');
  });

  it('builds the tab: this frame, then the trims; says why when it cannot', () => {
    const groups = dvGroups(win, win.frames[1], 'ready');
    expect(groups.map((g) => g.heading)).toEqual(['This frame', 'Trims (L2)']);
    expect(groups[0].rows[0].value).toBe('0.0001 · 17.7 · 134 nits');
    expect(groups[1].rows[0].label).toBe('100 nits');
    expect(dvGroups(null, null, 'cannot')[0].rows[0].note).toMatch(/Blu-ray \(M2TS\)/);
  });

  it('shows a frame’s HDR10+, and says so when a stretch has none yet', () => {
    const h = { ...win, profile: null, cm: null, frames: [{ t: 1, hdr10p: [500, 741.3, 16.3] as [number, number, number] }] };
    const rows = dvGroups(h, h.frames[0], 'ready')[0].rows;
    expect(rows.map((r) => r.label)).toEqual(['HDR10+']);
    expect(rows[0].value).toBe('741 brightest · 16.3 average nits');
    expect(rows[0].note).toMatch(/500-nit display/);
    expect(dvGroups(h, null, 'ready')[0].rows[0].value).toBe('none in this stretch yet');
  });

  it('is a tab only on a Dolby Vision film', () => {
    const g = (value: string) => [{ heading: 'Colour', rows: [{ label: 'Dolby Vision', value }] }];
    expect(hasDolbyVision(g('profile 8 → HDR10 base layer'))).toBe(true);
    expect(hasDolbyVision(g('labelled, but no metadata in the file'))).toBe(false);
    expect(hasDolbyVision([])).toBe(false);
    const h10 = [{ heading: 'Colour', rows: [{ label: 'HDR10+ brightness', value: 'x' }] }];
    expect(hasHdr10Plus(h10)).toBe(true);
    expect(tabsOf(h10).find((t) => t.id === 'dv')?.name).toBe('HDR10+');
  });
});
