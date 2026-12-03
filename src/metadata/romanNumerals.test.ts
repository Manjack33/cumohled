/**
 * "Policejní akademie II" found nothing: TMDB has no answer for the Roman
 * numeral, and its Czech title is "Policejní akademie 2: První nasazení".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { groupFiles, searchForPerson, suggestCandidates, type ProviderKeys } from './match';
import { tmdbSearch } from './providers';
import { romanAsDigits } from './romanNumerals';
import { pickBest, titleSimilarity, type Candidate } from './score';
import type { MediaFile } from '../library/api';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }));
vi.mock('./detailsLanguage', async (original) => ({
  ...(await original<typeof import('./detailsLanguage')>()),
  detailsLanguage: vi.fn(async () => 'cs-CZ'),
}));
vi.mock('./providers', async (original) => ({
  ...(await original<typeof import('./providers')>()),
  tmdbSearch: vi.fn(async () => []),
  tmdbAltTitles: vi.fn(async () => []),
}));
vi.mock('../library/playback', () => ({ yieldToPlayback: vi.fn(async () => undefined) }));

const keys: ProviderKeys = { tmdb: 'key', tmdbSource: 'own' };
const search = vi.mocked(tmdbSearch);

function cand(id: string, title: string, year: number, votes = 1500): Candidate {
  return { providerId: id, title, year, voteCount: votes, popularity: 5 };
}

const second = cand('10157', 'Police Academy 2: Their First Assignment', 1985);
const secondCz = cand('10157', 'Policejní akademie 2: První nasazení', 1985);

/** As TMDB answered on 2026-12-03: nothing for "II", the film for "2". */
function tmdb(english: Record<string, Candidate[]>, czech: Record<string, Candidate[]> = {}) {
  search.mockImplementation(async (...a: unknown[]) => {
    const table = a[4] ? czech : english;
    return table[String(a[1]).toLowerCase()] ?? [];
  });
}

function suggest(title: string) {
  const file = {
    id: 1,
    path: `D:/Movies/${title}.avi`,
    parent_dir: 'D:/Movies',
    file_name: `${title}.avi`,
    parsed_title: title,
    parsed_year: null,
    parsed_season: null,
    parsed_episode: null,
    parsed_kind: 'movie',
  } as MediaFile;
  return suggestCandidates(groupFiles([file])[0], keys);
}

describe('romanAsDigits', () => {
  it.each([
    ['Policejní akademie II', 'Policejní akademie 2'],
    ['Policejní akademie III - Znovu ve výcviku', 'Policejní akademie 3 - Znovu ve výcviku'],
    ['Rocky V', 'Rocky 5'],
    ['Rocky IV: Final', 'Rocky 4: Final'],
    ['policejni akademie ii', 'policejni akademie 2'],
    ['Final Fantasy XV', 'Final Fantasy 15'],
  ])('%s reads as %s', (title, digits) => {
    expect(romanAsDigits(title)).toBe(digits);
  });

  it.each([
    'V for Vendetta',
    'X-Men',
    'The X-Men',
    'xXx',
    'Triple xXx',
    'I, Robot',
    'I - Thor - Ragnarok',
    'Pelíšky i jiné',
    'Rocky I',
    'Muž v ohni',
    'Batman v Superman',
    'Batman V Superman',
    'II',
  ])('%s stays', (title) => {
    expect(romanAsDigits(title)).toBe(title);
  });
});

describe('scoring', () => {
  it('reads both forms of a number as one', () => {
    expect(titleSimilarity('Policejní akademie III', 'Policejní akademie 3')).toBe(1);
  });

  const one = (parsedTitle: string, c: Candidate) =>
    pickBest([c], { parsedTitle, parsedYear: null }).matched;

  it('takes a translated main title that carries the sequel number', () => {
    const c = { ...second, altTitles: [secondCz.title] };
    expect(one('Policejní akademie II', c)).toBe(true);
    expect(one('Policejní akademie 2', c)).toBe(true);
    expect(one('Policejní akademie III', c)).toBe(false);
    expect(one('Policejní akademie', c)).toBe(false);
  });

  it('does not take a translated main title without a number', () => {
    const c = { ...cand('1', 'Burning Day', 2000), altTitles: ['Heat: Den, kdy hořelo město'] };
    expect(one('Heat', c)).toBe(false);
  });

  it('keeps an officially Roman title ahead of its neighbours', () => {
    const { best, matched } = pickBest(
      [cand('1371', 'Rocky III', 1982), cand('1367', 'Rocky II', 1979)],
      { parsedTitle: 'Rocky II', parsedYear: null }
    );
    expect(matched).toBe(true);
    expect(best?.providerId).toBe('1367');
  });
});

describe('searching', () => {
  beforeEach(() => search.mockReset());

  it('matches "Policejní akademie II" automatically', async () => {
    tmdb({ 'policejní akademie 2': [second] }, { 'policejní akademie 2': [secondCz] });
    const r = await suggest('Policejní akademie II');
    expect(r.confident).toBe(true);
    expect(r.candidates[0].providerId).toBe('10157');
  });

  it('asks nothing more when the Roman name is found as written', async () => {
    tmdb({ 'rocky ii': [cand('1367', 'Rocky II', 1979)] });
    expect((await suggest('Rocky II')).confident).toBe(true);
    expect(search.mock.calls.map((c) => c[1])).toEqual(['Rocky II']);
  });

  it('finds it in a search by hand, worded in Czech', async () => {
    tmdb({ 'policejní akademie 2': [second] }, { 'policejní akademie 2': [secondCz] });
    const found = await searchForPerson('tmdb', keys, 'Policejní akademie II', false);
    expect(found.map((c) => c.title)).toEqual([secondCz.title]);
  });
});
