/**
 * The rules of the two search boxes outside the Search page's own: the field
 * in the top bar (desk layout, TopSearch.tsx) and the one in the head of the
 * Films and TV shows pages, with its on-screen keyboard (TV layout).
 */

/** The Search place in the top bar: the button in the TV layout, the field at a desk. */
export const TOP_SEARCH_KEY = 'nav:search';

/**
 * Whether what is now in the top bar's field opens the Search page. Typing
 * anywhere else does; a field emptied, or holding only spaces, stays put.
 */
export function startsSearch(view: string, value: string): boolean {
  return view !== 'search' && value.trim() !== '';
}

export interface LettersState {
  /** The ring is on the list's search field. */
  onField: boolean;
  /** The ring is above the keyboard but not on the field: the top bar, a head button. */
  above: boolean;
  query: string;
}

/**
 * Whether a list's on-screen keyboard is out, from whether it was. Landing on
 * the field brings it. It goes only when the ring is above it elsewhere with
 * nothing typed: gone while the ring is below, everything under it would jump
 * up from under the ring or a pointer.
 */
export function lettersOpen(was: boolean, { onField, above, query }: LettersState): boolean {
  if (onField) return true;
  if (above && query === '') return false;
  return was;
}
