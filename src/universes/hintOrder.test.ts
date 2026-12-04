import { describe, expect, it } from 'vitest';
import { hintYear, sortHints, type HintFrame, type Relation } from './links';
import type { UniverseItem } from './types';

const film = (n: number, year: number | null): UniverseItem => ({
  id: `movie:${n}`,
  kind: 'movie',
  tmdb: { type: 'movie', id: n },
  title: `F${n}`,
  year,
});
const season = (n: number, year: number | null): UniverseItem => ({
  id: `tv:9:s${n}`,
  kind: 'season',
  tmdb: { type: 'tv', id: 9 },
  season: n,
  title: 'S',
  year,
});
const frame = (item: UniverseItem, relation: Relation): HintFrame => ({ item, relation, color: '#fff', groupName: 'g' });
const ids = (frames: HintFrame[]) => frames.map((f) => f.item.id);

describe('the order of what to watch before', () => {
  it('keeps the kinds apart and puts the oldest first within each', () => {
    const frames = [
      frame(film(1, 2020), 'required'),
      frame(film(2, 2008), 'required'),
      frame(film(3, 2015), 'optional'),
      frame(film(4, 1999), 'references'),
      frame(film(5, 2001), 'optional'),
    ];
    expect(ids(sortHints(frames, (i) => i.year))).toEqual(['movie:2', 'movie:1', 'movie:5', 'movie:3', 'movie:4']);
    expect(ids(frames)[0]).toBe('movie:1');
  });

  it('puts works without a year last and leaves ties as they were', () => {
    const frames = [
      frame(film(1, null), 'required'),
      frame(film(2, 2010), 'required'),
      frame(film(3, null), 'required'),
      frame(film(4, 2010), 'required'),
      frame(film(5, 2000), 'required'),
    ];
    expect(ids(sortHints(frames, (i) => i.year))).toEqual(['movie:5', 'movie:2', 'movie:4', 'movie:1', 'movie:3']);
  });

  it('takes the work’s own year, and the library’s where it has none', () => {
    expect(hintYear(film(1, 2001), 1990)).toBe(2001);
    expect(hintYear(film(1, null), 1990)).toBe(1990);
    expect(hintYear(film(1, null), null)).toBeNull();
    expect(hintYear(film(1, null), undefined)).toBeNull();
  });

  it('does not date a later season by the year its series began', () => {
    expect(hintYear(season(3, 2019), 2013)).toBe(2019);
    expect(hintYear(season(1, null), 2013)).toBe(2013);
    expect(hintYear(season(3, null), 2013)).toBeNull();
  });
});
