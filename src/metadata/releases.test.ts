/**
 * The release check: what is asked of TMDB about what the database says is
 * due, and what is stored from the answers.
 *
 * The HTTP plugin and the Rust commands are replaced with stand-ins; nothing
 * leaves the machine.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Due } from './releases';

// No built-in key, whatever the machine's own environment holds.
vi.stubEnv('VITE_TMDB_API_KEY', '');

type Answer = { status?: number; body?: unknown } | 'dead';
let answer: (path: string, params: URLSearchParams) => Answer;
const requests: string[] = [];
vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: vi.fn(async (url: string) => {
    const at = new URL(url);
    const path = at.pathname.replace(/^\/3/, '');
    at.searchParams.delete('api_key');
    const query = decodeURIComponent(at.searchParams.toString());
    requests.push(query ? `${path}?${query}` : path);
    const spec = answer(path, at.searchParams);
    if (spec === 'dead') throw new Error('error sending request');
    const status = spec.status ?? 200;
    return { ok: status < 300, status, headers: { get: () => null }, json: async () => spec.body };
  }),
}));

const settings = new Map<string, string>();
const invoked: Array<{ command: string; args: Record<string, unknown> }> = [];
let due: Due[] = [];
let partsDue = false;
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    if (command === 'get_setting') return settings.get(String(args.key)) ?? null;
    if (command === 'set_setting') {
      settings.set(String(args.key), String(args.value));
      return null;
    }
    invoked.push({ command, args });
    if (command === 'release_due') return due.shift() ?? { shows: [], collections: [], films: [] };
    if (command === 'release_lists') return { fresh: [], missing: [] };
    if (command === 'collection_parts_due') return partsDue;
    return null;
  }),
}));

const { checkReleases, releaseLists, releaseRunning, seasonsToFetch, releaseVersion, watchForNewDay, DAY_LOOK_MS } =
  await import('./releases');
const { fetchSeriesIfDue } = await import('./releases');
const { homeDateOf } = await import('./providers');
const { forgetDetailsLanguage } = await import('./detailsLanguage');

beforeEach(() => {
  vi.useFakeTimers();
  requests.length = 0;
  invoked.length = 0;
  due = [];
  partsDue = false;
  settings.clear();
  settings.set('tmdb_api_key', 'test-key');
  settings.set('details_language', 'en');
  forgetDetailsLanguage();
  answer = () => ({ status: 404 });
});

afterEach(() => {
  vi.useRealTimers();
});

async function settle<T>(promise: Promise<T>): Promise<T> {
  let done = false;
  void promise.finally(() => (done = true)).catch(() => undefined);
  for (let i = 0; i < 1000 && !done; i++) await vi.advanceTimersByTimeAsync(500);
  return promise;
}

const calls = (command: string) => invoked.filter((c) => c.command === command).map((c) => c.args);

const show = (id: number, known: Due['shows'][number]['known'] = [], language = 'en') => ({
  title_id: id,
  tmdb_id: String(id * 100),
  language,
  known,
  last_asked_on: '2025-01-01',
});

const ep = (season: number, episode: number, air_date: string | null = '2020-01-01') => ({
  season,
  episode,
  air_date,
});

const tmdbEpisode = (season: number, episode: number) => ({
  season_number: season,
  episode_number: episode,
  name: `Name ${episode}`,
  overview: 'About it',
  air_date: '2020-01-01',
  runtime: 40,
  still_path: '/still.jpg',
});

/** A show TMDB has with one season of one episode, already out. */
const shortShow = {
  status: 'Returning Series',
  seasons: [{ season_number: 0 }, { season_number: 1 }],
  last_episode_to_air: { season_number: 1, episode_number: 1, air_date: '2020-01-01' },
  next_episode_to_air: { season_number: 1, episode_number: 2, air_date: '2999-01-01' },
};

describe('homeDateOf', () => {
  const country = (code: string, ...dates: Array<[number, string]>) => ({
    iso_3166_1: code,
    release_dates: dates.map(([type, date]) => ({ type, release_date: `${date}T00:00:00.000Z` })),
  });

  it('ignores a cinema or television release', () => {
    expect(homeDateOf([country('US', [3, '2020-01-01'], [6, '2020-02-01'])])).toBeNull();
  });

  it('ignores other countries', () => {
    expect(homeDateOf([country('DE', [4, '2020-01-01'])])).toBeNull();
  });

  it('takes the earliest digital or physical release of the US and Czechia', () => {
    expect(
      homeDateOf([
        country('US', [5, '2020-05-01'], [3, '2020-01-01'], [4, '2020-04-01']),
        country('CZ', [4, '2020-03-15']),
        country('DE', [4, '2020-02-01']),
      ])
    ).toBe('2020-03-15');
  });

  it('is null when there is nothing', () => {
    expect(homeDateOf([])).toBeNull();
    expect(homeDateOf(undefined)).toBeNull();
    expect(homeDateOf([{ iso_3166_1: 'US', release_dates: [{ type: 4, release_date: '' }] }])).toBeNull();
  });
});

describe('seasonsToFetch', () => {
  const summary = (
    last: ReturnType<typeof ep> | null,
    next: ReturnType<typeof ep> | null,
    seasons = [0, 1, 2, 3]
  ) => ({ status: 'Returning Series', last, next, seasons });
  const known = [ep(2, 1), ep(2, 2, '2020-02-01'), ep(2, 3, null)];
  /** Asked about after every date used here, unless a test says otherwise. */
  const fetch = (of: ReturnType<typeof summary>, stored = known, since = '2025-01-01') =>
    seasonsToFetch(of, stored, since);

  it('is empty when the last and next episode are stored with the same dates', () => {
    expect(fetch(summary(ep(2, 1), ep(2, 2, '2020-02-01')))).toEqual([]);
    expect(fetch(summary(ep(2, 1), null, [1, 2]))).toEqual([]);
    expect(fetch(summary(null, ep(2, 3, null), [1, 2]))).toEqual([]);
  });

  it('fetches the known season that gained an episode or a date', () => {
    expect(fetch(summary(ep(2, 4), null, [0, 1, 2]))).toEqual([2]);
    expect(fetch(summary(ep(2, 1), ep(2, 3, '2020-03-01'), [1, 2]))).toEqual([2]);
  });

  it('fetches the known season and a new one', () => {
    expect(fetch(summary(ep(2, 2, '2020-02-01'), ep(3, 1)))).toEqual([2, 3]);
  });

  it('fetches every ordinary season when nothing is stored', () => {
    expect(fetch(summary(ep(3, 1), null), [])).toEqual([1, 2, 3]);
    expect(fetch(summary(null, null), [])).toEqual([1, 2, 3]);
  });

  it('pays no heed to a special', () => {
    expect(fetch(summary(ep(0, 9), null))).toEqual([]);
    expect(fetch(summary(ep(0, 9, '2025-06-01'), null))).toEqual([]);
  });

  it('reads a season again when its last episode aired since it was asked about', () => {
    // Stored in advance with the same date: only now has it a name and a still.
    expect(fetch(summary(ep(2, 2, '2020-02-01'), null, [1, 2]), known, '2020-01-20')).toEqual([2]);
  });

  it('counts the day it was asked about as since, and no day before', () => {
    const aired = summary(ep(2, 2, '2020-02-01'), null, [1, 2]);
    expect(fetch(aired, known, '2020-02-01')).toEqual([2]);
    expect(fetch(aired, known, '2020-02-02')).toEqual([]);
  });

  it('goes back to a season still airing behind an announced one', () => {
    const announced = [ep(3, 1, '2999-01-01')];
    const airing = summary(ep(2, 4, '2020-02-01'), ep(3, 1, '2999-01-01'));
    expect(fetch(airing, announced, '2020-01-31')).toEqual([2, 3]);
    // A finale long seen, the next season announced: the overview is enough.
    expect(fetch(airing, announced, '2020-02-02')).toEqual([]);
  });
});

describe('checkReleases', () => {
  it('says that a check is running until it has finished', async () => {
    expect(releaseRunning()).toBe(false);
    const check = checkReleases();
    expect(releaseRunning()).toBe(true);
    await settle(check);
    expect(releaseRunning()).toBe(false);
  });

  it('asks nothing without a key', async () => {
    settings.delete('tmdb_api_key');
    due = [{ shows: [show(1)], collections: ['9'], films: ['100'] }];
    await expect(settle(checkReleases())).resolves.toEqual({ errors: [] });
    expect(requests).toEqual([]);
    expect(invoked).toEqual([]);
  });

  it('asks nothing while everything is kept on this computer', async () => {
    const { OFFLINE_KEY } = await import('../net/offline');
    settings.set(OFFLINE_KEY, '1');
    due = [{ shows: [show(1)], collections: [], films: [] }];
    await expect(settle(checkReleases())).resolves.toEqual({ errors: [] });
    expect(requests).toEqual([]);
    expect(invoked).toEqual([]);
  });

  it('asks for the overview only when no episode was added', async () => {
    due = [{ shows: [show(1, [ep(1, 1), ep(1, 2, '2999-01-01')])], collections: [], films: [] }];
    answer = () => ({ body: shortShow });
    await settle(checkReleases());
    expect(requests).toEqual(['/tv/100']);
    expect(calls('save_show_check')).toEqual([
      {
        titleId: 1,
        tmdbId: '100',
        status: 'Returning Series',
        nextAirDate: '2999-01-01',
        nextAirSeason: 1,
        nextAirEpisode: 2,
        episodes: [],
      },
    ]);
  });

  it('reads an aired episode\'s season once, then no more', async () => {
    const stored = [ep(1, 1), ep(1, 2, '2999-01-01')];
    due = [
      { shows: [{ ...show(1, stored), last_asked_on: '2020-01-01' }], collections: [], films: [] },
      { shows: [{ ...show(1, stored), last_asked_on: '2020-01-02' }], collections: [], films: [] },
    ];
    answer = (_path, params) =>
      params.get('append_to_response')
        ? { body: { 'season/1': { episodes: [tmdbEpisode(1, 1)] } } }
        : { body: shortShow };
    await settle(checkReleases());
    await settle(checkReleases(true));
    expect(requests).toEqual(['/tv/100', '/tv/100?append_to_response=season/1', '/tv/100']);
  });

  it("fetches a gained season in the show's own language", async () => {
    settings.set('details_language', 'de-DE');
    due = [{ shows: [show(1, [], 'cs-CZ')], collections: [], films: [] }];
    answer = (_path, params) => {
      if (!params.get('append_to_response')) return { body: shortShow };
      const local = params.get('language') === 'cs-CZ';
      return { body: { 'season/1': { episodes: [{ ...tmdbEpisode(1, 1), name: local ? 'Díl' : 'Part' }] } } };
    };
    await settle(checkReleases());
    expect(requests).toEqual([
      '/tv/100',
      '/tv/100?append_to_response=season/1',
      '/tv/100?language=cs-CZ&append_to_response=season/1',
    ]);
    expect(calls('save_show_check')[0].episodes).toEqual([
      {
        season: 1,
        episode: 1,
        name: 'Díl',
        overview: 'About it',
        air_date: '2020-01-01',
        runtime_mins: 40,
        still_url: 'https://image.tmdb.org/t/p/original/still.jpg',
      },
    ]);
  });

  it('stores a film series, then asks for the home releases of its films', async () => {
    settings.set('details_language', 'cs-CZ');
    due = [
      { shows: [], collections: ['9'], films: [] },
      { shows: [], collections: [], films: ['101'] },
    ];
    answer = (path) =>
      path === '/collection/9'
        ? {
            body: {
              parts: [
                { id: 101, title: 'Druhý', release_date: '2021-02-03', poster_path: '/two.jpg' },
                { id: 102, title: 'Třetí', release_date: '', poster_path: null },
              ],
            },
          }
        : {
            body: {
              results: [{ iso_3166_1: 'CZ', release_dates: [{ type: 4, release_date: '2021-05-01T00:00:00.000Z' }] }],
            },
          };
    await settle(checkReleases());
    expect(requests).toEqual(['/collection/9?language=cs-CZ', '/movie/101/release_dates']);
    expect(calls('release_due')).toEqual([
      { language: 'cs-CZ', force: false },
      { language: 'cs-CZ', force: false },
    ]);
    expect(calls('save_collection_parts')).toEqual([
      {
        collectionId: '9',
        language: 'cs-CZ',
        parts: [
          {
            tmdb_id: '101',
            title: 'Druhý',
            release_date: '2021-02-03',
            poster_url: 'https://image.tmdb.org/t/p/original/two.jpg',
          },
          { tmdb_id: '102', title: 'Třetí', release_date: null, poster_url: null },
        ],
      },
    ]);
    expect(calls('save_film_home_date')).toEqual([{ tmdbId: '101', homeDate: '2021-05-01' }]);
  });

  it('passes force on', async () => {
    await settle(checkReleases(true));
    expect(calls('release_due')).toEqual([{ language: 'en', force: true }]);
  });

  it('keeps nothing of an answer without the lists asked for', async () => {
    due = [{ shows: [show(1)], collections: ['9'], films: [] }];
    answer = () => ({ body: {} });
    const result = await settle(checkReleases());
    expect(result.errors).toHaveLength(2);
    expect(calls('save_show_check')).toEqual([]);
    expect(calls('save_collection_parts')).toEqual([]);
  });

  it('skips the one show that fails and stores the others', async () => {
    due = [{ shows: [show(1), show(2), show(3)], collections: [], films: [] }];
    answer = (path, params) => {
      if (path === '/tv/200') return { status: 500 };
      return params.get('append_to_response') ? { body: { 'season/1': { episodes: [] } } } : { body: shortShow };
    };
    const result = await settle(checkReleases());
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatch(/^200: /);
    expect(calls('save_show_check').map((a) => a.tmdbId)).toEqual(['100', '300']);
  });

  it('ends at a refused key', async () => {
    due = [{ shows: [show(1), show(2)], collections: ['9'], films: ['101'] }];
    answer = () => ({ status: 401 });
    const result = await settle(checkReleases());
    expect(requests).toEqual(['/tv/100']);
    expect(result.errors).toHaveLength(1);
    expect(invoked.map((c) => c.command)).toEqual(['release_due']);
  });

  it('is one run however often it is asked', async () => {
    due = [{ shows: [show(1)], collections: [], films: [] }];
    answer = (_path, params) =>
      params.get('append_to_response') ? { body: { 'season/1': { episodes: [] } } } : { body: shortShow };
    const first = checkReleases();
    const second = checkReleases(true);
    expect(second).toBe(first);
    await settle(first);
    expect(calls('release_due')).toHaveLength(1);
    expect(calls('save_show_check')).toHaveLength(1);
    // Over, the next one is a run of its own.
    await settle(checkReleases());
    expect(calls('release_due')).toHaveLength(2);
  });

  it('counts up after each check', async () => {
    const before = releaseVersion();
    await settle(checkReleases());
    expect(releaseVersion()).toBe(before + 1);
  });

  // Last of these: three requests in a row with no answer would stop the ones after it.
  it('ends quietly when TMDB cannot be reached', async () => {
    due = [{ shows: [show(1), show(2)], collections: ['9'], films: [] }];
    answer = () => 'dead';
    await expect(settle(checkReleases())).resolves.toEqual({ errors: [], unreachable: true });
    expect(requests.every((r) => r === '/tv/100')).toBe(true);
    expect(invoked.map((c) => c.command)).toEqual(['release_due']);
  });
});

describe('watchForNewDay', () => {
  it('checks once on a new day, after any scan', async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 23, 55));
    let scanning = true;
    let done = 0;
    const stop = watchForNewDay(
      () => scanning,
      () => done++
    );
    // Past midnight, but a scan runs.
    await vi.advanceTimersByTimeAsync(DAY_LOOK_MS);
    expect(calls('release_due')).toHaveLength(0);
    scanning = false;
    await vi.advanceTimersByTimeAsync(DAY_LOOK_MS);
    expect(calls('release_due')).toHaveLength(1);
    expect(done).toBe(1);
    await vi.advanceTimersByTimeAsync(3 * DAY_LOOK_MS);
    expect(calls('release_due')).toHaveLength(1);
    stop();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    expect(calls('release_due')).toHaveLength(1);
  });

  it('asks nothing while the day is the same', async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 10, 0));
    const stop = watchForNewDay(
      () => false,
      () => undefined
    );
    await vi.advanceTimersByTimeAsync(6 * DAY_LOOK_MS);
    expect(invoked).toEqual([]);
    stop();
  });
});

describe('releaseLists', () => {
  it('asks the database', async () => {
    await expect(releaseLists()).resolves.toEqual({ fresh: [], missing: [] });
    expect(invoked.map((c) => c.command)).toEqual(['release_lists']);
  });
});

describe('fetchSeriesIfDue', () => {
  const listing = () => ({ body: { parts: [{ id: 11, title: 'Part', release_date: '' }] } });

  it('asks nobody about a series stored and in time', async () => {
    await expect(settle(fetchSeriesIfDue('9'))).resolves.toBe(false);
    expect(requests).toEqual([]);
    expect(calls('collection_parts_due')).toEqual([{ collectionId: '9', language: 'en' }]);
  });

  it('fetches and stores a due series, once for two askers', async () => {
    partsDue = true;
    answer = listing;
    const both = Promise.all([fetchSeriesIfDue('9'), fetchSeriesIfDue('9')]);
    await expect(settle(both)).resolves.toEqual([true, true]);
    // What Films tiles is read again from what was stored.
    expect(calls('several_film_series')).toHaveLength(1);
    expect(requests).toEqual(['/collection/9?language=en']);
    expect(calls('save_collection_parts')).toEqual([
      {
        collectionId: '9',
        language: 'en',
        parts: [{ tmdb_id: '11', title: 'Part', release_date: null, poster_url: null }],
      },
    ]);
  });

  it('asks nothing without a key', async () => {
    partsDue = true;
    settings.delete('tmdb_api_key');
    await expect(settle(fetchSeriesIfDue('9'))).resolves.toBe(false);
    expect(requests).toEqual([]);
    expect(invoked).toEqual([]);
  });

  it('stores nothing when TMDB cannot say, and does not reject', async () => {
    partsDue = true;
    answer = () => 'dead';
    await expect(settle(fetchSeriesIfDue('9'))).resolves.toBe(false);
    expect(calls('save_collection_parts')).toEqual([]);
  });
});
