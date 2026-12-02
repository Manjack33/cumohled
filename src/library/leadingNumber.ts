/**
 * A running number in front of a name, put there by whoever sorted the files:
 * `18 - Thor - Ragnarok` (a folder in viewing order), `I - Thor - Ragnarok` (the
 * film in the folder of its number), `09 - Petrolejovy princ (1965).mkv`. It is
 * no part of the title, and searched with it TMDB finds nothing.
 *
 * Only with a dash and a space after it (or `NN.`): `12 Angry Men` and `21 Jump Street` are
 * titles. A lone `X` is not read as a Roman number (`X - Men`), and four
 * digits are a year or a title (`2012 - …`, `1917 - …`).
 */
const ROMAN = 'I{1,3}|IV|VI{0,3}|IX|XI{1,3}|XIV|XV|XVI{0,3}|XIX|XX';
const LEADING_NUMBER = new RegExp(
  `^\\s*(?:(\\d{1,3})(?:\\s*[-–—]\\s+|\\.\\s+)|(${ROMAN})\\s+[-–—]\\s+)(?=\\p{L})`,
  'u'
);

/** The name without its leading number, and the number itself (null: none). */
export function splitLeadingNumber(name: string): { name: string; number: string | null } {
  const found = LEADING_NUMBER.exec(name);
  if (!found) return { name, number: null };
  const rest = name.slice(found[0].length);
  // Something must be left that is a name: letters, and more than one of them.
  if ((rest.match(/\p{L}/gu)?.length ?? 0) < 2) return { name, number: null };
  return { name: rest, number: found[1] ?? found[2] };
}

/** `I - Thor - Ragnarok` → `Thor - Ragnarok`; any other name as it is. */
export function stripLeadingNumber(name: string): string {
  return splitLeadingNumber(name).name;
}
