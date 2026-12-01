/**
 * Automatic subtitle timing (round 10, notes/SUBTITLE-TIMING.md option A):
 * the typed side of `src-tauri/src/sub_timing.rs`, and what the player says
 * about what it found. The check compares when a subtitle file shows its
 * lines with when people speak (or with a subtitle built into the film) in
 * short stretches of the film; the page applies what it found through
 * `subDelay.ts` — mpv's `sub-delay` and `sub-speed`, never the file.
 *
 * Desktop only (mpv). Android has no button: PLAN.md's Android list.
 */
import { invoke } from '@tauri-apps/api/core';
import type { Track } from './engine';
import { describeSubDelay } from './subDelay';
import { isPictureSubtitle } from './tracks';
import { t } from '../i18n';
import { formatNumber } from '../i18n/format';

export type TimingOutcome = 'fixed' | 'in_time' | 'other_cut' | 'unsure' | 'too_short' | 'no_lines';

export interface TimingFinding {
  outcome: TimingOutcome;
  /** mpv's `sub-delay`, seconds; positive shows the lines later. */
  delay_secs: number;
  /** mpv's `sub-speed`; 1 when the speed is right. */
  speed: number;
  /** The frame rates behind `speed`: the subtitle's release, the film. */
  from_fps: number;
  to_fps: number;
  agree: number;
  usable: number;
  checks: number;
  /** 'speech', 'subtitles' (a built-in one) or 'both'. */
  reference: string;
  millis: number;
}

/** Ask the computer to check `subtitle` (a file) against the film at `video`. */
export const checkSubTiming = (args: {
  video: string;
  subtitle: string;
  aid: number | null;
  /** The sound track has a centre channel, where the dialogue is (5.1, 7.1). */
  centre: boolean;
  reference: number | null;
  duration: number;
}) => invoke<TimingFinding>('sub_timing_check', args);

/** Whether a sound track has a centre channel; a wrong guess only costs a retry. */
export const hasCentre = (t: Track | undefined) =>
  !!t && ((t.channels ?? 0) >= 5 || /^[3567]\./.test(t.layout ?? ''));

/** A subtitle the check can time: a text file of its own, not one inside the film. */
export function timableFile(track: Track | undefined): string | null {
  if (!track?.external || !track.externalFilename) return null;
  return /\.(srt|ass|ssa|vtt)$/i.test(track.externalFilename) ? track.externalFilename : null;
}

/** A text subtitle built into the film, other than `chosen`, to compare with. */
export function builtInReference(tracks: Track[], chosen: number | null): number | null {
  const found = tracks.find(
    (t) => t.type === 'sub' && !t.external && t.id !== chosen && !isPictureSubtitle(t)
  );
  return found?.id ?? null;
}

/** The new delay in ms. */
export const findingMs = (f: TimingFinding) => Math.round(f.delay_secs * 1000);

/** After a download: worth offering only when clearly off. */
export const worthOffering = (f: TimingFinding) =>
  f.outcome === 'fixed' && (Math.abs(f.delay_secs) >= 0.3 || f.speed !== 1);

const fps = (v: number) => formatNumber(v, { maximumFractionDigits: 3, useGrouping: false });

/** "…and slowed to match the film (made for 25 fps; the film is 23.976)". */
function speedWords(f: TimingFinding): string {
  if (f.speed === 1) return '';
  return t(f.speed > 1 ? 'player.timing.slowed' : 'player.timing.spedUp', {
    from: fps(f.from_fps),
    to: fps(f.to_fps),
  });
}

const against = (f: TimingFinding) =>
  t(
    f.reference === 'subtitles'
      ? 'player.timing.againstSubs'
      : f.reference === 'both'
        ? 'player.timing.againstBoth'
        : 'player.timing.againstSpeech'
  );

/** What the panel says after a check, in full. */
export function describeFinding(f: TimingFinding): string {
  const agree = t('player.timing.agree', { agree: f.agree, n: f.checks });
  switch (f.outcome) {
    case 'fixed':
      return t('player.timing.fixed', {
        delay: describeSubDelay(findingMs(f)),
        speed: speedWords(f),
        agree,
        against: against(f),
      });
    case 'in_time':
      return t('player.timing.inTime', { agree });
    case 'other_cut':
      return t('player.timing.otherCut');
    case 'too_short':
      return t('player.timing.tooShort');
    case 'no_lines':
      return t('player.timing.noLines');
    default:
      return t('player.timing.unsure');
  }
}

/** The offer after a download: "These subtitles look 2.3 s late." */
export function describeOffer(f: TimingFinding): string {
  const s = formatNumber(Math.abs(f.delay_secs), { maximumFractionDigits: 1, useGrouping: false });
  // Positive delay moves them later, so they came early.
  const off =
    f.delay_secs >= 0.3
      ? t('player.timing.early', { s })
      : f.delay_secs <= -0.3
        ? t('player.timing.late', { s })
        : null;
  const drift = f.speed !== 1 ? t('player.timing.otherRate') : null;
  const what =
    off && drift ? t('common.and', { first: off, second: drift }) : (off ?? drift ?? '');
  return t('player.timing.offer', { what });
}
