/** The library rows behind a universe's works: whether each is held, and the row that gives its poster. */
import { useCallback, useMemo, useRef, useEffect, type RefObject } from 'react';
import type { Title } from '../ui/api';
import { tmdbKey } from './fetchPlan';
import { allItems } from './ids';
import { computeStates, type ItemState } from './state';
import { useAllTitlesReload } from './useTitles';
import type { UniverseDef, UniverseItem } from './types';

export interface LibraryRows {
  titles: Title[] | null;
  reloadTitles: () => Promise<void>;
  states: Map<string, ItemState>;
  byId: Map<number, Title>;
  /** Rows by TMDB id, with or without files: the poster of a work not owned yet. */
  byTmdb: Map<string, Title>;
  byTmdbRef: RefObject<Map<string, Title>>;
  /** The title with files for a work held, else a details-only row, if any. */
  rowOf: (item: UniverseItem) => Title | undefined;
}

export function useLibraryRows(def: UniverseDef): LibraryRows {
  const [titles, reloadTitles] = useAllTitlesReload();
  // One pass over the library per read, however many sub-tabs are opened.
  const states = useMemo(() => computeStates(allItems(def), titles ?? []), [def, titles]);
  const byId = useMemo(() => new Map((titles ?? []).map((row) => [row.id, row])), [titles]);
  const byTmdb = useMemo(() => {
    const map = new Map<string, Title>();
    for (const row of titles ?? []) {
      if (row.provider !== 'tmdb') continue;
      const type = row.kind === 'movie' ? 'movie' : row.kind === 'series' ? 'tv' : null;
      if (type) map.set(tmdbKey(type, row.provider_id), row);
    }
    return map;
  }, [titles]);
  const byTmdbRef = useRef(byTmdb);
  useEffect(() => {
    byTmdbRef.current = byTmdb;
  }, [byTmdb]);
  const rowOf = useCallback(
    (item: UniverseItem) => {
      const state = states.get(item.id);
      return state?.kind === 'owned' ? byId.get(state.titleId) : byTmdb.get(tmdbKey(item.tmdb.type, item.tmdb.id));
    },
    [states, byId, byTmdb]
  );
  return { titles, reloadTitles, states, byId, byTmdb, byTmdbRef, rowOf };
}
