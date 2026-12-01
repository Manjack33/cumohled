/**
 * A 3D film shown in 2D: the left eye, full size, at the film's own shape
 * (notes/3D.md, phase 1; which files are 3D is `library/stereo.ts`'s to say).
 *
 * A side-by-side or top-and-bottom file holds both eyes in one picture; shown
 * as stored, a 2D screen gets two squashed pictures. mpv cuts out one eye on
 * the graphics card — `video-crop`, then `video-aspect-override` for the shape
 * the eye is meant to have (a half side-by-side eye is stored at half its
 * width) — given as the whole frame's shape, which mpv applies before the
 * crop. Both are plain runtime options that mpv keeps from one file to the
 * next, so they are put on as every file starts, cleared for a 2D one.
 *
 * Measured against the filter way (`vf=lavfi=[stereo3d=sbsl:ml]`), which
 * copies every frame back from hardware decoding to the processor: see
 * HISTORY.md, "3D shown in 2D: a crop on the graphics card".
 *
 * An mpv that refuses `video-crop` (before 0.37) plays the file as stored,
 * and the details panel says so — never "shown in 2D".
 *
 * MVC (3D Blu-ray) needs nothing: mpv decodes only its base view, which is
 * the left eye in 2D already.
 */
import { fileFacts } from '../ui/badges';
import { leftEye, stereoLayoutLabel, stereoOf, type EyeView, type Stereo } from '../library/stereo';
import { mpvCommand } from './engine';
import { noteChosen } from './chosenOptions';

/** What was done for the film playing now: null for a 2D film (or an unknown one). */
export interface StereoShown {
  stereo: Stereo;
  eye: EyeView | null;
  /** The left eye is what is on screen: cropped, or MVC's base view. */
  inTwoD: boolean;
}

let shown: StereoShown | null = null;

/** The film playing now, for the details panel. */
export const stereoShown = (): StereoShown | null => shown;

/** mpv's own values for "no crop" and "the file's own shape". */
const NO_CROP = '';
const OWN_SHAPE = 'no';

async function set(name: string, value: string): Promise<void> {
  await mpvCommand('set', [name, value]);
  noteChosen(name, value === '' ? '(none)' : value);
}

/**
 * Put the crop on before `fileId` opens, or take the last film's off. Never
 * throws: a film is played whatever happens here.
 */
export async function applyStereo(fileId: number | null): Promise<StereoShown | null> {
  const facts = fileId === null ? null : await fileFacts(fileId).catch(() => null);
  const stereo = stereoOf(facts);
  const video = facts?.details?.video ?? null;
  const eye = stereo && video ? leftEye(stereo, video) : null;
  let inTwoD = stereo?.layout === 'mvc';
  try {
    if (eye) {
      await set('video-crop', eye.crop);
      await set('video-aspect-override', eye.frameAspect.toFixed(6));
      inTwoD = true;
      console.log(`3D: ${stereo?.layout} file, left eye ${eye.crop} at ${eye.aspect.toFixed(3)}`);
    } else {
      await set('video-crop', NO_CROP);
      await set('video-aspect-override', OWN_SHAPE);
    }
  } catch (e) {
    // An mpv without `video-crop`: shown as stored, and said so.
    console.warn('3D: this mpv cannot crop the picture; shown as stored', e);
    if (eye) {
      await mpvCommand('set', ['video-aspect-override', OWN_SHAPE]).catch(() => undefined);
      inTwoD = false;
    }
  }
  shown = stereo ? { stereo, eye, inTwoD } : null;
  return shown;
}

/** The details panel's line: what the file is and how it is shown. */
// i18n-ignore-start: a row of the details panel, which stays English
export function describeStereo(s: StereoShown | null): { value: string; note?: string } | null {
  if (!s) return null;
  const fromName = s.stereo.from === 'name' ? 'read from the file’s name' : undefined;
  if (s.stereo.layout === 'mvc') {
    return { value: '3D Blu-ray, shown in 2D', note: 'the base view; the second view is not decoded' };
  }
  const layoutWords = stereoLayoutLabel(s.stereo, s.eye).toLowerCase();
  if (s.inTwoD) {
    return {
      value: '3D film, shown in 2D (left eye)',
      note: [layoutWords, fromName].filter(Boolean).join(' · ') || undefined,
    };
  }
  const layout = s.eye ? '' : ` (${layoutWords})`;
  return {
    value: `3D film${layout}, shown as stored`,
    note: [fromName, s.eye ? 'this mpv cannot cut out one eye' : 'no 2D view for this layout']
      .filter(Boolean)
      .join(' · '),
  };
}
// i18n-ignore-end
