/**
 * Which layout the on-screen keyboard shows (keyboardLayout.ts), remembered in
 * the settings table. Once read it is kept here too, so a keyboard drawn again
 * has it at once.
 */
import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '../metadata/api';
import { parseKeyboardKind, type KeyboardKind } from './keyboardLayout';

const SETTING = 'osk_layout';

let known: KeyboardKind | null = null;

export function useKeyboardKind(): [KeyboardKind, (next: KeyboardKind) => void] {
  const [kind, setKind] = useState(known);
  useEffect(() => {
    if (known) return;
    let live = true;
    void getSetting(SETTING)
      .then(parseKeyboardKind)
      .catch(() => parseKeyboardKind(null))
      .then((read) => {
        known ??= read;
        if (live) setKind(known);
      });
    return () => {
      live = false;
    };
  }, []);
  const change = (next: KeyboardKind) => {
    known = next;
    setKind(next);
    void setSetting(SETTING, next).catch((e: unknown) =>
      console.warn('keyboard: could not remember the layout', e)
    );
  };
  return [kind ?? parseKeyboardKind(null), change];
}
