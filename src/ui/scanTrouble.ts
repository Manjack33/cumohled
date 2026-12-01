/**
 * Home's quiet line about the startup scan's problems.
 *
 * The scan's `errors` hold every kind of problem — an unreachable folder, a
 * rejected TMDB key, a failed artwork download — and the line used to end
 * every one of them with a sentence about a folder being away. Under a TMDB
 * error that was simply false. Only a folder that could not be reached gets a
 * word about what that means, and it is put first so "and 2 more" never hides
 * it behind a lesser problem.
 */
import { t, type MessageKey } from '../i18n';


/**
 * What `scan_root` in scanner.rs reports for a folder that is not there — or
 * is there but empty where it used to hold films, the way an unmounted share
 * looks on Linux. Both are left as they were.
 */
const UNREACHABLE = /^root unavailable, skipped: (.+)$/;

/**
 * What `mark_missing` in scanner.rs says when part of a folder goes. The first
 * is known to be unknown, the other two cannot be told from someone deleting
 * things, so nothing here says deleted. The system's own words come in the
 * person's language, so they sit beside a sentence of ours.
 */
const UNREAD = /^could not read: (.+) :: (.*)$/s;
const EMPTIED = /^folder now empty: (\d+) :: (.+)$/;
const GONE = /^videos gone: (\d+) :: (.+)$/;
const UNREAD_NOTE: MessageKey = 'home.scan.unreadNote';
const EMPTIED_NOTE: MessageKey = 'home.scan.emptiedNote';
const GONE_NOTE: MessageKey = 'home.scan.goneNote';

/**
 * Wikidata still busy after waiting (wikidata.ts), once per film it held up:
 * one plain line for all of them, never Wikimedia's own sentence.
 */
const BUSY = /Wikimedia is busy/;
const BUSY_LINE: MessageKey = 'home.scan.busy';

/**
 * The scan's last stages (pipeline.ts runProbe, runAutoDetect, runMeasure)
 * work on what is already in the library: one failing costs some badges or a
 * Skip button, never a film. It used to be said as the database's own words
 * ("measuring pictures: Invalid column type Null …", owner 2026-11-01), on
 * every tab. Now one plain line each, on Home only; the raw words stay in
 * app.log (Browse's "startup scan problems").
 */
const BACKGROUND: [RegExp, MessageKey][] = [
  [/^reading files: /, 'home.scan.bgFiles'],
  [/^intro detection: /, 'home.scan.bgIntros'],
  [/^measuring pictures: /, 'home.scan.bgPictures'],
];
const BACKGROUND_NOTE: MessageKey = 'home.scan.bgNote';

export interface ScanTrouble {
  /** The first problem, plus how many more there were. */
  text: string;
  /** What an unreachable folder means for the library; null for anything else. */
  note: string | null;
  /** Only background stages failed: said once on Home, not on every tab. */
  homeOnly?: true;
  /** The lookups failed for want of a connection: Home says so, not that the names are wrong. */
  offline?: true;
  /**
   * The line leads with a folder the scan found empty where it held videos:
   * those folders, for Home's "Don't show again" and "Remove these from the
   * library" (GitHub #33). Absent when the line is about something else first.
   */
  emptied?: string[];
}

/** Where a person's "Don't show again" for an emptied folder is kept. */
export const EMPTIED_IGNORED_KEY = 'emptied_folders_ignored';

/** The scan's lines about emptied folders, as the scan wrote them. */
export const emptiedErrors = (errors: string[]): string[] => errors.filter((e) => EMPTIED.test(e));

/** The folder an emptied-folder line names. */
export const emptiedFolder = (error: string): string | null => EMPTIED.exec(error)?.[2] ?? null;

/**
 * The scan's errors less the emptied folders a person said not to show again.
 * Each is kept as the scan's own line, its count included, so a folder that
 * changes (files back, then emptied again) is said again; `keep` is the list
 * to store: only those this scan still reports, so one that filled up is
 * forgotten and said again the next time it empties.
 */
export function withoutIgnored(errors: string[], ignored: string[]): { shown: string[]; keep: string[] } {
  const now = new Set(errors);
  const keep = ignored.filter((e) => now.has(e));
  const hide = new Set(keep);
  return { shown: errors.filter((e) => !hide.has(e)), keep };
}

/** The stored list, anything damaged read as none. */
export function parseIgnored(value: string | null): string[] {
  try {
    const parsed: unknown = value ? JSON.parse(value) : [];
    return Array.isArray(parsed) ? parsed.filter((e): e is string => typeof e === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Whether the scan's errors say the services could not be reached (reach.ts,
 * match.ts): a first scan with no internet names nothing, and the page must
 * blame the connection, not the file names (A2-01).
 */
export function lookupsUnreachable(errors: string[]): boolean {
  return errors.some((e) => /could not be reached|did not answer in time/.test(e));
}

/**
 * `waiting` is whether anything is still left to match. The line about
 * Wikipedia is only true while something is: matched later — by hand, or
 * with a TMDB key added since — it went on saying films were waiting, on
 * Home, until the next start (owner, 2026-10-09).
 */
/** The library folders a scan could not reach: Settings offers "It moved…" on them. */
export function unreachableFolders(errors: string[]): string[] {
  return errors.flatMap((e) => UNREACHABLE.exec(e)?.[1] ?? []);
}

export function scanTrouble(errors: string[], waiting = true): ScanTrouble | null {
  const folders = errors.flatMap((e) => UNREACHABLE.exec(e)?.[1] ?? []);
  const lineFor = (pattern: RegExp, line: (first: string, second: string) => string) =>
    errors.flatMap((e) => {
      const found = pattern.exec(e);
      return found ? [line(found[1], found[2])] : [];
    });
  const unread = lineFor(UNREAD, (path, why) => t('home.scan.unread', { path, why }));
  const emptied = lineFor(EMPTIED, (n, path) => t('home.scan.emptied', { path, n }));
  const gone = lineFor(GONE, (n, path) => t('home.scan.gone', { n, path }));
  const busy = waiting && errors.some((e) => BUSY.test(e)) ? [t(BUSY_LINE)] : [];
  const backgroundOf = (e: string) => BACKGROUND.find(([raw]) => raw.test(e))?.[1];
  const background = [...new Set(errors.flatMap((e) => backgroundOf(e) ?? []))].map((k) => t(k));
  const others = errors.filter(
    (e) =>
      ![UNREACHABLE, UNREAD, EMPTIED, GONE, BUSY].some((pattern) => pattern.test(e)) &&
      !backgroundOf(e)
  );
  const lines = [
    ...folders.map((path) => t('home.scan.unreachable', { path })),
    ...unread,
    ...emptied,
    ...gone,
    ...busy,
    ...others,
    ...background,
  ];
  if (lines.length === 0) return null;
  const text =
    lines.length === 1 ? lines[0] : t('home.scan.andMore', { first: lines[0], n: lines.length - 1 });
  // The scanner leaves a missing folder's files as they were, so they stay on
  // the shelves; what does not work is playing them (scanner.rs,
  // an_unreachable_folder_hides_nothing, an_empty_folder_that_had_files_hides_nothing).
  const partNote = unread.length ? UNREAD_NOTE : emptied.length ? EMPTIED_NOTE : gone.length ? GONE_NOTE : null;
  const quiet = partNote ?? (background.length === lines.length ? BACKGROUND_NOTE : null);
  const note =
    folders.length === 0
      ? quiet && t(quiet)
      : t(folders.length === 1 ? 'home.scan.folderBack' : 'home.scan.foldersBack');
  if (background.length === lines.length) return { text, note, homeOnly: true };
  const leadsEmptied = folders.length === 0 && unread.length === 0 && emptied.length > 0;
  return leadsEmptied
    ? { text, note, emptied: errors.flatMap((e) => emptiedFolder(e) ?? []) }
    : { text, note };
}
