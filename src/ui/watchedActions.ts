/**
 * Watched, changed from a tile (its tick, OK held, the right button).
 *
 * One store for the whole interface: a work being marked takes no second press
 * until the screens have read it again, so two quick presses cannot leave a
 * show half one way; what fails is said in one short line (WatchedNote.tsx);
 * and every screen showing the work hears that it changed.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { setTitleWatched } from '../player/api';
import { loadProviderKeys, prepareTitle } from '../metadata/match';
import type { SeasonRange, UniverseItem } from '../universes/types';
import { seasonRangeOf } from '../universes/seasons';
import type { Title } from './api';
import { userError } from './errors';
import { t } from '../i18n';

type Reread = () => void | Promise<unknown>;

const rereads = new Set<Reread>();
const busy = new Set<string>();
let note: string | null = null;
const noteListeners = new Set<() => void>();

function say(next: string | null) {
  note = next;
  for (const listener of noteListeners) listener();
}

/** The line to show, or null. */
export const watchedNote = () => note;
export const clearWatchedNote = () => say(null);

export function useWatchedNote(): string | null {
  return useSyncExternalStore((listener) => {
    noteListeners.add(listener);
    return () => noteListeners.delete(listener);
  }, watchedNote);
}

/** Be told when watched was changed from a tile, to read it again. */
export function onWatchedChanged(reread: Reread): () => void {
  rereads.add(reread);
  return () => rereads.delete(reread);
}

export function useWatchedChanged(reread: Reread): void {
  const latest = useRef(reread);
  useEffect(() => {
    latest.current = reread;
  });
  useEffect(() => onWatchedChanged(() => latest.current()), []);
}

async function once(key: string, name: string, change: () => Promise<void>): Promise<void> {
  if (busy.has(key)) return;
  busy.add(key);
  say(null);
  try {
    await change();
  } catch (e) {
    say(t('home.watched.error', { title: name, error: userError(e) }));
  } finally {
    // After a failure too: part of a series of films may have been marked.
    await Promise.allSettled([...rereads].map(async (reread) => reread()));
    busy.delete(key);
  }
}

/** A library tile: the film, or the episodes held of a show. `shown` is what the tile says now. */
export function toggleTitleWatched(title: Title, shown: boolean): Promise<void> {
  return once(`title:${title.id}`, title.title, async () => {
    await setTitleWatched(title.id, { includeUnowned: false }, !shown);
  });
}

/** A film series' tile: every film of it. */
export function toggleFilmsWatched(
  series: { id: string; title: string; films: Title[] },
  shown: boolean
): Promise<void> {
  return once(`films:${series.id}`, series.title, async () => {
    for (const film of series.films) {
      await setTitleWatched(film.id, { includeUnowned: false }, !shown);
    }
  });
}

/** The title row of a work, fetched and stored: needs a key and a connection. */
async function fetchRow(item: UniverseItem): Promise<number> {
  const keys = await loadProviderKeys();
  if (!keys.tmdb) throw new Error(t('library.fix.advice.noKey'));
  return prepareTitle('tmdb', String(item.tmdb.id), item.tmdb.type === 'tv', keys);
}

/**
 * A universe's tile, or one of "what to watch before": the work, files or none,
 * and of a show the tile's own seasons. `row` is its title row, if there is one.
 */
export function toggleWorkWatched(
  item: UniverseItem,
  row: Title | null,
  name: string,
  shown: boolean
): Promise<void> {
  const seasons: SeasonRange | undefined = seasonRangeOf(item);
  const opts = { ...(seasons && { from: seasons.from, to: seasons.to }), includeUnowned: true };
  const key = `work:${item.tmdb.type}:${item.tmdb.id}:${seasons?.from ?? ''}:${seasons?.to ?? ''}`;
  return once(key, name, async () => {
    const id = row?.id ?? (await fetchRow(item));
    if ((await setTitleWatched(id, opts, !shown)) > 0 || shown) return;
    // A row kept without its episode list: fetch it, and mark again.
    if (row && (await setTitleWatched(await fetchRow(item), opts, true)) > 0) return;
    say(t('home.watched.nothing', { title: name }));
  });
}
