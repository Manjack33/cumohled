/**
 * What a poster says about watching it.
 *
 * Nothing on Home or in a grid used to say whether you had seen something, so
 * picking a film meant opening it to find out. Now: a tick when it is done, a
 * thin bar under a film you are part-way through, and for a show, how many of
 * the episodes held have been watched.
 */
import type { Title } from './api';
import type { SeasonRange } from '../universes/types';

export interface PosterState {
  watched: boolean;
  /** 0–1, for a started film. */
  progress: number | null;
  /** The corner badge text (`3/10`, or `10` with none watched), or null for none. */
  badge: string | null;
}

/** Under this is a stray press, over the upper one is effectively finished. */
const MIN_PROGRESS = 0.01;
const MAX_PROGRESS = 0.94;

/** `seasons` narrows a series' counts to those seasons (a universe's season item). */
export function posterState(title: Title, seasons?: SeasonRange): PosterState {
  if (title.kind === 'series') {
    if (seasons) {
      const counts = (title.seasons ?? []).filter((s) => s.season >= seasons.from && s.season <= seasons.to);
      const owned = counts.reduce((n, s) => n + s.owned, 0);
      const seen = counts.reduce((n, s) => n + s.watched, 0);
      return countState(owned, seen, owned > 0 && seen >= owned);
    }
    return countState(title.episodes_owned || title.file_count, title.episodes_watched, title.watched);
  }
  const p = title.progress;
  const progress =
    !title.watched && p !== null && p >= MIN_PROGRESS && p < MAX_PROGRESS ? p : null;
  return { watched: title.watched, progress, badge: null };
}

/** A tile that stands for several things (episodes, a series' films): the tick, or a count. */
export function countState(owned: number, seen: number, watched: boolean): PosterState {
  // All watched: the tick says it, no count beside it.
  if (watched) return { watched: true, progress: null, badge: null };
  const badge = owned <= 0 ? null : seen > 0 ? `${seen}/${owned}` : String(owned);
  return { watched: false, progress: null, badge };
}

/** How many seasons of a series the library holds; specials (season 0) are not one. */
export function seasonCount(title: Pick<Title, 'seasons'>): number {
  return (title.seasons ?? []).filter((s) => s.season > 0 && s.owned > 0).length;
}

const TMDB_ORIGINAL = 'https://image.tmdb.org/t/p/original/';

/**
 * The address to fetch a TMDB poster from when it is not cached yet, at a
 * size the screen can use. The library keeps the original's address, and an
 * original is 2000×3000 — on a card a hundred and fifty pixels wide, during a
 * first scan, before the artwork stage has stored the smaller copy
 * (artwork.rs, `rendition`). Any other address is returned as it is.
 */
export function sizedPoster(url: string | null, size: 'w500' | 'w780'): string | null {
  return url?.startsWith(TMDB_ORIGINAL)
    ? `https://image.tmdb.org/t/p/${size}/${url.slice(TMDB_ORIGINAL.length)}`
    : url;
}
