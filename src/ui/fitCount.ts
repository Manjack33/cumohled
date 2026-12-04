/** How many tiles a row of Home draws (FitTrack.tsx). */

/** Drawn at most until the row has been measured. */
export const UNMEASURED_LIMIT = 30;

/** How many tiles `item` wide, `gap` apart, fit whole into `width`: one at least. */
export function fitCount(width: number, item: number, gap: number): number {
  const step = item + gap;
  if (!(step > 0)) return 1;
  // A hair over, so a width that is exactly enough is not lost to rounding.
  return Math.max(1, Math.floor((width + gap) / step + 1e-6));
}
