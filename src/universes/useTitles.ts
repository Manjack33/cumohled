import { useCallback, useEffect, useState } from 'react';
import { listTitles, type Title } from '../ui/api';

/**
 * Every title row, files or not (the shell's own list hides the ones without
 * files; a universe needs those too for their posters). Null until read.
 * `reload` reads the library again (after a scan), keeping what is shown until
 * the new list arrives.
 */
export function useAllTitlesReload(): [Title[] | null, () => Promise<void>] {
  const [titles, setTitles] = useState<Title[] | null>(null);
  const reload = useCallback(
    () =>
      listTitles()
        .then((list) => setTitles(list))
        .catch((e: unknown) => {
          console.warn('universes: could not read the library', e);
          setTitles((shown) => shown ?? []);
        }),
    []
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  return [titles, reload];
}

export function useAllTitles(): Title[] | null {
  return useAllTitlesReload()[0];
}
