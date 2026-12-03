/**
 * The Films page's genre and collection choices, remembered in the settings
 * table. Once read they are kept here too, so the page coming back (from a
 * film, say) is drawn with them at once and Back finds its tile.
 */
import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '../metadata/api';
import { NO_FILTERS, parseFilmFilters, type FilmFilters } from './filmShelf';

/** Not by the heading, as the order's key is: it changes with the language. */
const SETTING = 'grid_filters:movie';

let known: FilmFilters | null = null;

/** The choices, null until read; `wanted` false reads nothing. */
export function useFilmFilters(wanted: boolean): [FilmFilters | null, (next: FilmFilters) => void] {
  const [filters, setFilters] = useState(known);
  useEffect(() => {
    if (!wanted || known) return;
    let live = true;
    void getSetting(SETTING)
      .then(parseFilmFilters)
      .catch(() => NO_FILTERS)
      .then((read) => {
        known ??= read;
        if (live) setFilters(known);
      });
    return () => {
      live = false;
    };
  }, [wanted]);
  const change = (next: FilmFilters) => {
    known = next;
    setFilters(next);
    void setSetting(SETTING, JSON.stringify(next)).catch((e: unknown) =>
      console.warn('films: could not remember the filters', e)
    );
  };
  return [filters, change];
}
