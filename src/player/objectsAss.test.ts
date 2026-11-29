import { describe, expect, it } from 'vitest';
import { flatScene, over, parseColour, room3dScene, sceneToAss, type Palette, type Scene } from './objectsAss';

const palette: Palette = {
  ok: { rgb: [0x4c, 0xc3, 0x8a], a: 1 },
  warn: { rgb: [0xf2, 0xb4, 0x40], a: 1 },
  dim: { rgb: [245, 245, 247], a: 0.62 },
  backdrop: { rgb: [14, 14, 16], a: 0.89 },
};

describe('the room drawn by mpv', () => {
  it('reads the panel’s colours as CSS gives them', () => {
    expect(parseColour('#4cc38a')).toEqual({ rgb: [0x4c, 0xc3, 0x8a], a: 1 });
    expect(parseColour(' #fff')).toEqual({ rgb: [255, 255, 255], a: 1 });
    expect(parseColour('rgba(12, 12, 14, 0.88)')).toEqual({ rgb: [12, 12, 14], a: 0.88 });
    expect(parseColour('rgb(1 2 3 / 0.5)')).toEqual({ rgb: [1, 2, 3], a: 0.5 });
    expect(parseColour('var(--x)')).toBeNull();
  });

  it('puts the card over the panel as one backdrop', () => {
    const b = over({ rgb: [255, 255, 255], a: 0.045 }, { rgb: [12, 12, 14], a: 0.88 });
    expect(b.a).toBeCloseTo(0.8854, 3);
    expect(b.rgb[0]).toBeGreaterThan(12);
    expect(b.rgb[0]).toBeLessThan(30);
  });

  it('fits the drawing into its place as an SVG does, backdrop first', () => {
    const scene: Scene = {
      viewBox: [0, 0, 100, 50],
      shapes: [{ k: 'ellipse', c: [50, 25], rx: 10, ry: 10, fill: palette.ok }],
    };
    // 400 × 400 place: the drawing 400 × 200, centred down.
    const ev = sceneToAss(scene, [10, 20, 400, 400], palette.backdrop);
    expect(ev).toHaveLength(2);
    expect(ev[0]).toContain('\\p4}m 80 160 l 3280 160 3280 3360 80 3360');
    // The centre (50, 25) lands at (10 + 200, 20 + 100 + 100) = (210, 220); radius 40 → leftmost 170.
    expect(ev[1]).toMatch(/\\p4}m 1360 1760 /);
    expect(ev[1]).toContain('\\1c&H8AC34C&\\1a&H00&');
  });

  it('draws a still object as a ring: the outer edge one way, the inner the other', () => {
    const scene: Scene = {
      viewBox: [0, 0, 10, 10],
      shapes: [{ k: 'ellipse', c: [5, 5], rx: 2, ry: 2, stroke: { paint: palette.ok, w: 1 } }],
    };
    const [, ring] = sceneToAss(scene, [0, 0, 10, 10], palette.backdrop);
    const contours = ring.split('}')[1].split('m ').filter(Boolean);
    expect(contours).toHaveLength(2);
    // Outer radius 2.5 from x 2.5; inner 1.5 from x 3.5 (eighths).
    expect(contours[0].startsWith('20 40')).toBe(true);
    expect(contours[1].startsWith('28 40')).toBe(true);
  });

  it('names a bed channel in text, with nothing ASS would read as a tag', () => {
    const scene = room3dScene(null, [], [{ name: 'L{F}E\\', at: [-0.85, 0.85, 0] }], palette);
    const text = sceneToAss(scene, [0, 0, 320, 200], palette.backdrop).find((e) => e.includes('\\an1'));
    expect(text?.endsWith('}LFE')).toBe(true);
  });

  it('draws the moving and the still: a dot filled, a ring not, a trail behind the moving one', () => {
    const moment = { t: 1, p: [[0, 0, 0.2, 0] as [number, number, number, number], [0.5, 0.5, 0.8, -6] as [number, number, number, number]] };
    const motion = [
      { moving: true, trail: [[-0.2, 0, 0.2], [-0.1, 0, 0.2], [0, 0, 0.2]] as [number, number, number][] },
      { moving: false, trail: [] },
    ];
    const above = flatScene('above', moment, motion, palette);
    const ellipses = above.shapes.filter((s) => s.k === 'ellipse' && s.rx !== 2.2);
    expect(ellipses.map((s) => (s.k === 'ellipse' ? [!!s.fill, !!s.stroke] : null))).toEqual([
      [true, true],
      [false, true],
    ]);
    expect(above.shapes.filter((s) => s.k === 'line' && s.w === 0.9)).toHaveLength(2);
    const room = room3dScene(moment, motion, [], palette);
    expect(room.viewBox[2]).toBeGreaterThan(0);
    expect(sceneToAss(room, [0, 0, 320, 200], palette.backdrop).length).toBeGreaterThan(30);
  });
});
