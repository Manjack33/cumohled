/**
 * Names the matcher cleans before it asks, second questions for a film nothing
 * sure was found for, and the best candidates it hands to the review.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { groupFiles, suggestCandidates, SUGGESTED_CANDIDATES, type ProviderKeys } from './match';
import { tmdbSearch } from './providers';
import type { Candidate } from './score';
import type { MediaFile } from '../library/api';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }));
vi.mock('./providers', async (original) => ({
  ...(await original<typeof import('./providers')>()),
  tmdbSearch: vi.fn(async () => []),
  tmdbAltTitles: vi.fn(async () => []),
}));
vi.mock('../library/playback', () => ({ yieldToPlayback: vi.fn(async () => undefined) }));

const keys: ProviderKeys = { tmdb: 'key', tmdbSource: 'own' };
const search = vi.mocked(tmdbSearch);

function film(id: number, title: string, year: number | null = null): MediaFile {
  return {
    id,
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

function cand(id: string, title: string, year: number, votes = 5000): Candidate {
  return { providerId: id, title, year, voteCount: votes, popularity: 50 };
}

/** A pretend TMDB that answers only the queries it is given an answer for. */
function tmdbAnswers(answers: Record<string, Candidate[]>) {
  search.mockImplementation(async (...a: unknown[]) => { return answers[String(a[1]).toLowerCase()] ?? []; });
}

async function suggest(title: string, year: number | null = null) {
  const [group] = groupFiles([film(1, title, year)]);
  return suggestCandidates(group, keys);
}

const asked = () => search.mock.calls.map((c) => c[1]);

describe('a running number in front of a film name', () => {
  beforeEach(() => search.mockReset());

  it('is not asked for: "I - Thor - Ragnarok" is searched as "Thor - Ragnarok"', async () => {
    tmdbAnswers({ 'thor - ragnarok': [cand('284053', 'Thor: Ragnarok', 2017)] });
    const r = await suggest('I - Thor - Ragnarok');
    expect(asked()).not.toContain('I - Thor - Ragnarok');
    expect(r.confident).toBe(true);
    expect(r.candidates[0].providerId).toBe('284053');
  });

  it('with no dash, is taken off only when the whole name found nothing sure', async () => {
    tmdbAnswers({
      '2 glass onion a knives out mystery': [],
      'glass onion a knives out mystery': [
        cand('661374', 'Glass Onion: A Knives Out Mystery', 2022),
      ],
    });
    const r = await suggest('2 Glass Onion A Knives Out Mystery');
    expect(asked()[0]).toBe('2 Glass Onion A Knives Out Mystery');
    expect(r.confident).toBe(true);
    expect(r.reason).toContain('without the number in front');
  });

  it('a title that starts with a number and is found is left alone', async () => {
    tmdbAnswers({ '6 underground': [cand('1', '6 Underground', 2019)] });
    const r = await suggest('6 Underground');
    expect(r.confident).toBe(true);
    expect(asked()).toEqual(['6 Underground']);
  });
});

describe('second questions', () => {
  beforeEach(() => search.mockReset());

  it('the part after the dash is searched when the whole name finds nothing', async () => {
    tmdbAnswers({ ragnarok: [cand('284053', 'Thor: Ragnarok', 2017)] });
    const r = await suggest('Thor - Ragnarok');
    expect(asked()).toContain('Ragnarok');
    expect(r.confident).toBe(true);
    expect(r.candidates[0].providerId).toBe('284053');
  });

  it('what the second question finds is still scored against the whole name', async () => {
    tmdbAnswers({ ragnarok: [cand('9', 'Ragnarok', 2013)] });
    const r = await suggest('Thor - Ragnarok');
    expect(r.confident).toBe(false);
  });

  it('a year at the end of the name is asked once more as part of it', async () => {
    tmdbAnswers({ 'wonder woman 1984': [cand('464052', 'Wonder Woman 1984', 2020)] });
    const r = await suggest('Wonder Woman', 1984);
    expect(r.confident).toBe(true);
    expect(r.reason).toContain('year as part of the name');
  });

  it('asks nothing more of a film that was matched', async () => {
    tmdbAnswers({ heat: [cand('949', 'Heat', 1995)] });
    await suggest('Heat', 1995);
    expect(search).toHaveBeenCalledTimes(1);
  });
});

describe('suggestCandidates', () => {
  beforeEach(() => search.mockReset());

  it('gives the best few, best first, for two films that tie', async () => {
    tmdbAnswers({
      dune: [
        cand('841', 'Dune', 1984, 2000),
        cand('438631', 'Dune', 2021, 12000),
        cand('1', 'Dune: Part Two', 2024, 9000),
        cand('2', 'Dune', 1992, 10),
        cand('3', 'Dune World', 2001, 3),
      ],
    });
    const r = await suggest('Dune');
    expect(r.confident).toBe(false);
    expect(r.candidates.length).toBeLessThanOrEqual(SUGGESTED_CANDIDATES);
    expect(r.candidates.length).toBeGreaterThanOrEqual(2);
    expect(new Set(r.candidates.slice(0, 2).map((c) => c.providerId))).toEqual(
      new Set(['841', '438631'])
    );
    const scores = r.candidates.map((c) => c.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('gives none when nothing was found', async () => {
    tmdbAnswers({});
    const r = await suggest('Nothing Here At All');
    expect(r.candidates).toEqual([]);
    expect(r.confident).toBe(false);
  });
});
