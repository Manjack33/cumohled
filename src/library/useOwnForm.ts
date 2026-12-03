/**
 * "Make it its own title…" opened in place of a file's row (OwnTitle.tsx), in
 * Needs attention and "Here more than once": the ring goes to its name box,
 * and Back steps out of the form, not out of Settings.
 */
import { useEffect, useLayoutEffect } from 'react';
import { navFocus } from '../ui/focusStore';

export function useOwnForm(open: boolean, nameKey: string, cancel: () => void): void {
  useLayoutEffect(() => {
    if (open) navFocus(nameKey);
  }, [open, nameKey]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement;
      if (e.key === 'Escape' || e.key === 'BrowserBack' || (e.key === 'Backspace' && !typing)) {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, cancel]);
}
