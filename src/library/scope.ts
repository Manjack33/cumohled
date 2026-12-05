/**
 * How far "Recognise again" and "Unlink" reach on an episode — that one, its
 * season or the whole show — and what "Recognise again" does.
 */
import { invoke } from '@tauri-apps/api/core';
import { listLibraryRoots, saveParseResults, type MediaFile } from './api';
import { parseBatchForLibrary } from './pipeline';
import { titleFiles, type TitleFile } from './placing';
import { unlinkFiles } from '../metadata/api';
import { t } from '../i18n';

export interface ScopeOption {
  kind: 'episode' | 'selection' | 'season' | 'series';
  ids: number[];
}

const sameFiles = (a: number[], b: number[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/**
 * The choices for some files of a show, narrowest first: the files picked, the
 * season when they are all of one, and everything on the title. Choices that
 * come to the same files are one; with one left there is nothing to ask.
 */
export function scopeOptions(files: TitleFile[], selected: number[]): ScopeOption[] {
  const picked = files.filter((f) => selected.includes(f.file_id));
  const first: ScopeOption = {
    kind: selected.length === 1 ? 'episode' : 'selection',
    ids: [...selected],
  };
  const all = files.map((f) => f.file_id);
  const series: ScopeOption = { kind: 'series', ids: all };
  if (sameFiles(first.ids, all) || picked.length === 0) return [first];
  const seasons = new Set(picked.map((f) => f.season));
  const [season] = seasons;
  if (seasons.size !== 1 || season === null) return [first, series];
  const ids = files.filter((f) => f.season === season).map((f) => f.file_id);
  return sameFiles(ids, first.ids) || sameFiles(ids, all)
    ? [first, series]
    : [first, { kind: 'season', ids }, series];
}

/** The choices for one episode of a title, read as it is now. */
export const episodeScope = async (titleId: number, fileId: number) =>
  scopeOptions(await titleFiles(titleId), [fileId]);

/** The reason unlinked files wait with, as stored (plainReason.ts says it). */
export const unlinkReason = (title: string | null) =>
  title === null ? 'unlinked by hand' : `unlinked by hand from “${title}”`; // i18n-ignore: stored

/** What happened, once files are waiting: the one by its name, several by their number. */
export const waitingWords = (ids: number[], fileName: string) =>
  ids.length === 1
    ? t('settings.duplicates.unlinked', { file: fileName })
    : t('settings.tree.waiting', { files: t('library.scan.files', { n: ids.length }) });

const filesById = (fileIds: number[]) => invoke<MediaFile[]>('files_by_id', { fileIds });

/**
 * Taken off their titles, read again from their names and folders, and left
 * waiting in Needs attention; nothing is linked. In this order: unlinking
 * holds the files (the matcher leaves them) and gives a hand-placed one its
 * name's numbers back, which the new reading then replaces.
 */
export async function recogniseAgain(ids: number[], reason: string): Promise<void> {
  await unlinkFiles(ids, reason);
  const [files, roots] = await Promise.all([filesById(ids), listLibraryRoots()]);
  await saveParseResults(await parseBatchForLibrary(files, roots));
}

/** Files sent to Needs attention: the one pressed, if one was, and all that went with it. */
export interface Sent {
  fileId?: number;
  fileIds?: number[];
}

/**
 * Which of the queue's groups the sent files are in: the one to open (that of
 * the file pressed, else the first), and the others, so they can be pointed
 * out. `at` is -1 when none is listed (files not found just now).
 */
export function groupsHolding(
  groups: { files: { id: number }[] }[],
  { fileId, fileIds = [] }: Sent
): { at: number; others: number[] } {
  const wanted = new Set(fileId === undefined ? fileIds : [fileId, ...fileIds]);
  const holding = groups.flatMap((g, i) => (g.files.some((f) => wanted.has(f.id)) ? [i] : []));
  const own = groups.findIndex((g) => g.files.some((f) => f.id === fileId));
  const at = own >= 0 ? own : (holding[0] ?? -1);
  return { at, others: holding.filter((i) => i !== at) };
}
