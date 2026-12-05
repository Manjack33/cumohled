/**
 * Folders decide together: the episodes under a show's folder are one show, so
 * one name read badly, or in another language, does not make a second one.
 *
 * Pure functions over what the parser stored; nothing here reads the disk or
 * needs guessit, so the review queue can group on the page as the matcher does.
 *
 * The cautious cases are the point (a wrong match is worse than none): the
 * library folder and folders that only sort (`Downloads`) unite nothing, and
 * neither does a folder whose file names are plainly of different shows.
 */
import type { LibraryRoot, MediaFile } from './api';
import {
  baseName,
  comparablePath,
  isSeasonFolder,
  parentOf,
  showAndSeason,
  textBeforeNumbering,
} from './parse';
import { isLanguageFolder, isOrganisingFolder, stripLanguageTags } from './titleTags';
import { MATCH_THRESHOLD, normaliseTitle, scoreCandidate } from '../metadata/score';

/**
 * A series is identified by its episode numbering, or a date a TV folder's file
 * is named by, not by which folder it came from: a mislabelled root should not
 * force the wrong provider.
 */
export function isSeriesFile(file: MediaFile): boolean {
  return (
    file.parsed_season !== null || file.parsed_episode !== null || file.parsed_kind === 'dated'
  );
}

/**
 * The year of an episode's file, when it says which show this is: from a folder
 * or before the numbering (`Doctor.Who.2005.S01E01`). After the numbering it
 * says when the episode aired, and differs from season to season of one show.
 */
export function showYearOf(file: MediaFile): number | null {
  const year = file.parsed_year;
  if (!year) return null;
  const at = file.file_name.indexOf(String(year));
  if (at < 0) return year;
  if (textBeforeNumbering(file.file_name) === '') return null;
  const numbering = file.file_name.search(/s\d{1,3}\s*e\d|\d{1,2}x\d{2}|season/i);
  return numbering < 0 || at < numbering ? year : null;
}

/** The library folder a file is in; the longest one wins. */
export function rootOf(parentDir: string, roots: LibraryRoot[]): LibraryRoot | null {
  const dir = `${comparablePath(parentDir)}/`;
  let best: LibraryRoot | null = null;
  for (const root of roots) {
    if (
      dir.startsWith(`${comparablePath(root.path)}/`) &&
      (!best || root.path.length > best.path.length)
    ) {
      best = root;
    }
  }
  return best;
}

/** A show's name as a folder writes it, without tags; null when it names no show. */
export function nameOfFolder(
  name: string
): { title: string; year: number | null; country: string | null } | null {
  const year = /[([]((?:19|20)\d{2})[)\]]/.exec(name);
  const country = /\(([A-Z]{2,3})\)/.exec(name);
  let words = name.replace(/[[{][^\]}]*[\]}]/g, ' ').replace(/\([^)]*\)/g, ' ').trim();
  words = /\s/.test(words) ? words.replace(/_+/g, ' ') : words.replace(/[._]+/g, ' ');
  words = words.replace(
    /(?<=\S)\s+(?:s\d{1,2}(?:\s*e\d+)?|\d{1,2}x\d{2,3}|2160p|1080p|720p|480p|bluray|web ?dl|webrip|hdtv|x26[45]|hevc|complete)(?![\p{L}\p{N}])[\s\S]*$/iu,
    ''
  );
  words = showAndSeason(words)?.show ?? words;
  words = words
    .replace(/^\d{1,3}\s+-\s+(?=\S)/, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s._-]+$/, '')
    .trim();
  if (!words || isOrganisingFolder(words)) return null;
  return {
    title: stripLanguageTags(words),
    year: year ? Number(year[1]) : null,
    country: country ? country[1] : null,
  };
}

/** `Show.S01E02.1080p-GRP`: the show a release's folder names, `''` for none; null otherwise. */
function releaseShow(name: string): string | null {
  const marker =
    /(?<![\p{L}\p{N}])(?:s\d{1,2}(?:[ ._-]*e\d{1,4})?(?:-s?\d{1,2})?|\d{1,2}x\d{2,3})(?![\p{L}\p{N}])/iu.exec(
      name
    );
  const before = marker ? name.slice(0, marker.index) : showAndSeason(name)?.show;
  if (before === undefined) return null;
  return nameOfFolder(before)?.title ?? '';
}

type Place =
  /** A show's own folder. */
  | { at: 'show'; folder: string; seasonDir: string | null }
  /** A release's folder beside others: named after the show, in a folder that is not. */
  | { at: 'release'; folder: string; show: string; seasonDir: string | null }
  /** A season folder with no show folder above it: in the library folder or a sorting one. */
  | { at: 'bare'; folder: string; seasonDir: string };

const squished = (name: string) => normaliseTitle(name).replace(/\s+/g, '');

/** Where a file's folder stands; null for one lying loose in a folder that unites nothing. */
function placeOf(parentDir: string, rootPath: string | null): Place | null {
  const isRoot = (dir: string) =>
    rootPath !== null && comparablePath(dir) === comparablePath(rootPath);
  let at: string = parentDir;
  /** The outermost season or disc folder passed on the way up. */
  let seasonDir: string | null = null;
  const bare = (folder: string): Place | null =>
    seasonDir === null ? null : { at: 'bare', folder, seasonDir };
  for (;;) {
    if (isRoot(at)) return bare(at);
    const name = baseName(at);
    const season = isSeasonFolder(name);
    const above = parentOf(at);
    if (season || isLanguageFolder(name)) {
      if (season) seasonDir = at;
      if (above === null) return null;
      at = above;
      continue;
    }
    if (isOrganisingFolder(name)) return bare(at);
    const show = releaseShow(name);
    if (show === null) return { at: 'show', folder: at, seasonDir };
    if (above === null) return null;
    const outer = squished(baseName(above));
    const named = squished(show);
    // `Show/Show.S01.1080p`: the release folder is as good as a season folder.
    if (!named || (!isRoot(above) && outer && (outer.includes(named) || named.includes(outer)))) {
      seasonDir = at;
      at = above;
      continue;
    }
    return { at: 'release', folder: above, show, seasonDir };
  }
}

/**
 * The folder of the show a file in `parentDir` belongs to: the first one above
 * season, disc and language folders. Null when that is the library folder, or a
 * folder that only sorts.
 */
export function seriesFolderOf(parentDir: string, rootPath: string | null): string | null {
  const place = placeOf(parentDir, rootPath);
  if (!place || place.at === 'bare') return null;
  return place.at === 'show' ? place.folder : parentDir;
}

/** Words too common to say that two names are of one show. */
const COMMON_WORDS = new Set([
  'the', 'a', 'an', 'of', 'and', 'in', 'on', 'at', 'to', 'na', 've', 'se', 'si', 'za', 'do',
  'tv', 'show', 'series', 'season', 'serie', 'part',
]);

export function wordsOf(name: string): string[] {
  const all = normaliseTitle(name).split(' ').filter(Boolean);
  const telling = all.filter((w) => w.length > 1 && !COMMON_WORDS.has(w) && !/^\d+$/.test(w));
  // `24`, `V`: nothing but the whole name tells.
  return telling.length > 0 ? telling : [all.join(' ')];
}

export function shareAWord(a: string, b: string): boolean {
  const words = new Set(wordsOf(a));
  return wordsOf(b).some((w) => words.has(w));
}

/**
 * Whether file names are plainly of different shows: after joining those that
 * share a word with each other or with the folder's names, more than one group
 * of file names is left.
 */
function plainlyDifferent(fileNames: string[], folderNames: string[]): boolean {
  if (fileNames.length < 2) return false;
  const groups: { words: Set<string>; ofFiles: boolean }[] = [];
  const add = (names: string[], ofFiles: boolean) => {
    const joined = { words: new Set(names.flatMap(wordsOf)), ofFiles };
    for (let i = groups.length - 1; i >= 0; i--) {
      if (![...groups[i].words].some((w) => joined.words.has(w))) continue;
      const [other] = groups.splice(i, 1);
      for (const w of other.words) joined.words.add(w);
      joined.ofFiles ||= other.ofFiles;
      i = groups.length;
    }
    groups.push(joined);
  };
  if (folderNames.length > 0) add(folderNames, false);
  for (const name of fileNames) add([name], true);
  return groups.filter((g) => g.ofFiles).length > 1;
}

export interface FolderShow {
  folder: string;
  /**
   * What to search for, in order: the folder's names, then the files' by how
   * many use them; the other way round with `ownFirst`.
   */
  names: string[];
  fileIds: number[];
  /** Loose files named unlike their folder: their names go before its name. */
  ownFirst?: boolean;
  /** Such files, set apart from the rest of their folder. */
  apart?: boolean;
  /** Names to search each on its own: files surely of another show are not linked with the rest. */
  checks?: NameCheck[];
  /** The names that are the folder's, for what is left once such files are taken out. */
  folderNames?: string[];
}

export interface NameCheck {
  name: string;
  year: number | null;
  fileIds: number[];
}

interface Member {
  file: MediaFile;
  seasonDir: string | null;
}

/** Names, the most used first, each once however it is written. */
function mostUsed(names: string[]): string[] {
  const counts = new Map<string, { name: string; n: number }>();
  for (const name of names) {
    const key = normaliseTitle(name);
    const seen = counts.get(key);
    if (seen) seen.n++;
    else counts.set(key, { name, n: 1 });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).map((c) => c.name);
}

function once(names: string[]): string[] {
  const seen = new Set<string>();
  return names.filter((name) => {
    const key = normaliseTitle(name);
    return !seen.has(key) && !!seen.add(key);
  });
}

/** Whether a file's title is its own, not one lent by a folder. */
const hasOwnName = ({ file }: Member) => file.parsed_from !== 'parent' && !!file.parsed_title;

/** The names the files give themselves. */
const ownNames = (members: Member[]) =>
  mostUsed(members.filter(hasOwnName).map(({ file }) => file.parsed_title as string));

/** The names the parser took from folders, and the folder's own. */
function folderNames(members: Member[], folder: string): string[] {
  const read = mostUsed(
    members.flatMap(({ file }) =>
      file.parsed_from === 'parent' && file.parsed_title && !isOrganisingFolder(file.parsed_title)
        ? [file.parsed_title]
        : []
    )
  );
  const own = nameOfFolder(baseName(folder))?.title;
  return once(own ? [...read, own] : read);
}

function byKey<T>(items: T[], key: (item: T) => string): T[][] {
  const found = new Map<string, T[]>();
  for (const item of items) {
    const list = found.get(key(item));
    if (list) list.push(item);
    else found.set(key(item), [item]);
  }
  return [...found.values()];
}

function show(folder: string, names: string[], members: Member[]): FolderShow[] {
  return names.length > 0 ? [{ folder, names, fileIds: members.map((m) => m.file.id) }] : [];
}

/**
 * The names of a plain folder's loose files to search each on its own: when
 * there are two or more, or one that is not the folder's own beside other
 * files. Season folders hold one show whatever the names say.
 */
function nameChecks(members: Member[], folder: string, named: string[]): NameCheck[] {
  const loose = members.filter((m) => m.seasonDir === null && hasOwnName(m));
  const byName = byKey(loose, (m) => normaliseTitle(m.file.parsed_title as string));
  const folders = new Set(named.map(normaliseTitle));
  const written = nameOfFolder(baseName(folder));
  const alone = byName.length === 1 ? byName[0] : null;
  if (
    alone &&
    (alone.length === members.length ||
      folders.has(normaliseTitle(alone[0].file.parsed_title as string)))
  ) {
    return [];
  }
  return byName.map((same) => {
    const name = same[0].file.parsed_title as string;
    const own = same.map((m) => showYearOf(m.file)).find((y) => y !== null) ?? null;
    const folders =
      written && normaliseTitle(written.title) === normaliseTitle(name) ? written.year : null;
    return { name, year: own ?? folders, fileIds: same.map((m) => m.file.id) };
  });
}

/** One group of a plain show folder, with what is needed to check its names. */
function plain(
  folder: string,
  names: string[],
  members: Member[],
  named: string[],
  extra: Pick<FolderShow, 'ownFirst' | 'apart'> = {}
): FolderShow[] {
  const checks = nameChecks(members, folder, named);
  return show(folder, names, members).map((found) => ({
    ...found,
    ...extra,
    ...(checks.length > 0 ? { checks, folderNames: named } : {}),
  }));
}

/** A season folder on its own: its files' names, and a folder's only without them. */
function seasonAlone(members: Member[]): FolderShow[] {
  const own = ownNames(members);
  const dir = members[0].seasonDir as string;
  return show(dir, own.length > 0 ? own : folderNames(members, dir), members);
}

/**
 * Which episode files of TV libraries are decided together, and by what names.
 * Files not in the answer are grouped by their own titles, as before.
 */
export function folderShows(files: MediaFile[], roots: LibraryRoot[]): FolderShow[] {
  const placed = files.flatMap((file) => {
    if (!isSeriesFile(file)) return [];
    const root = rootOf(file.parent_dir, roots);
    if (root?.kind !== 'tv') return [];
    const place = placeOf(file.parent_dir, root.path);
    return place ? [{ file, place, seasonDir: place.seasonDir }] : [];
  });

  const together = byKey(placed, ({ place }) =>
    place.at === 'release'
      ? `release:${comparablePath(place.folder)}:${squished(place.show)}`
      : `${place.at}:${comparablePath(place.folder)}`
  );

  return together.flatMap((members): FolderShow[] => {
    const { place } = members[0];

    if (place.at === 'bare') {
      const own = ownNames(members);
      // Seasons of different shows lying side by side stay apart.
      if (plainlyDifferent(own, [])) {
        return byKey(members, (m) => comparablePath(m.seasonDir as string)).flatMap(seasonAlone);
      }
      // The library folder may be the show's own; its name only without others.
      return show(place.folder, own.length > 0 ? own : folderNames(members, place.folder), members);
    }

    if (place.at === 'release') {
      const folder = `${place.folder}/${place.show}`;
      return show(folder, once([...folderNames(members, folder), ...ownNames(members)]), members);
    }

    const named = folderNames(members, place.folder);
    const loose = members.filter((m) => m.seasonDir === null);
    const years = new Set(loose.map((m) => showYearOf(m.file)).filter((y) => y !== null));
    if (years.size > 1 || plainlyDifferent(ownNames(loose), named)) {
      const inSeasons = members.filter((m) => m.seasonDir !== null);
      return byKey(inSeasons, (m) => comparablePath(m.seasonDir as string)).flatMap(seasonAlone);
    }
    // Loose files whose names share no word with their folder's are searched by
    // those names first. The season folders and the files with no name of their
    // own stay the folder's.
    const own = ownNames(loose);
    const unlike =
      named.length > 0 &&
      own.length > 0 &&
      !own.some((name) => named.some((folder) => shareAWord(name, folder)));
    if (!unlike) return plain(place.folder, once([...named, ...ownNames(members)]), members, named);

    const strangers = loose.filter(hasOwnName);
    const rest = members.filter((m) => !strangers.includes(m));
    const first = plain(place.folder, once([...own, ...named]), strangers, named, {
      ownFirst: true,
      ...(rest.length > 0 ? { apart: true } : {}),
    });
    if (rest.length === 0) return first;
    const theirs = ownNames(rest);
    // With no names among them, the others are still tried after the folder's.
    return [
      ...plain(place.folder, once([...named, ...(theirs.length > 0 ? theirs : own)]), rest, named),
      ...first,
    ];
  });
}

/** A file already matched to a show (series_folder.rs). */
export interface SiblingFile {
  file_id: number;
  path: string;
  parent_dir: string;
  root_path: string;
  title_id: number;
  provider: string;
  provider_id: string;
  title: string;
  year?: number | null;
  parsed_title: string | null;
}

export interface BesideMatched {
  /** New files that join the one show their folder's other files belong to. */
  attach: { sibling: SiblingFile; files: MediaFile[] }[];
  /** New files whose folder is in doubt: searched by their own titles, not the folder's. */
  alone: Set<number>;
}

const unitKey = (place: Place) =>
  place.at === 'bare'
    ? `bare:${comparablePath(place.seasonDir)}`
    : place.at === 'release'
      ? `release:${comparablePath(place.folder)}:${squished(place.show)}`
      : `show:${comparablePath(place.folder)}`;

const sameDir = (a: string | null, b: string | null) =>
  a !== null && b !== null && comparablePath(a) === comparablePath(b);

/** A year written before the numbering in a file's name, which says which show it is. */
function writtenYear(path: string): number | null {
  const found = /(?<!\d)(?:19|20)\d{2}(?!\d)/.exec(textBeforeNumbering(baseName(path)) ?? '');
  return found ? Number(found[0]) : null;
}

const alike = (a: string, b: string) =>
  scoreCandidate({ providerId: '', title: b, year: null }, { parsedTitle: a, parsedYear: null })
    .confidence >= MATCH_THRESHOLD;

/**
 * Whether a new file is plainly not of its neighbours' show: another year in
 * its name, or, outside a season folder, a name of its own unlike every name
 * the show goes by there.
 */
function namedApart(file: MediaFile, place: Place, neighbours: SiblingFile[]): boolean {
  const year = writtenYear(file.file_name);
  if (year !== null) {
    const known = neighbours.flatMap((n) => [n.year ?? null, writtenYear(n.path)]);
    const years = known.filter((y): y is number => y !== null);
    if (years.length > 0 && years.every((y) => Math.abs(y - year) > 1)) return true;
  }
  const own = file.parsed_title;
  if (place.seasonDir !== null || file.parsed_from === 'parent' || !own) return false;
  const folder = place.at === 'release' ? place.show : nameOfFolder(baseName(place.folder))?.title;
  const names = neighbours.flatMap((n) => [n.title, n.parsed_title ?? '']);
  return ![...names, folder ?? ''].some((name) => name && alike(own, name));
}

/**
 * Which new episode files join a show without a search: those in a show's
 * folder whose matched files all belong to one show. Never in a folder that
 * unites nothing, one holding two shows, or for a file plainly named apart.
 * `siblings` holds no unlinked or held file.
 */
export function filesBesideMatched(
  files: MediaFile[],
  siblings: SiblingFile[],
  roots: LibraryRoot[]
): BesideMatched {
  const matched = new Map<string, { sibling: SiblingFile; seasonDir: string | null }[]>();
  for (const sibling of siblings) {
    const place = placeOf(sibling.parent_dir, sibling.root_path);
    if (!place) continue;
    const key = unitKey(place);
    const list = matched.get(key) ?? [];
    list.push({ sibling, seasonDir: place.seasonDir });
    matched.set(key, list);
  }

  const alone = new Set<number>();
  const mixed = new Set<string>();
  const candidates: { file: MediaFile; key: string; place: Place; sibling: SiblingFile }[] = [];
  for (const file of files) {
    if (!isSeriesFile(file)) continue;
    const root = rootOf(file.parent_dir, roots);
    if (root?.kind !== 'tv') continue;
    const place = placeOf(file.parent_dir, root.path);
    if (!place) continue;
    const key = unitKey(place);
    const all = (matched.get(key) ?? []).filter((m) => m.sibling.file_id !== file.id);
    // The files of its own season folder speak first.
    const near = all.filter((m) => sameDir(m.seasonDir, place.seasonDir));
    const neighbours = (near.length > 0 ? near : all).map((m) => m.sibling);
    if (neighbours.length === 0) continue;
    if (new Set(neighbours.map((n) => n.title_id)).size > 1) {
      alone.add(file.id);
    } else if (namedApart(file, place, neighbours)) {
      alone.add(file.id);
      if (place.seasonDir === null) mixed.add(key);
    } else {
      candidates.push({ file, key, place, sibling: neighbours[0] });
    }
  }

  const joined = new Map<string, { sibling: SiblingFile; files: MediaFile[] }>();
  for (const { file, key, place, sibling } of candidates) {
    // A stranger among the loose files: one with no name of its own may be either's.
    if (place.seasonDir === null && file.parsed_from === 'parent' && mixed.has(key)) {
      alone.add(file.id);
      continue;
    }
    const at = `${key}:${sibling.title_id}`;
    const group = joined.get(at) ?? { sibling, files: [] };
    group.files.push(file);
    joined.set(at, group);
  }
  return { attach: [...joined.values()], alone };
}
