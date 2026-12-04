/**
 * The names of film series (TMDB's collections) in the language of film
 * details.
 *
 * A film's details name its series in English only (providers.ts), and that is
 * what the library stores. Other languages are asked for series by series and
 * kept here, in one setting, per language: so a library matched before this
 * gets them without anything being identified again, and English is back at
 * once. Where TMDB has no translation, or cannot be asked, the stored name
 * shows.
 *
 * Each series is asked about once per language, and again only when TMDB's
 * data may not be kept any longer.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { yieldToPlayback } from '../library/playback';
import { listTitles } from '../ui/api';
import { seriesIds } from '../ui/filmShelf';
import { seriesTitle } from '../library/seriesTitle';
import { useAppLanguage } from '../i18n';
import { getSetting, setSetting } from './api';
import { detailsLanguage, isEnglish } from './detailsLanguage';
import { loadProviderKeys } from './match';
import { tmdbCollectionName, TmdbKeyRejected, Unreachable } from './providers';

export const SERIES_NAMES_KEY = 'film_series_names';

/** As long as any TMDB data is kept (metadata.rs TMDB_MAX_AGE_SECS). */
export const SERIES_NAME_MAX_AGE_MS = 170 * 24 * 60 * 60 * 1000;

/** `name` null: TMDB has no translation. */
type Kept = { name: string | null; at: number };
/** By language, then by TMDB's id of the series. */
type Store = Record<string, Record<string, Kept>>;

let shown: ReadonlyMap<string, string> = new Map();
const listeners = new Set<() => void>();

/** The translated names in the language last read, by series id. */
export const seriesNames = () => shown;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function show(store: Store, language: string) {
  const kept = isEnglish(language) ? [] : Object.entries(store[language] ?? {});
  const next = new Map(kept.flatMap(([id, k]) => (k.name ? [[id, k.name] as const] : [])));
  if (next.size === shown.size && [...next].every(([id, name]) => shown.get(id) === name)) return;
  shown = next;
  listeners.forEach((l) => l());
}

async function read(): Promise<Store> {
  const raw = await getSetting(SERIES_NAMES_KEY);
  try {
    const stored = JSON.parse(raw ?? '{}') as unknown;
    return stored && typeof stored === 'object' ? (stored as Store) : {};
  } catch {
    return {};
  }
}

/** Shows the names kept for the language of details now chosen. Asks nobody. */
export async function loadSeriesNames(): Promise<void> {
  try {
    const language = await detailsLanguage();
    show(await read(), language);
  } catch (e) {
    console.warn('series names: could not be read', e);
  }
}

/**
 * Asks TMDB for the names still missing in the language of details, for every
 * series a film held is in: its poster says the name. Run by a scan, which is also what a change of
 * language starts. Never throws: a name not got shows as stored, and is asked
 * for by a later scan.
 */
export async function localiseSeriesNames(now = Date.now()): Promise<void> {
  try {
    const language = await detailsLanguage();
    const store = await read();
    show(store, language);
    if (isEnglish(language)) return;
    const { tmdb } = await loadProviderKeys();
    if (!tmdb) return;
    const held = (await listTitles()).filter((t) => t.file_count > 0 && t.provider === 'tmdb');
    const names = (store[language] ??= {});
    for (const id of seriesIds(held)) {
      if (names[id] && now - names[id].at <= SERIES_NAME_MAX_AGE_MS) continue;
      await yieldToPlayback();
      try {
        names[id] = { name: await tmdbCollectionName(tmdb, id, language), at: now };
        await setSetting(SERIES_NAMES_KEY, JSON.stringify(store));
        show(store, language);
      } catch (e) {
        console.warn(`series names: ${id}:`, e);
        // A refused key, or no answer: the rest waits for a later scan.
        if (e instanceof TmdbKeyRejected || e instanceof Unreachable) return;
      }
    }
  } catch (e) {
    console.warn('series names: not brought up to date', e);
  }
}

/** The translated names, kept up to date on screen. */
export function useSeriesNames(): ReadonlyMap<string, string> {
  const language = useAppLanguage();
  useEffect(() => {
    void loadSeriesNames();
  }, [language]);
  return useSyncExternalStore(subscribe, seriesNames);
}

/**
 * A film series' name as shown: the translated one, else the stored one,
 * without TMDB's word for what it is. Null for a film in none, or in one with
 * no name.
 */
export function filmSeriesName(
  id: string | null | undefined,
  stored: string | null | undefined,
  translated: string | undefined
): string | null {
  if (!id) return null;
  const name = translated ?? stored;
  return name ? seriesTitle(name) : null;
}

/**
 * The name for one film's poster. Redraws only when its own series' name
 * changes, and reads nothing: the shell keeps the names loaded
 * (`useSeriesNames`).
 */
export function useFilmSeriesName(
  id: string | null | undefined,
  stored: string | null | undefined
): string | null {
  const own = () => (id ? shown.get(id) : undefined);
  const translated = useSyncExternalStore(subscribe, own, own);
  return filmSeriesName(id, stored, translated);
}
