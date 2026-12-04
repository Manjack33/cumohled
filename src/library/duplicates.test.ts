import { describe, expect, it } from 'vitest';
import { duplicateKey, isEpisode, placeAfter } from './duplicates';
import type { Duplicate } from './versions';

const item = (title_id: number, file_ids: number[], episode: number | null = null): Duplicate => ({
  collection_id: null,
  collection_name: null,
  title_id,
  title: `Title ${title_id}`,
  year: null,
  season: episode === null ? null : 1,
  episode,
  file_ids,
  size_bytes: 0,
});

describe('here more than once', () => {
  it('names an item by its files and tells episodes from films', () => {
    expect(duplicateKey(item(1, [4, 7]))).toBe('4,7');
    expect(isEpisode(item(1, [1, 2]))).toBe(false);
    expect(isEpisode(item(1, [1, 2], 3))).toBe(true);
  });

  it('stays with an item that still has two files', () => {
    const was = item(2, [3, 4, 5]);
    expect(placeAfter([item(1, [1, 2]), item(2, [3, 5])], was, 1)).toBe(1);
  });

  it('tells the episodes of one show apart', () => {
    const list = [item(1, [1, 2], 1), item(1, [3, 4], 2)];
    expect(placeAfter(list, item(1, [3, 4, 9], 2), 0)).toBe(1);
  });

  it('goes to what took the place of an item that left', () => {
    const list = [item(1, [1, 2]), item(3, [5, 6])];
    expect(placeAfter(list, item(2, [3, 4]), 1)).toBe(1);
  });

  it('goes to the new last one after the last left', () => {
    expect(placeAfter([item(1, [1, 2])], item(2, [3, 4]), 1)).toBe(0);
    expect(placeAfter([], item(2, [3, 4]), 0)).toBe(-1);
  });
});
