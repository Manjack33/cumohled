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
      const pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
      const lefts = cards.map((c) => c.offsetLeft - pad);
      // A smooth scroll still under way counts as where it is going.
      const here = goingTo !== null && sinceStep < 500 ? goingTo : track.scrollLeft;
      // The first card cut off on the side the wheel points to.
      const target =
        dir > 0 ? lefts.find((x) => x > here + 2) : [...lefts].reverse().find((x) => x < here - 2);
      const left = Math.min(max, Math.max(0, target ?? (dir > 0 ? max : 0)));
      goingTo = left;
      track.scrollTo({ left, behavior: isLightLook() ? 'auto' : 'smooth' });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [section, trackSelector, present]);
}
