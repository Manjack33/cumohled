/**
 * Watched, changed from a tile (its tick, OK held, the right button).
 *
 * One store for the whole interface: a work being marked takes no second press
 * until the screens have read it again, so two quick presses cannot leave a
 * show half one way; what fails is said in one short line (WatchedNote.tsx);
 * and every screen showing the work hears that it changed.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { setEpisodeWatched, setTitleWatched } from '../player/api';
import { loadProviderKeys, prepareTitle } from '../metadata/match';
import type { ReleaseEntry } from '../metadata/releases';
import type { SeasonRange, UniverseItem } from '../universes/types';
import { seasonRangeOf } from '../universes/seasons';
import type { OtherFilm, Title } from './api';
import { userError } from './errors';
import { releaseKey } from './releaseWords';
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
async function fetchRow(tmdbId: string, isSeries: boolean): Promise<number> {
  const keys = await loadProviderKeys();
  if (!keys.tmdb) throw new Error(t('library.fix.advice.noKey'));
  return prepareTitle('tmdb', tmdbId, isSeries, keys);
}

/** A film of a film series not held: by its title row, fetched first where it has none. */
export function toggleFilmWatched(film: OtherFilm, shown: boolean): Promise<void> {
  return once(`film:${film.tmdb_id}`, film.title, async () => {
    const id = film.title_id ?? (await fetchRow(film.tmdb_id, false));
    if ((await setTitleWatched(id, { includeUnowned: true }, !shown)) === 0 && !shown) {
      say(t('home.watched.nothing', { title: film.title }));
    }
  });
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
  const fetch = () => fetchRow(String(item.tmdb.id), item.tmdb.type === 'tv');
  return once(key, name, async () => {
    const id = row?.id ?? (await fetch());
    if ((await setTitleWatched(id, opts, !shown)) > 0 || shown) return;
    // A row kept without its episode list: fetch it, and mark again.
    if (row && (await setTitleWatched(await fetch(), opts, true)) > 0) return;
    say(t('home.watched.nothing', { title: name }));
  });
}

/**
 * A tile of the release lists, which only ever marks: what is listed is not
 * watched. Of a show the episodes the tile stands for, one by one; a film by
 * its title row, fetched first where it has none.
 */
export function markReleaseWatched(entry: ReleaseEntry): Promise<void> {
  const key = `release:${releaseKey(entry)}:${entry.from?.season ?? ''}:${entry.from?.episode ?? ''}`;
  return once(key, entry.title, async () => {
    if (entry.kind === 'series') {
      // A show listed always has its row.
      if (entry.title_id === null) return;
      for (const { season, episode } of entry.episodes) {
        await setEpisodeWatched(entry.title_id, season, episode, true);
      }
      return;
    }
    const id = entry.title_id ?? (await fetchRow(entry.tmdb_id, false));
    if ((await setTitleWatched(id, { includeUnowned: true }, true)) === 0) {
      say(t('home.watched.nothing', { title: entry.title }));
    }
  });
}
