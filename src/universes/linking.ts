/**
 * Pure logic behind "Link files" on the page of a work the library does not
 * hold yet: which library files can be offered, how a pick turns into file
 * ids, and which of them already belong to another title (those are only taken
 * after a confirmation, never silently).
 */
import type { MediaFile } from '../library/api';

/** The part of a library file this logic reads. */
export type LinkFile = Pick<
  MediaFile,
  'id' | 'path' | 'parent_dir' | 'file_name' | 'title_id' | 'matched_title' | 'parsed_title'
>;

/** A folder's files, offered as one choice for a series. */
export interface FolderChoice {
  /** The folder's path, also the choice's key. */
  dir: string;
  /** The folder's last name. */
  name: string;
  files: LinkFile[];
}

/** One file or one folder the person picked. */
export type LinkPick =
  | { kind: 'file'; id: number }
  | { kind: 'folder'; dir: string };

const norm = (s: string) => s.toLocaleLowerCase();

/**
 * The files whose path holds every word of the query (a name search over the
 * library). An empty query offers nothing: the whole library is not a list to
 * scroll. At most `limit` files, in the order given.
 */
export function searchFiles<T extends LinkFile>(files: T[], query: string, limit = 200): T[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const found: T[] = [];
  for (const file of files) {
    const hay = norm(`${file.path} ${file.parsed_title ?? ''}`);
    if (words.every((w) => hay.includes(w))) {
      found.push(file);
      if (found.length >= limit) break;
    }
  }
  return found;
}

const lastName = (dir: string) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;

/** The files grouped by the folder they sit in, in the order the folders first appear. */
export function folderChoices(files: LinkFile[]): FolderChoice[] {
  const by = new Map<string, FolderChoice>();
  for (const file of files) {
    let choice = by.get(file.parent_dir);
    if (!choice) {
      choice = { dir: file.parent_dir, name: lastName(file.parent_dir), files: [] };
      by.set(file.parent_dir, choice);
    }
    choice.files.push(file);
  }
  return [...by.values()];
}

/**
 * The file ids a set of picks stands for, each once. A folder pick means the
 * files of that folder among `offered` (what the person was shown), never
 * files from anywhere else. Picks naming nothing offered are ignored.
 */
export function pickedIds(offered: LinkFile[], picks: LinkPick[]): number[] {
  const ids = new Set<number>();
  const offeredIds = new Set(offered.map((f) => f.id));
  for (const pick of picks) {
    if (pick.kind === 'file') {
      if (offeredIds.has(pick.id)) ids.add(pick.id);
    } else {
      for (const f of offered) if (f.parent_dir === pick.dir) ids.add(f.id);
    }
  }
  return [...ids];
}

/** Files already matched to a title other than the target, counted per title. */
export interface Taken {
  titleId: number;
  name: string;
  files: number;
}

export interface LinkPlan {
  /** The files to match, each once. Empty: linking is a no-op. */
  ids: number[];
  /** Where some of them already belong. Not empty: ask before going on. */
  taken: Taken[];
}

/** What linking these files to `targetTitleId` would change, and whom it would take files from. */
export function planLink(files: LinkFile[], ids: number[], targetTitleId: number): LinkPlan {
  const wanted = new Set(ids);
  const taken = new Map<number, Taken>();
  const chosen: number[] = [];
  for (const file of files) {
    if (!wanted.has(file.id)) continue;
    wanted.delete(file.id);
    chosen.push(file.id);
    if (file.title_id !== null && file.title_id !== targetTitleId) {
      const entry = taken.get(file.title_id) ?? {
        titleId: file.title_id,
        name: file.matched_title ?? '',
        files: 0,
      };
      entry.files += 1;
      taken.set(file.title_id, entry);
    }
  }
  return { ids: chosen, taken: [...taken.values()] };
}

const samePick = (a: LinkPick, b: LinkPick) =>
  a.kind === 'file' ? b.kind === 'file' && a.id === b.id : b.kind === 'folder' && a.dir === b.dir;

/** The picks with this one added, or removed if it was there. */
export function togglePick(picks: LinkPick[], pick: LinkPick): LinkPick[] {
  return picks.some((p) => samePick(p, pick))
    ? picks.filter((p) => !samePick(p, pick))
    : [...picks, pick];
}

export const isPicked = (picks: LinkPick[], pick: LinkPick): boolean => picks.some((p) => samePick(p, pick));
