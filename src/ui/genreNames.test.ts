import { describe, expect, it } from 'vitest';
import cs from '../../languages/cs.json';
import en from '../../languages/en.json';
import { genreKey, genreName } from './genreNames';

/** TMDB's genres of TV shows, as the library stores them (English). */
const SHOW_GENRES = [
  'Action & Adventure',
  'Animation',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Kids',
  'Mystery',
  'News',
  'Reality',
  'Sci-Fi & Fantasy',
  'Soap',
  'Talk',
  'War & Politics',
  'Western',
];

describe('genre names', () => {
  it.each(SHOW_GENRES)('%s has a translation', (genre) => {
    const key = genreKey(genre)!;
    expect(key).toBeDefined();
    expect((en as Record<string, unknown>)[key]).toBe(genre);
    expect((cs as Record<string, unknown>)[key]).toBeTruthy();
  });

  it('shows one it does not know as stored', () => {
    expect(genreName('Film Noir')).toBe('Film Noir');
    expect(genreKey('toString')).toBeUndefined();
  });
});
