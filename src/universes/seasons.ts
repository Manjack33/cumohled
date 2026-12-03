/** Season items of a universe: which seasons they stand for, in words, and where their page opens. */
import { t } from '../i18n';
import type { SeasonRange, UniverseItem } from './types';

/** The seasons a universe item stands for; undefined for a film or a whole series. */
export function seasonRangeOf(item: Pick<UniverseItem, 'kind' | 'season' | 'seasonTo'>): SeasonRange | undefined {
  if (item.kind !== 'season' || item.season === undefined) return undefined;
  return { from: item.season, to: item.seasonTo ?? item.season };
}

/** `Season 2` or `Season 3 – Season 5`, in the language shown. */
export function seasonRangeText({ from, to }: SeasonRange): string {
  return from === to ? t('universes.item.season', { n: from }) : t('universes.item.seasonRange', { from, to });
}

/**
 * The season a page opened from a universe item starts on: the first season of
 * the range with an episode held and not watched, else the first of the range
 * the page lists. Undefined when it lists none of them.
 */
export function openingSeason(
  episodes: { season: number; file_path: string | null; watched: boolean }[],
  from: number,
  to: number = from
): number | undefined {
  const inRange = episodes.filter((e) => e.season >= from && e.season <= to);
  const waiting = inRange.filter((e) => e.file_path && !e.watched);
  const pool = waiting.length > 0 ? waiting : inRange;
  return pool.length > 0 ? Math.min(...pool.map((e) => e.season)) : undefined;
}
