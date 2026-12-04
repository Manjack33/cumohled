/**
 * A row of tiles on Home: only as many as fit whole in the width it has, with
 * no arrows and nothing scrolling sideways. Measured again whenever the row is
 * drawn or changes size, so a narrower window or the TV layout shows fewer.
 *
 * The tiles left out are not drawn at all, so the arrows of a keyboard or a
 * remote stop at the last one seen. `onCount` says how many are shown, for the
 * heading to offer the rest (Rail.tsx).
 */
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { fitCount, UNMEASURED_LIMIT } from './fitCount';

interface Props<T> {
  items: T[];
  /** One tile, with its own key. */
  children: (item: T) => ReactNode;
  onCount?: (shown: number) => void;
}

export default function FitTrack<T>({ items, children, onCount }: Props<T>) {
  const track = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState<number | null>(null);

  const measure = useCallback(() => {
    const el = track.current;
    const first = el?.firstElementChild;
    if (!el || !first) return;
    const style = getComputedStyle(el);
    const width = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    // The tile's layout width: the zoom of the one in hand does not count.
    const item = parseFloat(getComputedStyle(first).width);
    // Nothing drawn yet to measure: the row stays as it is.
    if (!(width > 0) || !(item > 0)) return;
    setFits(fitCount(width, item, parseFloat(style.columnGap) || 0));
  }, []);

  // As the row is drawn, before it is seen; and at every change of size (the
  // window, or the TV layout, which grows the tiles and so the row's height).
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const el = track.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const shown = items.slice(0, fits ?? UNMEASURED_LIMIT);
  const count = shown.length;
  useLayoutEffect(() => onCount?.(count), [count, onCount]);

  return (
    <div className="rail-track fit-track" ref={track}>
      {shown.map(children)}
    </div>
  );
}
