/**
 * Tags about language that people write after a title and that guessit leaves in
 * it: `Killers Of The Flower Moon CZtit (2023)`, `Červený Trpaslík Země zaslíbená
 * cz dabing`, `Bláznivá střela 1 novinka CZ dabing`. Not part of the name, and
 * searched with it they only lower the match.
 */
const TAGS = new Set([
  'cz', 'cze', 'cs', 'czech', 'sk', 'slo', 'en', 'eng', 'english', 'multi',
  'cztit', 'cztitulky', 'czsub', 'czdab', 'czdabing', 'skdab', 'sktit', 'entit',
  'tit', 'titulky', 'titulek', 'dab', 'dabing', 'dub', 'sub', 'subs', 'subtitles',
  'hd', 'fullhd', 'novinka', 'cesky', 'česky',
]);

// i18n-ignore-start: words looked for in folder names
/** Folders named for a language or for dubbing, which hold files and name nothing. */
const LANGUAGE_FOLDERS = new Set([
  'cz', 'cze', 'cs', 'czech', 'cesky', 'česky', 'sk', 'slo', 'en', 'eng', 'english',
  'dabing', 'dab', 'titulky', 'subs', 'original', 'orig', 'cz dabing', 'cz titulky',
]);
// i18n-ignore-end

/** `ENG`, `CZ dabing`: a folder that tells a language, not a show. */
export function isLanguageFolder(name: string): boolean {
  return LANGUAGE_FOLDERS.has(name.trim().toLowerCase());
}

/** One word of the name is only tags: `cz`, `CZtit`, `CZ-EN`, `cz,en`. */
function isTag(word: string): boolean {
  const parts = word.toLowerCase().split(/[-,/+]+/).filter(Boolean);
  return parts.length > 0 && parts.every((p) => TAGS.has(p));
}

/**
 * A title without language tags at its end. At least one word always stays, and
 * only whole words go: `Hd` inside `Hdr Test` is not touched.
 */
export function stripLanguageTags(title: string): string {
  const words = title.trim().split(/\s+/);
  while (words.length > 1 && isTag(words[words.length - 1].replace(/^[([]+|[)\]]+$/g, ''))) {
    words.pop();
  }
  return words.join(' ');
}
