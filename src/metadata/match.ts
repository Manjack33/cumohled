/**
 * Matching orchestration: parsed files → real titles.
 *
 * Files are grouped by parsed title before anything is fetched, so a 12-episode
 * season costs one search and one metadata fetch rather than twelve.
 *
 * Every group ends up either linked with a confidence score, or explicitly
 * marked unmatched with a reason — never silently skipped.
 */
import type { Placement } from '../library/placing';
import { listLibraryRoots, type LibraryRoot, type MediaFile } from '../library/api';
import {
  filesBesideMatched,
  folderShows,
  isSeriesFile,
  nameOfFolder,
  showYearOf,
  type FolderShow,
  type NameCheck,
  type SiblingFile,
} from '../library/seriesFolder';
import {
  getSetting,
  ignoreFileIds,
  adoptProvider,
  listStaleTitles,
  listTitlesInOtherLanguage,
  listTitlesNeedingDetail,
  listFallbackTitles,
  markUpgradeChecked,
  matchedSeriesFiles,
  recordMatch,
  recordProviderFailure,
  recordRefusal,
  returnToReview,
  saveEpisodes,
  saveTitle,
  type FallbackTitle,
  type StoredTitle,
} from './api';
import {
  tmdbAltTitles,
  tmdbFindByImdb,
  tmdbGetEpisodes,
  tmdbGetTitle,
  tmdbSearch,
  tmdbWording,
  TmdbKeyRejected,
  Unreachable,
} from './providers';
import {
  BUILTIN_REJECTED_KEY,
  BUILTIN_TMDB_KEY,
  chooseTmdbKey,
  usableBuiltinKey,
  type TmdbKeySource,
} from './builtinKey';
import {
  normaliseTitle,
  pickBest,
  type Candidate,
  type ScoreContext,
  type ScoredCandidate,
} from './score';
import { romanAsDigits } from './romanNumerals';
import { withoutQueries } from '../ui/errors';
import { detailsLanguage, ENGLISH, isEnglish, splitLanguage } from './detailsLanguage';
import { explainUnreachable } from './reach';
import { idsInName, nfoForGroup, resolveIds, resolveNfoIds, sourceName, type NfoIds } from './nfo';
import { yieldToPlayback } from '../library/playback';
import { stripLeadingNumber } from '../library/leadingNumber';
import { chooseImdb, fileMinutes, imdbGet, imdbMetadata, imdbSearch, OFFLINE_KEY } from './imdbOffline';
import { t } from '../i18n';
import { coreInEnglish } from '../i18n/coreText';

export interface MatchProgress {
  groupsTotal: number;
  groupsDone: number;
  matched: number;
  unmatched: number;
  currentTitle: string;
}

export interface MatchOutcome {
  matched: number;
  unmatched: number;
  errors: string[];
}

export interface FileGroup {
  key: string;
  title: string;
  year: number | null;
  isSeries: boolean;
  files: MediaFile[];
  maxSeason: number | null;
  /**
   * No title could be read from the file name or any folder above it. Only
   * the review queue asks for these (`includeUntitled`); there is nothing to
   * search a provider for, so the matcher never sees them.
   */
  untitled?: boolean;
  /** A country in brackets on the show's folder, "US" in `The Office (US)`. */
  country?: string;
  /** A show's folder this group is, and the further names to search it by, in order. */
  folder?: string;
  otherNames?: string[];
  /** The folder's names and the files' own to search apart (seriesFolder.ts). */
  checks?: NameCheck[];
  folderNames?: string[];
  /** New files that join the show of this file, already matched in their folder. */
  beside?: SiblingFile;
}

/** A group's name as people read and search it: the title and a folder's country. */
export function groupName(group: Pick<FileGroup, 'title' | 'country'>): string {
  return group.country ? `${group.title} (${group.country})` : group.title;
}

/**
 * The country in brackets on a show's folder, when the folder is the show's
 * name and the country: `The Office (US)`. Two shows of one name differ by it.
 */
function showCountryOf(file: MediaFile): string | null {
  if (!file.parsed_title) return null;
  const wanted = normaliseTitle(file.parsed_title);
  for (const part of file.parent_dir.split(/[\\/]/)) {
    const m = /^(.*?)\s*\(([A-Z]{2,3})\)$/.exec(part.trim());
    if (m && normaliseTitle(m[1]) === wanted) return m[2];
  }
  return null;
}

/**
 * A file name as words to search with, for a file the parser found no title
 * in: no extension, no brackets, dots and underscores as spaces, and nothing
 * from the year or the first release tag on. "F1 [2025]" was sent to TMDB as
 * it was, brackets and year as words. The whole name when that leaves nothing.
 */
export function searchableName(fileName: string): string {
  const bare = fileName.replace(/\.[a-z0-9]{2,4}$/i, '');
  const words = bare
    .replace(/[[({][^\])}]*[\])}]/g, ' ')
    .replace(/[._]+/g, ' ')
    .replace(
      /\s(?:19|20)\d{2}(?!\d)[\s\S]*$|\s(?:2160p|1080p|720p|480p|4k|uhd|bluray|blu ray|remux|web ?dl|webrip|hdtv|x26[45]|h ?26[45]|hevc)\b[\s\S]*$/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
  return words || bare;
}

/** The group of a show's folder: searched by its first name, then by the others. */
function folderGroup(found: FolderShow, files: MediaFile[]): FileGroup {
  const key = `tv::folder::${found.folder}${found.apart ? '::own' : ''}`;
  const [title, ...others] = found.names;
  // A folder's year says nothing of files named unlike it.
  const written = found.ownFirst
    ? null
    : nameOfFolder(found.folder.split(/[\\/]/).filter(Boolean).pop() ?? '');
  const showYears = files.map(showYearOf).filter((y): y is number => y !== null);
  const year =
    written?.year ??
    (showYears.length > 0 ? Math.min(...showYears) : null) ??
    files.find((f) => f.parsed_year)?.parsed_year ??
    null;
  const country = written?.country ?? files.map(showCountryOf).find((c) => c !== null) ?? null;
  const seasons = files.map((f) => f.parsed_season).filter((s): s is number => s !== null);
  return {
    key,
    title,
    year,
    isSeries: true,
    files,
    maxSeason: seasons.length > 0 ? Math.max(...seasons) : null,
    folder: found.folder,
    ...(others.length > 0 ? { otherNames: others } : {}),
    ...(found.checks ? { checks: found.checks, folderNames: found.folderNames } : {}),
    ...(country ? { country } : {}),
  };
}

/**
 * Group by parsed title so each distinct show/film is resolved once. With the
 * library folders given, the episodes of a show's folder are one group first
 * (seriesFolder.ts); `alone` names files kept out of that.
 *
 * `includeUntitled` makes a group of one for each file with no title at all,
 * named after the file — for the review queue, which is the one place such a
 * file can be seen and fixed by hand. They used to be skipped everywhere,
 * so a file the parser could not name was in the library and on no screen.
 */
export function groupFiles(
  files: MediaFile[],
  {
    includeUntitled = false,
    roots = [],
    alone,
  }: { includeUntitled?: boolean; roots?: LibraryRoot[]; alone?: ReadonlySet<number> } = {}
): FileGroup[] {
  const groups = new Map<string, FileGroup>();
  const byId = new Map(files.map((f) => [f.id, f]));
  const united = new Set<number>();
  for (const found of folderShows(
    files.filter((f) => !alone?.has(f.id)),
    roots
  )) {
    const members = found.fileIds.map((id) => byId.get(id) as MediaFile);
    for (const id of found.fileIds) united.add(id);
    const group = folderGroup(found, members);
    groups.set(group.key, group);
  }
  files = files.filter((f) => !united.has(f.id));

  // Which years each show's files name. Only with more than one does the year
  // tell shows apart, so a show with one year keeps the files that give none.
  const showYears = new Map<string, Set<number>>();
  for (const file of files) {
    const year = showYearOf(file);
    if (!file.parsed_title || !isSeriesFile(file) || year === null) continue;
    const name = file.parsed_title.toLowerCase();
    showYears.set(name, (showYears.get(name) ?? new Set()).add(year));
  }

  for (const file of files) {
    if (!file.parsed_title) {
      if (includeUntitled) {
        groups.set(`untitled::${file.id}`, {
          key: `untitled::${file.id}`,
          title: file.file_name.replace(/\.[^.]+$/, ''),
          year: file.parsed_year,
          isSeries: isSeriesFile(file),
          files: [file],
          maxSeason: file.parsed_season,
          untitled: true,
        });
      }
      continue;
    }

    const isSeries = isSeriesFile(file);
    const name = file.parsed_title.toLowerCase();
    // Two shows of one name (Battlestar Galactica 1978 and 2003) are two
    // groups. They were one, linked to the first, with its NFO deciding for both.
    const showYear = isSeries ? showYearOf(file) : null;
    const country = isSeries ? showCountryOf(file) : null;
    const apart = (showYears.get(name)?.size ?? 0) > 1;
    const key = `${isSeries ? 'tv' : 'movie'}::${name}::${
      isSeries ? (apart ? (showYear ?? '') : '') : (file.parsed_year ?? '')
    }${country ? `::${country}` : ''}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        title: file.parsed_title,
        year: file.parsed_year,
        isSeries,
        files: [],
        maxSeason: null,
        ...(country ? { country } : {}),
      };
      groups.set(key, group);
    }

    group.files.push(file);
    if (file.parsed_season !== null) {
      group.maxSeason = Math.max(group.maxSeason ?? 0, file.parsed_season);
    }
    // A movie group's year comes from whichever file has one; a show's from a
    // file where the year names the show, before one where it only says when
    // the episode aired.
    if (showYear !== null) group.year = showYear;
    else if (!group.year && file.parsed_year) group.year = file.parsed_year;
  }

  return [...groups.values()];
}

export interface ProviderKeys {
  tmdb: string | null;
  /** Whose TMDB key that is: one entered in Settings, or the app's own. */
  tmdbSource: TmdbKeySource | null;
  /**
   * "Keep everything on this computer" is on: names are matched against
   * IMDb's list on this computer (imdbOffline.ts) and no key is used.
   */
  offline?: boolean;
}

export type Provider = 'tmdb' | 'imdb';

/** The stored reason for a refusal made only because there is no key to ask with. */
export const NO_KEY_REASON = 'no TMDB key'; // i18n-ignore: stored, said by plainReason

/**
 * Read the provider keys from the database, at the moment they are needed.
 *
 * Never take these from component state: a key captured in a closure before it
 * was entered once made matching run without it while the UI showed TMDB as
 * active, with no error anywhere. State also reflects unsaved edits in the
 * input boxes, and only what was saved should be used.
 */
export async function loadProviderKeys(): Promise<ProviderKeys> {
  const [own, rejected, offline] = await Promise.all([
    getSetting('tmdb_api_key'),
    getSetting(BUILTIN_REJECTED_KEY),
    getSetting(OFFLINE_KEY),
  ]);
  // Offline, no key is handed out at all: everything that asks a service
  // with one finds none, as when no key works.
  if (offline === '1') return { tmdb: null, tmdbSource: null, offline: true };
  const tmdb = chooseTmdbKey(own, usableBuiltinKey(BUILTIN_TMDB_KEY, rejected));
  return { tmdb: tmdb?.key ?? null, tmdbSource: tmdb?.source ?? null };
}

/**
 * Where names are looked up now: TMDB with a key — one from Settings, or the
 * app's own (builtinKey.ts) — or IMDb's list while everything is kept on this
 * computer. Null with neither: nothing is searched.
 */
export function providerForKeys(keys: ProviderKeys): Provider | null {
  if (keys.offline) return 'imdb';
  return keys.tmdb ? 'tmdb' : null;
}

/** Search one provider. Shared so manual and automatic matching cannot diverge. */
export function searchProvider(
  provider: Provider,
  keys: ProviderKeys,
  title: string,
  year: number | null,
  isSeries: boolean,
  language?: string
): Promise<Candidate[]> {
  // A film's running number (`I - Thor - Ragnarok`) is no part of what is asked
  // for, also in titles stored before the parser dropped it.
  const asked = isSeries ? title : stripLeadingNumber(title);
  if (provider === 'imdb') return imdbSearch([asked], isSeries);
  return tmdbSearch(keys.tmdb as string, asked, year, isSeries ? 'series' : 'movie', language);
}

/**
 * A candidate worded in `language`, English where TMDB has nothing there: it
 * answers an untranslated title with the original one ("기생충"), which is
 * kept only when the film was made in that language.
 */
export function worded(
  english: Candidate,
  local: { title: string; overview?: string | null },
  language: string
): Candidate {
  const untranslated =
    !local.title ||
    (local.title === english.originalTitle &&
      english.originalLanguage !== splitLanguage(language).lang);
  return {
    ...english,
    title: untranslated ? english.title : local.title,
    overview: local.overview || english.overview,
  };
}

/** The digit forms of those names that are written with Roman numerals. */
function digitForms(names: string[]): string[] {
  return names.map(romanAsDigits).filter((digits, i) => digits !== names[i]);
}

/** Several searches' answers, each title once, in the order first seen. */
function onceEach(lists: Candidate[][]): Candidate[] {
  const seen = new Set<string>();
  return lists.flat().filter((c) => !seen.has(c.providerId) && !!seen.add(c.providerId));
}

/**
 * The search a person asks for, its results worded in the language of film
 * details. Which entries come back, and their order, are the English search's;
 * automatic matching stays on `searchProvider`, in English.
 */
export async function searchForPerson(
  provider: Provider,
  keys: ProviderKeys,
  title: string,
  isSeries: boolean
): Promise<Candidate[]> {
  const language = await detailsLanguage().catch(() => ENGLISH);
  // "Police Academy II" is asked for as "Police Academy 2" too.
  const asks = [title, ...digitForms([title])];
  const searchAll = async (inLanguage?: string) =>
    onceEach(
      await Promise.all(
        asks.map((ask) => searchProvider(provider, keys, ask, null, isSeries, inLanguage))
      )
    );
  const english = searchAll();
  if (provider !== 'tmdb' || isEnglish(language)) return english;
  const [found, local] = await Promise.all([english, searchAll(language).catch(() => [])]);
  const byId = new Map(local.map((c) => [c.providerId, c]));
  return found.map((c) => {
    const l = byId.get(c.providerId);
    return l ? worded(c, l, language) : c;
  });
}

/** The few suggestions of a queue row, worded the same way, one request each. */
export async function inDetailsLanguage(
  provider: Provider | null,
  keys: ProviderKeys,
  candidates: Candidate[],
  isSeries: boolean
): Promise<Candidate[]> {
  const language = await detailsLanguage().catch(() => ENGLISH);
  if (provider !== 'tmdb' || isEnglish(language)) return candidates;
  return Promise.all(
    candidates.map((c) =>
      tmdbWording(keys.tmdb as string, c.providerId, isSeries ? 'series' : 'movie', language)
        .then((l) => worded(c, l, language))
        .catch(() => c)
    )
  );
}

/**
 * Fetch a chosen title and its episodes, store both, and point every file in
 * the group at it.
 *
 * Both the automatic and the manual path end here, so a title picked by hand is
 * stored exactly like one picked by the scorer — only the confidence and reason
 * differ, which is what makes a manual fix auditable afterwards.
 */
export async function applyMatch(
  files: Pick<MediaFile, 'id'>[],
  provider: Provider,
  providerId: string,
  isSeries: boolean,
  keys: ProviderKeys,
  confidence: number,
  reason: string,
  /** "Link as…": where each file goes on the show (placing.ts). */
  placements?: Placement[]
): Promise<number> {
  const titleId = await prepareTitle(provider, providerId, isSeries, keys);
  await recordMatch(
    files.map((f) => f.id),
    titleId,
    confidence,
    reason,
    placements
  );
  return titleId;
}

/**
 * The first half of a link: the title and, for a show, its episodes, fetched
 * and stored. Its own step so "Link as…" can show the service's seasons and
 * episode names before anything is linked.
 */
export async function prepareTitle(
  provider: Provider,
  providerId: string,
  isSeries: boolean,
  keys: ProviderKeys
): Promise<number> {
  const kind = isSeries ? 'series' : 'movie';

  // A title or a moved match saved with a service this app no longer asks: its
  // number means nothing to TMDB, so nothing is looked up or stored.
  if (provider !== 'tmdb' && provider !== 'imdb') {
    throw new Error(t('library.match.oldSource', { provider: String(provider) }));
  }

  if (provider === 'imdb') {
    // IMDb's list has names and numbers only: no episodes (they keep the
    // numbers from their file names), no pictures, no plot.
    const found = await imdbGet(providerId);
    if (!found) throw new Error(t('library.match.notImdb', { id: providerId }));
    return saveTitle(imdbMetadata(found));
  }

  const key = keys.tmdb as string;
  const titleId = await saveTitle(await tmdbGetTitle(key, providerId, kind));

  if (isSeries) {
    const episodes = await tmdbGetEpisodes(key, providerId);
    if (episodes.length > 0) await saveEpisodes(titleId, episodes);
  }
  return titleId;
}

export interface DetailBackfill {
  found: number;
  none: number;
  errors: string[];
}

/**
 * Re-fetch titles matched before some part of the TMDB response was being used.
 *
 * A fresh match gets its trailer key, logo and cast from the detail fetch for
 * free; this exists only for titles that predate each of those. It re-requests
 * the whole detail rather than one field, because TMDB returns all of it in a
 * single response anyway — asking separately would be three round trips for the
 * data of one.
 *
 * Self-limiting: `list_titles_needing_detail` only returns rows where a field is
 * still `NULL`, and this pass writes an empty string where TMDB genuinely has
 * nothing. Without that, every title without a logo would be re-fetched forever.
 */
export async function backfillTitleDetails(): Promise<DetailBackfill> {
  const result: DetailBackfill = { found: 0, none: 0, errors: [] };
  const keys = await loadProviderKeys();
  if (!keys.tmdb) return result;

  for (const target of await listTitlesNeedingDetail()) {
    await yieldToPlayback();
    const kind = target.kind === 'series' ? 'series' : 'movie';
    try {
      const metadata = await tmdbGetTitle(keys.tmdb, target.tmdb_id, kind);
      // A show's episodes too when its details are not in English: the
      // title's row says which language it is in, and its episodes must be.
      const language = metadata.details_language ?? 'en';
      const episodes =
        kind === 'series' && language !== 'en'
          ? await tmdbGetEpisodes(keys.tmdb, target.tmdb_id, language)
          : [];
      // Straight back through `saveTitle`, so a backfilled title is stored by
      // exactly the same path as a freshly matched one — including the cast
      // rows, which nothing else writes.
      const titleId = await saveTitle(metadata);
      if (episodes.length > 0) await saveEpisodes(titleId, episodes);
      if (metadata.logo_url || metadata.trailer_key) result.found++;
      else result.none++;
    } catch (e) {
      result.errors.push(`${target.tmdb_id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return result;
}

/** How many out-of-date titles one scan fetches again. */
const REFRESH_PER_SCAN = 40;

/**
 * Fetch again the titles whose TMDB data is older than TMDB lets it be kept.
 *
 * TMDB's terms allow caching their data for six months (`TMDB_MAX_AGE_SECS`
 * in metadata.rs). A few titles per scan, oldest first, each by the same path
 * a match takes — the title with its cast, and a series' episodes — so a
 * library catches up over a few launches instead of re-fetching itself at
 * once. Without a working key nothing can be refreshed, and what is stored
 * stays: deleting a library's posters would help nobody.
 */
export async function refreshStaleTitles(): Promise<DetailBackfill> {
  const result: DetailBackfill = { found: 0, none: 0, errors: [] };
  const keys = await loadProviderKeys();
  if (!keys.tmdb) return result;
  const tmdb = keys.tmdb;
  const language = await detailsLanguage();
  let unreachable = false;

  /** One title again, title and episodes; false when the key was refused. */
  const refetch = async (target: { tmdb_id: string; kind: string }): Promise<boolean> => {
    await yieldToPlayback();
    const kind = target.kind === 'series' ? 'series' : 'movie';
    try {
      // Episodes before the title is saved: the title's row is what says
      // which language it is in, so it must not say so before its episodes are.
      const metadata = await tmdbGetTitle(tmdb, target.tmdb_id, kind, language);
      const episodes = kind === 'series' ? await tmdbGetEpisodes(tmdb, target.tmdb_id, language) : [];
      const titleId = await saveTitle(metadata);
      if (episodes.length > 0) await saveEpisodes(titleId, episodes);
      result.found++;
    } catch (e) {
      result.errors.push(`${target.tmdb_id}: ${e instanceof Error ? e.message : String(e)}`);
      // A refused key will be refused for every other title too.
      if (e instanceof TmdbKeyRejected) return false;
      if (e instanceof Unreachable) unreachable = true;
    }
    return true;
  };

  for (const target of await listStaleTitles(REFRESH_PER_SCAN)) {
    if (!(await refetch(target))) return result;
  }

  // A changed details language: every title in another one, in this scan,
  // a batch at a time. The owner's choice (2026-11-20) was the whole library
  // in the background, not each title as it is opened. A title that fails is
  // left for the next scan, never asked about twice in one.
  let after = 0;
  for (;;) {
    const batch = await listTitlesInOtherLanguage(language, after, REFRESH_PER_SCAN);
    if (batch.length === 0) break;
    for (const target of batch) {
      if (!(await refetch(target))) return result;
      // No answer from TMDB: the rest waits for a scan that has one.
      if (unreachable) return result;
    }
    after = batch[batch.length - 1].id;
  }
  return result;
}

/** What one scan's move of fallback matches to TMDB did. */
export interface FallbackUpgrade {
  /** Films and shows now on TMDB, with its pictures. */
  films: number;
  shows: number;
  /** Asked about with no confident answer: left matched as they were. */
  left: number;
  errors: string[];
}

/**
 * The TMDB id of a title matched without TMDB, or null.
 *
 * Ids first, each a lookup rather than a guess: a TMDB id the title already
 * holds, then TMDB's `/find` by its IMDb id. Only then a search, scored by the
 * same rules as any match (0.75, a 0.05 margin, the year) — and never for a
 * title matched by hand, which moves only by an id. The number of the service
 * it was matched through is never sent as a TMDB number.
 */
async function tmdbIdFor(key: string, target: FallbackTitle): Promise<string | null> {
  const isSeries = target.kind === 'series';
  if (target.tmdb_id) return target.tmdb_id;
  if (target.imdb_id) {
    const found = await tmdbFindByImdb(key, target.imdb_id, isSeries);
    if (found) return found;
  }
  if (target.by_hand) return null;
  const candidates = await tmdbSearch(
    key,
    target.title,
    target.year,
    isSeries ? 'series' : 'movie'
  );
  const { best, matched } = pickBest(candidates, {
    parsedTitle: target.title,
    parsedYear: target.year,
  });
  return matched && best ? best.providerId : null;
}

/**
 * Move titles matched without TMDB — on this computer, or by a service an
 * earlier version asked — to TMDB, once there is a key to ask with.
 *
 * Such a title has no pictures, or fewer. When a key is there, each is looked
 * up on TMDB (`tmdbIdFor`), fetched before anything changes, so a failure
 * leaves the row as it was, and re-keyed in place: files, resume points,
 * playlists, track choices, watch history and My list stay with it (`adopt` in
 * metadata.rs). A title with no confident answer stays matched as it is — never
 * sent to Needs attention: a wrong match is worse than none, and it was already
 * matched — and is asked about again a month later. A few per scan, like the
 * six-month refresh, so a big library is not asked about at once.
 */
export async function upgradeFallbackTitles({
  all = false,
}: {
  /**
   * Every one, not a few: "Keep everything on this computer" was just
   * switched off, and the library moves to TMDB in one background run (the
   * owner's choice 4a) rather than forty titles a scan.
   */
  all?: boolean;
} = {}): Promise<FallbackUpgrade> {
  const result: FallbackUpgrade = { films: 0, shows: 0, left: 0, errors: [] };
  const keys = await loadProviderKeys();
  if (!keys.tmdb || keys.offline) return result;

  // A title that failed is listed again: each is asked once a run.
  const asked = new Set<number>();
  const next = async () =>
    (await listFallbackTitles(REFRESH_PER_SCAN)).filter((t) => !asked.has(t.id));
  for (let batch = await next(); batch.length > 0; batch = all ? await next() : []) {
    for (const target of batch) {
      asked.add(target.id);
      if (!(await upgradeOne(keys.tmdb, target, result))) return result;
    }
  }
  return result;
}

/** One fallback title to TMDB; false when the rest should wait. */
async function upgradeOne(
  key: string,
  target: FallbackTitle,
  result: FallbackUpgrade
): Promise<boolean> {
  await yieldToPlayback();
  const kind = target.kind === 'series' ? 'series' : 'movie';
  try {
    const tmdbId = await tmdbIdFor(key, target);
    const metadata = tmdbId ? await tmdbGetTitle(key, tmdbId, kind) : null;
    const episodes = tmdbId && kind === 'series' ? await tmdbGetEpisodes(key, tmdbId) : [];
    if (!tmdbId || !metadata || !(await adoptProvider(target.id, 'tmdb', tmdbId))) {
      await markUpgradeChecked(target.id);
      result.left++;
      return true;
    }
    const titleId = await saveTitle(metadata);
    if (episodes.length > 0) await saveEpisodes(titleId, episodes);
    if (kind === 'series') result.shows++;
    else result.films++;
  } catch (e) {
    result.errors.push(`${target.title}: ${e instanceof Error ? e.message : String(e)}`);
    // A refused key will be refused for every other title too, and with no
    // answer from TMDB the rest waits for a scan that has one.
    if (e instanceof TmdbKeyRejected || e instanceof Unreachable) return false;
  }
  return true;
}

/**
 * Take files out of the review queue without matching them — trailers, samples
 * and extras are not work, and leaving them in the list forever would make
 * "needs attention" meaningless. Reversible: the files keep their parse data.
 */
export async function ignoreFiles(files: MediaFile[]): Promise<void> {
  await ignoreFileIds(files.map((f) => f.id));
}

/**
 * Put ignored files back into the review queue. A wrong *match* is not undone
 * this way — that is an unlink (`unlinkFiles`), which holds the files so the
 * matcher cannot make the same choice again.
 */
export async function returnFilesToReview(files: MediaFile[]): Promise<void> {
  await returnToReview(files.map((f) => f.id));
}

/** The last part of a folder path. */
function folderName(dir: string): string {
  const parts = dir.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

/**
 * The id a group's names carry, or null. A film's own file name first, then
 * its folder; a show's folder and the one above it (`Show [tmdbid-1]/Season
 * 1`), never an episode's file name, whose id would be the episode's. When the
 * files of one group disagree, there is no id: it is not ours to choose.
 */
export function idsInGroupNames(group: FileGroup): NfoIds | null {
  let found: NfoIds | null = null;
  for (const file of group.files) {
    const folder = file.parent_dir;
    const above = folder.replace(/[\\/]+[^\\/]*[\\/]*$/, '');
    // A folder's id counts only for the title the folder is named after: a
    // folder of many films must not lend its one id to all of them.
    const named = (dir: string) => {
      const name = folderName(dir);
      return normaliseTitle(name).includes(normaliseTitle(group.title)) ? name : '';
    };
    const names = group.isSeries ? [named(folder), named(above)] : [file.file_name, named(folder)];
    const ids = names.map(idsInName).find((x) => x !== null) ?? null;
    if (!ids) continue;
    if (found && (found.imdb !== ids.imdb || found.tmdb !== ids.tmdb)) return null;
    found = ids;
  }
  return found;
}

/** How many close candidates have their alternative titles asked for. */
const ALT_TITLE_CANDIDATES = 3;

/**
 * The scorer did not decide on plain names: ask TMDB for the other names of
 * the few best candidates with the year exact or one off, and score again.
 * "Indiana Jones and the Raiders of the Lost Ark" is one of those names, not
 * the title. Never without a year: a name shared across decades is not
 * evidence.
 */
async function withAltTitles(
  key: string,
  candidates: Candidate[],
  scored: ScoredCandidate[],
  ctx: ScoreContext,
  isSeries: boolean
): Promise<Candidate[]> {
  const year = ctx.parsedYear;
  if (!year) return candidates;
  const ask = scored
    .filter((c) => c.year !== null && Math.abs(c.year - year) <= 1)
    .slice(0, ALT_TITLE_CANDIDATES)
    .map((c) => c.providerId);
  if (ask.length === 0) return candidates;
  const names = new Map<string, string[]>();
  for (const id of ask) {
    names.set(id, await tmdbAltTitles(key, id, isSeries ? 'series' : 'movie').catch(() => []));
  }
  return candidates.map((c) =>
    names.has(c.providerId)
      ? { ...c, altTitles: [...new Set([...(c.altTitles ?? []), ...(names.get(c.providerId) ?? [])])] }
      : c
  );
}

/** How many of the best candidates a refused or doubtful group keeps for the review. */
export const SUGGESTED_CANDIDATES = 3;

/** What {@link resolveGroup} decided, and who else it considered. */
interface Resolution {
  provider: Provider | null;
  providerId: string | null;
  confidence: number;
  reason: string;
  matched: boolean;
  /**
   * The best candidates by score, the chosen one (if any) first, at most
   * {@link SUGGESTED_CANDIDATES}. Empty when an NFO or an id in a name decided,
   * or nothing was found. Not a promise that any of them is right: those below
   * the threshold are what a person is asked to choose from.
   */
  alternatives: ScoredCandidate[];
}

/**
 * The last part of a name cut at " - ": the title's own words after a series'
 * name ("Thor - Ragnarok" → "Ragnarok"). Searched only when the whole name
 * found nothing sure, and never counted as the name itself.
 */
function tailAfterDash(title: string): string {
  const cut = title.lastIndexOf(' - ');
  const tail = cut > 0 ? title.slice(cut + 3).trim() : '';
  return tail.length >= 4 && title.indexOf(' - ') >= 0 ? tail : '';
}

/**
 * Decide which provider entry a group refers to. Deliberately fetches nothing
 * beyond the search: a group that fails to match should cost one request, and
 * the decision stays separate from the act of storing it.
 */
async function resolveGroup(group: FileGroup, keys: ProviderKeys): Promise<Resolution> {
  const first = await resolveOnce(group, keys);
  if (first.matched || first.provider === null) return first;
  if (group.isSeries) return resolveByOtherNames(group, keys, first);

  // Second questions for a film nothing sure was found for. Each changes what
  // the name is taken to be, and is scored like any other answer: it must clear
  // the same threshold and margin.
  const tries: Array<{ group: FileGroup; note: string }> = [];
  // `2 Glass Onion A Knives Out Mystery`, `3 Wake Up Dead Man`: a number of the
  // collection in front of the name, with no dash. It cannot be told from a
  // title that starts with a number (`6 Underground`, `12 Angry Men`) by the name
  // alone, so the name is asked as it is first.
  const loose = /^\d{1,2}\s+(\p{L}.*)$/u.exec(group.title.trim());
  if (loose) {
    tries.push({
      group: { ...group, title: loose[1] },
      note: '; searched without the number in front', // i18n-ignore: stored
    });
  }
  // `Wonder Woman 1984`: the parser takes a year at the end of a name for the
  // film's year. Asked once more with it as part of the name and no year.
  if (group.year && !/\d{4}$/.test(group.title.trim())) {
    tries.push({
      group: { ...group, title: `${group.title} ${group.year}`, year: null },
      note: '; searched with the year as part of the name', // i18n-ignore: stored
    });
  }

  const considered = [...first.alternatives];
  for (const attempt of tries) {
    const next = await resolveOnce(attempt.group, keys);
    if (next.matched) return { ...next, reason: `${next.reason}${attempt.note}` };
    considered.push(...next.alternatives);
  }
  if (tries.length === 0) return first;
  return { ...first, alternatives: bestOf(considered) };
}

/** The best of several searches' candidates, each once. */
function bestOf(considered: ScoredCandidate[]): ScoredCandidate[] {
  const seen = new Set<string>();
  return considered
    .sort((a, b) => b.score - a.score)
    .filter((c) => !seen.has(c.providerId) && !!seen.add(c.providerId))
    .slice(0, SUGGESTED_CANDIDATES);
}

/** How many further names of a show's folder are searched. */
const OTHER_NAMES = 4;

/**
 * A show's folder whose first name found nothing sure: its further names in
 * order, each scored like any search. The first one over the threshold decides;
 * with none, the folder is refused once, for the first name's reason.
 */
async function resolveByOtherNames(
  group: FileGroup,
  keys: ProviderKeys,
  first: Resolution
): Promise<Resolution> {
  const names = (group.otherNames ?? []).slice(0, OTHER_NAMES);
  if (names.length === 0) return first;
  const considered = [...first.alternatives];
  for (const title of names) {
    const next = await resolveOnce({ ...group, title }, keys);
    if (next.matched) return next;
    considered.push(...next.alternatives);
  }
  return { ...first, alternatives: bestOf(considered) };
}

/** What an id in an NFO, or else in a name, decides; null when there is none. */
async function decidedByIds(
  group: FileGroup,
  nfo: Awaited<ReturnType<typeof nfoForGroup>>,
  keys: ProviderKeys
): Promise<Resolution | null> {
  if (nfo) {
    const resolved = await resolveNfoIds(nfo, group.isSeries, keys).catch(() => null);
    if (resolved) {
      return {
        provider: resolved.provider,
        providerId: resolved.providerId,
        confidence: 1,
        reason: `nfo: ${resolved.via} from ${sourceName(nfo.source)}`,
        matched: true,
        alternatives: [],
      };
    }
  }

  // An id in the file or folder name: the same decision written into a name
  // instead of a file beside it. An NFO's id came first and wins.
  const named = idsInGroupNames(group);
  if (named) {
    const resolved = await resolveIds(named, group.isSeries, keys);
    if (resolved) {
      return {
        provider: resolved.provider,
        providerId: resolved.providerId,
        confidence: 1,
        reason: `name: ${resolved.via}`,
        matched: true,
        alternatives: [],
      };
    }
  }
  return null;
}

/** The group of new files joining the show beside them. */
function besideGroup(sibling: SiblingFile, files: MediaFile[]): FileGroup {
  const seasons = files.map((f) => f.parsed_season).filter((s): s is number => s !== null);
  return {
    key: `tv::beside::${sibling.title_id}::${files[0].parent_dir}`,
    title: sibling.title,
    year: null,
    isSeries: true,
    files,
    maxSeason: seasons.length > 0 ? Math.max(...seasons) : null,
    beside: sibling,
  };
}

/**
 * Link new files to the show of the files beside them, without a search. An id
 * in an NFO or a name still comes first. The show is fetched again where its
 * service can be asked, so a new season's episodes are there; otherwise (a
 * title kept under its own name, no key) the files join what is stored.
 */
async function linkBeside(group: FileGroup, keys: ProviderKeys): Promise<void> {
  const sibling = group.beside as SiblingFile;
  const nfo = await nfoForGroup(group).catch(() => null);
  const written = await decidedByIds(group, nfo, keys);
  const reason = written?.reason ?? `folder: beside files of “${sibling.title}”`; // i18n-ignore: stored, said by plainReason
  const provider = (written?.provider ?? sibling.provider) as Provider;
  const canAsk = provider === 'tmdb' ? !!keys.tmdb : provider === 'imdb' && !!keys.offline;
  if (written?.providerId || canAsk) {
    const id = written?.providerId ?? sibling.provider_id;
    await applyMatch(group.files, provider, id, true, keys, 1, reason);
  } else {
    await recordMatch(
      group.files.map((f) => f.id),
      sibling.title_id,
      1,
      reason
    );
  }
}

async function resolveOnce(group: FileGroup, keys: ProviderKeys): Promise<Resolution> {
  /**
   * An NFO beside the files outranks everything below.
   *
   * With an id there is nothing to score: somebody already decided, usually by
   * hand, and the whole class of confidently-wrong matches disappears for this
   * group. Without an id, its title and year still replace the ones guessit
   * took off the filename — a curated title is a better question to ask the
   * provider, though the answer still has to clear the normal threshold.
   */
  const nfo = await nfoForGroup(group).catch(() => null);
  const written = await decidedByIds(group, nfo, keys);
  if (written) return written;

  // The NFO's own title, when it has one, is what gets searched from here on.
  // Recorded in the reason either way: a match made against a different title
  // from the one on the filename should be obvious when reading it back.
  // A running number put in front by whoever sorted the files (`I - Thor -
  // Ragnarok`) is stripped here too, for titles read before the parser did it.
  let searchTitle = group.isSeries ? group.title : stripLeadingNumber(group.title);
  let searchYear = group.year;
  let nfoNote = '';
  if (nfo?.title?.trim()) {
    searchTitle = nfo.title.trim();
    searchYear = nfo.year ?? group.year;
    nfoNote = ` · searched as “${searchTitle}” from ${sourceName(nfo.source)}`; // i18n-ignore: stored, said by plainReason
  }

  // "Spider-Man - Across the Spider-Verse": the whole name is searched, and so
  // is the part before " - ", which is sometimes all of the title.
  const cut = searchTitle.indexOf(' - ');
  const shorter = cut > 0 ? searchTitle.slice(0, cut).trim() : '';

  const ctx: ScoreContext = {
    parsedTitle: searchTitle,
    parsedYear: searchYear,
    otherParsedTitles: shorter ? [shorter] : undefined,
    maxSeason: group.maxSeason,
  };

  const provider = providerForKeys(keys);
  // Nothing to look the name up with: said as it is, and asked again once a key
  // is entered (settings.rs reopens refused files).
  if (!provider) {
    return {
      provider,
      providerId: null,
      confidence: 0,
      reason: `${NO_KEY_REASON}${nfoNote}`,
      matched: false,
      alternatives: [],
    };
  }

  if (provider === 'imdb') {
    // One lookup for both names, then the scorer with the offline rules.
    const tailName = tailAfterDash(searchTitle);
    const base = [searchTitle, ...(shorter ? [shorter] : []), ...(tailName ? [tailName] : [])];
    const names = [...base, ...digitForms(base)];
    const found = await imdbSearch(names, group.isSeries);
    const minutes = group.isSeries
      ? null
      : await fileMinutes(group.files.map((f) => f.id)).catch(() => null);
    const { best, matched, all } = chooseImdb(found, ctx, minutes);
    return {
      provider,
      providerId: best?.providerId ?? null,
      confidence: best?.confidence ?? 0,
      reason: `${best?.reason ?? "no candidates in IMDb's list"}${nfoNote}`, // i18n-ignore: stored
      matched: matched && best !== null,
      alternatives: topCandidates(best, all),
    };
  }

  let candidates = await searchProvider(provider, keys, searchTitle, searchYear, group.isSeries);
  if (shorter) {
    const more = await searchProvider(provider, keys, shorter, searchYear, group.isSeries);
    const seen = new Set(candidates.map((c) => c.providerId));
    candidates = [...candidates, ...more.filter((c) => !seen.has(c.providerId))];
  }

  let best = null as ScoredCandidate | null;
  let matched = false;
  let all: ScoredCandidate[] = [];
  const decide = async (): Promise<void> => {
    ({ best, matched, all } = pickBest(candidates, ctx));
    if (!matched && provider === 'tmdb' && keys.tmdb) {
      candidates = await withAltTitles(keys.tmdb, candidates, all, ctx, group.isSeries);
      ({ best, matched, all } = pickBest(candidates, ctx));
    }
  };
  if (candidates.length > 0) await decide();

  /** Another question of the same name: new answers join, and all are scored again. */
  const askAlso = async (query: string): Promise<void> => {
    const more = await searchProvider(provider, keys, query, searchYear, group.isSeries);
    const seen = new Set(candidates.map((c) => c.providerId));
    const fresh = more.filter((c) => !seen.has(c.providerId));
    if (fresh.length > 0) {
      candidates = [...candidates, ...fresh];
      await decide();
    }
  };

  // Written with Roman numerals and nothing sure: asked with digits too. The
  // scorer reads both forms as one, so the same threshold and margin apply.
  for (const query of digitForms([searchTitle, ...(shorter ? [shorter] : [])])) {
    if (!matched) await askAlso(query);
  }

  // Still nothing sure for a name of the shape "Thor - Ragnarok": the part after
  // the dash on its own, as a second question. Every candidate is scored against
  // the whole name as before, so a find from it clears the same threshold, and
  // the margin still applies across both searches.
  const tail = tailAfterDash(searchTitle);
  if (!matched && tail && tail.toLowerCase() !== shorter.toLowerCase()) {
    for (const query of [tail, ...digitForms([tail])]) {
      if (!matched) await askAlso(query);
    }
  }

  // Still nothing sure, and details are kept in another language: the same
  // questions asked in it. A file named in that language ("Strážci Galaxie",
  // "Spider-Man - Návrat domů") is found by TMDB's translated names, but the
  // answer carries only the English title, which says 30% to the film and to
  // a holiday special alike. Here the translated title is added to each
  // candidate as another name (weight 0.95, so a film that is called the
  // same in English still wins), and the scorer decides as before: the
  // threshold and the margin are the same, and a tie stays a tie.
  if (!matched && provider === 'tmdb' && !group.isSeries) {
    const language = await detailsLanguage().catch(() => 'en');
    if (language && language.toLowerCase().split('-')[0] !== 'en') {
      const base = [searchTitle, ...(shorter ? [shorter] : []), ...(tail ? [tail] : [])];
      const asks = [...base, ...digitForms(base)];
      const local: Candidate[] = [];
      for (const ask of asks) {
        local.push(...(await searchProvider(provider, keys, ask, searchYear, false, language)));
      }
      if (local.length > 0) {
        const byId = new Map(local.map((c) => [c.providerId, c]));
        candidates = candidates.map((c) => {
          const localised = byId.get(c.providerId);
          if (!localised) return c;
          byId.delete(c.providerId);
          return localised.title && localised.title !== c.title
            ? { ...c, altTitles: [...new Set([...(c.altTitles ?? []), localised.title])] }
            : c;
        });
        // Found only in that language: its title (in that language) stands as it is.
        candidates = [...candidates, ...byId.values()];
        await decide();
      }
    }
  }

  if (candidates.length === 0) {
    return {
      provider,
      providerId: null,
      confidence: 0,
      reason: `no candidates returned${nfoNote}`, // i18n-ignore: stored
      matched: false,
      alternatives: [],
    };
  }
  if (!best) {
    return {
      provider,
      providerId: null,
      confidence: 0,
      reason: `no candidates scored${nfoNote}`, // i18n-ignore: stored
      matched: false,
      alternatives: [],
    };
  }

  // Below threshold or ambiguous: report why, but fetch nothing. The caller
  // marks the files for review and they stay visible as work.
  return {
    provider,
    providerId: best.providerId,
    confidence: best.confidence,
    reason: `${best.reason}${nfoNote}`,
    matched,
    alternatives: topCandidates(best, all),
  };
}

/** Files of a group and what was decided about them. */
interface Part {
  files: MediaFile[];
  resolution: Resolution;
}

/**
 * Decide a group, which is mostly one decision. In a plain show folder the
 * files' names are also searched each on its own: where they are surely of two
 * different shows (the same threshold and margin as any match), or one is
 * surely not the show the folder was taken for, those files go to their own and
 * only the rest stays with the folder. An unsure name never splits anything.
 */
async function resolveParts(group: FileGroup, keys: ProviderKeys): Promise<Part[]> {
  const whole = await resolveGroup(group, keys);
  const together: Part[] = [{ files: group.files, resolution: whole }];
  if (whole.provider === null) return together;

  const sure: Array<Part & { name: string }> = [];
  for (const { name, year, fileIds } of group.checks ?? []) {
    const files = group.files.filter((f) => fileIds.includes(f.id));
    const alone: FileGroup = {
      ...group,
      title: name,
      year,
      files,
      otherNames: undefined,
      country: undefined,
    };
    const resolution = await resolveOnce(alone, keys);
    if (resolution.matched && resolution.providerId) sure.push({ name, files, resolution });
  }
  const shows = new Set(sure.map((s) => s.resolution.providerId));
  if (whole.matched) shows.add(whole.providerId);
  if (sure.length === 0 || shows.size < 2) return together;

  const parts: Part[] = [];
  for (const id of new Set(sure.map((s) => s.resolution.providerId))) {
    const same = sure.filter((s) => s.resolution.providerId === id);
    parts.push({ files: same.flatMap((s) => s.files), resolution: same[0].resolution });
  }
  const taken = new Set(parts.flatMap((p) => p.files.map((f) => f.id)));
  const rest = group.files.filter((f) => !taken.has(f.id));
  if (rest.length === 0) return parts;

  // What is left is searched without the names that went their own way.
  const folders = new Set((group.folderNames ?? []).map(normaliseTitle));
  const gone = new Set(sure.map((s) => normaliseTitle(s.name)));
  const [title, ...others] = [group.title, ...(group.otherNames ?? [])].filter(
    (name) => folders.has(normaliseTitle(name)) || !gone.has(normaliseTitle(name))
  );
  const resolution = title
    ? await resolveGroup({ ...group, files: rest, title, otherNames: others }, keys)
    : { ...whole, providerId: null, confidence: 0, matched: false, reason: 'no confident match' }; // i18n-ignore: stored
  return [...parts, { files: rest, resolution }];
}

/** The chosen candidate first, then the next best by score, up to the limit. */
function topCandidates(best: ScoredCandidate | null, all: ScoredCandidate[]): ScoredCandidate[] {
  const rest = all.filter((c) => c.providerId !== best?.providerId);
  return (best ? [best, ...rest] : rest).slice(0, SUGGESTED_CANDIDATES);
}

/** What {@link suggestCandidates} answers. */
export interface Suggestions {
  provider: Provider | null;
  /** The best candidates, most likely first (at most {@link SUGGESTED_CANDIDATES}). */
  candidates: ScoredCandidate[];
  /** The scorer would have linked the first one by itself (threshold and margin). */
  confident: boolean;
  /** Why, in the words stored with the files. */
  reason: string;
}

/**
 * The most likely titles for a group the matcher was not sure about, for a
 * review screen to offer: the same search, scoring and name cleaning as the
 * automatic match, so what is shown first is what the match would have chosen.
 * Searches the provider (one to three requests, as a scan would); an NFO or an
 * id in a name decides with no list, and then `candidates` is empty. Links
 * nothing, stores nothing.
 */
export async function suggestCandidates(
  group: FileGroup,
  keys: ProviderKeys
): Promise<Suggestions> {
  const r = await resolveGroup(group, keys);
  return {
    provider: r.provider,
    candidates: r.alternatives,
    confident: r.matched,
    reason: r.reason,
  };
}

/**
 * How many titles are matched at once: the device's cores, between two and
 * four. The providers' own queues (`makeQueue`) still send their requests one
 * at a time with a gap between them, so this overlaps what a title does
 * *around* the network — reading its NFO, the database writes, scoring — with
 * the next title's request, and never asks a service faster than before.
 */
export function matchConcurrency(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 0;
  return Math.min(4, Math.max(2, Number.isFinite(cores) && cores > 0 ? Math.floor(cores) : 2));
}

export async function matchFiles(
  files: MediaFile[],
  startingKeys: ProviderKeys,
  onProgress: (progress: MatchProgress) => void
): Promise<MatchOutcome> {
  let keys = startingKeys;
  const roots = (await listLibraryRoots().catch(() => null)) ?? [];
  const siblings = files.some(isSeriesFile)
    ? ((await matchedSeriesFiles().catch(() => null)) ?? [])
    : [];
  const beside = filesBesideMatched(files, siblings, roots);
  const joining = new Set(beside.attach.flatMap((a) => a.files.map((f) => f.id)));
  const groups = [
    ...beside.attach.map((a) => besideGroup(a.sibling, a.files)),
    ...groupFiles(
      files.filter((f) => !joining.has(f.id)),
      { roots, alone: beside.alone }
    ),
  ];
  const outcome: MatchOutcome = { matched: 0, unmatched: 0, errors: [] };
  // Kept per group and joined in group order, so the list reads the same
  // whichever title finished first.
  const errorsByGroup: Array<string | undefined> = new Array<string | undefined>(groups.length);

  let done = 0;
  // Two groups of one title (a film and a series called the same, or two years
  // of a remake) are never in flight together: each waits for the one before.
  const titleChains = new Map<string, Promise<void>>();
  // Asked once per run: the same network says the same thing for every title.
  let unreachable: Promise<string> | null = null;

  const matchGroup = async (group: FileGroup, index: number): Promise<void> => {
    await yieldToPlayback();
    onProgress({
      groupsTotal: groups.length,
      groupsDone: done,
      matched: outcome.matched,
      unmatched: outcome.unmatched,
      currentTitle: group.title,
    });

    /** The files already linked or refused, which a later failure leaves be. */
    const settled = new Set<number>();
    try {
      if (group.beside) {
        await linkBeside(group, keys);
        outcome.matched += group.files.length;
      } else {
        for (const { files, resolution } of await resolveParts(group, keys)) {
          if (resolution.matched && resolution.provider && resolution.providerId) {
            await applyMatch(
              files,
              resolution.provider,
              resolution.providerId,
              group.isSeries,
              keys,
              resolution.confidence,
              resolution.reason
            );
            outcome.matched += files.length;
          } else {
            await recordRefusal(
              files.map((f) => f.id),
              resolution.confidence,
              resolution.reason ?? 'no confident match' // i18n-ignore: stored
            );
            outcome.unmatched += files.length;
          }
          for (const f of files) settled.add(f.id);
        }
      }
    } catch (e) {
      const why =
        e instanceof Unreachable
          ? await (unreachable ??= explainUnreachable(e, () => {
              // A passing drop is not kept for the run: the next title with no
              // answer asks again rather than saying "answers now" once TMDB
              // has gone for good (0.13.1 review).
              unreachable = null;
            }).then((sentence) => {
              console.warn(`matching: ${sentence}`);
              return sentence;
            }))
          : withoutQueries(e instanceof Error ? e.message : String(e));
      const message = `${group.title}: ${why}`;
      errorsByGroup[index] = message;

      // TMDB refused the built-in key: it has been set aside (builtinKey.ts),
      // and the rest of this run finds no key rather than collecting the same
      // refusal once per title.
      if (e instanceof TmdbKeyRejected && keys.tmdbSource === 'builtin') {
        keys = await loadProviderKeys();
      }

      // A provider failure must not leave files in limbo — record it with the
      // reason attached. Not a refusal: nothing was decided, so the next scan
      // asks again, where a refusal waits until a key changes.
      const left = group.files.filter((f) => !settled.has(f.id)).map((f) => f.id);
      await recordProviderFailure(
        left,
        // Stored in English, which is what Needs attention reads.
        coreInEnglish(message)
      ).catch(() => undefined);
      outcome.unmatched += left.length;
    }

    done++;
  };

  const inTitleOrder = (group: FileGroup, index: number): Promise<void> => {
    const titleKey = group.title.toLowerCase();
    const run = (titleChains.get(titleKey) ?? Promise.resolve()).then(() =>
      matchGroup(group, index)
    );
    titleChains.set(
      titleKey,
      run.catch(() => undefined)
    );
    return run;
  };

  let next = 0;
  const lane = async (): Promise<void> => {
    for (;;) {
      const index = next++;
      if (index >= groups.length) return;
      await inTitleOrder(groups[index], index);
    }
  };

  // With the app's own key the first title goes alone: if TMDB refuses that
  // key, the answer must be known before the others are sent with it.
  if (keys.tmdbSource === 'builtin' && groups.length > 0) {
    next = 1;
    await inTitleOrder(groups[0], 0);
  }
  await Promise.all(Array.from({ length: Math.min(matchConcurrency(), groups.length) }, lane));

  for (const message of errorsByGroup) if (message) outcome.errors.push(message);

  onProgress({
    groupsTotal: groups.length,
    groupsDone: done,
    matched: outcome.matched,
    unmatched: outcome.unmatched,
    currentTitle: '',
  });

  return outcome;
}

export type { StoredTitle };
