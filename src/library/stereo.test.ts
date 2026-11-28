import { describe, expect, it } from 'vitest';
import { leftEye, stereoFromName, stereoLayoutLabel, stereoOf, type Stereo } from './stereo';
import type { FileFacts, VideoDetails } from '../ui/badges';

function video(width: number, height: number, stereo: VideoDetails['stereo'] = null): VideoDetails {
  return {
    stream_index: 0,
    codec: 'h264',
    profile: 'High',
    width,
    height,
    bit_depth: 8,
    frame_rate: 24,
    interlaced: false,
    aspect_ratio: width / height,
    transfer: 'sdr',
    hdr10_plus: false,
    dolby_vision: null,
    mastering_peak_nits: null,
    max_cll: null,
    max_fall: null,
    stereo,
  };
}

function facts(v: VideoDetails | null, fileName = 'Film (2010).mkv'): FileFacts {
  return {
    details: v
      ? { container: 'matroska,webm', duration_secs: 60, bit_rate: null, video: v, audio: [], subtitles: [] }
      : null,
    picture_aspect: null,
    picture_aspect_alt: null,
    file_name: fileName,
    parent_dir: 'D:\\Movies',
    extension: 'mkv',
    root_path: 'D:\\Movies',
  };
}

const sbs = (half: boolean | null = null, inverted = false): Stereo => ({
  layout: 'sbs',
  inverted,
  half,
  from: 'file',
});

describe('stereoFromName', () => {
  it('reads the layouts release names use', () => {
    const read = (n: string) => {
      const s = stereoFromName(n);
      return s && [s.layout, s.half];
    };
    expect(read('Film.2010.1080p.BluRay.HSBS.x264')).toEqual(['sbs', true]);
    expect(read('Film 2010 3D H-SBS 1080p')).toEqual(['sbs', true]);
    expect(read('Film.2010.3D.Half-SBS.mkv')).toEqual(['sbs', true]);
    expect(read('Film.2010.FSBS.mkv')).toEqual(['sbs', false]);
    expect(read('Film.2010.3D.HOU.mkv')).toEqual(['tab', true]);
    expect(read('Film.2010.3D.H-TAB.mkv')).toEqual(['tab', true]);
    expect(read('Film.2010.Full-OU.mkv')).toEqual(['tab', false]);
    expect(read('Film.2010.3D.SBS.mkv')).toEqual(['sbs', null]);
    expect(read('Film.2010.3D.OU.mkv')).toEqual(['tab', null]);
  });

  it('takes nothing from a bare 3D, an OU without 3D, or a word that only contains a tag', () => {
    expect(stereoFromName('Step Up 3D (2010).mkv')).toBeNull();
    expect(stereoFromName('Ou est passé.2010.mkv')).toBeNull();
    expect(stereoFromName('Tabsbsx.2010.mkv')).toBeNull();
    expect(stereoFromName('Film.2010.Auro-3D.mkv')).toBeNull();
  });
});

describe('stereoOf', () => {
  it('trusts the file’s own tag first', () => {
    const s = stereoOf(facts(video(1920, 1080, { layout: 'sbs', inverted: false })));
    expect(s).toEqual({ layout: 'sbs', inverted: false, half: null, from: 'file' });
  });

  it('takes half or full from the name only when it names the file’s own layout', () => {
    const tagged = video(1920, 1080, { layout: 'sbs', inverted: false });
    expect(stereoOf(facts(tagged, 'Film.2010.FSBS.mkv'))?.half).toBe(false);
    expect(stereoOf(facts(tagged, 'Film.2010.HOU.mkv'))).toMatchObject({ layout: 'sbs', half: null });
  });

  it('falls back to the name only when the file says nothing', () => {
    expect(stereoOf(facts(video(1920, 1080), 'Film.2010.HSBS.mkv'))).toMatchObject({
      layout: 'sbs',
      from: 'name',
    });
    // Not read at all (no ffprobe): the name is all there is.
    expect(stereoOf(facts(null, 'Film.2010.HSBS.mkv'))?.from).toBe('name');
  });

  it('says nothing for a 2D file with a plain name', () => {
    expect(stereoOf(facts(video(1920, 1080), 'Step Up 3D (2010).mkv'))).toBeNull();
    expect(stereoOf(null)).toBeNull();
  });
});

describe('leftEye', () => {
  it('shows a half side-by-side eye at the film’s own shape', () => {
    expect(leftEye(sbs(), video(1920, 1080))).toEqual({
      crop: '960x1080+0+0',
      aspect: (960 * 2) / 1080,
      // mpv applies the override to the whole frame, before the crop: twice as wide.
      frameAspect: (2 * 1920) / 1080,
      half: true,
    });
    // A scope film: 960×800 per eye is 2.4 once stretched back.
    expect(leftEye(sbs(), video(1920, 800))?.aspect).toBeCloseTo(2.4);
  });

  it('keeps a full side-by-side eye as it is', () => {
    expect(leftEye(sbs(), video(3840, 1080))).toEqual({
      crop: '1920x1080+0+0',
      aspect: 1920 / 1080,
      frameAspect: 3840 / 1080,
      half: false,
    });
  });

  it('finds the left eye on the right when the right eye comes first', () => {
    expect(leftEye(sbs(null, true), video(1920, 1080))?.crop).toBe('960x1080+960+0');
  });

  it('crops top and bottom, half and full', () => {
    const tab = (half: boolean | null = null): Stereo => ({ layout: 'tab', inverted: false, half, from: 'file' });
    expect(leftEye(tab(), video(1920, 1080))).toEqual({
      crop: '1920x540+0+0',
      aspect: 1920 / 540 / 2,
      frameAspect: 1920 / 540 / 4,
      half: true,
    });
    expect(leftEye(tab(), video(1920, 2160))).toEqual({
      crop: '1920x1080+0+0',
      aspect: 1920 / 1080,
      frameAspect: 1920 / 2160,
      half: false,
    });
    expect(leftEye({ ...tab(), inverted: true }, video(1920, 2160))?.crop).toBe('1920x1080+0+1080');
  });

  it('lets a name settle a shape the measure would read the other way', () => {
    // A 2.76 film, half side by side: its eye is 1.38, which reads as full.
    expect(leftEye(sbs(), video(1920, 696))?.half).toBe(false);
    expect(leftEye(sbs(true), video(1920, 696))?.aspect).toBeCloseTo(2.76, 1);
  });

  it('has nothing to crop for MVC or another layout', () => {
    expect(leftEye({ layout: 'mvc', inverted: false, half: null, from: 'file' }, video(1920, 1080))).toBeNull();
    expect(
      leftEye({ layout: 'frame alternate', inverted: false, half: null, from: 'file' }, video(1920, 1080))
    ).toBeNull();
  });
});

describe('stereoLayoutLabel', () => {
  it('names the layout and, where known, half or full', () => {
    expect(stereoLayoutLabel(sbs(), leftEye(sbs(), video(1920, 1080)))).toBe('Side by side · half');
    expect(stereoLayoutLabel({ ...sbs(), layout: 'tab' }, null)).toBe('Top and bottom');
    expect(stereoLayoutLabel({ ...sbs(), layout: 'mvc' }, null)).toBe('3D Blu-ray (MVC)');
    expect(stereoLayoutLabel({ ...sbs(), layout: 'frame alternate' }, null)).toBe('Frame alternate');
  });
});
