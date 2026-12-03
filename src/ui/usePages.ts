/** The page of a long list that is shown, and how many items a page holds (pagination.ts). */
import { useCallback, useEffect, useState } from 'react';
import { keepPageSize, knownPageSize, readPageSize } from './pageSize';
import { DEFAULT_PAGE_SIZE, clampPage, resizedPage, settlePage } from './pagination';

export function usePages(
  /** The list's name, under which its page size is remembered. */
  list: string,
  /** The items' keys, in the order listed. */
  keys: readonly string[],
  /** False while the list is still being read: nothing is concluded from it. */
  loaded: boolean,
  /** Coming back: the page that was shown, and the item to find, wherever it is now. */
  from?: { page: number; item: string } | null
): {
  page: number;
  setPage: (page: number) => void;
  size: number;
  /** Another page size; `anchor` is the key of an item to stay with. */
  setSize: (size: number, anchor?: string | null) => void;
} {
  const [state, setState] = useState<{ page: number; seek: string | null }>(() => ({
    page: from?.page ?? 1,
    seek: from?.item ?? null,
  }));
  const [read, setRead] = useState(() => knownPageSize(list));
  useEffect(() => {
    if (read !== null) return;
    let live = true;
    void readPageSize(list).then((size) => live && setRead(size));
    return () => {
      live = false;
    };
  }, [list, read]);
  const size = read ?? DEFAULT_PAGE_SIZE;

  const setPage = useCallback((page: number) => setState({ page, seek: null }), []);
  const setSize = (next: number, anchor: string | null = null) => {
    keepPageSize(list, next);
    setRead(next);
    const at = anchor === null ? -1 : keys.indexOf(anchor);
    setState({ page: resizedPage(state.page, size, next, keys.length, at), seek: null });
  };

  if (!loaded || read === null) {
    return { page: clampPage(state.page, keys.length, size), setPage, size, setSize };
  }
  const page = settlePage(state.page, keys, state.seek, size);
  // Kept, so a list that shrank and grows again does not jump back.
  if (page !== state.page || state.seek !== null) setState({ page, seek: null });
  return { page, setPage, size, setSize };
}
