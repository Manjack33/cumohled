/**
 * The lines a title's page adds under its overview (details page round 1):
 * who made it, whether a show goes on, and what the file is. Each from what
 * TMDB or the file says; with nothing known the line is left out, never
 * guessed — a title with no credits has no credits line at all.
 */
import type { About } from './api';
import type { FileFacts } from './badges';
import { formatBytes } from './format';
import { languageName } from '../player/language';
import { formatDate } from '../i18n/format';
import { t } from '../i18n';

/** "Directed by A and B", "Written by C", or for a show "Created by D". */
export function creditLines(about: About, kind: string): string[] {
  const list = (names: string[]) =>
    names.length <= 1
      ? names.join('')
      : t('common.listAnd', { rest: names.slice(0, -1).join(', '), last: names[names.length - 1] });
  const lines: string[] = [];
  if (about.directors.length > 0) {
    lines.push(
      t(kind === 'series' ? 'detail.created' : 'detail.directed', { names: list(about.directors) })
    );
  }
  if (about.writers.length > 0) lines.push(t('detail.written', { names: list(about.writers) }));
  return lines;
}

/** TMDB's `YYYY-MM-DD` as a date in the system's words: "12 Nov 2026". */
function dateWords(day: string): string | null {
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return null;
  return formatDate(new Date(y, m - 1, d), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * A show's state: "Ended", "Season 3 airs 12 Nov 2026", "S2 E5 airs …".
 * `today` is `YYYY-MM-DD`. A date already past says nothing about the next
 * one (the scan fetches the show again for it), so it is not shown.
 */
export function showStatusLine(about: About, today: string): string | null {
  const status = about.show_status;
  const date = about.next_air_date;
  if (date && date >= today) {
    const when = dateWords(date);
    const season = about.next_air_season;
    const episode = about.next_air_episode;
    if (when && season && episode === 1) return t('detail.seasonAirs', { season, when });
    if (when && season && episode) return t('detail.episodeAirs', { season, episode, when });
    if (when) return t('detail.nextAirs', { when });
  }
  switch (status) {
    case 'Ended':
      return t('detail.ended');
    case 'Canceled':
      return t('detail.cancelled');
    case 'Returning Series':
      return t('detail.returning');
    case 'In Production':
    case 'Planned':
    case 'Pilot':
      return t('detail.production');
    default:
      return null;
  }
}

/** Today as TMDB writes dates, in the system's own time zone. */
export function todayString(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The seconds left to watch: the runtime, less where Play would resume. */
export function secondsLeft(
  runtimeMins: number | null,
  resumeAt: number | null,
  resumeShare: number | null
): number | null {
  if (!runtimeMins) return null;
  const total = runtimeMins * 60;
  if (resumeAt !== null) return Math.max(0, total - resumeAt);
  if (resumeShare !== null) return Math.max(0, total * (1 - resumeShare));
  return total;
}

/** One line of the file's details: a heading and what the file says. */
export interface FileInfoRow {
  heading: string;
  value: string;
}

/** Each language once, named, in the file's order; unknowns left out. */
function languages(codes: (string | null)[]): string {
  const names: string[] = [];
  for (const code of codes) {
    const name = languageName(code);
    if (name && !names.includes(name)) names.push(name);
  }
  return names.join(', ');
}

/** The container as a person names it: ffprobe's `matroska,webm` is MKV. */
function containerWords(container: string | null, extension: string): string {
  const ext = extension.replace(/^\./, '').toUpperCase();
  if (!container) return ext;
  if (container.startsWith('matroska')) return 'Matroska (MKV)'; // i18n-ignore: a format's name
  if (container.startsWith('mov,mp4')) return ext === 'MOV' ? 'QuickTime (MOV)' : 'MPEG-4 (MP4)'; // i18n-ignore: formats' names
  if (container === 'mpegts') return t('detail.info.transport', { ext });
  if (container === 'avi') return 'AVI';
  return ext || container;
}

/** The file's details, as the expandable File info lists them. */
export function fileInfoRows(facts: FileFacts): FileInfoRow[] {
  const rows: FileInfoRow[] = [
    { heading: t('detail.info.file'), value: facts.file_name },
    { heading: t('detail.info.folder'), value: facts.parent_dir },
  ];
  if (facts.size_bytes) rows.push({ heading: t('detail.info.size'), value: formatBytes(facts.size_bytes) });
  const details = facts.details;
  rows.push({ heading: t('detail.info.container'), value: containerWords(details?.container ?? null, facts.extension) });
  if (details?.bit_rate) {
    rows.push({ heading: t('detail.info.bitrate'), value: `${(details.bit_rate / 1_000_000).toFixed(1)} Mb/s` });
  }
  const audio = languages(details?.audio.map((a) => a.language) ?? []);
  if (audio) rows.push({ heading: t('detail.info.audio'), value: audio });
  const subtitles = languages(details?.subtitles.map((s) => s.language) ?? []);
  if (subtitles) rows.push({ heading: t('detail.info.subtitles'), value: subtitles });
  return rows;
}
