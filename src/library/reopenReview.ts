/**
 * Needs attention played a file: the player takes Settings' place, and on the
 * way back the queue opens again on the same page and group.
 */
import type { LibraryRoot } from './api';
import type { Duplicate, Version } from './versions';
import type { TreeView } from '../ui/folderTreeView';

export interface KeptReview {
  /** The group Play was pressed in. */
  item: string;
  page: number;
}

let review: KeptReview | null = null;

export const keepReviewOpen = (kept: KeptReview) => {
  review = kept;
};
export const reviewToReopen = () => review;
export const reviewReopened = () => {
  review = null;
};

/**
 * "Here more than once" the same way: the list comes back open, with what it
 * had read, so the button Play was pressed on is there for the ring at once.
 */
export interface KeptDuplicates {
  found: Duplicate[];
  /** Each listed item's files, by its file ids. */
  named: Map<string, Version[]>;
  /** The item Play was pressed in, by its file ids, and the page it was on. */
  item: string;
  page: number;
}

let duplicates: KeptDuplicates | null = null;

export const keepDuplicatesOpen = (kept: KeptDuplicates) => {
  duplicates = kept;
};
export const duplicatesToReopen = () => duplicates;
export const duplicatesReopened = () => {
  duplicates = null;
};

/**
 * The folders' trees the same way: what was open and read, with the folders it
 * hangs from, so the button Play was pressed on is there for the ring at once.
 */
export interface KeptTree {
  view: TreeView;
  roots: LibraryRoot[];
}

let tree: KeptTree | null = null;

export const keepTreeOpen = (kept: KeptTree) => {
  tree = kept;
};
export const treeToReopen = () => tree;
export const treeReopened = () => {
  tree = null;
};

/**
 * The release lists (ReleasesSection.tsx), left for a title's page: the list
 * used comes back open, on the same page and row.
 */
export interface KeptReleases {
  list: 'fresh' | 'missing';
  page: number;
  /** The row pressed, by its entry's key. */
  item: string;
}

let releases: KeptReleases | null = null;

export const keepReleasesOpen = (kept: KeptReleases) => {
  releases = kept;
};
export const releasesToReopen = () => releases;
export const releasesReopened = () => {
  releases = null;
};
