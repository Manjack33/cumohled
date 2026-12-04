/**
 * Dragging a tile or a group's tab with the pointer, on pointer events of our
 * own (the web view's drag and drop is unreliable). It begins past a few pixels,
 * scrolls the page near its top and bottom edges, Back undoes it, and the
 * release that ends it is not also a click.
 */
import { useCallback, useEffect, useRef } from 'react';

/** The pointer moved this far with the button down: a drag, not a click. */
const THRESHOLD = 6;
/** How near the page's edge the pointer scrolls it, and by how much a frame. */
const TOP_EDGE = 110;
const BOTTOM_EDGE = 90;
const SCROLL_STEP = 12;

export interface DragHandlers {
  onStart: () => void;
  /** What is under the pointer now, and where it is, after a move or a scroll. */
  onOver: (under: Element, x: number, y: number) => void;
  onDrop: () => void;
  /** Back while dragging: put things where they were. */
  onCancel: () => void;
}

/** The release that ends a drag arrives with a click of its own: nobody's. */
function swallowClick(): void {
  const take = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', take, true);
  window.setTimeout(() => window.removeEventListener('click', take, true), 0);
}

function watch(startX: number, startY: number, handlers: DragHandlers, done: () => void): () => void {
  let state: 'pending' | 'dragging' | 'cancelled' = 'pending';
  let x = startX;
  let y = startY;
  let frame = 0;

  const over = () => {
    const under = document.elementFromPoint(x, y);
    if (under) handlers.onOver(under, x, y);
  };
  const scroll = () => {
    const page = document.querySelector<HTMLElement>('.browse');
    if (page) {
      const box = page.getBoundingClientRect();
      const by = y < box.top + TOP_EDGE ? -SCROLL_STEP : y > box.bottom - BOTTOM_EDGE ? SCROLL_STEP : 0;
      const before = page.scrollTop;
      if (by) page.scrollTop += by;
      if (page.scrollTop !== before) over();
    }
    frame = requestAnimationFrame(scroll);
  };
  const detach = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onLost);
    window.removeEventListener('keydown', onKeyDown, true);
    done();
  };
  const onMove = (e: PointerEvent) => {
    // Released where no release reached the page.
    if (e.buttons === 0) {
      onUp();
      return;
    }
    x = e.clientX;
    y = e.clientY;
    if (state === 'pending') {
      if (Math.hypot(x - startX, y - startY) < THRESHOLD) return;
      state = 'dragging';
      handlers.onStart();
      frame = requestAnimationFrame(scroll);
    }
    if (state === 'dragging') over();
  };
  const onUp = () => {
    if (state === 'dragging') handlers.onDrop();
    if (state !== 'pending') swallowClick();
    detach();
  };
  const onLost = () => {
    if (state === 'dragging') handlers.onCancel();
    detach();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (state === 'pending') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (state === 'dragging' && (e.key === 'Escape' || e.key === 'BrowserBack')) {
      state = 'cancelled';
      cancelAnimationFrame(frame);
      handlers.onCancel();
    }
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onLost);
  window.addEventListener('keydown', onKeyDown, true);
  return detach;
}

/** Call the returned function from a pointer-down on something that can be dragged. */
export function useTileDrag() {
  const detach = useRef<(() => void) | null>(null);
  useEffect(() => () => detach.current?.(), []);
  return useCallback((e: { button: number; clientX: number; clientY: number }, handlers: DragHandlers) => {
    if (e.button !== 0) return;
    detach.current?.();
    detach.current = watch(e.clientX, e.clientY, handlers, () => {
      detach.current = null;
    });
  }, []);
}
