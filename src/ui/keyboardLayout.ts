/**
 * The on-screen keyboard's keys (OnScreenKeyboard.tsx): which there are and
 * where each sits, in key widths. The same places draw the keyboard and move
 * the ring over it (focusModel.ts, `boardStep`).
 *
 * Two layouts: QWERTY, and the Czech QWERTZ with its accented letters in a row
 * above the digits (where a Czech keyboard has them) and in a block on the
 * right. Both share one frame, so switching moves no key sideways.
 */
import type { Place } from './focusModel';

export type KeyboardKind = 'qwerty' | 'qwertz';

export type KeyType = 'char' | 'delete' | 'ok' | 'layout' | 'space' | 'clear';

export interface KeySpec {
  /** The character a `char` key types; any other key's type. */
  id: string;
  type: KeyType;
  /** Its left edge and width, in keys; both go in halves. */
  x: number;
  width: number;
}

export const KEYBOARD_WIDTH = 12.5;
/** Where the block to the right of the letters begins; BackSpace spans it. */
const SIDE = 10.5;

/** One key a character, side by side from `x`. */
const letters = (chars: string, x: number): KeySpec[] =>
  [...chars].map((id, i) => ({ id, type: 'char', x: x + i, width: 1 }));

const key = (type: Exclude<KeyType, 'char'>, x: number, width: number): KeySpec => ({
  id: type,
  type,
  x,
  width,
});

const digits = [...letters('1234567890', 0), key('delete', SIDE, KEYBOARD_WIDTH - SIDE)];

/** The space bar sits in the middle: as much on its left as on its right. */
const bottom = [key('layout', 0, 2), key('ok', 2, 1.5), key('space', 3.5, 5.5), key('clear', 9, 3.5)];

const ROWS: Record<KeyboardKind, KeySpec[][]> = {
  qwerty: [digits, letters('qwertyuiop', 0), letters('asdfghjkl', 0.5), letters('zxcvbnm', 1), bottom],
  qwertz: [
    letters('ěščřžýáíé', 1),
    digits,
    [...letters('qwertzuiop', 0), ...letters('úů', SIDE)],
    [...letters('asdfghjkl', 0.5), ...letters('ňť', SIDE)],
    [...letters('yxcvbnm', 1), ...letters('ďó', SIDE)],
    bottom,
  ],
};

export const keyboardRows = (kind: KeyboardKind): KeySpec[][] => ROWS[kind];

/** A key's focus key. */
export const oskKey = (id: string) => `osk:${id}`;

const placesOf = (kind: KeyboardKind): Record<string, Place> =>
  Object.fromEntries(
    ROWS[kind].flatMap((keys, row) => keys.map((k) => [oskKey(k.id), { row, x: k.x, width: k.width }]))
  );

// Made once: the focus engine keeps the object it is given.
const PLACES: Record<KeyboardKind, Record<string, Place>> = {
  qwerty: placesOf('qwerty'),
  qwertz: placesOf('qwertz'),
};

export const keyboardPlaces = (kind: KeyboardKind) => PLACES[kind];

export const parseKeyboardKind = (raw: string | null): KeyboardKind =>
  raw === 'qwertz' ? 'qwertz' : 'qwerty';
