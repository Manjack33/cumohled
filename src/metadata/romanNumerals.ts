/**
 * Roman numerals in titles. People write "Police Academy II" where the database
 * has "Police Academy 2", and the other way round. The digit form is only ever
 * an additional way of reading a name — another query, another comparison —
 * never a replacement: "Rocky II" is officially written that way.
 */

/** II to XX. A lone I is left alone: it is a word ("I, Robot", Czech "i"). */
export const ROMAN_VALUES: Record<string, number> = {
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
  xiii: 13,
  xiv: 14,
  xv: 15,
  xvi: 16,
  xvii: 17,
  xviii: 18,
  xix: 19,
  xx: 20,
};

/**
 * A word of its own after at least one other: not the first word ("V for
 * Vendetta") and not half of a hyphenated one ("The X-Men"). "xXx" is no
 * number in this range.
 */
const SEVERAL_LETTERS =
  /(?<=\S\s+)(?:xviii|xvii|xvi|xiii|xii|xiv|xix|viii|vii|iii|xv|xx|xi|ii|iv|vi|ix)(?=$|\s|[:,])/gi;

/**
 * A single V or X counts only as a capital that ends the title or its main
 * part: elsewhere it is a word or a letter (Czech "v", "Batman v Superman").
 */
const ONE_LETTER = /(?<=\S\s+)[VX](?=$|:|\s+[-–—]\s)/g;

/** The title with its Roman numerals as digits; the same string when it has none. */
export function romanAsDigits(title: string): string {
  const digits = (numeral: string) => String(ROMAN_VALUES[numeral.toLowerCase()]);
  return title.replace(SEVERAL_LETTERS, digits).replace(ONE_LETTER, digits);
}
