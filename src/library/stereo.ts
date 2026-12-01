/**
 * 3D films: which ones are, how their two eyes are stored, and how to show one
 * eye full size (notes/3D.md, phase 1).
 *
 * The file's own word first — the stream's stereo tag (Matroska `StereoMode`,
 * MP4 `st3d`) or an MVC stream, read by the probe (`probe.rs`, `Video::stereo`).
 * Only a file that says nothing falls back to its release name, the way the
 * source badge does: `HSBS`, `H-SBS`, `Half-OU`, `FSBS`, `HTAB`… A bare "3D"
 * in a name is not enough: titles hold it ("… 3D"), and it does not say how the
 * eyes are stored, so nothing could be shown differently anyway.
 *
 * Half or full: a half side-by-side eye is squeezed to half its width (a
 * 1920×1080 file holds two 960×1080 eyes, each shown 16:9). A name may say
 * which; otherwise the eye's own shape does — no film is narrower than 4:3,
 * and a half side-by-side eye of even a 2.39 film is 1.2.
 */
import type { FileFacts, VideoDetails } from '../ui/badges';
import { releaseNames } from '../ui/badges';
import { t } from '../i18n';

/** `sbs`, `tab`, `mvc`, or ffprobe's own name for another layout. */
export type StereoLayout = 'sbs' | 'tab' | 'mvc' | (string & {});

export interface Stereo {
  layout: StereoLayout;
  /** The right eye comes first: left of, or above, the left eye. */
  inverted: boolean;
  /** Half or full resolution per eye, where a name says so; else measured (`leftEye`). */
  half: boolean | null;
  /** Where it was read: the file itself, or only its release name. */
  from: 'file' | 'name';
}

// Bounded by the separators release names use, so a word inside a title
// cannot match (as in release.ts).
const EDGE = String.raw`(?:^|[\s._\-\[\]()])`;
const END = String.raw`(?=$|[\s._\-\[\]()])`;
const word = (body: string) => new RegExp(`${EDGE}(?:${body})${END}`, 'i');

const HALF_SBS = word(String.raw`h-?sbs|half[\s._-]?sbs`);
const FULL_SBS = word(String.raw`f-?sbs|full[\s._-]?sbs`);
const SBS = word('sbs');
const HALF_TAB = word(String.raw`h-?ou|h-?tab|half[\s._-]?(?:ou|tab)`);
const FULL_TAB = word(String.raw`f-?ou|f-?tab|full[\s._-]?(?:ou|tab)`);
/** "OU" and "TAB" alone are ordinary words; only beside "3D" do they mean a layout. */
const TAB = word('ou|tab');
const THREE_D = word('3d');

/** The layout a release name states, or null. */
export function stereoFromName(name: string): Stereo | null {
  const named = (layout: 'sbs' | 'tab', half: boolean | null): Stereo => ({
    layout,
    inverted: false,
    half,
    from: 'name',
  });
  if (HALF_SBS.test(name)) return named('sbs', true);
  if (FULL_SBS.test(name)) return named('sbs', false);
  if (HALF_TAB.test(name)) return named('tab', true);
  if (FULL_TAB.test(name)) return named('tab', false);
  if (SBS.test(name)) return named('sbs', null);
  if (TAB.test(name) && THREE_D.test(name)) return named('tab', null);
  return null;
}

/**
 * The file's 3D, or null for a 2D file — and for one that says nothing and
 * whose name says nothing either. Skrin never guesses.
 */
export function stereoOf(
  facts: Pick<FileFacts, 'details' | 'file_name' | 'parent_dir' | 'root_path' | 'folder_shared'> | null
): Stereo | null {
  if (!facts) return null;
  const stereo = facts.details?.video?.stereo ?? null;
  // The names (file, folder, the folder above) — the first that says anything.
  const named = releaseNames(facts)
    .map(stereoFromName)
    .find((s) => s !== null) ?? null;
  if (stereo) {
    // The file decides the layout; a name may still say half or full, if it
    // names the same layout.
    const half = named && named.layout === stereo.layout ? named.half : null;
    return { layout: stereo.layout, inverted: stereo.inverted, half, from: 'file' };
  }
  return named;
}

/** How to show the left eye alone: mpv's `video-crop` and the shape it is shown at. */
export interface EyeView {
  /** `WxH+X+Y`, mpv's `video-crop` form. */
  crop: string;
  /** Width over height the eye is shown at. */
  aspect: number;
  /**
   * mpv's `video-aspect-override` for it: the shape of the **whole** frame
   * that leaves the cut-out eye at `aspect`. mpv applies the override before
   * the crop (GOTCHAS, "`video-aspect-override` is the whole frame's shape").
   */
  frameAspect: number;
  /** Half resolution per eye — measured or named. */
  half: boolean;
}

/** An eye narrower than this, side by side, was squeezed to half its width. */
const HALF_SBS_BELOW = 1.3;
/** An eye wider than this, top and bottom, was squeezed to half its height. */
const HALF_TAB_ABOVE = 3.0;

/** The left eye of a side-by-side or top-and-bottom file; null for any other layout. */
export function leftEye(
  stereo: Stereo,
  video: Pick<VideoDetails, 'width' | 'height' | 'aspect_ratio'>
): EyeView | null {
  const { width: w, height: h } = video;
  if (!(w > 1 && h > 1)) return null;
  // The pixel's own shape, from the stored figure (which includes it).
  const pixel = video.aspect_ratio ? video.aspect_ratio / (w / h) : 1;
  if (stereo.layout === 'sbs') {
    const eyeW = Math.floor(w / 2);
    const eye = (eyeW * pixel) / h;
    const half = stereo.half ?? eye < HALF_SBS_BELOW;
    const x = stereo.inverted ? w - eyeW : 0;
    const aspect = half ? eye * 2 : eye;
    return { crop: `${eyeW}x${h}+${x}+0`, aspect, frameAspect: (aspect * w) / eyeW, half };
  }
  if (stereo.layout === 'tab') {
    const eyeH = Math.floor(h / 2);
    const eye = (w * pixel) / eyeH;
    const half = stereo.half ?? eye > HALF_TAB_ABOVE;
    const y = stereo.inverted ? h - eyeH : 0;
    const aspect = half ? eye / 2 : eye;
    return { crop: `${w}x${eyeH}+0+${y}`, aspect, frameAspect: (aspect * eyeH) / h, half };
  }
  return null;
}

/** The layout in words: `Side by side · half`, `3D Blu-ray (MVC)`, `Frame alternate`. */
export function stereoLayoutLabel(stereo: Stereo, eye: EyeView | null): string {
  const half = eye?.half ?? stereo.half;
  const size = half === null ? '' : ` · ${t(half ? 'detail.stereo.half' : 'detail.stereo.full')}`;
  if (stereo.layout === 'sbs') return `${t('detail.stereo.sbs')}${size}`;
  if (stereo.layout === 'tab') return `${t('detail.stereo.tab')}${size}`;
  if (stereo.layout === 'mvc') return '3D Blu-ray (MVC)'; // i18n-ignore: a format's name
  return stereo.layout.charAt(0).toUpperCase() + stereo.layout.slice(1);
}
