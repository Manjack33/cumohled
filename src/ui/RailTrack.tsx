/**
 * A sideways row of cards, with arrows at its edges for a mouse. Home's rows
 * show only what fits instead (FitTrack.tsx).
 *
 * The row scrolls sideways and hides its scrollbar, and a vertical wheel
 * scrolls the page, so with a mouse alone the cards past the edge could not be
 * reached (GitHub #12). The arrows show
 * while the pointer is over the rail and only on a side that has more.
 *
 * Mouse only on purpose: left and right already move along the rail from a
 * keyboard or remote, and the ring scrolls it. An arrow in the focus tree would
 * be one more stop between the rail and the next. The wheel is left alone:
 * rails fill most of Home, and a wheel turned sideways over them would leave
 * the page with almost nowhere to scroll down from.
 */
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { isLightLook } from './lightLook';
import { t } from '../i18n';

interface Edges {
  left: boolean;
  right: boolean;
}

interface Props {
  children: ReactNode;
  /** Added to the scrolling row's class. */
  className?: string;
  /** A `[data-nav-key]` kept in the row's view: the row scrolls to it when it changes. */
  show?: string;
}

export default function RailTrack({ children, className, show }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edges>({ left: false, right: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, []);

  // Cards come and go (My list, a scan) and the window changes size: measured
  // after every render and on resize. Cheap — three reads, and state only moves
  // when an edge does.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const el = track.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  // Only the row moves, never the page (which scrollIntoView would).
  useLayoutEffect(() => {
    const el = track.current;
    if (!el || show === undefined) return;
    const item = el.querySelector<HTMLElement>(`[data-nav-key="${show}"]`);
    if (!item) return;
    const room = el.getBoundingClientRect();
    const box = item.getBoundingClientRect();
    const gutter = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    if (box.left < room.left + gutter) el.scrollLeft += box.left - room.left - gutter;
    else if (box.right > room.right - gutter) el.scrollLeft += box.right - room.right + gutter;
    measure();
  }, [show, measure]);

  const page = (direction: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    // Most of a screen, so the card cut off at the edge is whole on the next.
    el.scrollBy({
      left: direction * Math.max(el.clientWidth * 0.8, 200),
      behavior: isLightLook() ? 'auto' : 'smooth',
    });
  };

  return (
    <div className="rail-scroller">
      <div
        className={className ? `rail-track ${className}` : 'rail-track'}
        ref={track}
        onScroll={measure}
      >
        {children}
      </div>
      {edges.left && (
        <button
          type="button"
          tabIndex={-1}
          className="rail-edge rail-edge-left"
          aria-label={t('home.rail.scrollLeft')}
          onClick={() => page(-1)}
        >
          ‹
        </button>
      )}
      {edges.right && (
        <button
          type="button"
          tabIndex={-1}
          className="rail-edge rail-edge-right"
          aria-label={t('home.rail.scrollRight')}
          onClick={() => page(1)}
        >
          ›
        </button>
      )}
    </div>
  );
}
