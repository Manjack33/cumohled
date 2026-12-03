import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  clampPage,
  pageCount,
  pageHolding,
  pageItems,
  pageSlice,
  pageTurnScroll,
  parsePageSize,
  resizedPage,
  settlePage,
} from './pagination';

const list = (n: number) => Array.from({ length: n }, (_, i) => `item-${i}`);

describe('page sizes', () => {
  it('offers four, thirty unless another was chosen', () => {
    expect(PAGE_SIZES).toEqual([15, 30, 50, 100]);
    expect(DEFAULT_PAGE_SIZE).toBe(30);
  });

  it('reads a remembered choice, and nothing else', () => {
    expect(['15', '30', '50', '100'].map(parsePageSize)).toEqual([15, 30, 50, 100]);
    expect([null, '', '0', '17', 'many'].map(parsePageSize)).toEqual([30, 30, 30, 30, 30]);
  });

  it('keeps the first item of the page in sight when the size changes', () => {
    // Page 3 of 30 starts at item 60.
    expect(resizedPage(3, 30, 15, 200)).toBe(5);
    expect(resizedPage(3, 30, 50, 200)).toBe(2);
    expect(resizedPage(3, 30, 100, 200)).toBe(1);
    expect(resizedPage(1, 30, 100, 200)).toBe(1);
  });

  it('goes to the page of an open item, wherever the page started', () => {
    expect(resizedPage(3, 30, 15, 200, 89)).toBe(6);
    expect(resizedPage(1, 15, 100, 200, 14)).toBe(1);
  });

  it('lands inside the list', () => {
    expect(resizedPage(9, 30, 15, 40)).toBe(3);
    expect(resizedPage(4, 30, 100, 0)).toBe(1);
  });
});

describe('pages', () => {
  it('counts them', () => {
    expect([0, 1, 30, 31, 60, 61, 70].map((n) => pageCount(n, 30))).toEqual([1, 1, 1, 2, 2, 3, 3]);
    expect(pageCount(70, 15)).toBe(5);
    expect(pageCount(70, 100)).toBe(1);
  });

  it('slices every item into exactly one page', () => {
    const items = list(70);
    expect(pageSlice(items, 1, 30)).toHaveLength(30);
    expect(pageSlice(items, 3, 30)).toEqual(items.slice(60));
    expect([1, 2, 3].flatMap((p) => pageSlice(items, p, 30))).toEqual(items);
    expect(pageSlice(items, 2, 50)).toEqual(items.slice(50));
  });

  it('knows the page of an item', () => {
    expect([0, 29, 30, 59, 60].map((i) => pageHolding(i, 30))).toEqual([1, 1, 2, 2, 3]);
    expect(pageHolding(60, 15)).toBe(5);
  });

  it('never leaves a page outside the list', () => {
    expect(clampPage(3, 60, 30)).toBe(2);
    expect(clampPage(2, 0, 30)).toBe(1);
    expect(clampPage(0, 70, 30)).toBe(1);
    expect(clampPage(Number.NaN, 70, 30)).toBe(1);
  });

  it('goes to the item sought, and keeps the wanted page when it is gone', () => {
    expect(settlePage(1, list(70), 'item-65', 30)).toBe(3);
    expect(settlePage(1, list(70), 'item-65', 15)).toBe(5);
    expect(settlePage(2, list(70), 'item-999', 30)).toBe(2);
    expect(settlePage(3, list(40), 'item-65', 30)).toBe(2);
    expect(settlePage(2, list(70), null, 30)).toBe(2);
  });
});

describe('page numbers', () => {
  it('shows all of a few', () => {
    expect(pageItems(1, 3)).toEqual([1, 2, 3]);
    expect(pageItems(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('leaves out the middle of many', () => {
    expect(pageItems(1, 20)).toEqual([1, 2, 3, 4, 5, 'gap-after', 20]);
    expect(pageItems(4, 20)).toEqual([1, 2, 3, 4, 5, 'gap-after', 20]);
    expect(pageItems(5, 20)).toEqual([1, 'gap-before', 4, 5, 6, 'gap-after', 20]);
    expect(pageItems(17, 20)).toEqual([1, 'gap-before', 16, 17, 18, 19, 20]);
    expect(pageItems(20, 20)).toEqual([1, 'gap-before', 16, 17, 18, 19, 20]);
  });

  it('always has the current page and its neighbours, in as many places', () => {
    for (let count = 8; count <= 70; count++) {
      for (let current = 1; current <= count; current++) {
        const items = pageItems(current, count);
        expect(items).toHaveLength(7);
        for (const near of [current - 1, current, current + 1]) {
          if (near >= 1 && near <= count) expect(items).toContain(near);
        }
      }
    }
  });
});

describe('after a page is turned', () => {
  it('goes back to the start of a list read down into', () => {
    expect(pageTurnScroll(2000, -1500, 64, 800)).toBe(436);
  });

  it('brings up a list that starts low on the page', () => {
    expect(pageTurnScroll(100, 600, 64, 800)).toBe(636);
  });

  it('stays where the bar and the top of the page are in sight', () => {
    expect(pageTurnScroll(100, 64, 64, 800)).toBeNull();
    expect(pageTurnScroll(100, 300, 64, 800)).toBeNull();
  });
});
