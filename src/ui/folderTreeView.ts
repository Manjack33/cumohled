/**
 * What of the folders' trees is open in Settings (FolderTree.tsx). Kept apart
 * from the component so it can be kept over a Play (reopenReview.ts).
 */
import type { TreeData } from '../library/fileTree';

export interface TreeView {
  /** The open folders, by `treeKey`. */
  open: ReadonlySet<string>;
  /** Folders showing every row, not only the first. */
  all: ReadonlySet<string>;
  /** "Problems only". */
  problems: boolean;
  /** What was last read, so a tree drawn again is whole at once. */
  levels: Map<string, TreeData>;
}

export const newTreeView = (): TreeView => ({
  open: new Set(),
  all: new Set(),
  problems: false,
  levels: new Map(),
});

export const treeKey = (rootId: number, dir: string) => `${rootId}:${dir}`;

/** The button that opens a folder, and the library folder itself. */
export const treeToggleKey = (rootId: number, dir: string) => `tree-folder:${treeKey(rootId, dir)}`;

export const toggled = (set: ReadonlySet<string>, key: string): Set<string> => {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  return next;
};
