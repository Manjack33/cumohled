/**
 * Which works of a universe show as watched counting everything held or aired
 * (work_watched.rs): what the files held cannot say of a work with none, or
 * with only some of its episodes.
 */
import { useEffect, useMemo, useState } from 'react';
import { workWatched } from '../player/api';
import type { Title } from '../ui/api';
import { seasonRangeOf } from './seasons';
import type { UniverseItem } from './types';

const NONE: ReadonlySet<string> = new Set();

/**
 * Ids of the watched items. `rowOf` gives an item's title row (null: none, so
 * nothing is known of it); it and `items` are to be stable between reads of the
 * library, and a new one asks again.
 */
export function useWorkWatched(
  items: UniverseItem[],
  rowOf: (item: UniverseItem) => Title | null | undefined
): ReadonlySet<string> {
  const asked = useMemo(
    () =>
      items.flatMap((item) => {
        const row = rowOf(item);
        if (!row) return [];
        const seasons = seasonRangeOf(item);
        return [
          { id: item.id, work: { title_id: row.id, from: seasons?.from ?? null, to: seasons?.to ?? null } },
        ];
      }),
    [items, rowOf]
  );
  const [watched, setWatched] = useState(NONE);
  useEffect(() => {
    if (asked.length === 0) return;
    let live = true;
    workWatched(asked.map((a) => a.work))
      .then((answers) => live && setWatched(new Set(asked.filter((_, i) => answers[i]).map((a) => a.id))))
      .catch((e: unknown) => console.warn('universes: could not read what is watched', e));
    return () => {
      live = false;
    };
  }, [asked]);
  return watched;
}
