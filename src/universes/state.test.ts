import { describe, expect, it } from 'vitest';
import type { Title } from '../ui/api';
import { computeStates } from './state';
import type { UniverseItem } from './types';

function title(id: number, kind: 'movie' | 'series', providerId: string, fileCount: number, provider = 'tmdb'): Title {
  return { id, kind, provider, provider_id: providerId, file_count: fileCount, title: `T${id}` } as Title;
}

const film = (id: number): UniverseItem => ({ id: `movie:${id}`, kind: 'movie', tmdb: { type: 'movie', id }, title: 'F', year: 2000 });
const show = (id: number): UniverseItem => ({ id: `tv:${id}`, kind: 'show', tmdb: { type: 'tv', id }, title: 'S', year: 2000 });
const season = (id: number, n: number): UniverseItem => ({
  id: `tv:${id}:s${n}`,
  kind: 'season',
  tmdb: { type: 'tv', id },
  season: n,
  title: 'S',
  year: 2000,
});

describe('computeStates', () => {
  it('matches by TMDB id and type', () => {
    const m = computeStates([film(10), show(20), film(30)], [title(1, 'movie', '10', 1), title(2, 'series', '20', 3)]);
    expect(m.get('movie:10')).toEqual({ kind: 'owned', titleId: 1 });
    expect(m.get('tv:20')).toEqual({ kind: 'owned', titleId: 2 });
    expect(m.get('movie:30')).toEqual({ kind: 'missing' });
  });

  it('does not mix a film and a series with the same id', () => {
    const m = computeStates([film(5), show(5)], [title(1, 'movie', '5', 1)]);
    expect(m.get('movie:5')).toEqual({ kind: 'owned', titleId: 1 });
    expect(m.get('tv:5')).toEqual({ kind: 'missing' });
  });

  it('ignores other providers', () => {
    const m = computeStates([film(10)], [title(1, 'movie', '10', 1, 'local')]);
    expect(m.get('movie:10')).toEqual({ kind: 'missing' });
  });

  it('treats a title without files as missing', () => {
    const m = computeStates([film(10)], [title(1, 'movie', '10', 0)]);
    expect(m.get('movie:10')).toEqual({ kind: 'missing' });
  });

  it('prefers the copy that has files', () => {
    const m = computeStates([film(10)], [title(1, 'movie', '10', 0), title(2, 'movie', '10', 2)]);
    expect(m.get('movie:10')).toEqual({ kind: 'owned', titleId: 2 });
  });

  it('gives a season the state of its series', () => {
    const m = computeStates([season(20, 1), season(20, 2), show(20)], [title(2, 'series', '20', 3)]);
    expect(m.get('tv:20:s1')).toEqual({ kind: 'owned', titleId: 2 });
    expect(m.get('tv:20:s2')).toEqual({ kind: 'owned', titleId: 2 });
    expect(m.get('tv:20')).toEqual({ kind: 'owned', titleId: 2 });
  });

  it('keys by item id, so one work in two groups has one state', () => {
    const m = computeStates([film(10), film(10)], [title(1, 'movie', '10', 1)]);
    expect(m.size).toBe(1);
    expect(m.get('movie:10')).toEqual({ kind: 'owned', titleId: 1 });
  });

  it('is all missing for an empty library', () => {
    const m = computeStates([film(1), show(2), season(2, 1)], []);
    expect([...m.values()].every((s) => s.kind === 'missing')).toBe(true);
    expect(m.size).toBe(3);
  });

  it('copes with a large library quickly', () => {
    const titles = Array.from({ length: 5000 }, (_, i) =>
      title(i + 1, i % 2 ? 'series' : 'movie', String(i * 3), i % 7 === 0 ? 0 : 1),
    );
    const items = Array.from({ length: 200 }, (_, i) => (i % 2 ? show(i * 9) : film(i * 9)));
    const start = performance.now();
    const m = computeStates(items, titles);
    expect(performance.now() - start).toBeLessThan(50);
    expect(m.size).toBe(200);
  });
});

describe('computeStates with a season range', () => {
  const range: UniverseItem = { ...season(20, 3), seasonTo: 5 };
  it('is owned when the library holds the series with files, missing otherwise', () => {
    expect(computeStates([range], [title(2, 'series', '20', 1)]).get('tv:20:s3')).toEqual({ kind: 'owned', titleId: 2 });
    expect(computeStates([range], [title(2, 'series', '20', 0)]).get('tv:20:s3')).toEqual({ kind: 'missing' });
  });
});
