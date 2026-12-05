/**
 * A new episode in a folder whose other files all belong to one show joins it
 * without a search; wherever that is in doubt, it is searched like any file.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { matchFiles, type ProviderKeys } from './match';
import { tmdbGetEpisodes, tmdbGetTitle, tmdbSearch } from './providers';
import { plainReason } from '../library/plainReason';
import type { MediaFile } from '../library/api';
import type { SiblingFile } from '../library/seriesFolder';

let siblings: SiblingFile[] = [];
const matches: { ids: number[]; titleId: number; reason: string }[] = [];
const refused: number[] = [];
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    if (command === 'list_library_roots') return [{ id: 1, path: 'D:/TV', kind: 'tv', file_count: 0 }];
    if (command === 'matched_series_files') return siblings;
    if (command === 'save_title') return 7;
    if (command === 'record_match') {
      matches.push({
        ids: args.fileIds as number[],
        titleId: args.titleId as number,
        reason: String(args.reason),
      });
    }
    if (command === 'record_refusal') refused.push(...(args.fileIds as number[]));
    return null;
  }),
}));
vi.mock('./providers', async (original) => ({
  ...(await original<typeof import('./providers')>()),
  tmdbSearch: vi.fn(async () => []),
  tmdbGetTitle: vi.fn(async () => ({})),
  tmdbGetEpisodes: vi.fn(async () => []),
}));
vi.mock('../library/playback', () => ({ yieldToPlayback: vi.fn(async () => undefined) }));

const keys: ProviderKeys = { tmdb: 'key', tmdbSource: 'own' };

function fresh(path: string, title: string, from: 'file' | 'parent', episode = 7): MediaFile {
  const cut = path.lastIndexOf('/');
  return {
    id: 100 + episode,
    path,
    parent_dir: path.slice(0, cut),
    file_name: path.slice(cut + 1),
    match_status: 'parsed',
    parsed_title: title,
    parsed_year: null,
    parsed_season: 1,
    parsed_episode: episode,
    parsed_kind: 'episode',
    parsed_from: from,
  } as MediaFile;
}

function sibling(path: string, titleId = 7, title = 'Batman Beyond', parsed = title): SiblingFile {
  return {
    file_id: titleId * 10 + path.length,
    path,
    parent_dir: path.slice(0, path.lastIndexOf('/')),
    root_path: 'D:/TV',
    title_id: titleId,
    provider: 'tmdb',
    provider_id: String(titleId),
    title,
    parsed_title: parsed,
  };
}

const run = (files: MediaFile[]) => matchFiles(files, keys, () => undefined);
const searched = () => vi.mocked(tmdbSearch).mock.calls.map((c) => c[1]);

beforeEach(() => {
  siblings = [];
  matches.length = 0;
  refused.length = 0;
  vi.mocked(tmdbSearch).mockClear();
  vi.mocked(tmdbGetTitle).mockClear();
  vi.mocked(tmdbGetEpisodes).mockClear();
});

describe('a new file beside matched ones', () => {
  const DIR = 'D:/TV/Batman Beyond/Serie 1';

  it('joins their show without a search, and the show is fetched again', async () => {
    siblings = [sibling(`${DIR}/S01E05.mkv`), sibling(`${DIR}/S01E06.mkv`)];
    const outcome = await run([fresh(`${DIR}/S01E07.Shriek.mkv`, 'Batman Beyond', 'parent')]);
    expect(searched()).toEqual([]);
    expect(tmdbGetEpisodes).toHaveBeenCalled();
    expect(matches).toEqual([
      { ids: [107], titleId: 7, reason: 'folder: beside files of “Batman Beyond”' },
    ]);
    expect(outcome.matched).toBe(1);
  });

  it('joins from a new season folder of the same show', async () => {
    siblings = [sibling(`${DIR}/S01E05.mkv`)];
    await run([fresh('D:/TV/Batman Beyond/Serie 2/S02E01.mkv', 'Batman Beyond', 'parent')]);
    expect(searched()).toEqual([]);
    expect(matches).toHaveLength(1);
  });

  it('joins in a season folder whatever its name says', async () => {
    siblings = [sibling(`${DIR}/S01E05.mkv`)];
    await run([fresh(`${DIR}/Batman budoucnosti S01E07.mkv`, 'Batman budoucnosti', 'file')]);
    expect(searched()).toEqual([]);
  });

  it('is searched when the folder holds two shows', async () => {
    siblings = [sibling(`${DIR}/S01E05.mkv`), sibling(`${DIR}/S01E06.mkv`, 8, 'Zeta')];
    await run([fresh(`${DIR}/S01E07.Shriek.mkv`, 'Batman Beyond', 'parent')]);
    expect(searched()).toContain('Batman Beyond');
    expect(matches).toEqual([]);
  });

  it('named differently outside a season folder is searched by its own name', async () => {
    siblings = [sibling('D:/TV/Batman Beyond/S01E05.mkv')];
    await run([
      fresh('D:/TV/Batman Beyond/The Witcher S01E07.mkv', 'The Witcher', 'file'),
      fresh('D:/TV/Batman Beyond/S01E08.mkv', 'Batman Beyond', 'parent', 8),
    ]);
    expect(searched()).toContain('The Witcher');
    // And the folder is then a mixed one: the nameless file is searched too.
    expect(searched()).toContain('Batman Beyond');
    expect(matches).toEqual([]);
  });

  it('named as the show, outside a season folder, joins it', async () => {
    siblings = [sibling('D:/TV/Show folder/Tulsa King S01E05.mkv', 7, 'Tulsa King')];
    await run([fresh('D:/TV/Show folder/Tulsa.King.S01E07.mkv', 'Tulsa King', 'file')]);
    expect(searched()).toEqual([]);
  });

  it('naming another year is searched', async () => {
    siblings = [sibling('D:/TV/Doctor Who/Doctor Who (1963) S01E05.mkv', 7, 'Doctor Who')];
    const other = fresh('D:/TV/Doctor Who/Doctor Who (2005) S01E07.mkv', 'Doctor Who', 'file');
    await run([{ ...other, parsed_year: 2005 }]);
    expect(searched()).toContain('Doctor Who');
  });

  it.each(['D:/TV', 'D:/TV/Downloads'])('is never joined in %s', async (dir) => {
    siblings = [sibling(`${dir}/Batman Beyond S01E05.mkv`)];
    await run([fresh(`${dir}/Batman Beyond S01E07.mkv`, 'Batman Beyond', 'file')]);
    expect(searched()).toContain('Batman Beyond');
  });

  it('gives way to an id written in the folder’s name', async () => {
    const dir = 'D:/TV/Batman Beyond [tmdbid-513]';
    siblings = [sibling(`${dir}/S01E05.mkv`)];
    await run([fresh(`${dir}/S01E07.mkv`, 'Batman Beyond', 'parent')]);
    expect(matches[0].reason).toBe('name: tmdb:513');
  });

  it('is said in plain words', () => {
    expect(plainReason('folder: beside files of “Batman Beyond”')).toBe(
      'beside the files of “Batman Beyond” in its folder'
    );
  });
});
