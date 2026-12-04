import { describe, expect, it } from 'vitest';
import type { Candidate } from '../metadata/score';
import type { Title } from '../ui/api';
import { libraryFirst, libraryMatches, offers as offered, pickSeason, SEARCH_CAP, toItem } from './addWorks';
import type { UniverseDef, UniverseItem } from './types';

const candidate = (id: number): Candidate => ({ providerId: String(id), title: `T${id}`, year: 2000 + id }) as Candidate;
const film = (id: number): UniverseItem => ({ id: `movie:${id}`, kind: 'movie', tmdb: { type: 'movie', id }, title: 'F', year: null });
const show = (id: number): UniverseItem => ({ id: `tv:${id}`, kind: 'show', tmdb: { type: 'tv', id }, title: 'S', year: null });
const season = (id: number, n: number): UniverseItem => ({ id: `tv:${id}:s${n}`, kind: 'season', season: n, tmdb: { type: 'tv', id }, title: 'S', year: null });
const group = (id: string, items: UniverseItem[]) => ({ id, name: id, shortName: id, color: '#fff', sections: [{ id: `${id}-1`, items }] });
const def: UniverseDef = {
  id: 'u',
  name: 'U',
  version: 1,
  groups: [group('a', [film(1)]), group('b', [film(2), show(7), season(8, 1)])],
};
const row = (id: number, kind: 'movie' | 'series', files: number, title = `Row ${id}`, more: Partial<Title> = {}) =>
  ({ id, provider: 'tmdb', provider_id: String(id), kind, file_count: files, title, year: 1990, cast: [], genres: null, ...more }) as Title;
const offers = (movies: Candidate[], series: Candidate[], d: UniverseDef, groupId: string, titles: Title[]) =>
  offered({ movies, series }, 'zzz', d, groupId, titles);

describe('what a search offers', () => {
  it('takes films and series in turn', () => {
    const found = offers([candidate(1), candidate(2), candidate(3)], [candidate(4)], def, 'a', []);
    expect(found.map((o) => [o.candidate.providerId, o.isSeries])).toEqual([
      ['1', false],
      ['4', true],
      ['2', false],
      ['3', false],
    ]);
  });

  it('marks what the library holds files of', () => {
    const found = offers([candidate(1), candidate(2)], [], def, 'a', [row(1, 'movie', 1), row(2, 'movie', 0)]);
    expect(found.map((o) => o.owned)).toEqual([true, false]);
  });

  it('refuses a work the open group holds, and a series the universe holds by seasons', () => {
    const found = offers([candidate(1), candidate(2)], [candidate(7), candidate(8)], def, 'a', []);
    const inGroup = Object.fromEntries(found.map((o) => [`${o.isSeries ? 's' : 'f'}${o.candidate.providerId}`, o.inGroup]));
    // 2 and the whole series 7 are only in another group: they can be added here too.
    expect(inGroup).toEqual({ f1: true, f2: false, s7: false, s8: true });
  });

  it('offers "unassigned" nothing the universe holds', () => {
    expect(offers([candidate(2)], [], def, 'unassigned', [])[0].inGroup).toBe(true);
  });

  it('becomes a film or a whole series', () => {
    const [a, b] = offers([candidate(3)], [candidate(4)], def, 'a', []);
    expect(toItem(a)).toEqual({ id: 'movie:3', kind: 'movie', tmdb: { type: 'movie', id: 3 }, title: 'T3', year: 2003 });
    expect(toItem(b)).toMatchObject({ id: 'tv:4', kind: 'show', tmdb: { type: 'tv', id: 4 } });
  });
});

describe('the library first', () => {
  const titles = [
    row(1, 'movie', 1, 'Pelíšky'),
    row(2, 'movie', 1, 'Obecná škola'),
    row(3, 'movie', 0, 'Pelíšky 2'),
    row(4, 'series', 2, 'Pán času', { english_title: 'Doctor Who' }),
    row(5, 'movie', 1, 'Pelíšky v imdb', { provider: 'imdb' }),
    row(6, 'movie', 1, 'Jiný film', { cast: ['Peter Peliskovsky'] }),
  ];
  const ids = (list: Candidate[]) => list.map((c) => c.providerId);

  it('matches names without case or accents, only works with files and a TMDB number', () => {
    expect(ids(libraryMatches(titles, 'PELIS', false))).toEqual(['1']);
    expect(ids(libraryMatches(titles, 'doctor', true))).toEqual(['4']);
    expect(libraryMatches(titles, '  ', false)).toEqual([]);
  });

  it('puts the library first, each work once, within the cap', () => {
    const found = [10, 11, 2, 1, 12, 13, 14, 15, 16, 17].map(candidate);
    const { mine, others } = libraryFirst(libraryMatches(titles, 'pelis', false), found, new Set(['1', '2']));
    // 1 matched here, 2 only by TMDB; both in TMDB's words.
    expect(mine.map((c) => c.title)).toEqual(['T1', 'T2']);
    expect(mine.length + others.length).toBe(SEARCH_CAP);
    expect(ids(others)).toEqual(['10', '11', '12', '13', '14', '15']);
  });

  it('adds a match TMDB did not return, and keeps the cap', () => {
    const found = [10, 11, 12].map(candidate);
    const { mine, others } = libraryFirst(libraryMatches(titles, 'pelis', false), found, new Set(['1']), 3);
    expect(ids(mine)).toEqual(['1']);
    expect(ids(others)).toEqual(['10', '11']);
  });

  it('lists every library work above every other, films and series alike', () => {
    const list = offered({ movies: [candidate(10)], series: [candidate(11)] }, 'p', def, 'a', titles);
    expect(list.map((o) => [o.candidate.providerId, o.owned])).toEqual([
      ['1', true],
      ['4', true],
      ['10', false],
      ['11', false],
    ]);
  });

  it('offers its matches with no answer from TMDB', () => {
    const list = offered(null, 'obecna', def, 'a', titles);
    expect(list.map((o) => [o.candidate.title, o.owned, o.inGroup])).toEqual([['Obecná škola', true, false]]);
    expect(toItem(list[0])).toMatchObject({ id: 'movie:2', kind: 'movie', title: 'Obecná škola', year: 1990 });
  });
});

describe('choosing seasons', () => {
  const all = [1, 2, 3, 4, 5];

  it('keeps the chosen ones neighbours', () => {
    expect(pickSeason(all, [], 2)).toEqual([2]);
    expect(pickSeason(all, [2], 3)).toEqual([2, 3]);
    expect(pickSeason(all, [2, 3], 1)).toEqual([1, 2, 3]);
    expect(pickSeason(all, [2, 3], 5)).toEqual([5]);
  });

  it('gives up an end pressed again, and starts anew from the middle', () => {
    expect(pickSeason(all, [2, 3, 4], 4)).toEqual([2, 3]);
    expect(pickSeason(all, [2, 3, 4], 2)).toEqual([3, 4]);
    expect(pickSeason(all, [2, 3, 4], 3)).toEqual([3]);
    expect(pickSeason(all, [3], 3)).toEqual([]);
  });
});
