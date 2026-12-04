/** What an entry of the release lists (metadata/releases.ts) is called on screen, and the keys it goes by. */
import type { ReleaseEntry } from '../metadata/releases';
import { seasonRangeText } from '../universes/seasons';
import { t } from '../i18n';
import { formatDate } from '../i18n/format';

/** `Season 2 E3`, `Season 2 E1–E8` or `Season 2 – Season 3`; null for a film. */
export function releaseRange({ from, to }: Pick<ReleaseEntry, 'from' | 'to'>): string | null {
  if (!from || !to) return null;
  if (from.season !== to.season) return seasonRangeText({ from: from.season, to: to.season });
  return from.episode === to.episode
    ? t('home.release.episode', { season: from.season, episode: from.episode })
    : t('home.release.episodes', { season: from.season, from: from.episode, to: to.episode });
}

/** An entry's key within its list: films and shows are numbered apart. */
export const releaseKey = (entry: Pick<ReleaseEntry, 'kind' | 'tmdb_id'>) => `${entry.kind}:${entry.tmdb_id}`;

/** `2026-12-04` as the app's language writes a date. */
export function releaseDate(date: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!parts) return date;
  const [, year, month, day] = parts.map(Number);
  // From its parts: read as a string it would be midnight in Greenwich.
  return formatDate(new Date(year, month - 1, day), { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The focus key of an episode's row on a title's page opened on that episode. */
export const detailEpisodeKey = (season: number, episode: number) => `detail-episode:${season}:${episode}`;

/** The name a list in Settings starts its focus keys with, and remembers its page size under. */
export const releaseListName = (list: 'fresh' | 'missing') => `settings-releases-${list}`;

/** The show/hide button of that list's bar (PagedList.tsx): where Home's heading lands. */
export const releaseListKey = (list: 'fresh' | 'missing') => `${releaseListName(list)}-toggle`;
