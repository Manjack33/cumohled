import { useEffect, useState } from 'react';
import { listTitles, type Title } from '../ui/api';

/**
 * Every title row, files or not (the shell's own list hides the ones without
 * files; a universe needs those too for their posters). Null until read.
 */
export function useAllTitles(): Title[] | null {
  const [titles, setTitles] = useState<Title[] | null>(null);
  useEffect(() => {
    let live = true;
    listTitles()
      .then((list) => live && setTitles(list))
      .catch((e: unknown) => {
        console.warn('universes: could not read the library', e);
        if (live) setTitles([]);
      });
    return () => {
      live = false;
    };
  }, []);
  return titles;
}
