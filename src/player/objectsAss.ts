/**
 * The Sound objects room drawn by mpv itself, where the page is photographed
 * for mpv to draw (Linux, capabilities `own_window`; overlay.ts). Redrawn ten
 * times a second in the page, the room cost each a photo of the panel — about
 * half a core on a 2-core PC (notes: STATS-PANEL.md, "Spike: mpv drawing").
 * Drawn by mpv as ASS vector shapes (`osd-overlay`), the same room costs a
 * few hundredths of one, and the page does not change at all while it moves.
 *
 * mpv puts the page's photo over its own drawing, so the page leaves a hole
 * where the room is (`setOverlayHoles`) and the room's backdrop is drawn
 * here too. The shapes are the same as SoundObjects.tsx draws in the page
 * (Windows, where the page lies over the film): one scene, in the drawing's
 * own units (its viewBox), turned into ASS at the place the page keeps for it.
 */
import { dotRadius, project, REFERENCE_7_1_4, type BedChannel, type Moment, type ObjectMotion } from './objectWindow';

/** A colour and its opacity (0–1). */
export interface Paint {
  rgb: [number, number, number];
  a: number;
}

type Pt = [number, number];

export type Shape =
  | { k: 'line'; a: Pt; b: Pt; w: number; paint: Paint; dash?: [number, number] }
  | { k: 'ellipse'; c: Pt; rx: number; ry: number; fill?: Paint; stroke?: { paint: Paint; w: number } }
  | { k: 'poly'; pts: Pt[]; fill?: Paint; stroke?: { paint: Paint; w: number } }
  | { k: 'text'; at: Pt; size: number; paint: Paint; text: string };

export interface Scene {
  /** left, top, width, height in the drawing's own units. */
  viewBox: [number, number, number, number];
  shapes: Shape[];
}

/** The panel's colours, read from ui.css where the room is drawn. */
export interface Palette {
  ok: Paint;
  warn: Paint;
  dim: Paint;
  /** The panel's background and the room's card over it, as one. */
  backdrop: Paint;
}

const white = (a: number): Paint => ({ rgb: [255, 255, 255], a });
const black = (a: number): Paint => ({ rgb: [0, 0, 0], a });
const withAlpha = (p: Paint, a: number): Paint => ({ rgb: p.rgb, a: p.a * a });
/** Above ear height, as ui.css's `.sw-object-dot.high`. */
const HIGH: Paint = { rgb: [0x9f, 0xf0, 0xc8], a: 1 };

/** A CSS colour (`#rgb`, `#rrggbb`, `rgb()`, `rgba()`) as a paint; null for anything else. */
export function parseColour(css: string): Paint | null {
  const s = css.trim();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return { rgb: [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number], a: 1 };
  }
  const fn = s.match(/^rgba?\(([^)]+)\)$/i);
  if (!fn) return null;
  const parts = fn[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some((v) => Number.isNaN(v))) return null;
  return { rgb: [parts[0], parts[1], parts[2]], a: parts[3] ?? 1 };
}

/** `top` over `under`, as one paint (both see-through, over the film). */
export function over(top: Paint, under: Paint): Paint {
  const a = top.a + under.a * (1 - top.a);
  if (a <= 0) return { rgb: [0, 0, 0], a: 0 };
  const mix = (i: number) => Math.round((top.rgb[i] * top.a + under.rgb[i] * under.a * (1 - top.a)) / a);
  return { rgb: [mix(0), mix(1), mix(2)], a };
}

// ---- the scenes: the same shapes as SoundObjects.tsx's SVG ----------------

const W3 = 160;
const H3 = 100;
const at3 = (x: number, y: number, z: number) => project(x, y, z, W3, H3);

/** The 3D room's fixed part and frame, made once (as SoundObjects.tsx's `staticRoom`). */
let still3d: Scene | null = null;
function room3dStill(): Scene {
  if (still3d) return still3d;
  const shapes: Shape[] = [];
  const line = (a: [number, number, number], b: [number, number, number], w: number, paint: Paint, dash?: [number, number]) => {
    const p = at3(...a);
    const q = at3(...b);
    shapes.push({ k: 'line', a: [p.x, p.y], b: [q.x, q.y], w, paint, dash });
  };
  for (const v of [-0.5, 0, 0.5]) {
    line([v, -1, 0], [v, 1, 0], 0.35, white(0.07));
    line([-1, v, 0], [1, v, 0], 0.35, white(0.07));
  }
  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  corners.forEach(([x, y], i) => {
    const [nx, ny] = corners[(i + 1) % 4];
    line([x, y, 0], [nx, ny, 0], 0.5, white(0.32));
    line([x, y, 1], [nx, ny, 1], 0.4, white(0.16), [2, 1.5]);
    line([x, y, 0], [x, y, 1], 0.4, white(0.14));
  });
  const screen = [at3(-0.6, 1, 0.2), at3(0.6, 1, 0.2), at3(0.6, 1, 0.75), at3(-0.6, 1, 0.75)];
  shapes.push({ k: 'poly', pts: screen.map((s) => [s.x, s.y]), fill: white(0.08), stroke: { paint: white(0.55), w: 0.6 } });
  const seat = at3(0, 0, 0);
  shapes.push({ k: 'ellipse', c: [seat.x, seat.y], rx: 3 * seat.scale, ry: 1.4 * seat.scale, stroke: { paint: white(0.35), w: 1 } });
  for (const s of REFERENCE_7_1_4) {
    const q = at3(...s.at);
    const h = 1.3 * q.scale;
    shapes.push({ k: 'poly', pts: square(q.x, q.y, h), stroke: { paint: white(0.28), w: 0.35 } });
  }
  const box = corners.flatMap(([x, y]) => [at3(x, y, 0), at3(x, y, 1)]);
  const pad = 1 + dotRadius(0, 4.2) * Math.max(...box.map((b) => b.scale));
  const left = Math.min(...box.map((b) => b.x)) - pad;
  const top = Math.min(...box.map((b) => b.y)) - pad;
  still3d = {
    viewBox: [left, top, Math.max(...box.map((b) => b.x)) + pad - left, Math.max(...box.map((b) => b.y)) + pad - top],
    shapes,
  };
  return still3d;
}

const square = (x: number, y: number, h: number): Pt[] => [
  [x - h, y - h],
  [x + h, y - h],
  [x + h, y + h],
  [x - h, y + h],
];

/** A fading trail, a segment each, as SoundObjects.tsx's `Trail`. */
function trail(points: Pt[], w: number, ok: Paint): Shape[] {
  if (points.length < 2) return [];
  return points.slice(1).map((q, k) => ({
    k: 'line',
    a: points[k],
    b: q,
    w,
    paint: withAlpha(ok, (0.6 * (k + 1)) / (points.length - 1)),
  }));
}

function dot(c: Pt, r: number, high: boolean, still: boolean, ok: Paint): Shape {
  const colour = high ? HIGH : ok;
  return still
    ? { k: 'ellipse', c, rx: r, ry: r, stroke: { paint: withAlpha(colour, 0.8), w: 0.6 } }
    : { k: 'ellipse', c, rx: r, ry: r, fill: withAlpha(colour, 0.85), stroke: { paint: black(0.4), w: 0.4 } };
}

/** The room in perspective, from behind the seat (SoundObjects.tsx `Room3D`). */
export function room3dScene(moment: Moment | null, motion: ObjectMotion[], beds: BedChannel[], palette: Palette): Scene {
  const base = room3dStill();
  const shapes = [...base.shapes];
  beds.forEach((c, k) => {
    const q = at3(...c.at);
    const h = 1.7 * q.scale;
    const on = moment?.b?.[k] ?? false;
    shapes.push({
      k: 'poly',
      pts: square(q.x, q.y, h),
      fill: on ? withAlpha(palette.warn, 0.75) : undefined,
      stroke: { paint: palette.warn, w: 0.5 },
    });
    shapes.push({ k: 'text', at: [q.x + h + 1, q.y + h * 0.5], size: 3.2 * q.scale, paint: palette.dim, text: c.name });
  });
  const dots = (moment?.p ?? [])
    .map((p, i) => (p ? { i, p, top: at3(p[0], p[1], Math.max(0, p[2])), floor: at3(p[0], p[1], 0) } : null))
    .filter((d) => d !== null)
    .sort((a, b) => b.top.depth - a.top.depth);
  for (const { i, p, top, floor } of dots) {
    shapes.push({ k: 'ellipse', c: [floor.x, floor.y], rx: 1.6 * floor.scale, ry: 0.7 * floor.scale, fill: white(0.16) });
    shapes.push({ k: 'line', a: [floor.x, floor.y], b: [top.x, top.y], w: 0.35, paint: white(0.22) });
    const t = (motion[i]?.trail ?? []).map(([x, y, z]) => at3(x, y, Math.max(0, z))).map((q): Pt => [q.x, q.y]);
    shapes.push(...trail(t, 0.9 * top.scale, palette.ok));
    shapes.push(dot([top.x, top.y], dotRadius(p[3], 4.2) * top.scale, p[2] > 0.5, !motion[i]?.moving, palette.ok));
  }
  return { viewBox: base.viewBox, shapes };
}

/** The room from above or from the side (SoundObjects.tsx `Room`). */
export function flatScene(view: 'above' | 'side', moment: Moment | null, motion: ObjectMotion[], palette: Palette): Scene {
  const W = 100;
  const H = 64;
  const pad = 6;
  const place = (x: number, y: number, z: number): Pt =>
    view === 'above'
      ? [pad + ((x + 1) / 2) * (W - 2 * pad), pad + ((1 - y) / 2) * (H - 2 * pad)]
      : [pad + ((1 - y) / 2) * (W - 2 * pad), H - pad - Math.max(0, z) * (H - 2 * pad)];
  const shapes: Shape[] = [
    {
      k: 'poly',
      pts: [
        [pad / 2, pad / 2],
        [W - pad / 2, pad / 2],
        [W - pad / 2, H - pad / 2],
        [pad / 2, H - pad / 2],
      ],
      stroke: { paint: white(0.14), w: 1 },
    },
  ];
  if (view === 'above') {
    shapes.push({ k: 'line', a: [W * 0.3, pad / 2], b: [W * 0.7, pad / 2], w: 1.5, paint: white(0.55) });
    shapes.push({ k: 'ellipse', c: [W / 2, H / 2], rx: 2.2, ry: 2.2, stroke: { paint: white(0.35), w: 1 } });
  } else {
    shapes.push({ k: 'line', a: [pad / 2, H * 0.3], b: [pad / 2, H - pad], w: 1.5, paint: white(0.55) });
    shapes.push({ k: 'ellipse', c: [W / 2, H - pad - 4], rx: 2.2, ry: 2.2, stroke: { paint: white(0.35), w: 1 } });
  }
  moment?.p.forEach((p, i) => {
    if (!p) return;
    shapes.push(...trail((motion[i]?.trail ?? []).map(([x, y, z]) => place(x, y, z)), 0.9, palette.ok));
    shapes.push(dot(place(p[0], p[1], p[2]), dotRadius(p[3]), false, !motion[i]?.moving, palette.ok));
  });
  return { viewBox: [0, 0, W, H], shapes };
}

// ---- ASS ------------------------------------------------------------------

/** Drawing coordinates are given in eighths (`\p4`): libass takes whole numbers. */
const SUB = 8;
const BS = '\\';

const hex2 = (v: number) =>
  Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');

/** ASS's colour (blue, green, red) and its alpha (0 opaque … FF clear). */
function paintTags(p: Paint): string {
  const [r, g, b] = p.rgb;
  return `${BS}1c&H${hex2(b)}${hex2(g)}${hex2(r)}&${BS}1a&H${hex2(255 * (1 - p.a))}&`;
}

const shapeEvent = (paint: Paint, path: string) =>
  `{${BS}an7${BS}pos(0,0)${BS}bord0${BS}shad0${paintTags(paint)}${BS}p4}${path}`;

const n = (v: number) => Math.round(v * SUB);

/** An ellipse as four curves, clockwise or (`back`) the other way: inside one the other way is a hole. */
function ellipsePath(cx: number, cy: number, rx: number, ry: number, back = false): string {
  const kx = 0.5523 * rx;
  const ky = 0.5523 * ry;
  const fwd: number[][] = [
    [cx - rx, cy],
    [cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry],
    [cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy],
    [cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry],
    [cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy],
  ];
  if (!back) {
    return `m ${n(fwd[0][0])} ${n(fwd[0][1])} ${fwd
      .slice(1)
      .map((c) => `b ${c.map(n).join(' ')}`)
      .join(' ')}`;
  }
  const bwd: number[][] = [
    [cx - rx, cy],
    [cx - rx, cy + ky, cx - kx, cy + ry, cx, cy + ry],
    [cx + kx, cy + ry, cx + rx, cy + ky, cx + rx, cy],
    [cx + rx, cy - ky, cx + kx, cy - ry, cx, cy - ry],
    [cx - kx, cy - ry, cx - rx, cy - ky, cx - rx, cy],
  ];
  return `m ${n(bwd[0][0])} ${n(bwd[0][1])} ${bwd
    .slice(1)
    .map((c) => `b ${c.map(n).join(' ')}`)
    .join(' ')}`;
}

/** A line `w` wide as a four-cornered shape. */
function linePath(a: Pt, b: Pt, w: number): string | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const ox = (-dy / len) * (w / 2);
  const oy = (dx / len) * (w / 2);
  const p = [
    [a[0] + ox, a[1] + oy],
    [b[0] + ox, b[1] + oy],
    [b[0] - ox, b[1] - oy],
    [a[0] - ox, a[1] - oy],
  ];
  return `m ${n(p[0][0])} ${n(p[0][1])} l ${p
    .slice(1)
    .map(([x, y]) => `${n(x)} ${n(y)}`)
    .join(' ')}`;
}

/** The pieces of a dashed line. */
function dashes(a: Pt, b: Pt, [on, off]: [number, number]): [Pt, Pt][] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const out: [Pt, Pt][] = [];
  const at = (d: number): Pt => [a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len];
  for (let d = 0; d < len; d += on + off) out.push([at(d), at(Math.min(len, d + on))]);
  return out;
}

/**
 * A scene as ASS events in the page's CSS pixels: fitted into `rect` (x, y,
 * width, height) as an SVG's viewBox is (centred, its shape kept), over the
 * backdrop filling `rect`.
 */
export function sceneToAss(scene: Scene, rect: [number, number, number, number], backdrop: Paint): string[] {
  const [x, y, w, h] = rect;
  const [vl, vt, vw, vh] = scene.viewBox;
  const s = Math.min(w / vw, h / vh);
  const ox = x + (w - vw * s) / 2 - vl * s;
  const oy = y + (h - vh * s) / 2 - vt * s;
  const P = (p: Pt): Pt => [ox + p[0] * s, oy + p[1] * s];
  const events: string[] = [];
  const add = (paint: Paint, path: string | null) => {
    if (path && paint.a > 0.001) events.push(shapeEvent(paint, path));
  };
  add(backdrop, `m ${n(x)} ${n(y)} l ${n(x + w)} ${n(y)} ${n(x + w)} ${n(y + h)} ${n(x)} ${n(y + h)}`);
  for (const sh of scene.shapes) {
    if (sh.k === 'line') {
      const pieces: [Pt, Pt][] = sh.dash ? dashes(sh.a, sh.b, sh.dash) : [[sh.a, sh.b]];
      add(sh.paint, pieces.map(([a, b]) => linePath(P(a), P(b), sh.w * s)).filter(Boolean).join(' '));
    } else if (sh.k === 'ellipse') {
      const [cx, cy] = P(sh.c);
      const rx = sh.rx * s;
      const ry = sh.ry * s;
      if (sh.fill) add(sh.fill, ellipsePath(cx, cy, rx, ry));
      if (sh.stroke) {
        const half = (sh.stroke.w * s) / 2;
        add(
          sh.stroke.paint,
          `${ellipsePath(cx, cy, rx + half, ry + half)} ${ellipsePath(cx, cy, Math.max(0, rx - half), Math.max(0, ry - half), true)}`
        );
      }
    } else if (sh.k === 'poly') {
      const pts = sh.pts.map(P);
      if (sh.fill) {
        add(
          sh.fill,
          `m ${n(pts[0][0])} ${n(pts[0][1])} l ${pts
            .slice(1)
            .map(([px, py]) => `${n(px)} ${n(py)}`)
            .join(' ')}`
        );
      }
      if (sh.stroke) {
        const w2 = sh.stroke.w * s;
        add(
          sh.stroke.paint,
          pts
            .map((p, i) => linePath(p, pts[(i + 1) % pts.length], w2))
            .filter(Boolean)
            .join(' ')
        );
      }
    } else {
      const [tx, ty] = P(sh.at);
      const size = Math.max(1, sh.size * s).toFixed(1);
      // Text, not a drawing: braces and backslashes in a name are left out.
      const text = sh.text.replace(/[{}\\]/g, '');
      events.push(
        `{${BS}an1${BS}pos(${tx.toFixed(1)},${ty.toFixed(1)})${BS}fs${size}${BS}bord0${BS}shad0${paintTags(sh.paint)}}${text}`
      );
    }
  }
  return events;
}
