/**
 * "Two things need ffmpeg": the notice on Home, and the line on a title's page.
 *
 * ffmpeg is a program Skrin does not include (it ships nothing and downloads
 * nothing itself) — the person installs it — and two of its best features
 * quietly depend on it:
 * the picture and sound details on a title's page, and Skrin's own intro and
 * credits detection. Without it both are simply absent, and nothing anywhere
 * says why. Settings has always said so, but only to someone who went looking.
 *
 * Like the equipment notice it is one quiet line in the flow of Home, and "OK"
 * is for good: someone who does not want the extras is not asked again.
 *
 * Where Skrin cannot run programs at all (Android, `runs_programs`), ffmpeg
 * is never missing: there is nothing anyone could install, so nothing says so.
 */
import { useEffect, useState } from 'react';
import { capabilitiesNow, loadCapabilities } from '../capabilities';
import { ffmpegStatus, FFMPEG_PATH_KEY } from '../library/api';
import { getSetting, setSetting } from '../metadata/api';
import { t } from '../i18n';

export const FFMPEG_NOTICE_DISMISSED_KEY = 'ffmpeg_notice_dismissed';

export const FFMPEG_DOWNLOAD_URL = 'https://ffmpeg.org/download.html';

/**
 * "Found ffmpeg at ffmpeg." was said when it was found by name on the PATH:
 * a bare name is where the system looked, not a place.
 */
export function ffmpegFoundWords(resolved: string): string {
  return /[\\/]/.test(resolved)
    ? t('home.ffmpeg.foundAt', { path: resolved })
    : t('home.ffmpeg.foundOnPath');
}

/** Whether Home should say so: ffmpeg cannot be found, and it was not waved away. */
export function ffmpegNoticeWanted(available: boolean, dismissed: boolean): boolean {
  return !available && !dismissed;
}

/** Whether the configured ffmpeg cannot be run. A failed check is not "missing". */
export async function ffmpegMissing(): Promise<boolean> {
  await loadCapabilities();
  if (!capabilitiesNow()?.runs_programs) return false;
  const configured = ((await getSetting(FFMPEG_PATH_KEY)) ?? '').trim();
  const status = await ffmpegStatus(configured);
  return !status.available;
}

export async function readFfmpegNotice(): Promise<boolean> {
  const dismissed = await getSetting(FFMPEG_NOTICE_DISMISSED_KEY).catch(() => null);
  return ffmpegNoticeWanted(!(await ffmpegMissing()), Boolean(dismissed));
}

/**
 * For a title's page: whether to say why its picture and sound details are
 * missing. Asked each time a page opens (one quick `-version`), so installing
 * ffmpeg takes effect without restarting Skrin.
 */
export function useFfmpegMissing(): boolean {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let live = true;
    ffmpegMissing()
      .then((m) => live && setMissing(m))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return missing;
}

export const dismissFfmpegNotice = () => setSetting(FFMPEG_NOTICE_DISMISSED_KEY, 'yes');

const VIDEO_FORMATS: Record<string, string> = { hevc: 'HEVC', h264: 'H.264' };
const SOUND_FORMATS: Record<string, string> = {
  eac3: 'E-AC-3',
  ac3: 'AC-3',
  dts: 'DTS',
  truehd: 'TrueHD',
};

function list(words: string[]): string {
  return words.length < 2
    ? words.join('')
    : t('common.listOr', { rest: words.slice(0, -1).join(', '), last: words[words.length - 1] });
}

/**
 * What an ffmpeg that runs but cannot decode some formats costs, in words
 * (`ffmpeg_lacks`, ffmpeg.rs) — or null when it lacks nothing Skrin uses.
 *
 * Each consequence is what the code does with such a file: the picture
 * measurement and the black-frame search decode video (aspect.rs, ffmpeg.rs
 * `black_periods`), HDR10+ and Dolby Vision's extra layer are read from
 * decoded frames (probe.rs), and listening decodes the first sound track
 * (analyse.rs). The rest of a title's page comes from the file's headers.
 */
export function ffmpegLacksWords(lacks: string[]): string | null {
  const video = lacks.map((f) => VIDEO_FORMATS[f]).filter(Boolean);
  const sound = lacks.map((f) => SOUND_FORMATS[f]).filter(Boolean);
  if (video.length === 0 && sound.length === 0) return null;
  const formats = [
    ...(video.length > 0 ? [t('home.ffmpeg.video', { formats: list(video) })] : []),
    ...(sound.length > 0 ? [t('home.ffmpeg.sound', { formats: list(sound) })] : []),
  ];
  const costs = [
    ...(video.length > 0 ? [t('home.ffmpeg.costVideo', { formats: list(video) })] : []),
    ...(sound.length > 0 ? [t('home.ffmpeg.costSound', { formats: list(sound) })] : []),
  ];
  return t('home.ffmpeg.lacks', {
    formats: list(formats),
    costs: costs.reduce((first, second) => t('home.ffmpeg.andAlso', { first, second })),
  });
}
