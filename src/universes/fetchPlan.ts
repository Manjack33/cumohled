/**
 * Background fetch of a universe's posters and details: which works still need
 * their title row, in what batches, and whether the universe was opened before
 * at its present version.
 */
import { getSetting, setSetting } from '../metadata/api';
import type { UniverseItem } from './types';

/** TMDB key shared by an item and its title row: `movie:ID` or `tv:ID` (seasons share their show). */
export const tmdbKey = (type: 'movie' | 'tv', id: number | string) => `${type}:${id}`;

/**
 * Batches of at most `limit` items that still need fetching, in the order given.
 * `cached` holds TMDB keys (`tmdbKey`) whose title row already exists. A work
 * is planned once however many items point at it (seasons of one show, the
 * same movie in two groups).
 */
export function planFetch(items: UniverseItem[], cached: Set<string>, limit: number): UniverseItem[][] {
  const size = Math.max(1, Math.floor(limit));
  const seen = new Set<string>();
  const batches: UniverseItem[][] = [];
  for (const item of items) {
    const key = tmdbKey(item.tmdb.type, item.tmdb.id);
    if (cached.has(key) || seen.has(key)) continue;
    seen.add(key);
    const last = batches[batches.length - 1];
    if (last && last.length < size) last.push(item);
    else batches.push([item]);
  }
  return batches;
}

const openedKey = (universeId: string) => `universe_opened:${universeId}`;

/**
 * Whether the universe was opened (and its works fetched) before, at this
 * version of its preset or a later one: a version raised for works added
 * fetches again, and only those still without a row. The stored value is the
 * version; the earlier flag '1' reads as version 1.
 */
export async function wasOpened(universeId: string, version: number): Promise<boolean> {
  try {
    return Number(await getSetting(openedKey(universeId))) >= version;
  } catch {
    return false;
  }
}

export async function markSeen(universeId: string, version: number): Promise<void> {
  await setSetting(openedKey(universeId), String(version));
}
