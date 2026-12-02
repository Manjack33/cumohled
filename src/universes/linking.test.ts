import { describe, expect, it } from 'vitest';
import { folderChoices, isPicked, pickedIds, planLink, searchFiles, togglePick, type LinkFile } from './linking';

const file = (id: number, dir: string, name: string, title_id: number | null = null, matched: string | null = null): LinkFile => ({
  id,
  path: `${dir}/${name}`,
  parent_dir: dir,
  file_name: name,
  title_id,
  matched_title: matched,
  parsed_title: null,
});

const files = [
  file(1, '/tv/Daredevil/S1', 'Daredevil.S01E01.mkv'),
  file(2, '/tv/Daredevil/S1', 'Daredevil.S01E02.mkv', 7, 'Wrong Show'),
  file(3, '/tv/Daredevil/S2', 'Daredevil.S02E01.mkv'),
  file(4, '/movies', 'Avengers.mkv', 9, 'Avengers'),
];

describe('searchFiles', () => {
  it('needs every word, ignores case', () => {
    expect(searchFiles(files, 'daredevil s02').map((f) => f.id)).toEqual([3]);
    expect(searchFiles(files, 'AVENGERS').map((f) => f.id)).toEqual([4]);
  });
  it('offers nothing for an empty query', () => {
    expect(searchFiles(files, '   ')).toEqual([]);
  });
  it('stops at the limit', () => {
    expect(searchFiles(files, 'daredevil', 2)).toHaveLength(2);
  });
});

describe('folderChoices and pickedIds', () => {
  it('groups by folder in order of appearance', () => {
    const choices = folderChoices(files);
    expect(choices.map((c) => [c.name, c.files.length])).toEqual([['S1', 2], ['S2', 1], ['movies', 1]]);
  });
  it('a folder pick is every offered file of that folder, once', () => {
    const offered = searchFiles(files, 'daredevil');
    const ids = pickedIds(offered, [
      { kind: 'folder', dir: '/tv/Daredevil/S1' },
      { kind: 'file', id: 1 },
    ]);
    expect(ids.sort()).toEqual([1, 2]);
  });
  it('never reaches files that were not offered', () => {
    const offered = searchFiles(files, 'daredevil');
    expect(pickedIds(offered, [{ kind: 'file', id: 4 }, { kind: 'folder', dir: '/movies' }])).toEqual([]);
  });
  it('no picks is no ids', () => {
    expect(pickedIds(files, [])).toEqual([]);
  });
});

describe('planLink', () => {
  it('free files need no confirmation', () => {
    expect(planLink(files, [1, 3], 100)).toEqual({ ids: [1, 3], taken: [] });
  });
  it('names the titles the files would be taken from', () => {
    const plan = planLink(files, [1, 2, 4], 100);
    expect(plan.ids).toEqual([1, 2, 4]);
    expect(plan.taken).toEqual([
      { titleId: 7, name: 'Wrong Show', files: 1 },
      { titleId: 9, name: 'Avengers', files: 1 },
    ]);
  });
  it('files already on the target are not taken from anyone', () => {
    expect(planLink(files, [4], 9).taken).toEqual([]);
  });
  it('ignores unknown ids and duplicates; nothing selected is a no-op', () => {
    expect(planLink(files, [99, 1, 1], 100).ids).toEqual([1]);
    expect(planLink(files, [], 100)).toEqual({ ids: [], taken: [] });
  });
});

describe('togglePick', () => {
  it('adds, then removes the same pick', () => {
    const on = togglePick([], { kind: 'file', id: 1 });
    expect(isPicked(on, { kind: 'file', id: 1 })).toBe(true);
    expect(isPicked(on, { kind: 'folder', dir: '1' })).toBe(false);
    expect(togglePick(on, { kind: 'file', id: 1 })).toEqual([]);
  });
});
