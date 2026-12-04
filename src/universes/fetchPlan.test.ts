import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.mock('../metadata/api', () => ({
  getSetting: vi.fn(async (key: string) => store.get(key) ?? null),
  setSetting: vi.fn(async (key: string, value: string) => void store.set(key, value)),
}));

import { fingerprint, markSeen, planFetch, wasOpened } from './fetchPlan';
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

describe('fingerprint', () => {
  it('is the same for another order, repeated works and other seasons of a show', () => {
    const print = fingerprint([movie(1), movie(2), season(7, 1)]);
    expect(fingerprint([season(7, 2), movie(2), movie(1), movie(1), season(7, 1)])).toBe(print);
  });
  it('changes when a work is added or removed', () => {
    const print = fingerprint([movie(1), movie(2)]);
    expect(fingerprint([movie(1), movie(2), movie(3)])).not.toBe(print);
    expect(fingerprint([movie(1)])).not.toBe(print);
    expect(fingerprint([movie(1), season(2, 1)])).not.toBe(print);
  });
});

describe('opened flag', () => {
  beforeEach(() => store.clear());
  it('is false until marked, then true, per universe', async () => {
    const print = fingerprint([movie(1)]);
    expect(await wasOpened('marvel', print)).toBe(false);
    await markSeen('marvel', print);
    expect(await wasOpened('marvel', print)).toBe(true);
    expect(await wasOpened('other', print)).toBe(false);
    expect(store.has('universe_opened:marvel')).toBe(true);
  });
  it('is false again once the works are others', async () => {
    await markSeen('marvel', fingerprint([movie(1)]));
    expect(await wasOpened('marvel', fingerprint([movie(1), movie(2)]))).toBe(false);
  });
  it('does not take the version stored before for a fingerprint', async () => {
    store.set('universe_opened:marvel', '2');
    expect(await wasOpened('marvel', fingerprint([movie(1), movie(2)]))).toBe(false);
    expect(await wasOpened('marvel', fingerprint([]))).toBe(false);
  });
});

describe('planFetch with a season range', () => {
  it('plans the series once', () => {
    expect(ids(planFetch([{ ...season(9, 3), seasonTo: 5 }, season(9, 1)], new Set(), 4))).toEqual([['tv:9:s3']]);
  });
});
