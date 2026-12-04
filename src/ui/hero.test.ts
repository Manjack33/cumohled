import { describe, expect, it } from 'vitest';
import type { Title } from './api';
import type { ContinueItem } from '../player/api';
import { heroResume, pickHero } from './hero';

const day = 86_400_000;
const now = new Date(2026, 8, 28, 12).getTime();

const title = (id: number, fields: Partial<Title> = {}): Title => ({
  id,
  kind: 'movie',
  provider: 'tmdb',
  provider_id: String(id),
  title: `T${id}`,
  year: 2020,
  overview: null,
  genres: null,
  runtime_mins: null,
  poster_url: null,
  backdrop_url: `b${id}`,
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
  ...fields,
});

describe('pickHero', () => {
  const library = [title(1), title(2), title(3), title(4)];

  it('changes from one day to the next, and holds within a day', () => {
    const today = pickHero(library, now)?.id;
    expect(pickHero(library, now + 3_600_000)?.id).toBe(today);
    expect(pickHero(library, now + day)?.id).not.toBe(today);
  });

  it('never picks something finished', () => {
    const lib = [title(1, { watched: true }), title(2), title(3, { watched: true })];
    for (let d = 0; d < 5; d++) expect(pickHero(lib, now + d * day)?.id).toBe(2);
  });

  it('puts a new, unwatched arrival first for a few days', () => {
    const lib = [...library, title(9, { added_at: now / 1000 - 3600 })];
    expect(pickHero(lib, now)?.id).toBe(9);
    expect(pickHero(lib, now + 5 * day)?.id).not.toBe(undefined);
  });

  it('shows the film named in home-top.txt, watched or new arrival or not', () => {
    const lib = [
      title(1, { title: 'Dune: Part Two', year: 2024, watched: true }),
      title(2, { title: 'Dune', year: 1984 }),
      title(3, { title: 'Dune', year: 2021 }),
      title(9, { added_at: now / 1000 - 3600 }),
    ];
    expect(pickHero(lib, now, 'dune part two')?.id).toBe(1);
    expect(pickHero(lib, now, 'Dune: Part Two')?.id).toBe(1);
    expect(pickHero(lib, now, 'Dune (2021)')?.id).toBe(3);
    expect(pickHero(lib, now, '  DUNE (1984) ')?.id).toBe(2);
  });

  it('ignores a name that matches nothing', () => {
    const lib = [...library, title(9, { added_at: now / 1000 - 3600 })];
    expect(pickHero(lib, now, 'Not in the library')?.id).toBe(9);
    expect(pickHero(lib, now, '(2024)')?.id).toBe(9);
  });

  it('prefers a picture, but falls back to anything', () => {
    const lib = [title(1, { backdrop_url: null }), title(2)];
    expect(pickHero(lib, now)?.id).toBe(2);
    expect(pickHero([title(1, { backdrop_url: null })], now)?.id).toBe(1);
    expect(pickHero([], now)).toBeNull();
  });
});

describe('heroResume', () => {
  const item = (fields: Partial<ContinueItem>): ContinueItem => ({
    file_id: 1,
    path: '/media/a.mkv',
    title_id: 1,
    title: 'T1',
    kind: 'movie',
    season: null,
    episode: null,
    episode_name: null,
    position_secs: 60,
    duration_secs: 600,
    image_url: null,
    image_path: null,
    updated_at: 0,
    is_next_up: false,
    ...fields,
  });
  const library = [title(1), title(2, { kind: 'series' })];

  it('passes over a video and a title not in the library', () => {
    const video = item({ kind: 'video', title_id: 0, file_id: 7 });
    const gone = item({ title_id: 99, file_id: 8 });
    const film = item({ file_id: 9 });
    expect(heroResume([video, gone, film], library)).toEqual({ item: film, title: library[0] });
  });

  it('takes a next episode as well as a half-watched one', () => {
    const next = item({ kind: 'series', title_id: 2, season: 1, episode: 4, is_next_up: true, position_secs: 0 });
    expect(heroResume([next, item({})], library)?.item).toBe(next);
  });

  it('is nothing without such an item', () => {
    expect(heroResume([], library)).toBeNull();
    expect(heroResume([item({ kind: 'video', title_id: 0 })], library)).toBeNull();
  });
});
