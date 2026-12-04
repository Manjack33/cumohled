/**
 * A film series' name as shown: TMDB's, without the word it puts in them to say
 * what they are ("Alien Collection", "Vetřelec (kolekce)"). The tile says that
 * itself (CardMeta). Only for TMDB's series — a name that is the user's own
 * is never passed through here.
 */

// i18n-ignore-start: TMDB's wording, matched, never shown
/** "Collection" as TMDB's series names word it, in the languages offered for details. */
const WORD = [
  'collection', // en, fr
  'filmová kolekce', // cs
  'kolekce', // cs
  'filmová kolekcia', // sk
  'kolekcia', // sk
  'kolekcja', // pl
  'kolekcija', // hr, sr
  'kolekció', // hu
  'kollektion', // de
  'filmreihe', // de
  'sammlung', // de
  'colección', // es
  'collezione', // it
  'coleção', // pt
  'colecção', // pt
  'coletânea', // pt
  'collectie', // nl
  'samling', // da, no, sv
  'kolleksjon', // no
  'kokoelma', // fi
  'gyűjtemény', // hu
  'colecția', // ro
  'colecţia', // ro
  'colecție', // ro
  'koleksiyonu', // tr
  'koleksiyon', // tr
  'koleksi', // id
  'bộ sưu tập', // vi
  'συλλογή', // el
  'коллекция', // ru
  'колекція', // uk
  'колекция', // bg
  'колекција', // sr
  'אוסף', // he
  'مجموعة', // ar
].join('|');

/** Written against the name, with no space between. */
const JOINED = ['コレクション', '컬렉션', '合集', 'คอลเลกชัน'].join('|');

const ARTICLE = '(?:(?:the|la|le|die|il|a)\\s+)?';
const DASH = '[-–—:,|]';
// i18n-ignore-end

const ANY = `(?:${WORD}|${JOINED})`;
/** Not inside a longer word. */
const START = '(?<![\\p{L}\\p{M}\\p{N}])';
const END = '(?![\\p{L}\\p{M}\\p{N}])';
/** What may follow the name: nothing, or something in brackets (a year). */
const TAIL = '(?=\\s*(?:$|[(\\[（]))';

const PATTERNS = [
  // In brackets of its own, with at most two words beside it.
  `\\s*[(\\[（](?:[^()\\[\\]（）\\s]+\\s+){0,2}?${START}${ANY}${END}[)\\]）]`,
  // After a dash or a colon, an article with it.
  `\\s*${DASH}\\s*${ARTICLE}(?:${WORD})${END}${TAIL}`,
  // At the end, after a space.
  `\\s+(?:${WORD})${END}${TAIL}`,
  `\\s*(?:${JOINED})${TAIL}`,
  // In front: "Kolekce Alien", "Colección de Alien".
  `^(?:${WORD})(?:\\s*${DASH}\\s*|\\s+(?:(?:de|di|of)\\s+)?)(?=[\\p{Lu}\\p{N}])`,
].map((source) => new RegExp(source, 'giu'));

/** The name without the word; as it was where nothing else would be left. */
export function seriesTitle(name: string): string {
  const cut = PATTERNS.reduce((text, pattern) => text.replace(pattern, ''), name)
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cut || name;
}
