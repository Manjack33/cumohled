import { describe, expect, it } from 'vitest';
import type { Title } from './api';
import { posterState, seasonCount, sizedPoster } from './poster';

const base: Title = {
  id: 1,
  kind: 'movie',
  provider: 'tmdb',
  provider_id: '1',
  title: 'X',
  year: 2020,
  overview: null,
  genres: null,
  runtime_mins: null,
  poster_url: null,
  backdrop_url: null,
  poster_path: null,
  backdrop_path: null,
  logo_url: null,
  logo_path: null,
  trailer_key: null,
  trailer_site: null,
  rating: null,
  file_count: 1,
  added_at: 0,
  episodes_owned: 0,
  episodes_watched: 0,
  watched: false,
  progress: null,
  cast: [],
};

describe('posterState', () => {
  it('ticks a finished film and draws a bar under a started one', () => {
    expect(posterState({ ...base, watched: true })).toEqual({ watched: true, progress: null, badge: null });
    expect(posterState({ ...base, progress: 0.4 }).progress).toBe(0.4);
    expect(posterState({ ...base, progress: 0.005 }).progress).toBeNull();
    expect(posterState({ ...base, progress: 0.97 }).progress).toBeNull();
  });

  it('says watched of held for a show: only the total with none watched, only the tick with all', () => {
    const show = { ...base, kind: 'series', file_count: 10, episodes_owned: 10 };
    expect(posterState(show).badge).toBe('10');
    expect(posterState({ ...show, episodes_watched: 7 }).badge).toBe('7/10');
    expect(posterState({ ...show, episodes_watched: 10, watched: true })).toEqual({
      watched: true,
      progress: null,
      badge: null,
    });
  });
});

describe('a series season by season', () => {
  const show = {
    ...base,
    kind: 'series',
    file_count: 12,
    episodes_owned: 12,
    episodes_watched: 5,
    seasons: [
      { season: 0, owned: 1, watched: 0 },
      { season: 1, owned: 4, watched: 4 },
      { season: 2, owned: 4, watched: 1 },
      { season: 3, owned: 3, watched: 0 },
    ],
  };

  it('counts only the seasons of a universe item', () => {
    expect(posterState(show, { from: 1, to: 2 }).badge).toBe('5/8');
    expect(posterState(show, { from: 3, to: 3 }).badge).toBe('3');
    expect(posterState(show, { from: 1, to: 1 })).toEqual({ watched: true, progress: null, badge: null });
  });

  it('says nothing about seasons the library does not hold', () => {
    expect(posterState(show, { from: 4, to: 5 })).toEqual({ watched: false, progress: null, badge: null });
    expect(posterState({ ...show, watched: true }, { from: 4, to: 4 }).watched).toBe(false);
  });

  it('counts the seasons held, specials aside', () => {
    expect(seasonCount(show)).toBe(3);
    expect(seasonCount(base)).toBe(0);
  });
});

describe('sizedPoster', () => {
  it('asks TMDB for a smaller copy of an original', () => {
    expect(sizedPoster('https://image.tmdb.org/t/p/original/abc.jpg', 'w500')).toBe(
      'https://image.tmdb.org/t/p/w500/abc.jpg'
    );
  });

  it('leaves any other address as it is', () => {
    expect(sizedPoster('https://image.tmdb.org/t/p/w185/abc.jpg', 'w500')).toBe(
      'https://image.tmdb.org/t/p/w185/abc.jpg'
    );
    expect(sizedPoster('https://static.tvmaze.com/a.jpg', 'w780')).toBe(
      'https://static.tvmaze.com/a.jpg'
    );
    expect(sizedPoster(null, 'w500')).toBeNull();
  });
});
