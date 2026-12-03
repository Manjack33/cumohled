import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.mock('../metadata/api', () => ({
  getSetting: vi.fn(async (key: string) => store.get(key) ?? null),
  setSetting: vi.fn(async (key: string, value: string) => void store.set(key, value)),
}));

import { markSeen, planFetch, wasOpened } from './fetchPlan';
import type { UniverseItem } from './types';

const movie = (id: number): UniverseItem => ({
  id: `movie:${id}`,
  kind: 'movie',
  tmdb: { type: 'movie', id },
  title: `M${id}`,
  year: 2000,
});
const season = (id: number, n: number): UniverseItem => ({
  id: `tv:${id}:s${n}`,
  kind: 'season',
  tmdb: { type: 'tv', id },
  season: n,
  title: `S${id} ${n}`,
  year: 2000,
});
const ids = (batches: UniverseItem[][]) => batches.map((b) => b.map((i) => i.id));

describe('planFetch', () => {
  it('returns nothing for no input', () => {
    expect(planFetch([], new Set(), 4)).toEqual([]);
  });
  it('splits into batches of at most limit, keeping order', () => {
    const items = [1, 2, 3, 4, 5].map(movie);
    expect(ids(planFetch(items, new Set(), 2))).toEqual([['movie:1', 'movie:2'], ['movie:3', 'movie:4'], ['movie:5']]);
  });
  it('skips works whose row exists', () => {
    const items = [1, 2, 3].map(movie);
    expect(ids(planFetch(items, new Set(['movie:2']), 4))).toEqual([['movie:1', 'movie:3']]);
  });
  it('plans a work once: seasons share their show, a repeated movie counts once', () => {
    const items = [season(7, 1), season(7, 2), movie(1), movie(1)];
    expect(ids(planFetch(items, new Set(), 4))).toEqual([['tv:7:s1', 'movie:1']]);
  });
  it('does not mix up a movie and a show with the same number', () => {
    const items = [movie(5), season(5, 1)];
    expect(ids(planFetch(items, new Set(['movie:5']), 4))).toEqual([['tv:5:s1']]);
  });
});

describe('opened flag', () => {
  beforeEach(() => store.clear());
  it('is false until marked, then true, per universe', async () => {
    expect(await wasOpened('marvel', 1)).toBe(false);
    await markSeen('marvel', 1);
    expect(await wasOpened('marvel', 1)).toBe(true);
    expect(await wasOpened('other', 1)).toBe(false);
    expect(store.has('universe_opened:marvel')).toBe(true);
  });
  it('is false again for a newer version of the preset', async () => {
    await markSeen('marvel', 2);
    expect(await wasOpened('marvel', 3)).toBe(false);
    expect(await wasOpened('marvel', 2)).toBe(true);
    // A newer one was seen: nothing here is new.
    expect(await wasOpened('marvel', 1)).toBe(true);
  });
  it("reads the old flag '1' as version 1", async () => {
    store.set('universe_opened:marvel', '1');
    expect(await wasOpened('marvel', 1)).toBe(true);
    expect(await wasOpened('marvel', 2)).toBe(false);
  });
});

describe('planFetch with a season range', () => {
  it('plans the series once', () => {
    expect(ids(planFetch([{ ...season(9, 3), seasonTo: 5 }, season(9, 1)], new Set(), 4))).toEqual([['tv:9:s3']]);
  });
});
