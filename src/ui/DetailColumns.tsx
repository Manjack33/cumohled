/**
 * The two columns of a title page's header: "what to watch before" and the
 * universe buttons. One area of the focus engine, so Up and Down leave both at
 * once; the arrows follow what is on screen. Side by side it is a row (Right at
 * the end of one column goes into the next, and arriving comes back to the one
 * last held); where a narrow window has put one under the other, a column.
 */
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { columnsStacked } from './columnsStacked';
import { FocusProvider } from './FocusGroup';
import { useFocusGroup } from './focusGroups';

export default function DetailColumns({ main, side }: { main: ReactNode; side: ReactNode }) {
  const [stacked, setStacked] = useState(false);
  // No fixed key: what it remembers is this page's, and the next title's starts on the left.
  const { ref, focusKey } = useFocusGroup(stacked ? 'panel' : 'list', { axis: 'x' });

  useLayoutEffect(() => {
    const box = ref.current;
    const [first, second] = (box?.children ?? []) as unknown as HTMLElement[];
    if (!box || !first || !second || typeof ResizeObserver === 'undefined') return;
    const read = () => setStacked(columnsStacked(first, second));
    read();
    // The columns fill as their data arrives, and re-wrap with the window.
    const watch = new ResizeObserver(read);
    for (const el of [box, first, second]) watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);

  return (
    <FocusProvider value={focusKey}>
      <div className="detail-info-cols" ref={ref}>
        <div className="detail-info-main">{main}</div>
        <div className="detail-info-side">{side}</div>
      </div>
    </FocusProvider>
  );
}
