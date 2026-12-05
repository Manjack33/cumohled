/**
 * A library folder as a tree (file_tree.rs), for Settings → Library →
 * Folders: one level at a time, and what each video is identified as.
 */
import { invoke } from '@tauri-apps/api/core';
import { t } from '../i18n';

export interface TreeFolder {
  path: string;
  name: string;
  total: number;
  identified: number;
  episodes: number;
}

export interface TreeFile {
  file_id: number;
  path: string;
  file_name: string;
  missing: boolean;
  match_status: string;
  title_id: number | null;
  title: string | null;
  year: number | null;
  is_series: boolean;
  season: number | null;
  episode: number | null;
  episode_last: number | null;
  episode_name: string | null;
}

export interface TreeData {
  folders: TreeFolder[];
  files: TreeFile[];
}

export const treeLevel = (rootId: number, dir: string) =>
  invoke<TreeData>('tree_level', { rootId, dir });
/** Every file at or below a folder that its buttons act on. */
export const treeFiles = (rootId: number, dir: string) =>
  invoke<number[]>('tree_files', { rootId, dir });

const recognised = (file: TreeFile) => file.match_status === 'matched' && file.title !== null;

/** The files "problems only" shows: there to be identified, and on no title. */
export const isProblem = (file: TreeFile) =>
  !file.missing &&
  file.match_status !== 'ignored' &&
  file.match_status !== 'video' &&
  !recognised(file);

/** A level and all below it, counted as its folders are (file_tree.rs). */
export function recognisedCount(level: TreeData): { identified: number; total: number } {
  const here = level.files.filter(
    (f) => !f.missing && f.match_status !== 'ignored' && f.match_status !== 'video'
  );
  return level.folders.reduce(
    (sum, f) => ({ identified: sum.identified + f.identified, total: sum.total + f.total }),
    { identified: here.filter(recognised).length, total: here.length }
  );
}

const two = (n: number) => String(n).padStart(2, '0');

/** What a file is identified as, in one line; nothing for a Videos folder's. */
export function identifiedAs(file: TreeFile): string {
  if (file.match_status === 'video') return '';
  if (file.match_status === 'ignored') return t('settings.tree.ignored');
  if (!recognised(file)) return t('settings.tree.unknown');
  const title = file.title as string;
  if (!file.is_series) return file.year ? `${title} (${file.year})` : title;
  const numbers =
    file.episode === null
      ? null
      : `${file.season === null ? '' : `S${two(file.season)}`}E${two(file.episode)}${
          file.episode_last === null ? '' : `-E${two(file.episode_last)}`
        }`;
  return [title, numbers, file.episode_name].filter(Boolean).join(' · ');
}
