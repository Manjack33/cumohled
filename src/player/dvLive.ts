/**
 * The stats panel's Dolby Vision tab, the part without a screen: the film's
 * own metadata for the frame on screen — L1 brightness, the grader's trims
 * for other screens (L2, L8), the picture's active area (L5), the content
 * type (L11) — read by `dv_frames` (dv_live.rs) a few seconds ahead of the
 * playhead, only while the tab is open (notes: STATS-PANEL.md, "Live Dolby
 * Vision and queues"). mpv passes on L1 alone; this is what TinyPPI shows.
 */
import { invoke } from '@tauri-apps/api/core';
import type { StatGroup, StatRow } from './stats';
import { appName } from '../i18n';

/** One trim for one target screen, each value its change from neutral (−0.5 … +0.5). */
export interface DvTrim {
  target: number;
  slope: number;
  offset: number;
  power: number;
  chroma: number;
  saturation: number;
  msWeight: number;
  midContrast?: number;
  clip?: number;
}

export interface DvFrame {
  t: number;
  /** Darkest, average, brightest, in nits. */
  l1?: [number, number, number];
  l2?: DvTrim[];
  l8?: DvTrim[];
  /** Left, right, top, bottom, in pixels. */
  l5?: [number, number, number, number];
  /** Content type, graded for a reference mode, white point code. */
  l11?: [number, boolean, number];
  /** HDR10+: the target display's peak, the picture's brightest and average, in nits. */
  hdr10p?: [number, number, number];
}

export interface DvWindow {
  from: number;
  to: number;
  profile: number | null;
  cm: string | null;
  missed: number;
  frames: DvFrame[];
}

/** How much is read at once, and how close to its end the playhead gets before the next. */
export const WINDOW_SECONDS = 4;
export const REFILL_BEFORE = 1.5;

export function readDvFrames(path: string, from: number): Promise<DvWindow | null> {
  return invoke<DvWindow | null>('dv_frames', { path, from, seconds: WINDOW_SECONDS });
}

export function closeDvFrames(): Promise<void> {
  return invoke('dv_frames_close');
}

/** Whether the stretch in hand no longer covers the playhead well enough. */
export function needsRead(have: DvWindow | null, t: number): boolean {
  if (!have) return true;
  return t < have.from - 0.25 || t > have.to - REFILL_BEFORE;
}

/** The frame on screen at `t`: the last at or before it (frames are in time order). */
export function frameAt(frames: DvFrame[], t: number): DvFrame | null {
  let lo = 0;
  let hi = frames.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t + 0.002) lo = mid + 1;
    else hi = mid;
  }
  return lo === 0 ? null : frames[lo - 1];
}

/** Nits as a person reads them: small values with their decimals, large ones whole. */
export function dvNits(v: number): string {
  if (v < 0.00005) return '0';
  if (v < 0.01) return v.toFixed(4);
  if (v < 1) return v.toFixed(3);
  if (v < 100) return v.toFixed(1);
  return Math.round(v).toString();
}

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(3)}`;

/** A trim's changes from neutral, those that are not 0. */
export function trimWords(t: DvTrim): string {
  const parts: [string, number | undefined][] = [
    ['slope', t.slope],
    ['offset', t.offset],
    ['power', t.power],
    ['chroma', t.chroma],
    ['saturation', t.saturation],
    ['mid contrast', t.midContrast],
    ['clip', t.clip],
  ];
  const set = parts.filter((p): p is [string, number] => p[1] !== undefined && Math.abs(p[1]) >= 0.0005);
  return set.length === 0 ? 'none — left as graded' : set.map(([n, v]) => `${n} ${signed(v)}`).join(' · ');
}

const CONTENT = ['', 'film', 'game', 'sport', 'user-made'];

/** The active area: "full frame", or the bars in pixels. */
export function areaWords(a: [number, number, number, number]): string {
  const [l, r, t, b] = a;
  if (l + r + t + b === 0) return 'full frame';
  if (l === 0 && r === 0) return t === b ? `${t} px bars top and bottom` : `bars ${t} px top · ${b} px bottom`;
  if (t === 0 && b === 0) return l === r ? `${l} px bars left and right` : `bars ${l} px left · ${r} px right`;
  return `left ${l} · right ${r} · top ${t} · bottom ${b} px`;
}

const toneWhy = () =>
  `Read from the film, frame by frame. ${appName()}’s picture (mpv) is tone mapped from L1, the frame’s brightness; the trims are the grader’s own adjustments for screens that play Dolby Vision themselves, shown here and not applied.`;

/** The tab's groups for the frame on screen; `state` says why there are none yet. */
export function dvGroups(
  win: DvWindow | null,
  frame: DvFrame | null,
  state: 'reading' | 'ready' | 'cannot' | 'failed'
): StatGroup[] {
  if (state === 'ready' && win && !frame) {
    return [
      {
        heading: 'This frame',
        rows: [
          {
            label: 'Dynamic metadata',
            value: 'none in this stretch yet',
            note: 'this file sends it only where it changes, often at a new scene; it shows from the next one',
          },
        ],
      },
    ];
  }
  if (state !== 'ready' || !win || !frame) {
    const value =
      state === 'cannot'
        ? 'not readable from this file'
        : state === 'failed'
          ? 'could not be read'
          : 'reading…';
    const note =
      state === 'cannot'
        ? 'read from MKV, MP4 and Blu-ray (M2TS) files on this computer, a mapped drive or a network share; this one has no frame metadata that could be found'
        : undefined;
    return [{ heading: 'This frame', rows: [{ label: 'Dolby Vision', value, note }] }];
  }
  const now: StatRow[] = [];
  if (frame.l1) {
    const [lo, avg, hi] = frame.l1;
    now.push({
      label: 'Brightness (L1)',
      value: `${dvNits(lo)} · ${dvNits(avg)} · ${dvNits(hi)} nits`,
      note: 'darkest · average · brightest of this frame, as the grade says',
      why: toneWhy(),
    });
  }
  if (frame.hdr10p) {
    const [target, peak, avg] = frame.hdr10p;
    now.push({
      label: 'HDR10+',
      value: `${dvNits(peak)} brightest · ${dvNits(avg)} average nits`,
      note: `this frame’s HDR10+ (MaxSCL · average MaxRGB)${target > 0 ? `, made for a ${target}-nit display` : ''}`,
      why: `Read from the film, frame by frame: the scene metadata HDR10+ (SMPTE ST 2094-40) carries for screens that tone map with it. ${appName()}’s picture (mpv) uses the scene peak mpv itself reads from the same metadata.`,
    });
  }
  if (frame.l5) {
    now.push({
      label: 'Picture area (L5)',
      value: areaWords(frame.l5),
      note: 'where the picture is inside the frame',
    });
  }
  if (frame.l11) {
    const [kind, reference] = frame.l11;
    now.push({
      label: 'Content (L11)',
      value: `${CONTENT[kind] ?? `type ${kind}`}${reference ? ' · reference mode' : ''}`,
      note: reference ? 'graded to be watched in the screen’s reference mode' : undefined,
    });
  }
  if (win.profile) now.push({
    label: 'Grade',
    value: [win.profile ? `profile ${win.profile}` : null, win.cm ? `content mapping ${win.cm}` : null]
      .filter(Boolean)
      .join(' · '),
    note: `${appName()} tone maps from L1; the trims are for screens that play Dolby Vision themselves`,
    why: toneWhy(),
  });
  const groups: StatGroup[] = [{ heading: 'This frame', rows: now }];
  const trims = (heading: string, list: DvTrim[] | undefined) => {
    if (!list || list.length === 0) return;
    groups.push({
      heading,
      rows: list.map((t) => ({
        label: `${t.target} nits`,
        value: trimWords(t),
        note: `the grader’s adjustment for a ${t.target}-nit screen, as a change from neutral`,
        why: toneWhy(),
      })),
    });
  };
  trims('Trims (L2)', frame.l2);
  trims('Trims (L8)', frame.l8);
  return groups;
}
