/**
 * Film series' names in the language of film details: which are asked for, when,
 * and what is kept. TMDB and the settings are stand-ins.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Title } from '../ui/api';

const settings = vi.hoisted(() => new Map<string, string>());
const asked = vi.hoisted(() => [] as string[]);
const answers = vi.hoisted(() => new Map<string, string | null | Error>());
const state = vi.hoisted(() => ({ language: 'cs-CZ', key: 'k' as string | null, titles: [] as unknown[] }));

vi.mock('./api', () => ({
  getSetting: vi.fn(async (key: string) => settings.get(key) ?? null),
  setSetting: vi.fn(async (key: string, value: string) => void settings.set(key, value)),
}));
vi.mock('../ui/api', async (original) => ({
  ...(await original<typeof import('../ui/api')>()),
  listTitles: vi.fn(async () => state.titles),
}));
vi.mock('./detailsLanguage', async (original) => ({
  ...(await original<typeof import('./detailsLanguage')>()),
  detailsLanguage: vi.fn(async () => state.language),
}));
vi.mock('./providers', async (original) => ({
  ...(await original<typeof import('./providers')>()),
  tmdbCollectionName: vi.fn(async (_key: string, id: string, language: string) => {
    asked.push(`${language}:${id}`);
    const answer = answers.get(id) ?? null;
    if (answer instanceof Error) throw answer;
    return answer;
  }),
}));
vi.mock('./match', () => ({ loadProviderKeys: vi.fn(async () => ({ tmdb: state.key })) }));
vi.mock('../library/playback', () => ({ yieldToPlayback: vi.fn(async () => undefined) }));

const { TmdbKeyRejected, Unreachable } = await import('./providers');
const { filmSeriesName, loadSeriesNames, localiseSeriesNames, seriesNames, SERIES_NAMES_KEY, SERIES_NAME_MAX_AGE_MS } = await import(
  './seriesNames'
);

let id = 0;
const film = (series: string, files = 1) =>
  ({ id: ++id, kind: 'movie', provider: 'tmdb', title: `F${id}`, collection_id: series, collection_name: `S${series}`, file_count: files }) as unknown as Title;
const shown = () => Object.fromEntries(seriesNames());

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  settings.clear();
  asked.length = 0;
  answers.clear();
  state.language = 'cs-CZ';
  state.key = 'k';
  state.titles = [film('9'), film('9'), film('10'), film('10'), film('11'), film('11', 0)];
  await loadSeriesNames();
});

describe('film series names in the language of details', () => {
  it('asks once for each series a film held is in, alone in it or not, and shows what TMDB has', async () => {
    state.titles = [...state.titles, film('12', 0)];
    answers.set('9', 'Vetřelec (kolekce)');
    await localiseSeriesNames();
    expect(asked.sort()).toEqual(['cs-CZ:10', 'cs-CZ:11', 'cs-CZ:9']);
    // No translation: nothing to show instead of the stored name.
    expect(shown()).toEqual({ '9': 'Vetřelec (kolekce)' });
    asked.length = 0;
    await localiseSeriesNames();
    expect(asked).toEqual([]);
  });

  it('asks nothing in English, and shows the stored names', async () => {
    answers.set('9', 'Vetřelec');
    await localiseSeriesNames();
    asked.length = 0;
    state.language = 'en';
    await localiseSeriesNames();
    expect(asked).toEqual([]);
    expect(shown()).toEqual({});
    // Back again without asking.
    state.language = 'cs-CZ';
    await loadSeriesNames();
    expect(shown()).toEqual({ '9': 'Vetřelec' });
    expect(asked).toEqual([]);
  });

  it('asks again in another language', async () => {
    await localiseSeriesNames();
    asked.length = 0;
    state.language = 'de-DE';
    await localiseSeriesNames();
    expect(asked.sort()).toEqual(['de-DE:10', 'de-DE:11', 'de-DE:9']);
  });

  it('asks again once TMDB data may not be kept any longer', async () => {
    await localiseSeriesNames(1000);
    asked.length = 0;
    await localiseSeriesNames(1000 + SERIES_NAME_MAX_AGE_MS + 1);
    expect(asked).toHaveLength(3);
  });

  it('asks nothing without a key', async () => {
    state.key = null;
    await localiseSeriesNames();
    expect(asked).toEqual([]);
  });

  it('stops when TMDB gives no answer or refuses the key, and tries again later', async () => {
    for (const error of [new Unreachable('TMDB', ['x']), new TmdbKeyRejected('no')]) {
      asked.length = 0;
      answers.set('9', error);
      answers.set('10', error);
      await localiseSeriesNames();
      expect(asked).toHaveLength(1);
    }
    expect(settings.get(SERIES_NAMES_KEY)).toBeUndefined();
  });

  it('goes on past one series that fails, asking it once a pass', async () => {
    answers.set('9', new Error('HTTP 404'));
    answers.set('10', 'Deset');
    await localiseSeriesNames();
    expect(asked).toHaveLength(3);
    expect(shown()).toEqual({ '10': 'Deset' });
  });

  it('reads a damaged store as empty', async () => {
    settings.set(SERIES_NAMES_KEY, '{');
    await loadSeriesNames();
    expect(shown()).toEqual({});
  });
});

describe('the name of a film’s series, as a poster says it', () => {
  it('is the translated one, else the stored one, without the word for it', () => {
    expect(filmSeriesName('9', 'Alien Collection', 'Vetřelec (kolekce)')).toBe('Vetřelec');
    expect(filmSeriesName('9', 'Alien Collection', undefined)).toBe('Alien');
  });

  it('is nothing for a film in none, or in one with no name', () => {
    expect(filmSeriesName(null, null, undefined)).toBeNull();
    expect(filmSeriesName('', 'Alien Collection', undefined)).toBeNull();
    expect(filmSeriesName('9', null, undefined)).toBeNull();
  });
});
