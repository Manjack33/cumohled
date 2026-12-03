/**
 * Which lines of text are too long for their box, and how their scroll is timed
 * (ScrollingText.tsx; the movement itself is CSS, `scroll-text` in ui.css, so
 * the system's "reduce motion" and the light look switch it off by themselves).
 *
 * Cheap with a large library: one observer of each kind for the whole page, and
 * only lines on screen are watched for size and measured.
 */

/** How fast the text travels, in rem per second: slow enough to read. */
const SPEED_REM = 1.75;
/** The share of one cycle spent travelling one way (the `scroll-text` keyframes: 12% to 50%). */
export const TRAVEL_SHARE = 0.38;
/** The shortest whole cycle: a few hidden letters must not jitter to and fro. */
export const MIN_CYCLE_S = 7;

export interface Scroll {
  /** How far the text moves left, in px. */
  distance: number;
  /** One whole cycle, there and back with a pause at each end, in seconds. */
  seconds: number;
}

/** Pure: the text's width and the box's in, its scroll out; null when it fits. */
export function scrollFor(textWidth: number, boxWidth: number, remPx: number): Scroll | null {
  const distance = Math.ceil(textWidth - boxWidth);
  // A pixel is the rounding of two whole-number widths; a box of none is not drawn.
  if (boxWidth <= 0 || distance <= 1) return null;
  const travel = distance / (SPEED_REM * remPx);
  const seconds = Math.max(MIN_CYCLE_S, travel / TRAVEL_SHARE);
  return { distance, seconds: Math.round(seconds * 10) / 10 };
}

const LONG = 'is-long';

function stop(box: HTMLElement): void {
  box.classList.remove(LONG);
}

function measure(boxes: HTMLElement[]): void {
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  // Every width is read before anything is written: one layout for the lot.
  const read = boxes.map((box) => {
    const run = box.firstElementChild as HTMLElement | null;
    return { box, scroll: run ? scrollFor(run.offsetWidth, box.clientWidth, remPx) : null };
  });
  for (const { box, scroll } of read) {
    if (!scroll) {
      stop(box);
      continue;
    }
    const by = `${-scroll.distance}px`;
    const time = `${scroll.seconds}s`;
    if (box.style.getPropertyValue('--scroll-by') !== by || box.style.getPropertyValue('--scroll-time') !== time) {
      // WebKit keeps a running animation's old values: start it again.
      if (box.classList.contains(LONG)) {
        stop(box);
        void box.offsetWidth;
      }
      box.style.setProperty('--scroll-by', by);
      box.style.setProperty('--scroll-time', time);
    }
    box.classList.add(LONG);
  }
}

let onScreen: IntersectionObserver | null = null;
let sizes: ResizeObserver | null = null;

/**
 * Watch one line: while it is on screen it is measured, and again whenever its
 * box changes size; off screen it stands still. The box's first child is the
 * text. Returns the way to stop watching.
 */
export function watchLine(box: HTMLElement): () => void {
  if (typeof IntersectionObserver === 'undefined' || typeof ResizeObserver === 'undefined') {
    return () => {};
  }
  // A new observation of size reports at once: that is the first measurement.
  sizes ??= new ResizeObserver((entries) => measure(entries.map((e) => e.target as HTMLElement)));
  onScreen ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const el = entry.target as HTMLElement;
      if (entry.isIntersecting) sizes?.observe(el);
      else {
        sizes?.unobserve(el);
        stop(el);
      }
    }
  });
  onScreen.observe(box);
  return () => {
    onScreen?.unobserve(box);
    sizes?.unobserve(box);
    stop(box);
  };
}
