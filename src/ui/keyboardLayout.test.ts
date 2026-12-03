import { describe, expect, it } from 'vitest';
import { boardStep, type Arrow } from './focusModel';
import {
  KEYBOARD_WIDTH,
  keyboardPlaces,
  keyboardRows,
  oskKey,
  parseKeyboardKind,
  type KeyboardKind,
} from './keyboardLayout';

const KINDS: KeyboardKind[] = ['qwerty', 'qwertz'];
const CZECH = [...'ěščřžýáíéúůňťďó'];

const chars = (kind: KeyboardKind) =>
  keyboardRows(kind)
    .flat()
    .flatMap((k) => (k.type === 'char' ? [k.id] : []));
/** The characters of a row, left to right, as one string. */
const typed = (kind: KeyboardKind) =>
  keyboardRows(kind).map((row) => row.map((k) => (k.type === 'char' ? k.id : `[${k.type}]`)).join(''));

describe('the layouts', () => {
  it('QWERTY has no accented letters', () => {
    expect(typed('qwerty')).toEqual([
      '1234567890[delete]',
      'qwertyuiop',
      'asdfghjkl',
      'zxcvbnm',
      '[layout][ok][space][clear]',
    ]);
  });

  it('the Czech QWERTZ has every Czech letter, and y and z the other way round', () => {
    expect(typed('qwertz')).toEqual([
      'ěščřžýáíé',
      '1234567890[delete]',
      'qwertzuiopúů',
      'asdfghjklňť',
      'yxcvbnmďó',
      '[layout][ok][space][clear]',
    ]);
    for (const c of CZECH) expect(chars('qwertz')).toContain(c);
  });

  it.each(KINDS)('%s has every digit and every Latin letter once', (kind) => {
    const have = chars(kind);
    for (const c of 'abcdefghijklmnopqrstuvwxyz0123456789') {
      expect(have.filter((x) => x === c)).toHaveLength(1);
    }
    expect(new Set(have).size).toBe(have.length);
  });

  it.each(KINDS)('%s has no Æ, Ø or Å', (kind) => {
    expect(chars(kind).filter((c) => 'æøå'.includes(c))).toEqual([]);
  });

  it.each(KINDS)('%s keys sit on half units, inside the keyboard, without overlapping', (kind) => {
    for (const row of keyboardRows(kind)) {
      let end = 0;
      for (const key of row) {
        expect(Number.isInteger(key.x * 2)).toBe(true);
        expect(Number.isInteger(key.width * 2)).toBe(true);
        expect(key.x).toBeGreaterThanOrEqual(end);
        end = key.x + key.width;
      }
      expect(end).toBeLessThanOrEqual(KEYBOARD_WIDTH);
    }
  });

  it.each(KINDS)('%s: BackSpace ends the digits, the space bar is centred, Clear ends the bottom', (kind) => {
    const rows = keyboardRows(kind);
    const keys = rows.flat();
    const find = (type: string) => keys.find((k) => k.type === type)!;
    const right = (k: { x: number; width: number }) => k.x + k.width;
    const digits = rows.find((row) => row.some((k) => k.id === '1'))!;
    expect(digits[digits.length - 1].type).toBe('delete');
    expect(right(find('delete'))).toBe(KEYBOARD_WIDTH);
    expect(find('space').x + find('space').width / 2).toBe(KEYBOARD_WIDTH / 2);
    expect(right(find('clear'))).toBe(KEYBOARD_WIDTH);
    expect(find('layout').x).toBe(0);
  });
});

describe('moving over the keys', () => {
  const step = (kind: KeyboardKind, from: string, arrow: Arrow) =>
    boardStep(keyboardPlaces(kind), oskKey(from), arrow)?.replace('osk:', '') ?? null;

  it.each(KINDS)('%s: the arrows reach every key from the first one', (kind) => {
    const places = keyboardPlaces(kind);
    const all = Object.keys(places);
    const seen = new Set([all[0]]);
    const queue = [all[0]];
    while (queue.length > 0) {
      const at = queue.shift()!;
      for (const arrow of ['up', 'down', 'left', 'right'] as const) {
        const to = boardStep(places, at, arrow);
        if (to && !seen.has(to)) {
          seen.add(to);
          queue.push(to);
        }
      }
    }
    expect(seen.size).toBe(all.length);
    expect(all.length).toBe(keyboardRows(kind).flat().length);
  });

  it('goes along a row, over the gap to the keys on the right', () => {
    expect(step('qwertz', 'p', 'right')).toBe('ú');
    expect(step('qwertz', 'ú', 'left')).toBe('p');
    expect(step('qwertz', 'ů', 'right')).toBeNull();
    expect(step('qwertz', 'q', 'left')).toBeNull();
  });

  it('goes up and down to the key nearest above or below', () => {
    expect(step('qwertz', 'delete', 'down')).toBe('ú');
    expect(step('qwertz', 'ú', 'up')).toBe('delete');
    expect(step('qwertz', 'ó', 'down')).toBe('clear');
    expect(step('qwertz', 'clear', 'up')).toBe('ď');
    expect(step('qwertz', 'g', 'down')).toBe('v');
    expect(step('qwertz', 'b', 'down')).toBe('space');
    expect(step('qwerty', 'delete', 'down')).toBe('p');
  });

  it('leaves the keyboard past its top and bottom rows', () => {
    expect(step('qwertz', 'ě', 'up')).toBeNull();
    expect(step('qwerty', '1', 'up')).toBeNull();
    expect(step('qwerty', 'space', 'down')).toBeNull();
  });
});

describe('the remembered layout', () => {
  it('is QWERTY unless QWERTZ was chosen', () => {
    expect(parseKeyboardKind(null)).toBe('qwerty');
    expect(parseKeyboardKind('nonsense')).toBe('qwerty');
    expect(parseKeyboardKind('qwertz')).toBe('qwertz');
  });
});
