import { afterEach, describe, expect, it } from 'vitest';
import { appLocale, showLanguageForTest } from '../i18n';
import { openingSeason } from '../universes/seasons';
import { detailEpisodeKey, releaseDate, releaseKey, releaseRange } from './releaseWords';

afterEach(() => showLanguageForTest('en'));

const range = (a: [number, number], b: [number, number]) =>
  releaseRange({ from: { season: a[0], episode: a[1] }, to: { season: b[0], episode: b[1] } });

describe('what a release entry stands for', () => {
  it('is one episode, a run of them, or seasons', () => {
    expect(range([2, 3], [2, 3])).toBe('Season 2 E3');
    expect(range([2, 1], [2, 8])).toBe('Season 2 E1–E8');
    expect(range([2, 5], [3, 1])).toBe('Season 2 – Season 3');
  });

  it('is said in Czech', () => {
    showLanguageForTest('cs');
    expect(range([2, 3], [2, 3])).toBe('Série 2 E3');
    expect(range([2, 1], [2, 8])).toBe('Série 2 E1–E8');
    expect(range([2, 5], [3, 1])).toBe('Série 2 – Série 3');
  });

  it('is nothing for a film', () => {
    expect(releaseRange({ from: null, to: null })).toBeNull();
  });

  it('keeps a film and a show of one number apart', () => {
    expect(releaseKey({ kind: 'movie', tmdb_id: '5' })).not.toBe(releaseKey({ kind: 'series', tmdb_id: '5' }));
  });
});

describe('a release date', () => {
  it('is the day written, in the app’s language', () => {
    const options = { day: 'numeric', month: 'short', year: 'numeric' } as const;
    for (const language of ['en', 'cs']) {
      showLanguageForTest(language);
      expect(releaseDate('2026-01-31')).toBe(new Date(2026, 0, 31).toLocaleDateString(appLocale(), options));
    }
  });

  it('is left as it is when it is no date', () => {
    expect(releaseDate('soon')).toBe('soon');
  });
});

describe('opening a show on an episode', () => {
  it('opens its season, though none of it is held', () => {
    const episodes = [
      { season: 1, file_path: 'a.mkv', watched: false },
      { season: 2, file_path: null, watched: false },
    ];
    expect(openingSeason(episodes, 2, undefined)).toBe(2);
  });

  it('names each episode’s row by season and number', () => {
    expect(detailEpisodeKey(2, 3)).toBe('detail-episode:2:3');
    expect(detailEpisodeKey(23, 1)).not.toBe(detailEpisodeKey(2, 31));
  });
});
