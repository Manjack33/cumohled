/**
 * Which episodes the title page's watched marks reach: the ones held, and every
 * other one that has aired (the same rules as work_watched.rs).
 */
import type { Episode } from './api';

type Marked = Pick<Episode, 'season' | 'file_path' | 'air_date' | 'watched'>;

/** Today as TMDB writes a date, in local time. */
export function today(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** With a file, or out: an episode with no date is taken as out. */
export function isMarkable(episode: Marked, day: string): boolean {
  return !!episode.file_path || !episode.air_date || episode.air_date <= day;
}

/** What "the whole show" is watched by: specials only when there is nothing else. */
export function wholeShow<T extends Marked>(episodes: T[], day: string): T[] {
  const list = episodes.filter((e) => isMarkable(e, day) && (e.season > 0 || e.file_path));
  const numbered = list.filter((e) => e.season > 0);
  return numbered.length > 0 ? numbered : list;
}

/** Whether a set of episodes shows as watched; none of them does not. */
export function allWatched(episodes: Marked[]): boolean {
  return episodes.length > 0 && episodes.every((e) => e.watched);
}
