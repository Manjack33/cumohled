import { useState } from 'react';

/** Which rows of a list are ticked (TickList.tsx). */
export function useTicks(initial: string[]) {
  const [ticked, setTicked] = useState(() => new Set(initial));
  const toggle = (id: string) =>
    setTicked((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return { ticked, toggle };
}
