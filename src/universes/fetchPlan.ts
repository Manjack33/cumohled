/**
 * Background fetch of a universe's posters and details: which works still need
 * their title row, in what batches, and whether the universe was opened before
 * with the works it has now.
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

/**
 * Which works a list holds, whatever their order and however often each is
 * listed: a short text that changes when one is added or removed (FNV-1a).
 */
export function fingerprint(items: UniverseItem[]): string {
  const keys = [...new Set(items.map((i) => tmdbKey(i.tmdb.type, i.tmdb.id)))].sort();
  let hash = 0x811c9dc5;
  for (const char of keys.join(',')) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return `works-${keys.length}-${hash.toString(16)}`;
}

const openedKey = (universeId: string) => `universe_opened:${universeId}`;

/**
 * Whether the universe was opened (and its works fetched) before with these
 * works (`fingerprint`): works added, by a new preset or by the user, fetch
 * again, and only those still without a row. A value stored by an earlier
 * build (the preset's version) matches nothing, so it is checked once more.
 */
export async function wasOpened(universeId: string, print: string): Promise<boolean> {
  try {
    return (await getSetting(openedKey(universeId))) === print;
  } catch {
    return false;
  }
}

export async function markSeen(universeId: string, print: string): Promise<void> {
  await setSetting(openedKey(universeId), print);
}
