/**
 * Asking TMDB what is newly out of the shows and film series the library
 * holds.
 *
 * The lists, and what is due to be asked, are worked out from the database
 * (releases.rs). Here only the due is asked about and the answers stored. An
 * item whose request fails is not stored, so it stays due and is asked again
 * another time.
 */
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  tmdbCollectionParts,
  tmdbEpisodesOfSeasons,
  tmdbHomeDate,
  tmdbShowSummary,
  TmdbKeyRejected,
  Unreachable,
  type KnownEpisode,
  type PartInput,
  type ShowSummary,
} from './providers';
import { loadProviderKeys } from './match';
import { detailsLanguage } from './detailsLanguage';
import { yieldToPlayback } from '../library/playback';
import { withoutQueries } from '../ui/errors';
import { todayString } from '../ui/aboutTitle';

export type { KnownEpisode };

export interface EpisodeRef {
  season: number;
  episode: number;
}

export interface ReleaseEntry {
  kind: 'series' | 'movie';
  tmdb_id: string;
  /** A series always has one; a film only once a title row exists. */
  title_id: number | null;
  title: string;
  year: number | null;
  poster_url: string | null;
  poster_path: string | null;
  /** The newest date among what the entry stands for, `YYYY-MM-DD`. */
  date: string;
  /** A series' first and last episode of the entry; null for a film. */
  from: EpisodeRef | null;
  to: EpisodeRef | null;
  /** Every episode the entry stands for, without those held in between; empty for a film. */
  episodes: EpisodeRef[];
  /** A film's film series and its stored name; null for a show. */
  collection_id: string | null;
  collection_name: string | null;
}

export interface Releases {
  fresh: ReleaseEntry[];
  missing: ReleaseEntry[];
}

export interface ShowDue {
  title_id: number;
  tmdb_id: string;
  /** The language the show's stored episodes are in. */
  language: string;
  /** The stored episodes of the highest ordinary season. */
  known: KnownEpisode[];
  /** The local day TMDB was last asked about the show, `YYYY-MM-DD`. */
  last_asked_on: string;
}

export interface Due {
  shows: ShowDue[];
  /** Collection ids. */
  collections: string[];
  /** TMDB film ids whose home release is to be asked. */
  films: string[];
}

export interface CheckResult {
  errors: string[];
  /** TMDB gave no answer at all, so the check ended early. */
  unreachable?: boolean;
}

/** The newly released and the missing, from what is stored. */
export const releaseLists = (): Promise<Releases> => invoke<Releases>('release_lists');

const releaseDue = (language: string, force: boolean) => invoke<Due>('release_due', { language, force });

/**
 * The seasons of a show to fetch. A season is read when the show's last or next
 * episode is not stored with the date TMDB gives it, and when the last one
 * aired on or after `since`, the day TMDB was last asked: an episode stored in
 * advance gets its name and still only around airing. One aired on that very
 * day is so read once more, and not after. Fetched is every ordinary season
 * from the highest stored one on, or from an earlier one where such an episode
 * is in it (a season still airing behind an announced one). With nothing
 * stored, every ordinary season. Specials are never a reason.
 */
export function seasonsToFetch(summary: ShowSummary, known: KnownEpisode[], since: string): number[] {
  const ordinary = summary.seasons.filter((season) => season >= 1);
  if (known.length === 0) return ordinary;
  const highest = Math.max(...known.map((k) => k.season));
  const stored = (e: KnownEpisode) =>
    known.some((k) => k.season === e.season && k.episode === e.episode && k.air_date === e.air_date);
  const { last, next } = summary;
  const reasons: KnownEpisode[] = [];
  if (next && !stored(next)) reasons.push(next);
  // Only the highest stored season is known here, so of an earlier one the
  // date alone tells: else a finale behind an announced season would be
  // fetched at every check.
  if (last && ((last.air_date ?? '') >= since || (last.season >= highest && !stored(last)))) {
    reasons.push(last);
  }
  const seasons = reasons.map((e) => e.season).filter((season) => season >= 1);
  if (seasons.length === 0) return [];
  const from = Math.min(highest, ...seasons);
  return ordinary.filter((season) => season >= from);
}

async function checkShow(key: string, show: ShowDue): Promise<void> {
  const summary = await tmdbShowSummary(key, show.tmdb_id);
  const seasons = seasonsToFetch(summary, show.known, show.last_asked_on);
  let episodes: Awaited<ReturnType<typeof tmdbEpisodesOfSeasons>> = [];
  if (seasons.length > 0) {
    await yieldToPlayback();
    episodes = await tmdbEpisodesOfSeasons(key, show.tmdb_id, seasons, show.language);
  }
  await invoke<void>('save_show_check', {
    titleId: show.title_id,
    tmdbId: show.tmdb_id,
    status: summary.status,
    nextAirDate: summary.next?.air_date ?? '',
    nextAirSeason: summary.next?.season ?? null,
    nextAirEpisode: summary.next?.episode ?? null,
    episodes,
  });
}

async function checkCollection(key: string, collectionId: string, language: string): Promise<void> {
  const parts: PartInput[] = await tmdbCollectionParts(key, collectionId, language);
  await invoke<void>('save_collection_parts', { collectionId, language, parts });
}

async function checkFilm(key: string, tmdbId: string): Promise<void> {
  const homeDate = await tmdbHomeDate(key, tmdbId);
  await invoke<void>('save_film_home_date', { tmdbId, homeDate });
}

const said = (e: unknown) => withoutQueries(e instanceof Error ? e.message : String(e));

async function run(force: boolean): Promise<CheckResult> {
  const result: CheckResult = { errors: [] };

  /** One item; false when the rest of the check is pointless. */
  const ask = async (what: string, work: () => Promise<void>): Promise<boolean> => {
    await yieldToPlayback();
    try {
      await work();
      return true;
    } catch (e) {
      // No connection: nothing is wrong with anything, and what is stored
      // stays. A scan's other passes say so where it matters.
      if (e instanceof Unreachable) {
        console.warn('release check:', said(e));
        result.unreachable = true;
        return false;
      }
      result.errors.push(`${what}: ${said(e)}`);
      // A refused key will be refused for everything else too.
      return !(e instanceof TmdbKeyRejected);
    }
  };

  try {
    // No key, or everything kept on this computer: nothing to ask with.
    const { tmdb: key } = await loadProviderKeys();
    if (!key) return result;
    const language = await detailsLanguage();
    const due = await releaseDue(language, force);

    for (const show of due.shows) {
      if (!(await ask(show.tmdb_id, () => checkShow(key, show)))) return result;
    }
    for (const id of due.collections) {
      if (!(await ask(id, () => checkCollection(key, id, language)))) return result;
    }
    // The films stored just now may want their home release asked.
    const films = due.collections.length > 0 ? (await releaseDue(language, force)).films : due.films;
    for (const id of films) {
      if (!(await ask(id, () => checkFilm(key, id)))) return result;
    }
  } catch (e) {
    result.errors.push(said(e));
  }
  return result;
}

let several: ReadonlySet<string> = new Set();

/** The film series whose stored list has two films or more, as last read. */
export const severalSeries = () => several;

/** Reads them again from what is stored. Asks nobody; never rejects. */
export async function loadSeveralSeries(): Promise<void> {
  try {
    const ids = (await invoke<string[] | null>('several_film_series')) ?? [];
    if (ids.length === several.size && ids.every((id) => several.has(id))) return;
    several = new Set(ids);
    notify();
  } catch (e) {
    console.warn('film series: which have several could not be read', e);
  }
}

/** The same, read when first shown and again after each check. */
export function useSeveralSeries(): ReadonlySet<string> {
  const checks = useReleaseVersion();
  useEffect(() => void loadSeveralSeries(), [checks]);
  return useSyncExternalStore(subscribe, severalSeries);
}

const fetching = new Map<string, Promise<boolean>>();

async function partsIfDue(collectionId: string): Promise<boolean> {
  try {
    // No key, or everything kept on this computer: what is stored stays.
    const { tmdb: key } = await loadProviderKeys();
    if (!key) return false;
    const language = await detailsLanguage();
    if (!(await invoke<boolean>('collection_parts_due', { collectionId, language }))) return false;
    await checkCollection(key, collectionId, language);
    await loadSeveralSeries();
    return true;
  } catch (e) {
    // The page shows what is stored; it stays due and is asked another time.
    console.warn('film series:', said(e));
    return false;
  }
}

/**
 * Ask TMDB for one film series' list of films if it is not stored, over its
 * time limit or in another language: for a page showing a series the checks
 * have not reached, or do not (none of it held). True when something new was
 * stored. Never rejects.
 */
export function fetchSeriesIfDue(collectionId: string): Promise<boolean> {
  let asked = fetching.get(collectionId);
  if (!asked) {
    asked = partsIfDue(collectionId).finally(() => fetching.delete(collectionId));
    fetching.set(collectionId, asked);
  }
  return asked;
}

/** For a page showing a film series: fetch its films if due, then call `stored`. */
export function useSeriesFetch(collectionId: string | null | undefined, stored: () => void): void {
  const latest = useRef(stored);
  useEffect(() => {
    latest.current = stored;
  });
  useEffect(() => {
    if (!collectionId) return;
    let live = true;
    void fetchSeriesIfDue(collectionId).then((fresh) => {
      if (fresh && live) latest.current();
    });
    return () => {
      live = false;
    };
  }, [collectionId]);
}

let version = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** How many checks have finished since the app started. */
export const releaseVersion = (): number => version;

/** Whether a check is running, asked for or part of a scan. */
export const releaseRunning = (): boolean => running !== null;

export function useReleaseRunning(): boolean {
  return useSyncExternalStore(subscribe, releaseRunning);
}

/** Changes after each finished check: the lists are worth reading again. */
export function useReleaseVersion(): number {
  return useSyncExternalStore(subscribe, releaseVersion);
}

const notify = () => listeners.forEach((listener) => listener());

let running: Promise<CheckResult> | null = null;

/**
 * Ask TMDB about what is due, or about everything with `force`. One check at a
 * time: asked again meanwhile, the one running is returned as it is. Never
 * rejects.
 */
export function checkReleases(force = false): Promise<CheckResult> {
  if (!running) {
    running = run(force).finally(() => {
      running = null;
      version++;
      notify();
    });
    notify();
  }
  return running;
}

/** How often an app left open looks whether the day has changed. */
export const DAY_LOOK_MS = 10 * 60_000;

/**
 * Check once on each new local day while the app stays open, then call
 * `checked`. While a scan runs it waits: the look after it tries again.
 * Returns what stops watching.
 */
export function watchForNewDay(scanning: () => boolean, checked: () => void): () => void {
  let day = todayString();
  const timer = setInterval(() => {
    const now = todayString();
    if (now === day || scanning()) return;
    day = now;
    void checkReleases().then(({ errors }) => {
      if (errors.length > 0) console.warn('daily release check:', errors);
      checked();
    });
  }, DAY_LOOK_MS);
  return () => clearInterval(timer);
}
