/**
 * The Films and TV shows pages' filter choices, each remembered in the
 * settings table. Once read they are kept here too, so a page coming back
 * (from a film, say) is drawn with them at once and Back finds its tile.
 */
import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '../metadata/api';
import { filterSetting, NO_FILTERS, parseShelfFilters, type FilmFilters, type ShelfKind } from './filmShelf';

const known: Partial<Record<ShelfKind, FilmFilters>> = {};

/** The shelf's choices, null until read; without a shelf nothing is read. */
export function useShelfFilters(
  kind: ShelfKind | undefined
): [FilmFilters | null, (next: FilmFilters) => void] {
  // The choices live in `known`; this only asks for a redraw when they change.
  const [, setDrawn] = useState<FilmFilters | null>(null);
  useEffect(() => {
    if (!kind || known[kind]) return;
    let live = true;
    void getSetting(filterSetting(kind))
      .then((raw) => parseShelfFilters(raw, kind))
      .catch(() => NO_FILTERS)
      .then((read) => {
        known[kind] ??= read;
        if (live) setDrawn(known[kind]);
      });
    return () => {
      live = false;
    };
  }, [kind]);
  const change = (next: FilmFilters) => {
    if (!kind) return;
    known[kind] = next;
    setDrawn(next);
    void setSetting(filterSetting(kind), JSON.stringify(next)).catch((e: unknown) =>
      console.warn('shelf: could not remember the filters', e)
    );
  };
  return [kind ? (known[kind] ?? null) : null, change];
}
