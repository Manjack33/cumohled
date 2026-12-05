/**
 * The files of a show's folder are one show: which folder that is, when a folder
 * is only a way of sorting, and the names it is searched by. Files are read by
 * the real parser first, as a scan reads them.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { LibraryRoot, MediaFile } from './api';
import { initParser, parseForLibrary } from './parse';
import { folderShows, seriesFolderOf } from './seriesFolder';
import { groupFiles } from '../metadata/match';

const tv = (path = 'D:/TV'): LibraryRoot[] => [{ id: 1, path, kind: 'tv', file_count: 0 }];

let nextId = 1;
/** A file as the library holds it after its name was read. */
function read(path: string, roots: LibraryRoot[] = tv()): MediaFile {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  const file = {
    id: nextId++,
    path,
    parent_dir: path.slice(0, cut),
    file_name: path.slice(cut + 1),
    match_status: 'parsed',
    match_reason: null,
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
}

function groups(paths: string[], roots: LibraryRoot[] = tv()) {
  return groupFiles(
    paths.map((p) => read(p, roots)),
    { roots }
  );
}

const summary = (found: ReturnType<typeof groups>) =>
  found.map((g) => [g.title, g.files.length] as const).sort();

beforeAll(initParser);

describe('seriesFolderOf', () => {
  it.each([
    ['D:/TV/Show', 'D:/TV/Show'],
    ['D:/TV/Show/Season 1', 'D:/TV/Show'],
    ['D:/TV/Show/Serie 2/Disc 1', 'D:/TV/Show'],
    ['D:/TV/Show/ENG/1. série', 'D:/TV/Show'],
    ['D:/TV/Marvel/Daredevil/Season 1', 'D:/TV/Marvel/Daredevil'],
    ['D:/TV/Show/Show.S01.1080p.WEB', 'D:/TV/Show'],
    ['D:/TV', null],
    ['D:/TV/Season 1', null],
    ['D:/TV/Downloads', null],
  ])('%s → %s', (dir, folder) => {
    expect(seriesFolderOf(dir, 'D:/TV')).toBe(folder);
  });

  it('handles network paths and either separator', () => {
    expect(seriesFolderOf('\\\\nas\\tv\\Show\\Season 1', '\\\\nas\\tv')).toBe('\\\\nas\\tv\\Show');
    expect(seriesFolderOf('\\\\nas\\tv', '\\\\nas\\tv\\')).toBeNull();
    expect(seriesFolderOf('/home/x/TV/Show/Season 1', '/home/x/TV')).toBe('/home/x/TV/Show');
  });
});

describe('the files of a show’s folder', () => {
  it('are one group across its seasons', () => {
    const found = groups([
      'D:/TV/Batman Beyond/Serie 1/S01E05.Meltdown.mkv',
      'D:/TV/Batman Beyond/Serie 1/S01E06.Heroes.mkv',
      'D:/TV/Batman Beyond/Serie 2/S02E01.Splicers.mkv',
    ]);
    expect(summary(found)).toEqual([['Batman Beyond', 3]]);
    expect(found[0].key).toBe('tv::folder::D:/TV/Batman Beyond');
    expect(found[0].folder).toBe('D:/TV/Batman Beyond');
    expect(found[0].maxSeason).toBe(2);
  });

  it('join Czech and English names in a season folder', () => {
    const found = groups([
      'D:/TV/Tulsa King/Serie 1/Král Tulsy S01E01.mkv',
      'D:/TV/Tulsa King/Serie 1/Tulsa King S01E02.mkv',
    ]);
    expect(summary(found)).toEqual([['Tulsa King', 2]]);
    expect(found[0].otherNames).toEqual(['Král Tulsy']);
  });

  it('join names that share a word with their folder', () => {
    const found = groups([
      'D:/TV/Dexter Ressurection/Dexter Vzkříšení S02E01.mkv',
      'D:/TV/Dexter Ressurection/Dexter Resurrection S02E02.mkv',
      'D:/TV/Dexter Ressurection/s02e06 - Panic Attack.mkv',
    ]);
    expect(summary(found)).toEqual([['Dexter Ressurection', 3]]);
    expect(found[0].otherNames).toEqual(['Dexter Vzkříšení', 'Dexter Resurrection']);
  });

  it('search a name unlike the folder’s before it, outside a season folder', () => {
    const found = groups(['D:/TV/Dexter (2006)/The Witcher S01E01.mkv']);
    expect(found.map((g) => [g.title, g.otherNames, g.year])).toEqual([
      ['The Witcher', ['Dexter'], null],
    ]);
  });

  it('keep such a file apart from the folder’s seasons and nameless files', () => {
    const found = groups([
      'D:/TV/Dexter/Season 1/S01E01.mkv',
      'D:/TV/Dexter/S01E02.mkv',
      'D:/TV/Dexter/The Witcher S01E03.mkv',
    ]);
    expect(summary(found)).toEqual([
      ['Dexter', 2],
      ['The Witcher', 1],
    ]);
    expect(new Set(found.map((g) => g.key)).size).toBe(2);
  });

  it('keep the folder’s name first in a season folder', () => {
    const found = groups(['D:/TV/Dexter/Season 1/The Witcher S01E01.mkv']);
    expect(found.map((g) => [g.title, g.otherNames])).toEqual([['Dexter', ['The Witcher']]]);
  });

  it('never join loose files in the library folder', () => {
    const found = groups(['D:/TV/Tulsa King S04E06.mkv', 'D:/TV/The Witcher S03E01.mkv']);
    expect(summary(found)).toEqual([
      ['The Witcher', 1],
      ['Tulsa King', 1],
    ]);
    expect(found.every((g) => g.folder === undefined)).toBe(true);
  });

  it.each(['Downloads', 'stažené', 'Mix'])('keep two shows in "%s" apart', (folder) => {
    const found = groups([
      `D:/TV/${folder}/Tulsa King S04E06.mkv`,
      `D:/TV/${folder}/The Witcher S03E01.mkv`,
    ]);
    expect(summary(found)).toEqual([
      ['The Witcher', 1],
      ['Tulsa King', 1],
    ]);
  });

  it('keep a mixed folder’s season folders whole', () => {
    const found = groups([
      'D:/TV/Mix/Tulsa King S04E06.mkv',
      'D:/TV/Mix/The Witcher S03E01.mkv',
      'D:/TV/Mix/Season 1/Král Tulsy S01E01.mkv',
      'D:/TV/Mix/Season 1/S01E02.Heroes.mkv',
    ]);
    expect(found.map((g) => g.files.length).sort()).toEqual([1, 1, 2]);
  });

  it('keep two shows of one name in different folders apart', () => {
    const found = groups([
      'D:/TV/A/Doctor Who (1963)/Season 1/S01E01.mkv',
      'D:/TV/B/Doctor Who (2005)/Season 1/S01E01.mkv',
    ]);
    expect(found.map((g) => [g.title, g.year])).toEqual([
      ['Doctor Who', 1963],
      ['Doctor Who', 2005],
    ]);
  });

  it('keep two years of one name in one folder apart', () => {
    const found = groups([
      'D:/TV/Doctor Who/Doctor Who (1963) S01E01.mkv',
      'D:/TV/Doctor Who/Doctor Who (2005) S01E01.mkv',
    ]);
    expect(found.map((g) => g.year).sort()).toEqual([1963, 2005]);
  });

  it('keeps release folders of one show together, and of two apart', () => {
    const found = groups([
      'D:/TV/Show.S01E01.1080p.WEB-GRP/abc.mkv',
      'D:/TV/Show.S01E02.1080p.WEB-GRP/def.mkv',
      'D:/TV/Other.S01.1080p.WEB/S01E01.mkv',
    ]);
    expect(summary(found)).toEqual([
      ['Other', 1],
      ['Show', 2],
    ]);
  });

  it('take the library folder’s name for season folders directly in it', () => {
    const roots = tv('D:/X-Men 97');
    const found = groups(
      ['D:/X-Men 97/Season 1/S01E01.mkv', 'D:/X-Men 97/Season 2/S02E01.mkv'],
      roots
    );
    expect(summary(found)).toEqual([['X-Men 97', 2]]);
  });

  it('prefer the files’ own names over the library folder’s', () => {
    const roots = tv('D:/Kolekce');
    const found = groups(['D:/Kolekce/Season 1/Tulsa King S01E01.mkv'], roots);
    expect(found[0].title).toBe('Tulsa King');
    expect(found[0].otherNames).toBeUndefined();
  });

  it('keep different shows in season folders of the library folder apart', () => {
    const found = groups([
      'D:/TV/Season 1/Tulsa King S01E01.mkv',
      'D:/TV/Season 2/The Witcher S02E01.mkv',
    ]);
    expect(summary(found)).toEqual([
      ['The Witcher', 1],
      ['Tulsa King', 1],
    ]);
  });

  it('work on a network share', () => {
    const roots = tv('\\\\nas\\tv');
    const found = groups(
      [
        '\\\\nas\\tv\\Batman Beyond\\Serie 1\\S01E05.Meltdown.mkv',
        '\\\\nas\\tv\\Batman Beyond\\Serie 2\\05 - Heroes.mkv',
      ],
      roots
    );
    expect(summary(found)).toEqual([['Batman Beyond', 2]]);
  });

  it('take in a file with no title of its own, in the review queue too', () => {
    const files = [
      read('D:/TV/Season 1/Tulsa King S01E01.mkv'),
      read('D:/TV/Season 1/S01E02.Heroes.mkv'),
    ];
    expect(files[1].parsed_title).toBeNull();
    const found = groupFiles(files, { roots: tv(), includeUntitled: true });
    expect(found.map((g) => [g.title, g.files.length, g.untitled])).toEqual([
      ['Tulsa King', 2, undefined],
    ]);
  });

  it('leave film libraries and files left alone out of it', () => {
    const films: LibraryRoot[] = [{ id: 1, path: 'D:/Films', kind: 'movies', file_count: 0 }];
    expect(folderShows([read('D:/Films/Show/Season 1/S01E01.mkv', films)], films)).toEqual([]);
    const files = [read('D:/TV/Show/S01E01.mkv'), read('D:/TV/Show/Other Name S01E02.mkv')];
    const found = groupFiles(files, { roots: tv(), alone: new Set([files[1].id]) });
    expect(summary(found)).toEqual([
      ['Other Name', 1],
      ['Show', 1],
    ]);
  });
});
