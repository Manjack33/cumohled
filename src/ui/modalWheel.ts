/**
 * The wheel while a pop-up window is open: it scrolls that window only,
 * wherever the pointer is, and nothing behind it, not even once the window's
 * list is at its end. One listener for every window drawn on a backdrop (the
 * two classes below), taken ahead of everything under it (capture phase) and
 * scrolling by itself, since a wheel left to the browser goes on from a list's
 * end to the page. With no window open it does nothing.
 *
 * Which area scrolls: the one under the pointer; else, over the backdrop or a
 * part that does not scroll, the window's largest one. Small drop-down menus
 * are not windows and are not covered.
 */
export const MODAL_SELECTOR = '.shortcuts-backdrop, .leave-backdrop';

/** One line of a wheel that counts in lines. */
const LINE_PX = 40;

type Axis = 'x' | 'y';

/** How far `el` can still be scrolled along `axis` the way `dir` points; null where it does not scroll at all. */
function room(el: HTMLElement, axis: Axis, dir: 1 | -1): number | null {
  const [at, full, shown] =
    axis === 'y' ? [el.scrollTop, el.scrollHeight, el.clientHeight] : [el.scrollLeft, el.scrollWidth, el.clientWidth];
  if (full - shown <= 1) return null;
  const style = getComputedStyle(el);
  const overflow = axis === 'y' ? style.overflowY : style.overflowX;
  if (overflow !== 'auto' && overflow !== 'scroll') return null;
  const left = dir > 0 ? full - shown - at : at;
  // A fraction of a pixel is the end.
  return left < 1 ? 0 : left;
}

/** The area of the window `modal` a wheel over `target` moves; null for none. */
export function wheelArea(modal: HTMLElement, target: Element | null, axis: Axis, dir: 1 | -1): HTMLElement | null {
  let under = false;
  for (let el = target as HTMLElement | null; el && modal.contains(el); el = el.parentElement) {
    const left = room(el, axis, dir);
    if (left === null) continue;
    under = true;
    if (left > 0) return el;
  }
  // Over a list at its end: the window's other lists stay where they are.
  if (under) return null;
  let main: HTMLElement | null = null;
  let size = 0;
  for (const el of [modal, ...modal.querySelectorAll<HTMLElement>('*')]) {
    if (room(el, axis, dir) === null) continue;
    const area = el.clientWidth * el.clientHeight;
    if (area > size) [main, size] = [el, area];
  }
  return main && room(main, axis, dir) ? main : null;
}

export function onModalWheel(e: WheelEvent): void {
  // Ctrl and the wheel is a zoom, not a scroll.
  if (e.ctrlKey) return;
  const open = document.querySelectorAll<HTMLElement>(MODAL_SELECTOR);
  if (open.length === 0) return;
  const target = e.target as Element | null;
  // A window covers the whole screen, so the pointer is on the topmost one;
  // the last drawn stands in should something else be under it.
  const modal = target?.closest<HTMLElement>(MODAL_SELECTOR) ?? open[open.length - 1];
  e.preventDefault();
  e.stopPropagation();
  const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY) || (e.shiftKey && e.deltaX === 0);
  const axis: Axis = sideways ? 'x' : 'y';
  const delta = sideways ? e.deltaX || e.deltaY : e.deltaY;
  if (delta === 0) return;
  const area = wheelArea(modal, target, axis, delta > 0 ? 1 : -1);
  if (!area) return;
  const page = axis === 'y' ? area.clientHeight : area.clientWidth;
  const by = delta * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? page : 1);
  if (axis === 'y') area.scrollTop += by;
  else area.scrollLeft += by;
}

export function installModalWheel(): void {
  window.addEventListener('wheel', onModalWheel, { capture: true, passive: false });
}
