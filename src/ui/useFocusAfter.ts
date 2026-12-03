/**
 * The ring moved once the next drawing is done: OK on the on-screen keyboard
 * takes the keyboard away and puts the ring on the first result, which moves
 * up into the room left. Moved before, the page would be scrolled for where
 * the result was.
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { focusTo } from './focus';

export function useFocusAfter(): (focusKey: string) => void {
  const wanted = useRef<string | null>(null);
  const [asked, setAsked] = useState(0);
  useLayoutEffect(() => {
    if (!wanted.current) return;
    focusTo(wanted.current);
    wanted.current = null;
  }, [asked]);
  return useCallback((focusKey: string) => {
    wanted.current = focusKey;
    setAsked((n) => n + 1);
  }, []);
}
