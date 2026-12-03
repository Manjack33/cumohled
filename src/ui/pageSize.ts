/**
 * "Items per page" of a long list (PagedList.tsx), remembered per list. Once
 * read it is also kept here, so a list coming back (from the player, say) is
 * drawn with its size at once.
 */
import { getSetting, setSetting } from '../metadata/api';
import { parsePageSize } from './pagination';

const known = new Map<string, number>();

export const pageSizeSetting = (list: string) => `list_page_size:${list}`;

/** The size, where it has been read or chosen since the app started. */
export const knownPageSize = (list: string) => known.get(list) ?? null;

export async function readPageSize(list: string): Promise<number> {
  const stored = await getSetting(pageSizeSetting(list)).catch(() => null);
  // A choice made while it was being read wins.
  const size = known.get(list) ?? parsePageSize(stored);
  known.set(list, size);
  return size;
}

export function keepPageSize(list: string, size: number): void {
  known.set(list, size);
  void setSetting(pageSizeSetting(list), String(size)).catch((e: unknown) =>
    console.warn('list: could not remember the page size', e)
  );
}
