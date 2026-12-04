/**
 * What the Films and TV shows shelves show: the titles, and on the Films one a
 * tile for each film series (TMDB's collection) the library holds at least two
 * films of, or one film of where the series is known to have more — narrowed by the genres chosen, the collection choice (films
 * only), "unwatched only" and the search box, all in the order chosen above
 * the grid (gridSort.ts).
 *
 * Smart collections (library/collections.ts) are not here: they are saved
 * rules over the whole library, not series of films, and hiding "a collection
 * with its films" would then hide, say, every 4K film.
 */
import { seriesTitle } from '../library/seriesTitle';
import { parseGenres, type OtherFilm, type SeriesFilm, type Title } from './api';
import { arrangeGrid, type GridArrangement } from './gridSort';
import { fold, searchTitles } from './search';

/** This many films held make a series whatever else is known of it. */
const MIN_FILMS = 2;

export interface FilmCollection {
  /** TMDB's id of the series. */
  id: string;
  /** Its name; `title` so it sorts among films. */
  title: string;
  /** The films held, oldest first. */
  films: Title[];
  /** The newest film's year: where the series files by year. */
  year: number | null;
  firstYear: number | null;
  /** The mean of the films' ratings, of those that have one. */
  rating: number | null;
  /** When the newest addition arrived. */
  added_at: number | null;
  /** Every film held watched. */
  watched: boolean;
  seen: number;
  /** Every genre any of its films has. */
  genres: string[];
  /** The film whose poster stands for the series: the earliest that has one. */
  cover: Title;
}

export type GridEntry = { title: Title; why?: string | null } | { collection: FilmCollection };

/** A grid's card: also, on a film series' page, a film of it not held. */
export type CardEntry = GridEntry | { film: OtherFilm };

export const gridKey = (name: string, entry: CardEntry) =>
  'title' in entry
    ? `${name}:${entry.title.id}`
    : 'film' in entry
      ? `${name}:m${entry.film.tmdb_id}`
      : `${name}:c${entry.collection.id}`;

/** A film of a series' list as a grid's card. */
export const seriesEntry = (film: SeriesFilm): CardEntry =>
  'held' in film ? { title: film.held } : { film: film.other };

/** Release order; a film without a year goes last. */
export function inReleaseOrder(films: Title[]): Title[] {
  return [...films].sort(
    (a, b) => (a.year ?? Infinity) - (b.year ?? Infinity) || a.title.localeCompare(b.title)
  );
}

/** Translated series names by TMDB's id of the series (metadata/seriesNames.ts). */
export type SeriesNames = ReadonlyMap<string, string>;

const NO_NAMES: SeriesNames = new Map();
const NONE_KNOWN: ReadonlySet<string> = new Set();

function collectionOf(id: string, held: Title[], names: SeriesNames): FilmCollection {
  const films = inReleaseOrder(held);
  const years = films.flatMap((f) => (f.year ? [f.year] : []));
  const ratings = films.flatMap((f) => (f.rating ? [f.rating] : []));
  const added = films.flatMap((f) => (f.added_at !== null ? [f.added_at] : []));
  const seen = films.filter((f) => f.watched).length;
  const name = names.get(id) ?? films.find((f) => f.collection_name)?.collection_name;
  return {
    id,
    title: name ? seriesTitle(name) : films[0].title,
    films,
    year: years.length > 0 ? Math.max(...years) : null,
    firstYear: years.length > 0 ? Math.min(...years) : null,
    rating: ratings.length > 0 ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
    added_at: added.length > 0 ? Math.max(...added) : null,
    watched: seen === films.length,
    seen,
    genres: [...new Set(films.flatMap((f) => parseGenres(f.genres)))],
    cover: films.find((f) => f.poster_path || f.poster_url) ?? films[0],
  };
}

/** The films of each series, by TMDB's id of it. */
function byCollection(titles: Title[]): Map<string, Title[]> {
  const found = new Map<string, Title[]>();
  for (const title of titles) {
    if (title.kind !== 'movie' || !title.collection_id) continue;
    const list = found.get(title.collection_id);
    if (list) list.push(title);
    else found.set(title.collection_id, [title]);
  }
  return found;
}

/** TMDB's ids of the series any of these films is in, one film or many. */
export const seriesIds = (titles: Title[]): string[] => [...byCollection(titles).keys()];

/**
 * The series that get a tile. `several`: those whose stored list has two films
 * or more, held or not (metadata/releases.ts); one film held is then enough.
 */
export function filmCollections(titles: Title[], names = NO_NAMES, several = NONE_KNOWN): FilmCollection[] {
  return [...byCollection(titles)]
    .filter(([id, films]) => films.length >= MIN_FILMS || several.has(id))
    .map(([id, films]) => collectionOf(id, films, names));
}

/** One series for its page, however few films of it are left; null for none. */
export function filmCollection(titles: Title[], id: string, names = NO_NAMES): FilmCollection | null {
  const films = byCollection(titles).get(id);
  return films ? collectionOf(id, films, names) : null;
}

/** `all`: every chosen genre; `any`: at least one of them. */
export type GenreMatch = 'all' | 'any';

export const COLLECTION_VIEWS = [
  /** Series' tiles and every film. */
  'all',
  /** No tiles; their films stay. */
  'hideCollections',
  /** Neither the tiles nor the films in them. */
  'hideWithFilms',
  /** Tiles, and the films in none. */
  'hideMembers',
  /** Tiles only. */
  'onlyCollections',
] as const;

export type CollectionView = (typeof COLLECTION_VIEWS)[number];

export interface FilmFilters {
  genres: string[];
  match: GenreMatch;
  collections: CollectionView;
}

export const NO_FILTERS: FilmFilters = { genres: [], match: 'all', collections: 'all' };

export function parseFilmFilters(raw: string | null): FilmFilters {
  try {
    const stored = JSON.parse(raw ?? 'null') as Partial<Record<keyof FilmFilters, unknown>> | null;
    return {
      genres: Array.isArray(stored?.genres)
        ? stored.genres.filter((g): g is string => typeof g === 'string')
        : [],
      match: stored?.match === 'any' ? 'any' : 'all',
      collections: COLLECTION_VIEWS.find((v) => v === stored?.collections) ?? 'all',
    };
  } catch {
    return NO_FILTERS;
  }
}

/** A shelf with filters of its own: Films, or TV shows. */
export type ShelfKind = 'movie' | 'series';

/** Where its choices are remembered. Not by the heading, as the order's key
 *  is: that changes with the language. */
export const filterSetting = (kind: ShelfKind) => `grid_filters:${kind}`;

/** A shelf's stored choices. TV shows have no collections to choose about. */
export function parseShelfFilters(raw: string | null, kind: ShelfKind): FilmFilters {
  const filters = parseFilmFilters(raw);
  return kind === 'movie' ? filters : { ...filters, collections: 'all' };
}

/** Whether the choices can leave anything out. */
export const filtering = (f: FilmFilters) => f.genres.length > 0 || f.collections !== 'all';

export function matchesGenres(genres: string[], filters: Pick<FilmFilters, 'genres' | 'match'>): boolean {
  if (filters.genres.length === 0) return true;
  const has = (g: string) => genres.includes(g);
  return filters.match === 'all' ? filters.genres.every(has) : filters.genres.some(has);
}

/**
 * The genres to choose from: those of the titles held, and any still chosen
 * that none has any more, so it can be taken off.
 */
export function genreOptions(titles: Title[], chosen: string[]): string[] {
  return [...new Set([...titles.flatMap((t) => parseGenres(t.genres)), ...chosen])];
}

export interface Shelf {
  entries: GridEntry[];
  /** The film tiles among them, and the series' tiles. */
  films: number;
  collections: number;
}

export function shelf(
  titles: Title[],
  {
    arrangement,
    filters,
    query = '',
    names,
    several,
  }: {
    arrangement: GridArrangement;
    filters: FilmFilters;
    query?: string;
    names?: SeriesNames;
    several?: ReadonlySet<string>;
  }
): Shelf {
  const view = filters.collections;
  const series = filmCollections(titles, names, several);
  const members = new Set(series.flatMap((c) => c.films.map((f) => f.id)));
  const needle = fold(query.trim());
  const hits = needle ? new Set(searchTitles(titles, query).map((hit) => hit.title.id)) : null;

  const films =
    view === 'onlyCollections'
      ? []
      : titles.filter(
          (t) =>
            !((view === 'hideWithFilms' || view === 'hideMembers') && members.has(t.id)) &&
            (!hits || hits.has(t.id)) &&
            matchesGenres(parseGenres(t.genres), filters)
        );
  // A series is found by its name or by any film in it.
  const tiles =
    view === 'hideCollections' || view === 'hideWithFilms'
      ? []
      : series.filter(
          (c) =>
            (!hits || fold(c.title).includes(needle) || c.films.some((f) => hits.has(f.id))) &&
            matchesGenres(c.genres, filters)
        );

  const arranged = arrangeGrid<Title | FilmCollection>(
    [...films, ...tiles],
    arrangement.sort,
    arrangement.unwatched,
    arrangement.reversed
  );
  const entries: GridEntry[] = arranged.map((item) =>
    'films' in item ? { collection: item } : { title: item }
  );
  const collections = entries.filter((e) => 'collection' in e).length;
  return { entries, films: entries.length - collections, collections };
}

/**
 * Whether a film with no file is not out yet: as the list of its series says,
 * or, for one no list names, by a year still to come.
 */
export function filmUnreleased(
  series: SeriesFilm[],
  titleId: number,
  year: number | null,
  thisYear: number
): boolean {
  const listed = series.some((f) => 'other' in f && f.other.title_id === titleId && f.other.upcoming);
  return listed || (year ?? 0) > thisYear;
}
