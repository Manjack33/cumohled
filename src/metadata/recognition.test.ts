/**
 * Three names from a folder of Marvel films that were not recognised
 * (2026-12-02): a short part of the name that scored as the whole of it, and a
 * name in the viewer's language that TMDB answers with English titles.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { groupFiles, suggestCandidates, type ProviderKeys } from './match';
import { tmdbSearch } from './providers';
import { pickBest, type Candidate } from './score';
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

function film(title: string, year: number | null = null): MediaFile {
  return {
    id: 1,
    path: `D:/Movies/${title}.mkv`,
    parent_dir: 'D:/Movies',
    file_name: `${title}.mkv`,
    size_bytes: 1,
    missing: false,
    match_status: 'parsed',
    parsed_title: title,
    parsed_year: year,
    parsed_season: null,
    parsed_episode: null,
    parsed_kind: 'movie',
    parsed_from: null,
    title_id: null,
    match_confidence: null,
    match_reason: null,
    matched_title: null,
    episode_name: null,
  };
}

function cand(id: string, title: string, year: number, popularity = 50, votes = 5000): Candidate {
  return { providerId: id, title, year, voteCount: votes, popularity };
}

/** A pretend TMDB: English answers by query, and answers in a language when asked in it. */
function tmdb(english: Record<string, Candidate[]>, czech: Record<string, Candidate[]> = {}) {
  search.mockImplementation(async (...a: unknown[]) => {
    const table = a[4] ? czech : english;
    return table[String(a[1]).toLowerCase()] ?? [];
  });
}

async function suggest(title: string) {
  const [group] = groupFiles([film(title)]);
  return suggestCandidates(group, keys);
}

describe('"I - Thor - Ragnarok": a part of the name is not the whole name', () => {
  beforeEach(() => search.mockReset());

  const thor = cand('10195', 'Thor', 2011, 90);
  const ragnarok = cand('284053', 'Thor: Ragnarok', 2017, 80);

  it('picks Thor: Ragnarok although "Thor" is the part before the dash', async () => {
    tmdb({ 'thor - ragnarok': [thor, ragnarok], thor: [thor, ragnarok] });
    const r = await suggest('I - Thor - Ragnarok');
    expect(r.confident).toBe(true);
    expect(r.candidates[0].providerId).toBe('284053');
  });

  it('the short name no longer scores 100% against a film that is just that name', () => {
    const { all } = pickBest([thor, ragnarok], {
      parsedTitle: 'Thor - Ragnarok',
      parsedYear: null,
      otherParsedTitles: ['Thor'],
    });
    const short = all.find((c) => c.providerId === '10195');
    expect(short?.confidence).toBeLessThan(0.95);
    expect(all[0].providerId).toBe('284053');
  });

  it('a part of the name alone does not link a film, with the year it does', () => {
    const ctx = { parsedTitle: 'Thor - Ragnarok', parsedYear: null, otherParsedTitles: ['Thor'] };
    expect(pickBest([thor], ctx).matched).toBe(false);
    expect(pickBest([thor], { ...ctx, parsedYear: 2011 }).matched).toBe(true);
  });

  it('a file that is only the short name still matches the short film', async () => {
    tmdb({ thor: [thor, ragnarok] });
    const r = await suggest('Thor');
    expect(r.confident).toBe(true);
    expect(r.candidates[0].providerId).toBe('10195');
  });
});

describe('"I - Spider-Man - Návrat domů": the name in the viewer\'s language', () => {
  beforeEach(() => search.mockReset());

  const homecoming = cand('315635', 'Spider-Man: Homecoming', 2017, 120);
  const far = cand('429617', 'Spider-Man: Far From Home', 2019, 110);
  const first = cand('557', 'Spider-Man', 2002, 100);

  it('is asked in the details language when English decides nothing, and then matches', async () => {
    tmdb(
      {
        'spider-man - návrat domů': [homecoming],
        'spider-man': [first, homecoming, far],
        'návrat domů': [homecoming],
      },
      {
        'spider-man - návrat domů': [{ ...homecoming, title: 'Spider-Man: Návrat domů' }],
        'spider-man': [first, { ...homecoming, title: 'Spider-Man: Návrat domů' }, far],
      }
    );
    const r = await suggest('I - Spider-Man - Návrat domů');
    expect(search.mock.calls.map((c) => c[1])).not.toContain('I - Spider-Man - Návrat domů');
    expect(r.confident).toBe(true);
    expect(r.candidates[0].providerId).toBe('315635');
  });

  it('never picks the first Spider-Man film for the part before the dash', async () => {
    tmdb({ 'spider-man - návrat domů': [homecoming], 'spider-man': [first, homecoming, far] });
    const r = await suggest('Spider-Man - Návrat domů');
    expect(r.confident && r.candidates[0].providerId === '557').toBe(false);
  });
});

describe('"I - Strážci Galaxie": the film and a special of the same name', () => {
  beforeEach(() => search.mockReset());

  const guardians = cand('118340', 'Guardians of the Galaxy', 2014, 70, 24000);
  const special = cand('774752', 'The Guardians of the Galaxy Holiday Special', 2022, 20, 1200);

  it('English titles alone leave it open: nothing is guessed from popularity', async () => {
    tmdb({ 'strážci galaxie': [guardians, special] });
    const r = await suggest('I - Strážci Galaxie');
    expect(r.confident).toBe(false);
  });

  it('with the film\'s name in Czech from TMDB, the film is matched and the special is not', async () => {
    tmdb(
      { 'strážci galaxie': [guardians, special] },
      { 'strážci galaxie': [{ ...guardians, title: 'Strážci Galaxie' }, special] }
    );
    const r = await suggest('I - Strážci Galaxie');
    expect(r.confident).toBe(true);
    expect(r.candidates[0].providerId).toBe('118340');
    expect(r.candidates[0].confidence).toBeGreaterThanOrEqual(0.75);
  });

  it('a second film with the same Czech name keeps it ambiguous', async () => {
    const other = cand('999', 'Guardians of the Galaxy', 2014, 60, 9000);
    tmdb(
      { 'strážci galaxie': [guardians, other] },
      {
        'strážci galaxie': [
          { ...guardians, title: 'Strážci Galaxie' },
          { ...other, title: 'Strážci Galaxie' },
        ],
      }
    );
    const r = await suggest('I - Strážci Galaxie');
    expect(r.confident).toBe(false);
  });
});
