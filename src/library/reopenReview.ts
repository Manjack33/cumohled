/**
 * Needs attention played a file: the player takes Settings' place, and on the
 * way back the queue opens again on the same page and group.
 */
import type { Duplicate, Version } from './versions';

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
