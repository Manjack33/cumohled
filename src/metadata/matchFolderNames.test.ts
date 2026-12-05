/**
 * What a show's folder and its files' names are searched as, with the real
 * parser: a name unlike the folder's goes first, and files whose own names are
 * surely of different shows are not linked to one.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { matchFiles } from './match';
import { tmdbSearch } from './providers';
import { initParser, parseForLibrary } from '../library/parse';
import type { LibraryRoot, MediaFile } from '../library/api';

const roots: LibraryRoot[] = [{ id: 1, path: 'D:/TV', kind: 'tv', file_count: 0 }];
const links = new Map<number, number>();
const refused: number[] = [];
const failed: number[] = [];
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    if (command === 'list_library_roots') return roots;
    if (command === 'matched_series_files') return [];
    if (command === 'save_title') return Number((args.title as { provider_id: string }).provider_id);
    if (command === 'record_match') {
      for (const id of args.fileIds as number[]) links.set(id, args.titleId as number);
    }
    if (command === 'record_refusal') refused.push(...(args.fileIds as number[]));
    if (command === 'record_provider_failure') failed.push(...(args.fileIds as number[]));
    return null;
  }),
}));
vi.mock('./providers', async (original) => ({
  ...(await original<typeof import('./providers')>()),
  tmdbSearch: vi.fn(async () => []),
  tmdbGetTitle: vi.fn(async (_key: string, id: string) => ({ provider_id: id })),
  tmdbGetEpisodes: vi.fn(async () => []),
}));
vi.mock('../library/playback', () => ({ yieldToPlayback: vi.fn(async () => undefined) }));

/** What TMDB knows, by the exact name asked. */
function knows(shows: Record<string, number>) {
  vi.mocked(tmdbSearch).mockImplementation(async (_key, asked) => {
    const id = shows[asked];
    return id ? [{ providerId: String(id), title: asked, year: null }] : [];
  });
}

/** Files as the library holds them after their names were read; ids 1, 2, … */
function read(...paths: string[]): MediaFile[] {
  return paths.map((path, i) => {
    const cut = path.lastIndexOf('/');
    const file = {
      id: i + 1,
      path: `D:/TV/${path}`,
      parent_dir: `D:/TV/${path.slice(0, cut)}`,
      file_name: path.slice(cut + 1),
      match_status: 'parsed',
    } as MediaFile;
    const p = parseForLibrary(file, roots);
    return {
      ...file,
      parsed_title: p.title,
      parsed_year: p.year,
      parsed_season: p.season,
      parsed_episode: p.episode,
      parsed_kind: p.kind,
      parsed_from: p.from,
    };
  });
}

const run = (files: MediaFile[]) =>
  matchFiles(files, { tmdb: 'key', tmdbSource: 'own' }, () => undefined);
const asked = () => vi.mocked(tmdbSearch).mock.calls.map((c) => c[1]);

beforeAll(initParser);
beforeEach(() => {
  links.clear();
  refused.length = 0;
  failed.length = 0;
  vi.mocked(tmdbSearch).mockReset();
  knows({});
});

describe('a file named unlike its folder, outside a season folder', () => {
  it('is searched by its own name first, never as the folder’s show', async () => {
    knows({ Dexter: 1, 'The Witcher': 2 });
    await run(read('Dexter/The Witcher S01E01.mkv'));
    expect(asked()).toEqual(['The Witcher']);
    expect([...links]).toEqual([[1, 2]]);
  });

  it('still has the folder’s name to fall back on', async () => {
    knows({ 'Tulsa King': 3 });
    await run(read('Tulsa King/Kral Oklahomy S01E01.mkv'));
    expect(asked()).toEqual(['Kral Oklahomy', 'Tulsa King']);
    expect([...links]).toEqual([[1, 3]]);
  });

  it('is kept from the files with no name of their own, which stay the folder’s', async () => {
    knows({ Dexter: 1, 'The Witcher': 2 });
    await run(read('Dexter/S01E01.mkv', 'Dexter/The Witcher S01E02.mkv'));
    expect([...links].sort()).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it('is kept from the season folders, which stay the folder’s', async () => {
    knows({ Dexter: 1, 'The Witcher': 2 });
    await run(read('Dexter/Season 1/S01E01.mkv', 'Dexter/The Witcher S01E02.mkv'));
    expect([...links].sort()).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it('in a season folder is searched as the folder’s show first', async () => {
    knows({ Dexter: 1, 'The Witcher': 2 });
    await run(read('Dexter/Season 1/The Witcher S01E01.mkv'));
    expect(asked()).toEqual(['Dexter']);
    expect([...links]).toEqual([[1, 1]]);
  });
});

describe('two names in one folder that share a word', () => {
  const BEYOND = 'Batman Beyond/Batman Beyond S01E01.mkv';
  const ANIMATED = 'Batman Beyond/Batman The Animated Series S01E02.mkv';

  it('are two shows when each is surely another', async () => {
    knows({ 'Batman Beyond': 1, 'Batman The Animated Series': 2 });
    const outcome = await run(read(BEYOND, ANIMATED, 'Batman Beyond/S01E03.mkv'));
    expect([...links].sort()).toEqual([
      [1, 1],
      [2, 2],
      [3, 1],
    ]);
    expect(outcome.matched).toBe(3);
  });

  it('stay together when only the folder’s show is sure', async () => {
    knows({ 'Batman Beyond': 1 });
    await run(read(BEYOND, ANIMATED));
    expect([...links].sort()).toEqual([
      [1, 1],
      [2, 1],
    ]);
  });

  it('stay together as a Czech and an English name of one show', async () => {
    knows({ 'Dexter Resurrection': 4 });
    await run(
      read(
        'Dexter Ressurection/Dexter Vzkříšení S02E01.mkv',
        'Dexter Ressurection/Dexter Resurrection S02E02.mkv',
        'Dexter Ressurection/s02e06 - Panic Attack.mkv'
      )
    );
    expect([...links].sort()).toEqual([
      [1, 4],
      [2, 4],
      [3, 4],
    ]);
  });

  it('never put a name surely of another show on the folder’s', async () => {
    knows({ 'Batman Beyond': 1, 'Batman The Animated Series': 2 });
    await run(read('Batman Beyond/Batman Budoucnosti S01E01.mkv', ANIMATED));
    expect([...links].sort()).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it('the same for a single such name beside files with none', async () => {
    knows({ 'Batman Beyond': 1, 'Batman The Animated Series': 2 });
    await run(read('Batman Beyond/S01E01.mkv', ANIMATED));
    expect([...links].sort()).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it('leave what neither names waiting when the folder finds nothing', async () => {
    knows({ 'Batman Forever': 5, 'Batman The Animated Series': 2 });
    const outcome = await run(
      read(
        'Batman stuff/Batman Forever S01E01.mkv',
        'Batman stuff/Batman The Animated Series S01E02.mkv',
        'Batman stuff/S01E03.mkv'
      )
    );
    expect([...links].sort()).toEqual([
      [1, 5],
      [2, 2],
    ]);
    expect(refused).toEqual([3]);
    expect([outcome.matched, outcome.unmatched]).toEqual([2, 1]);
  });

  it('are left for the next scan, none linked, when a search cannot be made', async () => {
    vi.mocked(tmdbSearch).mockImplementation(async (_key, name) => {
      if (name === 'Batman The Animated Series') throw new Error('HTTP 503');
      return [{ providerId: '1', title: 'Batman Beyond', year: null }];
    });
    await run(read(BEYOND, ANIMATED));
    expect([...links]).toEqual([]);
    expect(failed.sort()).toEqual([1, 2]);
  });
});
