import type { Title } from '../ui/api';
import type { UniverseItem } from './types';

/** Whether the library holds a universe item. */
export type ItemState = { kind: 'owned'; titleId: number } | { kind: 'missing' };

const MISSING: ItemState = { kind: 'missing' };

/**
 * State of every item, keyed by item id (the same work in two groups has one id and so one state).
 * An item is owned when a TMDB-matched title of the same type has files; a season item (also a
 * range of seasons, `seasonTo`) shares its series' state, so a range is owned when the library
 * holds the series with files (at least one of its seasons), as a single season is. A title without files (a row made only to show details) counts as missing.
 * One pass over the titles and one over the items, so it is cheap to call once per library change.
 */
export function computeStates(items: UniverseItem[], titles: Title[]): Map<string, ItemState> {
  const owned = { movie: new Map<number, number>(), tv: new Map<number, number>() };
  for (const t of titles) {
    if (t.provider !== 'tmdb' || t.file_count <= 0) continue;
    const id = Number(t.provider_id);
    if (!Number.isInteger(id)) continue;
    const byId = t.kind === 'movie' ? owned.movie : t.kind === 'series' ? owned.tv : null;
    if (byId && !byId.has(id)) byId.set(id, t.id);
  }
  const states = new Map<string, ItemState>();
  for (const item of items) {
    const titleId = owned[item.tmdb.type].get(item.tmdb.id);
    states.set(item.id, titleId === undefined ? MISSING : { kind: 'owned', titleId });
  }
  return states;
}
