import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaFile } from './api';
import type { TitleFile } from './placing';

const calls = vi.hoisted(() => [] as { command: string; args: Record<string, unknown> }[]);
const files = vi.hoisted(() => [] as unknown[]);
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    calls.push({ command, args });
    if (command === 'files_by_id') return files;
    if (command === 'list_library_roots') return [{ id: 1, path: '/tv', kind: 'tv', file_count: 1, name: null }];
    return 1;
  }),
}));

const { groupsHolding, recogniseAgain, scopeOptions } = await import('./scope');

const file = (id: number, season: number | null): TitleFile => ({
  file_id: id,
  path: `/tv/Show/${id}.mkv`,
  parent_dir: '/tv/Show',
  file_name: `${id}.mkv`,
  root_path: '/tv',
  missing: false,
  season,
  episode: id,
  episode_last: null,
  name_season: season,
  name_episode: id,
  name_episode_last: null,
  placed: false,
  parsed_title: 'Show',
});

const kinds = (options: ReturnType<typeof scopeOptions>) => options.map((o) => [o.kind, o.ids]);

describe('scopeOptions', () => {
  const two = [file(1, 1), file(2, 1), file(3, 2)];

  it('offers the episode, its season and the show', () => {
    expect(kinds(scopeOptions(two, [1]))).toEqual([
      ['episode', [1]],
      ['season', [1, 2]],
      ['series', [1, 2, 3]],
    ]);
  });

  it('leaves out a season that is the whole show', () => {
    expect(kinds(scopeOptions([file(1, 1), file(2, 1)], [1]))).toEqual([
      ['episode', [1]],
      ['series', [1, 2]],
    ]);
  });

  it('leaves out a season that is the one episode', () => {
    expect(kinds(scopeOptions(two, [3]))).toEqual([
      ['episode', [3]],
      ['series', [1, 2, 3]],
    ]);
  });

  it('has one choice for a show of one file', () => {
    expect(kinds(scopeOptions([file(1, 1)], [1]))).toEqual([['episode', [1]]]);
  });

  it('starts from the files of a row on the title’s page', () => {
    expect(kinds(scopeOptions(two, [1, 2]))).toEqual([
      ['selection', [1, 2]],
      ['series', [1, 2, 3]],
    ]);
    // A season lying in two folders: the row, the season, the show.
    expect(kinds(scopeOptions([...two, file(4, 1)], [1, 2])).map(([kind]) => kind)).toEqual([
      'selection',
      'season',
      'series',
    ]);
    expect(scopeOptions([file(1, 1), file(2, 1)], [1, 2])).toHaveLength(1);
  });

  it('offers no season where there is none, or more than one', () => {
    expect(scopeOptions([file(1, null), file(2, null), file(3, 1)], [1]).map((o) => o.kind)).toEqual([
      'episode',
      'series',
    ]);
    expect(scopeOptions([...two, file(4, 2)], [1, 3]).map((o) => o.kind)).toEqual(['selection', 'series']);
  });
});

describe('recogniseAgain', () => {
  beforeEach(() => {
    calls.length = 0;
    files.length = 0;
    files.push({
      id: 7,
      path: '/tv/Show/Season 1/S01E05.Meltdown.mkv',
      parent_dir: '/tv/Show/Season 1',
      file_name: 'S01E05.Meltdown.mkv',
      missing: false,
      match_status: 'unmatched',
    } as Partial<MediaFile>);
  });

  it('unlinks first, then reads the names again, and links nothing', async () => {
    await recogniseAgain([7], 'unlinked by hand');
    const commands = calls.map((c) => c.command);
    expect(commands[0]).toBe('unlink_files');
    expect(commands.indexOf('save_parse_results')).toBeGreaterThan(commands.indexOf('files_by_id'));
    expect(commands.filter((c) => /match|link|title/.test(c) && c !== 'unlink_files')).toEqual([]);
    const saved = calls.find((c) => c.command === 'save_parse_results')?.args.results;
    expect(saved).toMatchObject([{ id: 7, title: 'Show', season: 1, episode: 5 }]);
  }, 20_000);
});

describe('where the picked files went in Needs attention', () => {
  const group = (...ids: number[]) => ({ files: ids.map((id) => ({ id })) });
  const groups = [group(9), group(1, 2), group(3), group(8)];

  it('goes to the group of the file pressed, and knows the others', () => {
    expect(groupsHolding(groups, { fileId: 3, fileIds: [1, 2, 3] })).toEqual({ at: 2, others: [1] });
  });

  it('else to the first group holding any of them', () => {
    expect(groupsHolding(groups, { fileId: 7, fileIds: [7, 3, 2] })).toEqual({ at: 1, others: [2] });
    expect(groupsHolding(groups, { fileId: 8 })).toEqual({ at: 3, others: [] });
    expect(groupsHolding(groups, { fileId: 7 })).toEqual({ at: -1, others: [] });
  });
});
