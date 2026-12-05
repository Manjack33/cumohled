/**
 * What names a file: its own name or a folder's (review 2026-11). A folder with a year used to
 * win over any file without one, so sequels kept in the first film's folder
 * all became the first film, at full confidence (review 2026-11, finding 10).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initParser, isSeasonFolder, parseMediaFile, textBeforeNumbering } from './parse';
import { pickBest } from '../metadata/score';
import type { MediaFile } from './api';
import seasonNames from './seasonFolderNames.json';

const ROOT = 'D:/Movies';

function parse(path: string, kind: 'movies' | 'tv' = 'movies', root = ROOT) {
  const cut = path.lastIndexOf('/');
  const file = {
    id: 1,
    path,
    parent_dir: path.slice(0, cut),
    file_name: path.slice(cut + 1),
  } as MediaFile;
  return parseMediaFile(file, kind, root);
}

describe('a folder with a year and a file with a name', () => {
  beforeAll(initParser);

  it.each([
    ['Back to the Future (1985)/Back to the Future Part II.mkv', 'Back to the Future Part 2'],
    ['Back to the Future (1985)/Back to the Future Part III.mkv', 'Back to the Future Part 3'],
    ['Alien (1979)/Alien Resurrection.mkv', 'Alien Resurrection'],
    ['Best of 2019/Heat.mkv', 'Heat'],
    ['Best of 2019/Up.mkv', 'Up'],
  ])('%s keeps its own title and takes no year', (name, title) => {
    expect(parse(`${ROOT}/${name}`)).toMatchObject({ title, year: null, from: 'file' });
  });

  it.each([
    ['Heat (1995)/Heat.mkv', 'Heat', 1995],
    ['Blade Runner 2049 (2017)/Blade Runner 2049.mkv', 'Blade Runner 2049', 2017],
    ['The Matrix (1999)/Matrix.mkv', 'The Matrix', 1999],
    ['WALL-E (2008)/wall-e.mkv', 'WALL-E', 2008],
    ['Blade Runner (1982)/bladerunner.mkv', 'Blade Runner', 1982],
    ['Mission Impossible - Fallout (2018)/Fallout.mkv', 'Mission Impossible - Fallout', 2018],
  ])('%s fits the folder, which lends its year', (name, title, year) => {
    expect(parse(`${ROOT}/${name}`)).toMatchObject({ title, year });
  });

  it.each([
    ['Heat (1995)/1080p.BluRay.x264-GROUP.mkv', 'Heat', 1995],
    ['Heat (1995)/movie.mkv', 'Heat', 1995],
    ['Heat (1995)/main.mkv', 'Heat', 1995],
    ['Heat (1995)/title_t00.mkv', 'Heat', 1995],
    ['Heat (1995)/abc123.mkv', 'Heat', 1995],
    ['Heat (1995)/a.mkv', 'Heat', 1995],
    ['Inception (2010)/grp-inception-1080p.mkv', 'Inception', 2010],
    ['Inception (2010)/grp.inception.1080p.mkv', 'Inception', 2010],
  ])('%s is no title of its own: the folder names it', (name, title, year) => {
    expect(parse(`${ROOT}/${name}`)).toMatchObject({ title, year, from: 'parent' });
  });

  it('a year of its own stays, whatever the folder says', () => {
    expect(parse(`${ROOT}/Best of 2019/Heat (1995).mkv`)).toMatchObject({
      title: 'Heat',
      year: 1995,
    });
  });

  it('a show in a folder of another name takes no year from it', () => {
    expect(parse('D:/TV/Mix 2019/Lost S01E01.mkv', 'tv', 'D:/TV')).toMatchObject({
      title: 'Lost',
      year: null,
      season: 1,
      episode: 1,
    });
    expect(parse('D:/TV/Lost (2004)/Lost S01E01.mkv', 'tv', 'D:/TV')).toMatchObject({
      title: 'Lost',
      year: 2004,
    });
  });
});

describe('names only in digits or in other alphabets', () => {
  beforeAll(initParser);

  it.each([
    ['D:/Movies/1917 (2019).mkv', '1917', 2019],
    ['D:/Movies/Action/1917 (2019).mkv', '1917', 2019],
    ['D:/Movies/2012.2009.1080p.BluRay.mkv', '2012', 2009],
    ['D:/Movies/300 (2006)/300.mkv', '300', 2006],
    ['D:/Movies/300 (2006)/movie.mkv', '300', 2006],
    ['D:/Movies/Action/七人の侍 (1954).mkv', '七人の侍', 1954],
    ['D:/Movies/七人の侍 (1954)/七人の侍.mkv', '七人の侍', 1954],
    ['D:/Movies/Action/Брат (1997).mkv', 'Брат', 1997],
  ])('%s', (path, title, year) => {
    expect(parse(path)).toMatchObject({ title, year });
  });

  it('a Japanese file keeps its name in a folder of another name', () => {
    expect(parse('D:/Movies/Action/七人の侍.mkv')).toMatchObject({ title: '七人の侍', year: null });
  });

  it.each([
    ['D:/TV/24/Season 1/S01E01.mkv', '24', null],
    ['D:/TV/1923 (2022)/Season 1/S01E01.mkv', '1923', 2022],
    ['D:/TV/24/S01E01.mkv', '24', null],
  ])('%s is a show named with a number', (path, title, year) => {
    expect(parse(path, 'tv', 'D:/TV')).toMatchObject({ title, year, season: 1, episode: 1 });
  });

  it('a number that is the season folder is not the show', () => {
    expect(parse('D:/TV/1/S01E01.mkv', 'tv', 'D:/TV').title).toBeNull();
    expect(parse('D:/TV/Lost/1/S01E01.mkv', 'tv', 'D:/TV').title).toBe('Lost');
  });
});

describe('the library folder', () => {
  beforeAll(initParser);

  it('never names a file or lends it a year', () => {
    expect(parse('D:/Movies 2019/S01E01.mkv', 'tv', 'D:/Movies 2019')).toMatchObject({
      title: null,
      year: null,
    });
    expect(parse('D:/Films 2019/Heat.mkv', 'movies', 'D:/Films 2019')).toMatchObject({
      title: 'Heat',
      year: null,
    });
    expect(parse('//nas/Movies/00001.mkv', 'movies', '//nas/Movies/').title).not.toBe('Movies');
  });
});

describe('season folders', () => {
  beforeAll(initParser);

  // One list for this and for `util::is_season_folder` in Rust, whose test reads it too.
  it.each(seasonNames.season)('%s is a season folder', (name) => {
    expect(isSeasonFolder(name)).toBe(true);
  });
  it.each(seasonNames.not)('"%s" is not', (name) => {
    expect(isSeasonFolder(name)).toBe(false);
  });

  it.each(['Staffel 1', 'Sæson 1', 'Sesong 1', 'Säsong 1', 'Series 1', 'Disc 1', 'Kausi 1'])(
    '%s is never the name of the show',
    (folder) => {
      expect(parse(`D:/TV/Dark/${folder}/S01E01.mkv`, 'tv', 'D:/TV')).toMatchObject({
        title: 'Dark',
        season: 1,
        episode: 1,
      });
    }
  );

  it('Specials are not the show, and hold season 0', () => {
    expect(parse('D:/TV/Dark/Specials/S00E01.mkv', 'tv', 'D:/TV')).toMatchObject({
      title: 'Dark',
      season: 0,
      episode: 1,
    });
    expect(parse('D:/TV/Dark/Specials/Episode 2.mkv', 'tv', 'D:/TV')).toMatchObject({
      title: 'Dark',
      season: 0,
    });
  });

  it('the season comes from the folder when the file has only an episode', () => {
    expect(parse('D:/TV/Dark/Staffel 2/E03.mkv', 'tv', 'D:/TV')).toMatchObject({
      title: 'Dark',
      season: 2,
      episode: 3,
    });
  });

  it('a disc folder is not a season, and a disc number is not an episode', () => {
    expect(parse('D:/TV/Dark/Disc 2/S01E05.mkv', 'tv', 'D:/TV')).toMatchObject({
      title: 'Dark',
      season: 1,
      episode: 5,
    });
    expect(parse('D:/Movies/Heat (1995)/Disc 1/00001.mkv')).toMatchObject({
      title: 'Heat',
      year: 1995,
      season: null,
      episode: null,
    });
  });

  it('climbs past more than one such folder, and never to the library folder', () => {
    expect(parse('D:/TV/Dark/Staffel 1/Disc 2/S01E05.mkv', 'tv', 'D:/TV').title).toBe('Dark');
    expect(parse('D:/TV/Staffel 1/S01E01.mkv', 'tv', 'D:/TV').title).toBeNull();
  });
});

describe('a season folder directly in the library folder', () => {
  beforeAll(initParser);

  it.each([
    ['D:/X-Men 97/Season 1/S01E01.mkv', 'D:/X-Men 97', 'X-Men 97', 1],
    ['D:/Batman Beyond/Serie 2/Disc 1/05 - Meltdown.mkv', 'D:/Batman Beyond', 'Batman Beyond', 2],
    ['//nas/Dark/S02/E05.mkv', '//nas/Dark', 'Dark', 2],
  ])('%s: the library folder is the show’s', (path, root, title, season) => {
    expect(parse(path, 'tv', root)).toMatchObject({ title, season });
  });

  it('keeps the file’s own name before the library folder’s', () => {
    expect(parse('D:/Dark/Season 1/Lost S01E01.mkv', 'tv', 'D:/Dark').title).toBe('Lost');
  });

  it.each(['D:/TV', 'D:/Seriály', 'D:/Downloads', 'D:/'])('%s names no show', (root) => {
    expect(parse(`${root.replace(/\/$/, '')}/Season 1/S01E01.mkv`, 'tv', root).title).toBeNull();
  });

  it('never names a file lying loose in it', () => {
    expect(parse('D:/Dark/S01E01.mkv', 'tv', 'D:/Dark').title).toBeNull();
  });
});

describe('a date in a TV folder', () => {
  beforeAll(initParser);

  it('is an episode of a series; in a film folder it is left alone', () => {
    expect(
      parse('D:/TV/The Daily Show/The Daily Show 2023-01-15.mkv', 'tv', 'D:/TV')
    ).toMatchObject({ title: 'The Daily Show', kind: 'dated', year: null, season: null, episode: null });
    expect(parse('D:/Movies/Show 2023-01-15.mkv').kind).toBe('movie');
  });
});


/** Names from the owner's own library (2026-12): numbered folders, collections, tags. */
describe('names as people number and tag them', () => {
  beforeAll(initParser);

  it.each([
    ['Marvel/Filmy/MCU/18 - Thor - Ragnarok/I - Thor - Ragnarok.mkv', 'Thor - Ragnarok'],
    ['Marvel/Filmy/MCU/08 - Thor - Temný svět/I - Thor - Temný svět.mkv', 'Thor - Temný svět'],
    ['Marvel/Filmy/MCU/01 - Iron-Man/I - Iron Man.mkv', 'Iron Man'],
    ['Marvel/Filmy/MCU/03 - Iron-Man 2/I - Iron-Man 2.mkv', 'Iron-Man 2'],
    ['Marvel/Filmy/MCU/12 - Ant-Man/I - Ant-Man.mkv', 'Ant-Man'],
    ['Marvel/Filmy/MCU/13 - Captain America - Občanská válka/I - Captain America - Občanská válka.mkv', 'Captain America - Občanská válka'],
    ['Marvel/Filmy/MCU/22 - Avengers Endgame/Avengers Endgame.mkv', 'Avengers Endgame'],
    ['DC/Liga spravedlnosti/06 - Aquaman.mkv', 'Aquaman'],
    ['DC/Liga spravedlnosti/07 - Shazam!.mkv', 'Shazam!'],
    ['DC/Liga spravedlnosti/09 - Birds of Prey.mkv', 'Birds of Prey'],
    ['Filmy/09 - Petrolejovy princ (1965).mkv', 'Petrolejovy princ'],
    ['Filmy/II - Quantum of Solace.mkv', 'Quantum of Solace'],
    ['Filmy/I - Vyvolený.mp4', 'Vyvolený'],
  ])('%s is read as %s', (path, title) => {
    expect(parse(`${ROOT}/${path}`)).toMatchObject({ title });
  });

  it('a number in front is kept as a fact, and takes the year of the name with it', () => {
    const r = parse(`${ROOT}/Filmy/09 - Petrolejovy princ (1965).mkv`);
    expect(r.year).toBe(1965);
    expect(r.raw.leading_number).toBe('09');
  });

  it('a film that starts with a number keeps it', () => {
    expect(parse(`${ROOT}/Filmy/12 let v řetězech.mkv`)).toMatchObject({ title: '12 let v řetězech' });
    expect(parse(`${ROOT}/Filmy/6 Underground.mkv`)).toMatchObject({ title: '6 Underground' });
    expect(parse(`${ROOT}/Filmy/47 róninů.mkv`)).toMatchObject({ title: '47 róninů' });
  });

  it('an episode keeps its number in a show', () => {
    expect(parse(`D:/TV/Show/01 - Pilot.mkv`, 'tv', 'D:/TV')).toMatchObject({ episode: 1 });
  });

  it.each([
    ['Filmy/Killers Of The Flower Moon CZtit  (2023).mp4', 'Killers Of The Flower Moon', 2023],
    ['Filmy/Locked+2025+1080p+cz+titulky.mkv', 'Locked', 2025],
    ['Filmy/Mercy+2026+1080p+EN+CZ+Titulky.mkv', 'Mercy', 2026],
    ['Filmy/Asterix+a+překvapení+pro+Caesara+(1985)+CZ-CZ-SK-SK-FR.mkv', 'Asterix a překvapení pro Caesara', 1985],
    ['Filmy/Tři billboardy kousek za Ebbingem 2017 H.264 1920x800 AC3 5.1 cz dabing,Drama,Krimi.mkv', 'Tři billboardy kousek za Ebbingem', 2017],
    ['Filmy/Black.Widow.2021.2160p.4K.WEB.x265.10bit.HDR.AAC5.1-[YTS.MX].mkv', 'Black Widow', 2021],
    ['Filmy/Deadpool.a.Wolverine.WEB-DL.CZ.EN.2024.1080p.mkv', 'Deadpool a Wolverine', 2024],
    ['Filmy/1- Justice.League.Crisis.On.Two.Earths.2010.1080p.BluRay.H264.AAC-RARBIG.mkv', 'Justice League Crisis On Two Earths', 2010],
    ['Filmy/Superman+2025+1080p+10bit+WEBRip+6CH+X265+HEVC+CZ+titulky.mkv', 'Superman', 2025],
  ])('%s is read as %s (%i)', (path, title, year) => {
    expect(parse(`${ROOT}/${path}`)).toMatchObject({ title, year });
  });

  it('a show in a folder for a language is named by the folder above it', () => {
    const r = parse(
      'D:/TV/Red Dwarf/ENG/Season 01/S01E01 – The End.mkv',
      'tv',
      'D:/TV'
    );
    expect(r).toMatchObject({ title: 'Red Dwarf', season: 1, episode: 1 });
    expect(parse('D:/TV/Red Dwarf/CZ/S02E03.mkv', 'tv', 'D:/TV')).toMatchObject({
      title: 'Red Dwarf',
      season: 2,
      episode: 3,
    });
  });
});

describe('a "part" after an episode’s numbering belongs to the episode', () => {
  beforeAll(initParser);

  const name = 'X-men.97.S01E09.Tolerance.is.Extinction.Part.2.mkv';

  it.each(['movies', 'tv'] as const)('X-Men 97 in a %s library', (kind) => {
    expect(parse(`${ROOT}/${name}`, kind)).toMatchObject({
      title: 'X-men 97',
      season: 1,
      episode: 9,
    });
  });

  it.each([
    'Show.S01E09.Part.2.1080p.mkv',
    'Show S01E09 Finale Pt 2.mkv',
    'Show.S01E09.Finale.Díl.2.mkv',
    'Show - 1x09 - Finale Part II.mkv',
  ])('%s is the show "Show"', (file) => {
    expect(parse(`${ROOT}/${file}`)).toMatchObject({ title: 'Show', season: 1, episode: 9 });
  });

  it('a film keeps its part', () => {
    expect(parse(`${ROOT}/Dune.Part.Two.2024.mkv`)).toMatchObject({ title: 'Dune Part 2' });
  });
});

describe('X-Men 97 as a series', () => {
  it('is X-Men ’97', () => {
    const { matched } = pickBest(
      [{ providerId: '138502', title: "X-Men '97", year: 2024 }],
      { parsedTitle: 'X-men 97', parsedYear: null }
    );
    expect(matched).toBe(true);
  });
});

describe('what stands before an episode’s numbering', () => {
  it.each([
    ['S01E05.Meltdown.mkv', ''],
    ['s02e06 - Panic Attack.mkv', ''],
    ['1x05 Heroes.mkv', ''],
    ['05 - Meltdown.mkv', ''],
    ['05. Meltdown.mkv', ''],
    ['05-06 - Meltdown.mkv', ''],
    ['05.mkv', ''],
    ['E05.mkv', ''],
    ['Ep05 - Heroes.mkv', ''],
    ['Díl 5.mkv', ''],
    ['5. díl.mkv', ''],
    ['Epizoda 5.mkv', ''],
    ['Episode 5.mkv', ''],
    ['Season 1 Episode 5.mkv', ''],
    ['[GROUP] S01E05 Heroes.mkv', ''],
    ['Tulsa King S04E06.mkv', 'Tulsa King'],
    ['The.Witcher.S03E01.1080p.mkv', 'The.Witcher'],
    ['24 - S01E01.mkv', '24'],
    ['Show - 1x09 - Finale.mkv', 'Show'],
    ['Heroes.mkv', null],
    ['9-1-1.mkv', null],
    ['Movie 1920x1080.mkv', null],
    ['2019 - Title.mkv', null],
  ])('%s → %j', (name, before) => {
    expect(textBeforeNumbering(name)).toBe(before);
  });
});

describe('a file that begins with its numbering', () => {
  beforeAll(initParser);
  const tv = (path: string) => parse(`D:/TV/${path}`, 'tv', 'D:/TV');

  it.each([
    ['Batman Beyond/Serie 1/S01E05.Meltdown.mkv', 'Batman Beyond', 1, 5],
    ['Batman Beyond/Série 1/S01E06.Heroes.mkv', 'Batman Beyond', 1, 6],
    ['Batman Beyond/1. série/05 - Meltdown.mkv', 'Batman Beyond', 1, 5],
    ['Show/Řada 2/Díl 5.mkv', 'Show', 2, 5],
    ['Show/Season.02/5. díl.mkv', 'Show', 2, 5],
    ['Show/S02/Epizoda 5.mkv', 'Show', 2, 5],
    ['Show/Season 2/E05.mkv', 'Show', 2, 5],
    ['Show/2nd Season/Díl 05 - Hrdinové.mkv', 'Show', 2, 5],
    ['Show/Season 2/ENG/E05.mkv', 'Show', 2, 5],
    ['Show/Season 2/Disc 1/05 - Heroes.mkv', 'Show', 2, 5],
    ['Show.S01.1080p.WEB/S01E02.mkv', 'Show', 1, 2],
    ['Batman Beyond Serie 2/05 - Meltdown.mkv', 'Batman Beyond', 2, 5],
    ['Batman Beyond - 2. série/E05.mkv', 'Batman Beyond', 2, 5],
  ])('%s is %s, season %i episode %i', (path, title, season, episode) => {
    expect(tv(path)).toMatchObject({ title, season, episode });
  });

  it.each([
    ['X-Men 97/S01E01.mkv', 'X-Men 97', null, 1, 1],
    ['X-Men 97 (2024)/S01E02.mkv', 'X-Men 97', 2024, 1, 2],
    ['X-Men 97/Season 1/S01E03.mkv', 'X-Men 97', null, 1, 3],
    ['The 100/S02E04.mkv', 'The 100', null, 2, 4],
    ['Babylon 5/05 - Meltdown.mkv', 'Babylon 5', null, null, 5],
    ['9-1-1/S01E01.mkv', '9-1-1', null, 1, 1],
  ])('%s keeps the number in the show’s name', (path, title, year, season, episode) => {
    expect(tv(path)).toMatchObject({ title, year, season, episode });
  });

  it('keeps a title that stands before the numbering', () => {
    expect(tv('Mix/Lost S01E05 Heroes.mkv')).toMatchObject({ title: 'Lost', season: 1, episode: 5 });
  });

  it('in a film folder, does not take the words after S01E05 for a name', () => {
    expect(parse('D:/Movies/Batman Beyond/S01E05.Meltdown.mkv')).toMatchObject({
      title: 'Batman Beyond',
      season: 1,
      episode: 5,
    });
  });

  it('leaves a film that starts with a number alone', () => {
    expect(parse('D:/Movies/05 - Meltdown.mkv')).toMatchObject({ title: 'Meltdown' });
  });
});
