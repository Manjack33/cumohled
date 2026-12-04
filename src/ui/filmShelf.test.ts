import { describe, expect, it } from 'vitest';
import type { OtherFilm, Title } from './api';
import type { GridArrangement } from './gridSort';
import {
  filmUnreleased,
  filmCollection,
  filmCollections,
  filterSetting,
  filtering,
  genreOptions,
  matchesGenres,
  NO_FILTERS,
  parseFilmFilters,
  parseShelfFilters,
  shelf,
  type CollectionView,
  type FilmFilters,
  type GridEntry,
} from './filmShelf';

function film(id: number, title: string, more: Partial<Title> = {}, genres: string[] = []): Title {
  return {
    id,
    kind: 'movie',
    title,
    year: 2000,
    rating: null,
    added_at: id,
    watched: false,
    genres: JSON.stringify(genres),
    cast: [],
    poster_path: null,
    poster_url: null,
    ...more,
  } as Title;
}

const saga = (name = 'Saga') => ({ collection_id: '9', collection_name: name });

const library = [
  film(1, 'Part One', { ...saga(), year: 2001, rating: 6, watched: true }, ['Action']),
  film(2, 'Part Two', { ...saga(), year: 2004, rating: 8, poster_url: 'p2' }, ['Comedy']),
  film(3, 'Alone', { year: 2010 }, ['Action', 'Comedy']),
  // The only film held of its series: just a film.
  film(4, 'Lonely Part', { collection_id: '8', collection_name: 'Other', year: 1990 }, ['Drama']),
];

const byName: GridArrangement = { sort: 'az', unwatched: false, reversed: false };
const names = (entries: GridEntry[]) =>
  entries.map((e) => ('title' in e ? e.title.title : `[${e.collection.title}]`));
const list = (filters: Partial<FilmFilters> = {}, arrangement = byName, query = '') =>
  names(shelf(library, { arrangement, filters: { ...NO_FILTERS, ...filters }, query }).entries);

describe('film series', () => {
  it('needs two films held', () => {
    expect(filmCollections(library).map((c) => c.id)).toEqual(['9']);
    expect(filmCollection(library, '8')?.films.map((f) => f.id)).toEqual([4]);
    expect(filmCollection(library, '7')).toBeNull();
  });

  it('sums up its films', () => {
    const [c] = filmCollections([library[1], library[0]]);
    expect(c.films.map((f) => f.id)).toEqual([1, 2]);
    expect(c).toMatchObject({ firstYear: 2001, year: 2004, rating: 7, added_at: 2, watched: false, seen: 1 });
    expect(c.genres.sort()).toEqual(['Action', 'Comedy']);
    // The earliest film with a poster.
    expect(c.cover.id).toBe(2);
  });

  it('drops the word saying it is a collection from its name', () => {
    const held = library.slice(0, 2).map((t) => ({ ...t, collection_name: 'Saga Collection' }));
    expect(filmCollections(held)[0].title).toBe('Saga');
    expect(filmCollection(held, '9')?.title).toBe('Saga');
  });

  it('goes by the translated name where there is one, in the search too', () => {
    const names = new Map([['9', 'Sága (kolekce)']]);
    expect(filmCollections(library, names)[0].title).toBe('Sága');
    const found = shelf(library, { arrangement: byName, filters: NO_FILTERS, query: 'sága', names });
    expect(found.collections).toBe(1);
  });

  it('is watched when every film held is', () => {
    const [c] = filmCollections([library[0], { ...library[1], watched: true }]);
    expect(c.watched).toBe(true);
  });

  it('is never made of series', () => {
    expect(filmCollections(library.map((t) => ({ ...t, kind: 'series' })))).toEqual([]);
  });
});

describe('the collection choice', () => {
  const cases: [CollectionView, string[]][] = [
    ['all', ['Alone', 'Lonely Part', 'Part One', 'Part Two', '[Saga]']],
    ['hideCollections', ['Alone', 'Lonely Part', 'Part One', 'Part Two']],
    ['hideWithFilms', ['Alone', 'Lonely Part']],
    ['hideMembers', ['Alone', 'Lonely Part', '[Saga]']],
    ['onlyCollections', ['[Saga]']],
  ];
  it.each(cases)('%s', (collections, expected) => {
    expect(list({ collections })).toEqual(expected);
  });

  it('counts films and collections apart', () => {
    const all = shelf(library, { arrangement: byName, filters: NO_FILTERS });
    expect([all.films, all.collections]).toEqual([4, 1]);
  });
});

describe('genres', () => {
  it('wants all or any of the chosen', () => {
    const chosen = ['Action', 'Comedy'];
    expect(matchesGenres(['Action'], { genres: chosen, match: 'all' })).toBe(false);
    expect(matchesGenres(['Action'], { genres: chosen, match: 'any' })).toBe(true);
    expect(matchesGenres([], { genres: [], match: 'all' })).toBe(true);
  });

  it("takes a series by the union of its films' genres", () => {
    const genres = ['Action', 'Comedy'];
    expect(list({ genres, match: 'all' })).toEqual(['Alone', '[Saga]']);
    expect(list({ genres, match: 'any' })).toEqual(['Alone', 'Part One', 'Part Two', '[Saga]']);
    expect(list({ genres: ['Drama'] })).toEqual(['Lonely Part']);
  });

  it('combines with the collection choice', () => {
    expect(list({ genres: ['Action'], collections: 'hideMembers' })).toEqual(['Alone', '[Saga]']);
    expect(list({ genres: ['Drama'], collections: 'onlyCollections' })).toEqual([]);
  });

  it('offers what the films have, and what is still chosen', () => {
    expect(genreOptions(library, ['War']).sort()).toEqual(['Action', 'Comedy', 'Drama', 'War']);
  });
});

describe('order, unwatched and search', () => {
  it('files a series by its newest film and newest addition', () => {
    expect(list({}, { ...byName, sort: 'year' })).toEqual([
      'Alone', 'Part Two', '[Saga]', 'Part One', 'Lonely Part',
    ]);
    expect(list({ collections: 'hideMembers' }, { ...byName, sort: 'added' })).toEqual([
      'Lonely Part', 'Alone', '[Saga]',
    ]);
    expect(list({ collections: 'hideMembers' }, { ...byName, sort: 'rating' })[0]).toBe('[Saga]');
  });

  it('flips with the films', () => {
    expect(list({ collections: 'hideMembers' }, { ...byName, reversed: true })).toEqual([
      '[Saga]', 'Lonely Part', 'Alone',
    ]);
  });

  it('keeps a series with something left to watch', () => {
    expect(list({}, { ...byName, unwatched: true })).toEqual(['Alone', 'Lonely Part', 'Part Two', '[Saga]']);
  });

  it('finds a series by its name or by a film in it', () => {
    expect(list({}, byName, 'saga')).toEqual(['[Saga]']);
    expect(list({}, byName, 'part two')).toEqual(['Part Two', '[Saga]']);
    expect(list({ collections: 'hideMembers' }, byName, 'part two')).toEqual(['[Saga]']);
  });
});

describe('remembered filters', () => {
  it('comes back as stored', () => {
    const filters: FilmFilters = { genres: ['War'], match: 'any', collections: 'hideMembers' };
    expect(parseFilmFilters(JSON.stringify(filters))).toEqual(filters);
    expect(filtering(filters)).toBe(true);
  });

  it('reads nothing and nonsense as no filters', () => {
    for (const raw of [null, '', 'x', 'null', '[]', '{"genres":3,"collections":"?"}']) {
      expect(parseFilmFilters(raw)).toEqual(NO_FILTERS);
    }
    expect(filtering(NO_FILTERS)).toBe(false);
  });
});

describe('the TV shows shelf', () => {
  const series = (id: number, title: string, genres: string[], more: Partial<Title> = {}) =>
    film(id, title, { kind: 'series', ...more }, genres);
  const shows = [
    // A collection id on a series (none should have one) still gets no tile.
    series(11, 'Both', ['Drama', 'Sci-Fi & Fantasy'], { collection_id: '9' }),
    series(12, 'Drama only', ['Drama'], { collection_id: '9' }),
    series(13, 'Fantasy only', ['Sci-Fi & Fantasy']),
  ];
  const of = (filters: Partial<FilmFilters>) =>
    shelf(shows, { arrangement: byName, filters: { ...NO_FILTERS, ...filters } });
  const genres = ['Drama', 'Sci-Fi & Fantasy'];

  it('narrows by genres, all of them or any', () => {
    expect(names(of({ genres, match: 'all' }).entries)).toEqual(['Both']);
    expect(names(of({ genres, match: 'any' }).entries)).toEqual(['Both', 'Drama only', 'Fantasy only']);
  });

  it('never gets a tile for a collection', () => {
    expect(of({}).collections).toBe(0);
    expect(of({}).films).toBe(3);
  });

  it('keeps no collection choice, whatever was stored', () => {
    const stored = JSON.stringify({ genres: ['Drama'], match: 'any', collections: 'onlyCollections' });
    expect(parseShelfFilters(stored, 'series')).toEqual({ genres: ['Drama'], match: 'any', collections: 'all' });
    expect(parseShelfFilters(stored, 'movie').collections).toBe('onlyCollections');
  });

  it('is remembered apart from the Films shelf', () => {
    expect(filterSetting('movie')).toBe('grid_filters:movie');
    expect(filterSetting('series')).toBe('grid_filters:series');
  });
});

describe('a film series held once', () => {
  const titles = [film(1, 'Alone of a series', { collection_id: '7' }), film(2, 'Single')];
  const of = (collections: FilmFilters['collections'], several?: ReadonlySet<string>) =>
    shelf(titles, { arrangement: byName, filters: { ...NO_FILTERS, collections }, several });
  const known = new Set(['7']);

  it('is only a film while nothing says the series has more', () => {
    expect(of('all').collections).toBe(0);
    expect(of('all', new Set(['8'])).collections).toBe(0);
  });

  it('gets a tile beside its film once the series is known to have more', () => {
    const listed = of('all', known);
    expect([listed.films, listed.collections]).toEqual([2, 1]);
    const tile = listed.entries.find((e) => 'collection' in e);
    expect(tile && 'collection' in tile && tile.collection.films.map((f) => f.id)).toEqual([1]);
  });

  it('follows the collection choice as any series does', () => {
    const counts = (collections: FilmFilters['collections']) => {
      const listed = of(collections, known);
      return [listed.films, listed.collections];
    };
    expect(counts('hideCollections')).toEqual([2, 0]);
    expect(counts('hideWithFilms')).toEqual([1, 0]);
    expect(counts('hideMembers')).toEqual([1, 1]);
    expect(counts('onlyCollections')).toEqual([0, 1]);
  });
});

describe('a film not out yet', () => {
  const listed = (title_id: number, upcoming: boolean) => [{ other: { title_id, upcoming } as OtherFilm }];

  it('is one its series lists as upcoming, or one of a year to come', () => {
    expect(filmUnreleased(listed(5, true), 5, null, 2030)).toBe(true);
    expect(filmUnreleased([], 5, 2031, 2030)).toBe(true);
    expect(filmUnreleased(listed(5, false), 5, 2030, 2030)).toBe(false);
    expect(filmUnreleased(listed(6, true), 5, null, 2030)).toBe(false);
  });
});
