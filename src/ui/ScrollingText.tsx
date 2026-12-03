/**
 * One line of a tile's text. Too long for the tile, it scrolls slowly to its
 * end and back, for ever; where motion is off it ends in "…" as before. The
 * look of the line is its own class's (`card-title` and the like), which keeps
 * `overflow: hidden`, `white-space: nowrap` and `text-overflow: ellipsis`.
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { watchLine } from './marquee';

interface Props {
  className: string;
  as?: 'div' | 'span';
  children: ReactNode;
}

export default function ScrollingText({ className, as: Tag = 'div', children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const shown = useRef<string | null>(null);
  const stopWatching = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    stopWatching.current = watchLine(el);
    return () => {
      stopWatching.current?.();
      shown.current = null;
    };
  }, []);

  // Other words in a box of the same size: nothing reports it, so watch afresh.
  useLayoutEffect(() => {
    const now = text.current?.textContent ?? '';
    const before = shown.current;
    shown.current = now;
    if (before === null || before === now || !box.current) return;
    stopWatching.current?.();
    stopWatching.current = watchLine(box.current);
  });

  return (
    <Tag ref={box} className={`${className} scroll-text`}>
      <span className="scroll-text-run" ref={text}>
        {children}
      </span>
    </Tag>
  );
}
