/**
 * Stepping from heading to heading in a scrolling list (the "what to watch
 * first" dialog's groups). `tops` are the headings' places in the list's
 * content, in order; a scroll of `tops[i] - tops[0]` puts heading i where the
 * first one is when the list is at its start.
 */

/**
 * The heading a press goes to from group `at`. Up, `past` its heading, goes
 * back to that heading first, and only from there to the one above; at the
 * first group it stays with the first heading. Down goes to the next group's,
 * and nowhere (null) from the last.
 */
export function headingStep(count: number, at: number, by: 1 | -1, past = false): number | null {
  if (count === 0) return null;
  if (by < 0) return past ? at : Math.max(0, at - 1);
  return at + 1 < count ? at + 1 : null;
}

/** Up as far as the first heading: there is nothing above to step to, so the ring goes onto it. */
export const landsOnHeading = (index: number, by: 1 | -1) => by < 0 && index === 0;

export function headingScroll(tops: readonly number[], index: number): number {
  return tops[index] - tops[0];
}

/** Whether a list scrolled to `scrollTop` has left heading `index` behind, above its top. */
export function headingPassed(tops: readonly number[], index: number, scrollTop: number): boolean {
  return scrollTop > headingScroll(tops, index) + 2;
}

/**
 * Which heading a list scrolled by hand is at: the last one that has reached
 * its top. Near the end, where the last headings cannot get that far, the line
 * they have to reach slides down the window, to its bottom edge with the list
 * at its end, so that every heading gets its turn.
 */
export function headingAt(tops: readonly number[], scrollTop: number, viewport: number, max: number): number {
  const ramp = Math.min(viewport, max);
  const near = ramp > 0 ? Math.min(1, Math.max(0, 1 - (max - scrollTop) / ramp)) : 0;
  const line = scrollTop + near * viewport + 2;
  let at = 0;
  for (let i = 1; i < tops.length; i++) if (headingScroll(tops, i) <= line) at = i;
  return at;
}
