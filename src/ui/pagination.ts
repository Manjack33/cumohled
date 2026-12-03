/**
 * Long lists in pages (Needs attention, "Here more than once"): the arithmetic,
 * apart from what draws it (PagedList.tsx, usePages.ts).
 */

/** The choices of "items per page". */
export const PAGE_SIZES: readonly number[] = [15, 30, 50, 100];
export const DEFAULT_PAGE_SIZE = 30;

/** A remembered page size, or the default for anything that is not a choice. */
export function parsePageSize(raw: string | null): number {
  const size = Number(raw);
  return PAGE_SIZES.includes(size) ? size : DEFAULT_PAGE_SIZE;
}

/** Pages are counted from 1; an empty list is one empty page. */
export const pageCount = (total: number, size: number) => Math.max(1, Math.ceil(total / size));

export const clampPage = (page: number, total: number, size: number) =>
  Math.min(Math.max(1, Math.trunc(page) || 1), pageCount(total, size));

export const pageSlice = <T>(items: readonly T[], page: number, size: number): T[] =>
  items.slice((page - 1) * size, page * size);

/** The page holding the item at `index`. */
export const pageHolding = (index: number, size: number) => Math.floor(index / size) + 1;

/**
 * The page to show after the page size changed from `from` to `to`: the one
 * holding the item at `anchor` (an open one), or, with no anchor (-1), the
 * first item of the page that was shown.
 */
export function resizedPage(
  page: number,
  from: number,
  to: number,
  total: number,
  anchor = -1
): number {
  const at = anchor >= 0 ? anchor : (clampPage(page, total, from) - 1) * from;
  return clampPage(pageHolding(at, to), total, to);
}

/**
 * The page to show: the one holding `seek`, when that item is in the list,
 * else the wanted one, brought back inside the list.
 */
export function settlePage(
  wanted: number,
  keys: readonly string[],
  seek: string | null,
  size: number
): number {
  const at = seek === null ? -1 : keys.indexOf(seek);
  return at >= 0 ? pageHolding(at, size) : clampPage(wanted, keys.length, size);
}

/** The numbers shown at most, gaps included, so the bar stays one short line. */
const SLOTS = 7;

export type PageItem = number | 'gap-before' | 'gap-after';

/** The page numbers of the bar: all of a few, else the ends and those around the current one. */
export function pageItems(current: number, count: number): PageItem[] {
  const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (count <= SLOTS) return run(1, count);
  // At either end: that end's numbers in one run, a gap, the other end.
  const edge = SLOTS - 2;
  if (current < edge) return [...run(1, edge), 'gap-after', count];
  if (current > count - edge + 1) return [1, 'gap-before', ...run(count - edge + 1, count)];
  return [1, 'gap-before', current - 1, current, current + 1, 'gap-after', count];
}

/**
 * Where the page scrolls after the list's page was turned, or null to stay.
 * `listTop` is the list's top from the top of the window onto the page and
 * `stickAt` where its bar sticks, there too. A list read down into goes back
 * to its start; one starting low on the page comes up, so the new page shows.
 */
export function pageTurnScroll(
  scrollTop: number,
  listTop: number,
  stickAt: number,
  viewHeight: number
): number | null {
  if (listTop >= stickAt && listTop <= viewHeight / 2) return null;
  return Math.max(0, scrollTop + listTop - stickAt);
}
