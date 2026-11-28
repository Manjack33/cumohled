/**
 * The stats panel's Sound objects tab, the part without a screen: which films
 * have it, when to read the next stretch, and which moment to draw. Read by
 * `sound_objects` (sound_objects.rs) a few seconds ahead of the playhead, only
 * while the tab is open (notes: OBJECT-AUDIO.md, step B).
 */
import { invoke } from '@tauri-apps/api/core';

/** One object: x (-1 left … 1 right), y (-1 back … 1 front), z (0 … 1 up), gain in dB; null while silent. */
export type ObjectPos = [number, number, number, number] | null;

export interface Moment {
  t: number;
  p: ObjectPos[];
}

export interface ObjectWindow {
  from: number;
  to: number;
  objects: number;
  beds: number;
  moments: Moment[];
}

/** How much is read at once, and how close to its end the playhead gets before the next. */
export const WINDOW_SECONDS = 10;
export const REFILL_BEFORE = 4;

/** Whether the stretch in hand no longer covers the playhead well enough. */
export function needsRead(have: ObjectWindow | null, t: number): boolean {
  if (!have) return true;
  return t < have.from - 0.5 || t > have.to - REFILL_BEFORE;
}

/** The last moment at or before `t` (moments are in time order); null before the first. */
export function momentAt(moments: Moment[], t: number): Moment | null {
  let lo = 0;
  let hi = moments.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (moments[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo === 0 ? null : moments[lo - 1];
}

/**
 * Larger or smaller, asked from outside the tab: its number key pressed again
 * while it is open (usePanels.ts), so a keyboard or remote reaches it with
 * the panel beside the film, where arrows belong to the player.
 */
export const OBJECTS_SIZE_EVENT = 'skrin-objects-size';

/** The room's height against its width and depth (both 2): a home cinema's proportions. */
export const ROOM_HEIGHT = 0.9;

export interface Projected {
  /** On the drawing, 0..w across and 0..h down. */
  x: number;
  y: number;
  /** How near: 1 at the room's middle, larger nearer the eye. */
  scale: number;
  /** Distance from the eye, for drawing far things first. */
  depth: number;
}

/**
 * A point of the room (x -1 left … 1 right, y -1 back … 1 front, z 0 floor …
 * 1 ceiling) as seen by an eye behind and above the seat, a little to the
 * right, looking at the screen: a plain perspective projection onto a w × h
 * drawing. The same on every system; no 3D graphics needed.
 */
export function project(x: number, y: number, z: number, w: number, h: number): Projected {
  // World: X right, Y up, Z towards the screen.
  const p = [x, z * ROOM_HEIGHT, y];
  const eye = [0.85, 1.75, -3.3];
  const at = [0, 0.3, 0.15];
  const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
  const norm = (a: number[]) => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return a.map((v) => v / l);
  };
  const cross = (a: number[], b: number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const forward = norm(sub(at, eye));
  const right = norm(cross([0, 1, 0], forward));
  const up = cross(forward, right);
  const rel = sub(p, eye);
  const depth = dot(rel, forward);
  const middle = dot(sub([0, ROOM_HEIGHT / 2, 0], eye), forward);
  // Focal length chosen so the whole room fills the drawing's width.
  const focal = 1.55 * Math.min(w, h * 1.6);
  return {
    x: w / 2 + (dot(rel, right) * focal) / depth,
    y: h / 2 - (dot(rel, up) * focal) / depth,
    scale: middle / depth,
    depth,
  };
}

/** A dot's radius from its gain: 0 dB full size, quieter smaller, never gone while it sounds. */
export function dotRadius(gainDb: number, full = 4): number {
  const linear = Math.min(1, Math.pow(10, gainDb / 20));
  return full * (0.35 + 0.65 * linear);
}

export const readObjects = (path: string, stream: number, from: number, seconds = WINDOW_SECONDS) =>
  invoke<ObjectWindow | null>('sound_objects', { path, stream, from, seconds });

/** The tab is gone: the film's file is let go (Windows would keep it from being moved). */
export const closeObjects = () => invoke<void>('sound_objects_close').catch(() => {});
