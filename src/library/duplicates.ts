/** The list of "Here more than once" (DuplicatesSection.tsx), apart from what draws it. */
import type { Duplicate } from './versions';

/** One listed item, by its files. */
export const duplicateKey = (d: Duplicate) => d.file_ids.join(',');

/** A series is listed by episode, a film without one. */
export const isEpisode = (d: Duplicate) => d.episode !== null;

/**
 * Where to go on in the list after a file left the item `was`, listed at
 * `index`: the same film or episode if it is still here more than once, else
 * whatever took its place, or the new last one. -1 with nothing left.
 */
export function placeAfter(list: readonly Duplicate[], was: Duplicate, index: number): number {
  const same = list.findIndex(
    (d) => d.title_id === was.title_id && d.season === was.season && d.episode === was.episode
  );
  return same >= 0 ? same : Math.min(index, list.length - 1);
}
