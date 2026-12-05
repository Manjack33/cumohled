/**
 * Filename → structured guess, using guessit-js.
 *
 * The hard case this exists to solve is files that do NOT follow
 * `Show - S01E01.mkv`. A very common real-world shape is a junk filename
 * inside a well-named folder:
 *
 *     Blade Runner 2049 (2017)/1080p.BluRay.x264-GROUP.mkv
 *
 * Parsing the filename alone yields no usable title there, while the parent
 * directory has everything. So we parse both and pick the better result,
 * rather than trusting either blindly.
 *
 * Nothing here talks to TMDB. This stage only extracts what the *file* claims
 * to be; deciding which real title that corresponds to is the matching stage
 * (Phase 2), and keeping them separate means matching can be re-run and
 * improved without touching the filesystem again.
 */
import type { LibraryKind, LibraryRoot, MediaFile, ParseResultPayload } from './api';
import { normaliseTitle } from '../metadata/score';
import { splitLeadingNumber } from './leadingNumber';
import { isLanguageFolder, isOrganisingFolder, stripLanguageTags } from './titleTags';

/**
 * guessit-js, loaded on demand.
 *
 * It is ~390 kB of the bundle — the largest single thing in it — and it runs
 * only during a scan. Imported at module scope it was parsed at every launch,
 * on the startup path, for code that a browsing session may never touch.
 *
 * `parseMediaFile` stays **synchronous** so the batch `.map()` in `pipeline.ts`
 * does not have to become a sequence of awaits; callers load the module once up
 * front with `initParser`.
 */
type GuessitFn = typeof import('guessit-js').guessit;
let guessit: GuessitFn | null = null;

/**
 * Load the parser. Idempotent, and cheap after the first call — call it before
 * any batch rather than guarding every file.
 */
export async function initParser(): Promise<void> {
  if (guessit) return;
  guessit = (await import('guessit-js')).guessit;
}

/**
 * guessit's raw answer for one name, for reading its release tags (`source`,
 * `other`, `edition`…) rather than a title. `{}` when it throws — a name the
 * parser chokes on has no tags worth reading. Needs {@link initParser}.
 */
export function rawGuess(name: string): Record<string, unknown> {
  if (!guessit) {
    throw new Error('parser not loaded: call initParser() before rawGuess()');
  }
  try {
    return guessit(name, { type: 'movie' }) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Tokens that mean a "title" is really just release metadata. */
const TECHNICAL_TOKENS = new Set([
  'bluray',
  'blu-ray',
  'bdrip',
  'brrip',
  'dvdrip',
  'webrip',
  'web-dl',
  'webdl',
  'hdtv',
  'remux',
  'x264',
  'x265',
  'h264',
  'h265',
  'hevc',
  'avc',
  'xvid',
  'divx',
  '1080p',
  '720p',
  '2160p',
  '480p',
  '4k',
  'uhd',
  'hdr',
  'sdr',
  'dts',
  'ac3',
  'aac',
  'truehd',
  'atmos',
  'video',
  'movie',
  'film',
  'untitled',
  'main',
  'feature',
  'title',
]);

export interface Guess {
  title: string | null;
  year: number | null;
  season: number | null;
  episode: number | null;
  /**
   * The last episode a multi-episode file covers — `S01E01E02` is episodes 1
   * and 2 — or null for a file holding one. Only the first used to be kept,
   * so E02 showed as missing from a season that had it.
   */
  episodeLast: number | null;
  /** `dated`: an episode known by its date (`Show 2023-01-15`) in a TV folder. */
  kind: 'movie' | 'episode' | 'dated' | null;
  raw: Record<string, unknown>;
}

/** What is known from a name that says nothing, or was not asked. */
const NO_GUESS: Guess = {
  title: null,
  year: null,
  season: null,
  episode: null,
  episodeLast: null,
  kind: null,
  raw: {},
};

/** The highest of several episode numbers, or null when there are not several. */
function lastOf(value: unknown): number | null {
  if (!Array.isArray(value)) return null;
  const numbers = value.filter((n): n is number => typeof n === 'number');
  return numbers.length > 1 ? Math.max(...numbers) : null;
}

function firstOf<T>(value: T | T[] | undefined | null): T | null {
  if (value === undefined || value === null) return null;
  return Array.isArray(value) ? (value.length > 0 ? value[0] : null) : value;
}

/** Last parser failure, surfaced in the UI instead of being swallowed. */
export let lastParseError: string | null = null;

export function clearParseError() {
  lastParseError = null;
}

/**
 * Note a failure that happened somewhere else — the parse worker's own copy of
 * this module is the one that saw it, and the page reports what it is told.
 */
export function recordParseError(message: string) {
  lastParseError = message;
}

/**
 * `Film 2017 (2017)`: guessit takes the bracketed year and leaves the bare one
 * in the title, which then matched nothing ("Film 2017" is not a film). A
 * title that is only that number ("1917", "2012") keeps it.
 */
function withoutYear(title: string, year: number | null): string {
  if (year === null) return title;
  const cut = title.replace(new RegExp(`[\\s.]+${year}$`), '').trim();
  return cut || title;
}

/** `S01E09`, `1x09`: where a name's numbering of an episode begins. */
const EPISODE_NUMBERING =
  /(?<![\p{L}\p{N}])(?:s\d{1,3}[ ._-]*e\d{1,4}|\d{1,2}x\d{2,3})(?!\d)/iu;

/** `E05`, `Díl 5`, `5. díl`, `05 - …`: a file's name that begins with its numbering. */
const NUMBERING_AT_START = [
  // i18n-ignore-start: words looked for in file names
  /^(?:díl|dil|epizoda|epizóda|episode|ep|e)[ ._-]{0,3}\d{1,4}(?![\p{L}\p{N}])/iu,
  /^\d{1,4}[ ._-]{0,3}(?:díl|dil|epizoda|epizóda|episode)(?![\p{L}\p{N}])/iu,
  /^(?:season|série|serie|řada|rada|sezóna|sezona)[ ._-]*\d{1,3}[ ._,-]*(?:díl|dil|epizoda|epizóda|episode|ep|e)[ ._-]*\d/iu,
  // i18n-ignore-end
  // `05 - Title`, `05. Title`, `05-06 - Title`, `05`
  /^\d{1,3}(?:-\d{1,3})?(?:\s+[-–—]\s+|\.(?!\d)|\s*$)/u,
  // `05 Title`, `05_Title`: a number written with a leading zero
  /^0\d{1,2}(?![\p{L}\p{N}])/u,
];

/** A folder's name that says outright it holds one episode: `Show E05`, `Show - Díl 5`. */
const EPISODE_WORD_AND_NUMBER =
  /(?<![\p{L}\p{N}-])(?:díl|epizoda|episode|ep|e)[ ._]{0,2}\d{1,4}(?![\p{L}\p{N}])/iu; // i18n-ignore: words looked for in names

/**
 * What a file's name says before an episode's numbering begins: `''` when it
 * starts with the numbering (`S01E05.Title`, `05 - Title`), null when it holds
 * none. Whatever follows the numbering is the episode's, never the show's.
 * Tags in brackets in front do not count as words.
 */
export function textBeforeNumbering(fileName: string): string | null {
  const bare = fileName
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/^(?:\s*[[({][^\])}]*[\])}])+[ ._-]*/, '');
  // `24 - S01E01`: with S01E05 or 1x05 in the name, that is where numbering is.
  const found = EPISODE_NUMBERING.exec(bare);
  if (found) return bare.slice(0, found.index).replace(/^[\s._-]+|[\s._–—-]+$/g, '');
  return NUMBERING_AT_START.some((pattern) => pattern.test(bare)) ? '' : null;
}

/**
 * A file's guess without a title taken from after its numbering. In a film
 * folder only `S01E05` and `1x05` count: `05 - Thor` is a running number there.
 */
function withoutWordsAfterNumbering(guess: Guess, fileName: string, kind: LibraryKind): Guess {
  if (!guess.title) return guess;
  if (
    kind === 'movies' &&
    !(EPISODE_NUMBERING.test(fileName) && guess.season !== null && guess.episode !== null)
  ) {
    return guess;
  }
  const before = textBeforeNumbering(fileName);
  if (before === null) return guess;
  if (before !== '') {
    const title = squished(guess.title);
    if (!title || squished(before).includes(title) || !squished(fileName).includes(title)) {
      return guess;
    }
  }
  return { ...guess, title: null };
}

/**
 * Whether the only "part" in a name stands after an episode's numbering:
 * `Show.S01E09.Title.Part.2`. It belongs to the episode's title, and put on the
 * show's name ("X-Men 97 Part 2") nothing was found. An episode can sit in a
 * film library, where it is read by these rules too.
 */
function isEpisodesPart(input: string): boolean {
  const numbering = EPISODE_NUMBERING.exec(input);
  if (!numbering) return false;
  return !/(?<!\p{L})(?:part|pt)(?!\p{L})/iu.test(input.slice(0, numbering.index));
}

/**
 * A film's title, with the pieces guessit moves into fields of their own put
 * back. `Dune.Part.Two.2024` is `{title: "Dune", part: 2}` — searched as
 * "Dune" it matched "The Dune" (2025). `F1 (2025)` is `{film: 1}` with no title
 * at all. `Spider-Man - Across the Spider-Verse` is "Spider-Man" with the rest
 * as an `alternative_title`; the whole name is kept, and the matcher searches
 * the part before " - " as well. A number of a CD (`cd`) is not part of the
 * title and stays out.
 */
function filmTitle(input: string, raw: Record<string, unknown>): string | null {
  let title = firstOf(raw.title as string | string[] | undefined);
  if (typeof title !== 'string' || !title.trim()) {
    // `F1`, `F9`: the name starts with the film's own number. guessit also
    // reads `Film f01` as film 1, but there "Film" is the title and stays.
    const lead = /^f(\d{1,2})(?![a-z0-9])/i.exec(input);
    return typeof raw.film === 'number' && lead && Number(lead[1]) === raw.film
      ? `F${raw.film}`
      : null;
  }
  title = title.trim();
  // Every alternative title, not only the first: `Ia - Spider-Man - Návrat domů`
  // gives two (`Spider-Man`, `Návrat domů`), and the first alone cut the name
  // short. Each is appended only while the file's name has it right after the
  // text so far, so a stray tag never joins in.
  const alts = ([] as unknown[]).concat(raw.alternative_title ?? []);
  const words = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim();
  for (const alt of alts) {
    if (typeof alt !== 'string' || !alt.trim()) break;
    if (!words(input).includes(`${words(title)} ${words(alt)}`)) break;
    title = `${title} - ${alt.trim()}`;
  }
  const part = firstOf(raw.part as number | number[] | undefined);
  if (typeof part === 'number' && !/\bpart\b/i.test(title) && !isEpisodesPart(input)) {
    title = `${title} Part ${part}`;
  }
  return title;
}

/**
 * `Spider-Man.2002.mkv`: guessit takes a word, a hyphen and the rest at the very
 * start of a name for a release group's prefix, and reads a film called "Man" by
 * a group called "Spider" (`Ant-Man`, `Iron-Man`, `Jean-Claude` the same). A
 * title with a hyphen is far more common there than a group in front, so the two
 * halves are put back together. A group at the end (`…BluRay-GROUP`), a
 * bracketed one in front (`[GROUP] Film`) and `-sample` are not touched. A
 * scene file named after its group (`grp-film.2010.mkv` in `Film.2010…-GRP`)
 * stays as guessit read it, because its folder names that group; with no such
 * folder it becomes `grp-film`, which matches nothing rather than the wrong film.
 */
function withHyphenedTitle(
  input: string,
  raw: Record<string, unknown>,
  folder: string | null
): Record<string, unknown> {
  const group = raw.release_group;
  const title = raw.title;
  if (typeof group !== 'string' || typeof title !== 'string' || !group || !title.trim()) {
    return raw;
  }
  const escaped = group.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (folder && new RegExp(`-${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(folder)) return raw;
  const firstWord = title.trim().split(/\s+/)[0];
  const lead = input.slice(0, group.length + 1 + firstWord.length);
  if (lead.toLowerCase() !== `${group}-${firstWord}`.toLowerCase()) return raw;
  const fixed: Record<string, unknown> = { ...raw, title: `${lead.slice(0, group.length)}-${title.trim()}` };
  delete fixed.release_group;
  return fixed;
}

/** `folder`: the name of the folder a file is in, when `input` is the file's name. */
function runGuessit(input: string, kind: LibraryKind, folder: string | null = null): Guess {
  // A programming error, not a bad filename: some caller started parsing
  // without loading the parser. Thrown rather than folded into `lastParseError`
  // so it stops the run loudly instead of quietly recording every file as
  // unparseable, which looks identical to a library of unrecognisable names.
  if (!guessit) {
    throw new Error('parser not loaded: call initParser() before parseMediaFile()');
  }

  // `18 - Thor - Ragnarok`, `I - Thor - Ragnarok`: a running number put there by
  // whoever sorted the files is no part of a film's name. Not for a show, where
  // `01 - Pilot` is the episode's number.
  const lead = kind === 'movies' ? splitLeadingNumber(input) : { name: input, number: null };
  input = lead.name;

  let raw: Record<string, unknown>;
  try {
    // The type hint matters: without it "Show 2019" is ambiguous between a
    // movie titled with a year and a series episode.
    raw = withHyphenedTitle(
      input,
      guessit(input, { type: kind === 'movies' ? 'movie' : 'episode' }) as Record<string, unknown>,
      folder
    );
    if (lead.number !== null) raw = { ...raw, leading_number: lead.number };
  } catch (e) {
    // Never swallow this silently — a parser that throws on every file looks
    // exactly like a parser that works and finds nothing.
    lastParseError = `${input}: ${e instanceof Error ? e.message : String(e)}`;
    return NO_GUESS;
  }

  const type = raw.type as string | undefined;
  const year = typeof raw.year === 'number' ? raw.year : null;
  const title = kind === 'movies' ? filmTitle(input, raw) : firstOf(raw.title as string | string[]);

  return {
    title:
      typeof title === 'string' && title.trim()
        ? withoutYear(stripLanguageTags(title.trim()), year)
        : null,
    year,
    season: typeof firstOf(raw.season) === 'number' ? (firstOf(raw.season) as number) : null,
    episode: typeof firstOf(raw.episode) === 'number' ? (firstOf(raw.episode) as number) : null,
    episodeLast: lastOf(raw.episode),
    kind: type === 'movie' || type === 'episode' ? type : null,
    raw,
  };
}

/**
 * How much do we trust this guess? Used only to choose between the filename
 * and the parent directory — not as a match confidence.
 */
function scoreGuess(guess: Guess, kind: LibraryKind): number {
  if (!guess.title) return 0;

  const normalised = guess.title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  if (!normalised) return 0;

  // A "title" that is really a codec or resolution is worse than nothing,
  // because it would silently poison the TMDB query later.
  if (TECHNICAL_TOKENS.has(guess.title.toLowerCase().replace(/\s+/g, ''))) return 0;
  // Only a number: a disc's `00001`, unless a year stands beside it. `1917 (2019)`
  // and `2012.2009` are films.
  if (/^\d+$/.test(normalised) && !guess.year) return 0;

  let score = 1;
  if (guess.title.length >= 3) score += 1;
  if (guess.year) score += 2;

  if (kind === 'tv') {
    if (guess.season !== null) score += 2;
    if (guess.episode !== null) score += 2;
  }

  return score;
}

/** Words a season's folder is called by, followed by its number. */
const SEASON_WORDS = [
  'seasons',
  'season',
  'saisons',
  'saison',
  'staffel',
  'sæson',
  'saeson',
  'sesong',
  'säsong',
  'sasong',
  'series',
  'serie',
  'série', // i18n-ignore: words looked for in folder names
  'řada', // i18n-ignore: words looked for in folder names
  'rada',
  'temporadas',
  'temporada',
  'stagione',
  'сезон',
  'sezon',
  'sezona',
  'sezóna', // i18n-ignore: words looked for in folder names
  'seizoen',
  'kausi',
  'évad',
  'evad',
  '시즌',
  'シーズン',
];
/** Folders of one disc of a season or a film: the same layout, but no season number. */
const DISC_WORDS = ['disc', 'disk', 'dvd', 'bd'];
const SPECIALS = new Set([
  'specials',
  'special',
  'spezial',
  'specialer',
  'speciale',
  'speciali',
  'especiales',
  'spéciaux',
  'speciaux',
]);

/** The number after a word from `words`, as long as no letter joins on to it. */
function numberAfterWord(lower: string, words: string[]): number | null {
  for (const word of words) {
    if (!lower.startsWith(word)) continue;
    const found = /^[ ._-]*(\d{1,4})(?![\p{L}\p{N}])/u.exec(lower.slice(word.length));
    if (found) return Number(found[1]);
  }
  return null;
}

/** The number in front of the word, with its mark: `1. série`, `2nd Season`. */
function numberBeforeWord(lower: string): number | null {
  const found = /^(\d{1,3})(?:\.|st|nd|rd|th)[ ._-]*/.exec(lower);
  if (!found) return null;
  const rest = lower.slice(found[0].length);
  const word = SEASON_WORDS.find(
    (w) => rest.startsWith(w) && /^(?:$|\s*[([-])/.test(rest.slice(w.length))
  );
  return word ? Number(found[1]) : null;
}

/**
 * Whether a folder's name says it holds a season or a disc, and so never names
 * a show: `Staffel 1`, `1. série`, `Specials`, `S01`, `第1季`. The same rule, and
 * the same list of test names, as `util::is_season_folder` in Rust.
 */
export function isSeasonFolder(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (SPECIALS.has(lower) || /^s\d+$/.test(lower) || /^第.+季$/.test(lower)) return true;
  return (
    numberAfterWord(lower, [...SEASON_WORDS, ...DISC_WORDS]) !== null ||
    numberBeforeWord(lower) !== null
  );
}

/** The season a season folder holds: 0 for Specials, null for a disc or any other folder. */
export function seasonOfFolder(name: string): number | null {
  const lower = name.trim().toLowerCase();
  if (SPECIALS.has(lower)) return 0;
  const short = /^s(\d+)$/.exec(lower) ?? /^第(\d+)季$/.exec(lower);
  return short ? Number(short[1]) : (numberAfterWord(lower, SEASON_WORDS) ?? numberBeforeWord(lower));
}

/** `Show Serie 2`, `Show - 2. série`: a folder naming a show and its season at once. */
const SHOW_AND_SEASON =
  /^(.*?[^ ._-])[ ._-]+(?:(?:season|série|serie|řada|sezóna|sezona)[ ._-]*(\d{1,2})|(\d{1,2})(?:\.|st|nd|rd|th)[ ._-]*(?:season|série|serie|řada|sezóna|sezona))$/iu; // i18n-ignore: words looked for in folder names

/** The show and the season in a folder's name that holds both, or null. */
export function showAndSeason(name: string): { show: string; season: number } | null {
  const found = SHOW_AND_SEASON.exec(name.trim());
  return found ? { show: found[1], season: Number(found[2] ?? found[3]) } : null;
}

/**
 * A folder's name read as what may name the files in it. For a show, a number at
 * the end of the folder's name is part of the name (`X-Men 97`, `The 100`) once
 * the file has an episode number of its own: guessit takes it for an episode.
 */
function readFolder(name: string, kind: LibraryKind, fileNumbered: boolean): Guess {
  if (kind !== 'tv') return runGuessit(name, kind);
  const seasoned = showAndSeason(name);
  if (seasoned) {
    return {
      ...readFolder(seasoned.show, kind, true),
      season: seasoned.season,
      episode: null,
      episodeLast: null,
      kind: 'episode',
    };
  }
  const guess = runGuessit(name, kind);
  if (!fileNumbered || guess.episode === null) return guess;
  if (EPISODE_NUMBERING.test(name) || EPISODE_WORD_AND_NUMBER.test(name)) return guess;
  // `Show 1-8` holds a range, and guessit's title for it is right.
  if (guess.title && guess.episodeLast !== null) return guess;
  const named = runGuessit(name, 'movies');
  return named.title ? { ...named, episode: null, episodeLast: null, kind: 'episode' } : guess;
}

/**
 * What a folder above a season folder says the show is called, if anything. A
 * name of only digits counts here (`24`, `1923`): the file is already known to
 * be an episode, and this folder holds its seasons, so it can only be the show.
 */
function folderName(
  name: string,
  kind: LibraryKind
): { title: string; year: number | null; season: number | null } | null {
  const guess = readFolder(name, kind, true);
  if (scoreGuess(guess, kind) > 0 && guess.title) {
    return { title: guess.title, year: guess.year, season: guess.season };
  }
  return NUMBER_NAME.test(name.trim()) ? { title: name.trim(), year: null, season: null } : null;
}

/** A name of digits only, dashes between them allowed: `24`, `1923`, `9-1-1`. */
const NUMBER_NAME = /^\d+(?:-\d+)*$/;

/** A title's words without the spaces between them: `Blade Runner`, `bladerunner`. */
function squished(title: string): string {
  return normaliseTitle(title).replace(/\s+/g, '');
}

/**
 * Whether a file's title and its folder's speak of one thing: the same name, or
 * a file naming only part of the folder's (`Mission Impossible - Fallout (2018)/
 * Fallout.mkv`). Only then does the folder's year say anything about the file.
 * More words on the file's side is the other way round and does not fit:
 * `Back to the Future Part II` in `Back to the Future (1985)` is another film.
 */
function fitsFolder(fileTitle: string, folderTitle: string): boolean {
  if (squished(fileTitle) === squished(folderTitle)) return true;
  const folderWords = new Set(normaliseTitle(folderTitle).split(' '));
  return normaliseTitle(fileTitle)
    .split(' ')
    .every((word) => folderWords.has(word));
}

/**
 * A file name that only looks like a title, read inside a folder that has one:
 * a disc ripper's `title_t00`, `abc123`, a release group joined to the film's
 * name (`grp-inception`, `grp inception`). Written by tools, so all in lower
 * case and without spaces, or one word before the folder's own name. Getting
 * this wrong reads a file as its folder's film, as every file was before.
 */
function isReleaseJunk(title: string, folderTitle: string): boolean {
  const t = title.trim();
  if (t.length < 2 || /^title[ _-]?t?\d+$/i.test(t)) return true;
  if (/\p{Lu}/u.test(t)) return false;
  if (/^(?:\p{L}+\d+|\d+\p{L}+)$/u.test(t)) return true;
  const folder = normaliseTitle(folderTitle);
  if (!folder) return false;
  if (!/\s/.test(t)) {
    // Without "part 2": the file may write it `partii`, or `parttwo`.
    const stem = folder.replace(/\s+part \d+$/, '').replace(/\s+/g, '');
    return /[-_]/.test(t) && squished(t).includes(stem);
  }
  const words = normaliseTitle(t).split(' ');
  return words.length === folder.split(' ').length + 1 && words.slice(1).join(' ') === folder;
}

/** Directory name only, from a full path (handles Windows and UNC paths). */
export function baseName(dir: string): string {
  const parts = dir.split(/[\\/]/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : dir;
}

/**
 * The directory above `dir`, or null at the top. Cut from the string rather
 * than rebuilt from its parts, which lost a leading `\\` or `/` and so put
 * every show folder on a network share or on Linux outside its library.
 */
export function parentOf(dir: string): string | null {
  const trimmed = dir.replace(/[\\/]+$/, '');
  const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  const parent = cut > 0 ? trimmed.slice(0, cut).replace(/[\\/]+$/, '') : '';
  return parent.replace(/[\\/]/g, '') === '' ? null : parent;
}

/** Comparable form of a path: separators unified, case folded, no trailing slash. */
export function comparablePath(path: string): string {
  return path
    .replace(/[\\/]+/g, '/')
    .replace(/\/$/, '')
    .toLowerCase();
}

/**
 * The season named by the nearest season folder at or above `dir`, looking past
 * folders of discs and languages, and never at the library folder.
 */
function seasonAbove(dir: string, rootPath: string | undefined): number | null {
  let at: string | null = dir;
  while (at !== null && (rootPath === undefined || comparablePath(at) !== comparablePath(rootPath))) {
    const name = baseName(at);
    if (!isSeasonFolder(name) && !isLanguageFolder(name)) return null;
    const season = isSeasonFolder(name) ? seasonOfFolder(name) : null;
    if (season !== null) return season;
    at = parentOf(at);
  }
  return null;
}

/** Whether a season or disc folder stands between `dir` and the library folder. */
function hasSeasonFolder(dir: string, rootPath: string): boolean {
  let at: string | null = dir;
  while (at !== null && comparablePath(at) !== comparablePath(rootPath)) {
    if (isSeasonFolder(baseName(at))) return true;
    at = parentOf(at);
  }
  return false;
}

export interface ParsedFile extends Guess {
  from: 'file' | 'parent';
  /** True when neither source produced anything usable — needs attention. */
  needsAttention: boolean;
}

/**
 * `rootPath` is the library folder the file was found under. It bounds the
 * climb to the show folder below: never to the library folder itself or above,
 * because "TV" or "Serier" is not a show.
 */
export function parseMediaFile(file: MediaFile, kind: LibraryKind, rootPath?: string): ParsedFile {
  const fromFile = withoutWordsAfterNumbering(
    runGuessit(file.file_name, kind, baseName(file.parent_dir)),
    file.file_name,
    kind
  );
  const fileScore = scoreGuess(fromFile, kind);

  // The library folder never names a file: `D:/Movies/1917 (2019).mkv` is not
  // a film called Movies, and the year on `Films 2019` says nothing either.
  const parentName = baseName(file.parent_dir);
  const parentIsRoot =
    rootPath !== undefined && comparablePath(file.parent_dir) === comparablePath(rootPath);
  const parentIsSeason = !parentIsRoot && isSeasonFolder(parentName);
  // `Show/ENG/S01E01.mkv`: a folder for a language names nothing, like a season's.
  const parentIsLanguage = !parentIsRoot && !parentIsSeason && isLanguageFolder(parentName);
  const fromParent = parentIsRoot
    ? NO_GUESS
    : parentIsSeason || parentIsLanguage
      ? { ...NO_GUESS, season: seasonAbove(file.parent_dir, rootPath) }
      : readFolder(parentName, kind, fromFile.episode !== null);
  const parentScore = scoreGuess(fromParent, kind);

  // Prefer the filename on a tie: it is the more specific source, and for TV
  // it is usually the only thing carrying the episode number.
  //
  // A film's folder wins only when the file has no title of its own or fits it:
  // a year on the folder is not a better name, and all three parts of a trilogy
  // kept in the first film's folder were linked to the first film at full
  // confidence. Not for TV, where a file named only for its episode (`Pilot`)
  // does not name the show.
  const ownTitle =
    kind === 'movies' &&
    fileScore > 0 &&
    !!fromFile.title &&
    !!fromParent.title &&
    !fitsFolder(fromFile.title, fromParent.title) &&
    !isReleaseJunk(fromFile.title, fromParent.title);
  const useParent = parentScore > fileScore && !ownTitle;
  let chosen = useParent ? fromParent : fromFile;

  // `Show/Season 1/S01E01.mkv`: the file name has only numbering and so has
  // its folder, so neither yields a title — and an untitled file was saved,
  // matched against nothing, and shown nowhere. The show is named one folder
  // up. Only the title is taken from there; the numbering stays the file's.
  let fromGrandparent = false;
  let seasonAboveShow: number | null = null;
  if (!chosen.title || ((parentIsSeason || parentIsLanguage) && fileScore === 0)) {
    let grandparent = parentOf(file.parent_dir);
    // `Show/Staffel 1/Disc 2/S01E05.mkv`
    while (
      grandparent !== null &&
      (isSeasonFolder(baseName(grandparent)) || isLanguageFolder(baseName(grandparent)))
    ) {
      grandparent = parentOf(grandparent);
    }
    const insideRoot: boolean =
      grandparent !== null &&
      (rootPath === undefined ||
        comparablePath(grandparent).startsWith(comparablePath(rootPath) + '/'));
    if (grandparent !== null && insideRoot) {
      const above = folderName(baseName(grandparent), kind);
      if (above) {
        chosen = { ...chosen, title: above.title, year: chosen.year ?? above.year };
        seasonAboveShow = above.season;
        fromGrandparent = true;
      }
    }
    // `X-Men 97/Season 1/S01E01.mkv` with `X-Men 97` as the library folder: a
    // season folder directly in it makes it the show's own, for files with no
    // name of their own. Never for a folder that only sorts (`TV`).
    if (
      !chosen.title &&
      kind === 'tv' &&
      rootPath !== undefined &&
      grandparent !== null &&
      comparablePath(grandparent) === comparablePath(rootPath) &&
      (parentIsSeason || parentIsLanguage) &&
      hasSeasonFolder(file.parent_dir, rootPath) &&
      !isOrganisingFolder(baseName(rootPath))
    ) {
      const above = folderName(baseName(rootPath), kind);
      if (above) {
        chosen = { ...chosen, title: above.title, year: chosen.year ?? above.year };
        seasonAboveShow = above.season;
        fromGrandparent = true;
      }
    }
    // `24/S01E01.mkv`: a show named only with a number, with nothing between it
    // and the library folder. Not `Show/2/S02E01.mkv`, where it is the season.
    if (
      !chosen.title &&
      !parentIsRoot &&
      kind === 'tv' &&
      NUMBER_NAME.test(parentName.trim()) &&
      Number(parentName) !== chosen.season &&
      (grandparent === null || !insideRoot)
    ) {
      chosen = { ...chosen, title: parentName.trim() };
      fromGrandparent = true;
    }
  }

  // The folder's year, only where it speaks of this file.
  const lendsYear =
    !chosen.title ||
    fromFile.title === null ||
    (fromParent.title !== null && fitsFolder(chosen.title, fromParent.title));

  // Episode numbers live in the filename even when the title lives in the
  // folder, so merge rather than discarding one side entirely.
  const numbered =
    (chosen.season ?? fromFile.season ?? fromParent.season) !== null ||
    (chosen.episode ?? fromFile.episode ?? fromParent.episode) !== null;
  const merged: Guess = {
    ...chosen,
    // Numbers are how a series is told from a film (`groupFiles`). A date in the
    // name of a file in a TV folder is the one other sign of an episode.
    kind: kind === 'tv' && !numbered && fromFile.raw.date ? 'dated' : chosen.kind,
    season: chosen.season ?? fromFile.season ?? fromParent.season ?? seasonAboveShow,
    episode: chosen.episode ?? fromFile.episode ?? fromParent.episode,
    // From whichever side supplied the episode number, so the range and its
    // start never come from two different guesses.
    episodeLast:
      chosen.episode !== null
        ? chosen.episodeLast
        : fromFile.episode !== null
          ? fromFile.episodeLast
          : fromParent.episodeLast,
    year: chosen.year ?? fromFile.year ?? (lendsYear ? fromParent.year : null),
  };

  return {
    ...merged,
    from: useParent || fromGrandparent ? 'parent' : 'file',
    needsAttention: !merged.title,
  };
}

/**
 * Runs the parser against a known-good string in the *browser* environment.
 * guessit-js behaving correctly under Node proves nothing about WebView2.
 */
export async function selfTest(): Promise<string> {
  // Deliberately an awkward name: the season and episode appear twice, in two
  // different notations, with a release-group suffix on the end. A tidy
  // filename would pass even if guessit had not loaded at all.
  const sample = 'Example Show S01 - S01E01 - E01 GROUP.mp4';
  try {
    // Loading it is now part of what this tests: a dynamic import that fails in
    // WebView2 would look exactly like a parser that throws.
    await initParser();
    const raw = (guessit as GuessitFn)(sample, { type: 'episode' }) as Record<string, unknown>;
    return `OK: ${JSON.stringify(raw)}`;
  } catch (e) {
    return `THREW: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`;
  }
}

export function toPayload(file: MediaFile, parsed: ParsedFile): ParseResultPayload {
  return {
    id: file.id,
    title: parsed.title,
    year: parsed.year,
    season: parsed.season,
    episode: parsed.episode,
    episode_last: parsed.episodeLast,
    kind: parsed.kind,
    from: parsed.from,
    raw_json: JSON.stringify(parsed.raw),
  };
}

/** The library folder a file was found under; the longest match wins. */
function rootForPath(roots: LibraryRoot[], path: string): LibraryRoot | null {
  let best: LibraryRoot | null = null;
  for (const root of roots) {
    if (path.startsWith(root.path) && (!best || root.path.length > best.path.length)) {
      best = root;
    }
  }
  return best;
}

/**
 * Parse one file as the library it lives in: that library's kind decides
 * movie-or-episode, and its folder bounds how far up a title may be looked
 * for. Shared by the scan, the parse worker and the developer tools so the
 * three cannot differ. Needs {@link initParser}.
 */
export function parseForLibrary(file: MediaFile, roots: LibraryRoot[]): ParseResultPayload {
  const root = rootForPath(roots, file.path);
  const kind: LibraryKind = root?.kind ?? 'movies';
  return toPayload(file, parseMediaFile(file, kind, root?.path));
}
