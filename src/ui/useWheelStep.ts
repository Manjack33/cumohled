/**
 * The wheel over a section turns its sideways track one card at a time, and
 * the page does not scroll under it meanwhile.
 *
 * Only a section whose track has more than fits is taken over; one that fits
 * leaves the wheel to the page. A turn is one gesture until the wheel has been
 * still for a moment (GESTURE_GAP). A gesture that starts with something to
 * turn to keeps the wheel to the end, even once the first or last card is
 * reached, so the page does not lurch at the end of the track. A gesture that
 * starts at the end it points to is left to the page. Keys and the remote are
 * not touched: the ring still scrolls the track itself.
 *
 * A non-passive listener, since `preventDefault` is the point.
 */
import { useEffect, type RefObject } from 'react';
import { isLightLook } from './lightLook';

/** Wheel still for this long: the next turn is a new gesture. */
const GESTURE_GAP_MS = 350;
/** One step per this much delta (a notch is ~100; a trackpad sends many small ones). */
const STEP_DELTA = 40;
/** At most one card per this long, so a trackpad's tail does not fly through. */
const STEP_COOLDOWN_MS = 120;

/**
 * Pure: where one turn of the wheel takes the track — to the first card cut off
 * on the side it points to, or to that end. `lefts` are the cards' places along
 * the track, the first at 0.
 */
export function stepTarget(lefts: number[], here: number, dir: 1 | -1, max: number): number {
  const target =
    dir > 0 ? lefts.find((x) => x > here + 2) : [...lefts].reverse().find((x) => x < here - 2);
  return Math.min(max, Math.max(0, target ?? (dir > 0 ? max : 0)));
}

/**
 * Pure: where a track `span` wide stands to show the card at `start` as a page
 * opens: at its beginning where that shows the card (with half of the next),
 * else with half of the card before it in sight.
 */
export function showTarget(start: number, width: number, span: number, max: number): number {
  if (start + width * 1.5 <= span) return 0;
  return Math.min(Math.max(0, max), Math.max(0, start - width / 2));
}

/** Turn a track sideways, at once, so that its card number `index` is in sight. Nothing else moves. */
export function showCard(track: HTMLElement, index: number): void {
  const cards = track.children as HTMLCollectionOf<HTMLElement>;
  const card = cards[index];
  if (!card) return;
  const style = getComputedStyle(track);
  const span = track.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const start = card.offsetLeft - cards[0].offsetLeft;
  track.scrollLeft = showTarget(start, card.offsetWidth, span, track.scrollWidth - track.clientWidth);
}

/**
 * Mark the track `is-scrolled` while it is away from its start: its left clip
 * edge is then its section's (universes.css, ui.css).
 */
export function useScrolledMark(
  section: RefObject<HTMLElement | null>,
  trackSelector: string,
  present: boolean
): void {
  useEffect(() => {
    const track = present ? section.current?.querySelector<HTMLElement>(trackSelector) : null;
    if (!track) return;
    const mark = () => track.classList.toggle('is-scrolled', track.scrollLeft > 1);
    mark();
    track.addEventListener('scroll', mark, { passive: true });
    return () => track.removeEventListener('scroll', mark);
  }, [section, trackSelector, present]);
}

export function useWheelStep(
  section: RefObject<HTMLElement | null>,
  trackSelector: string,
  /** Whether the section is drawn: it may appear after the first render. */
  present: boolean
): void {
  useEffect(() => {
    const el = section.current;
    if (!el || !present) return;
    let lastEvent = 0;
    let lastStep = 0;
    let captured = false;
    let sum = 0;
    let goingTo: number | null = null;

    const onWheel = (e: WheelEvent) => {
      const track = el.querySelector<HTMLElement>(trackSelector);
      if (!track || e.ctrlKey) return;
      const max = track.scrollWidth - track.clientWidth;
      if (max <= 1) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta === 0) return;
      const dir = delta > 0 ? 1 : -1;
      const now = performance.now();
      if (now - lastEvent > GESTURE_GAP_MS) {
        // A new gesture: ours when the track can move the way it points.
        captured = dir > 0 ? track.scrollLeft < max - 1 : track.scrollLeft > 1;
        sum = 0;
      }
      lastEvent = now;
      if (!captured) return;
      e.preventDefault();
      sum += delta;
      if (Math.abs(sum) < STEP_DELTA || now - lastStep < STEP_COOLDOWN_MS) return;
      sum = 0;
      const sinceStep = now - lastStep;
      lastStep = now;
      const cards = Array.from(track.children) as HTMLElement[];
      // From the first card, whatever the cards' offsets are measured from.
      const lefts = cards.map((c) => c.offsetLeft - cards[0].offsetLeft);
      // A smooth scroll still under way counts as where it is going.
      const here = goingTo !== null && sinceStep < 500 ? goingTo : track.scrollLeft;
      const left = stepTarget(lefts, here, dir, max);
      goingTo = left;
      track.scrollTo({ left, behavior: isLightLook() ? 'auto' : 'smooth' });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [section, trackSelector, present]);
}
