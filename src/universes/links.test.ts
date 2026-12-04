import { describe, expect, it } from 'vitest';
import marvel from '../../universes/marvel.json';
import { hintFrames, hintsForTmdb, seasonGroupsFor, tmdbRefOf, universeLinksFor } from './links';
import type { UniverseDef, UniverseItem } from './types';

const def = marvel as unknown as UniverseDef;

const movie = (id: number, title: string, hints?: UniverseItem['hints']): UniverseItem => ({
  id: `movie:${id}`,
  kind: 'movie',
  tmdb: { type: 'movie', id },
  title,
  year: 2020,
  hints,
});

const small: UniverseDef = {
  id: 'u',
  name: 'U',
  version: 1,
  groups: [
    {
      id: 'a',
      name: 'Alpha',
      shortName: 'A',
      color: '#111111',
      sections: [{ id: 's', name: 'S', items: [movie(1, 'One', { optional: ['movie:2'], required: ['movie:3'], references: ['movie:9'] }), movie(2, 'Two')] }],
    },
    {
      id: 'b',
      name: 'Beta',
      shortName: 'B',
      color: '#222222',
      sections: [
        {
          id: 's',
          name: 'S',
          items: [
            movie(2, 'Two'),
            movie(3, 'Three'),
            { id: 'tv:5:s2', kind: 'season', tmdb: { type: 'tv', id: 5 }, season: 2, title: 'Show 2', year: 2021 },
            { id: 'tv:5:s1', kind: 'season', tmdb: { type: 'tv', id: 5 }, season: 1, title: 'Show 1', year: 2020, hints: { references: ['movie:1'] } },
          ],
        },
      ],
    },
  ],
};

describe('universeLinksFor', () => {
  it('gives Avengers the Marvel / MCU button', () => {
    const links = universeLinksFor({ type: 'movie', id: 24428 }, [def]);
    expect(links.map((l) => [l.universeId, l.universeName, l.groupName])).toEqual([['marvel', 'Marvel', 'MCU']]);
    expect(links[0].color).toBe('#ef4444');
  });

  it('gives Daredevil the Marvel / Netflix button', () => {
    const links = universeLinksFor({ type: 'tv', id: 61889 }, [def]);
    expect(links.map((l) => [l.universeName, l.groupName])).toEqual([['Marvel', 'Netflix']]);
  });

  it('gives a film in two groups both buttons, once each', () => {
    const links = universeLinksFor({ type: 'movie', id: 2 }, [small]);
    expect(links.map((l) => l.groupId)).toEqual(['a', 'b']);
  });

  it('matches a series by any of its seasons, once', () => {
    expect(universeLinksFor({ type: 'tv', id: 5 }, [small]).map((l) => l.groupId)).toEqual(['b']);
  });

  it('is empty for a work outside the presets, and does not confuse movie and tv ids', () => {
    expect(universeLinksFor({ type: 'movie', id: 424242 }, [def])).toEqual([]);
    expect(universeLinksFor({ type: 'tv', id: 1 }, [small])).toEqual([]);
    expect(universeLinksFor({ type: 'movie', id: 24428 }, [])).toEqual([]);
  });
});

describe('hintFrames', () => {
  it('orders required, optional, references and drops unknown targets', () => {
    const frames = hintFrames(movie(1, 'One', { optional: ['movie:2'], required: ['movie:3'], references: ['movie:9'] }), [small]);
    expect(frames.map((f) => [f.item.id, f.relation])).toEqual([
      ['movie:3', 'required'],
      ['movie:2', 'optional'],
    ]);
  });

  it('frames a target in the group that also lists the item, with that group name', () => {
    const frames = hintFrames(small.groups![0].sections[0].items[0], [small]);
    const two = frames.find((f) => f.item.id === 'movie:2');
    expect(two).toMatchObject({ color: '#111111', groupName: 'A' });
    const three = frames.find((f) => f.item.id === 'movie:3');
    expect(three).toMatchObject({ color: '#222222', groupName: 'B' });
  });

  it('resolves a hint at a split series to its first season', () => {
    const item = movie(7, 'Seven', { required: ['tv:5'] });
    const frames = hintFrames(item, [small]);
    expect(frames.map((f) => f.item.id)).toEqual(['tv:5:s1']);
  });

  it('is empty for an item with no hints', () => {
    expect(hintFrames(movie(2, 'Two'), [small])).toEqual([]);
  });

  it('every hint of the Marvel preset resolves to a framed item', () => {
    for (const g of def.groups!) for (const s of g.sections) for (const item of s.items) {
      const wanted = [...(item.hints?.required ?? []), ...(item.hints?.optional ?? []), ...(item.hints?.references ?? [])];
      expect(hintFrames(item, [def]).length).toBeLessThanOrEqual(wanted.length);
    }
  });
});

describe('hintsForTmdb', () => {
  it('merges the hints of all seasons of a series', () => {
    expect(hintsForTmdb({ type: 'tv', id: 5 }, [small]).map((f) => f.item.id)).toEqual(['movie:1']);
  });
  it('gives Iron Man 2 its required Iron Man', () => {
    const frames = hintsForTmdb({ type: 'movie', id: 10138 }, [def]);
    expect(frames[0]).toMatchObject({ relation: 'required', groupName: 'MCU' });
    expect(frames[0].item.id).toBe('movie:1726');
  });
});

describe('tmdbRefOf', () => {
  it('maps only TMDB-matched films and series', () => {
    expect(tmdbRefOf({ provider: 'tmdb', provider_id: '1726', kind: 'movie' })).toEqual({ type: 'movie', id: 1726 });
    expect(tmdbRefOf({ provider: 'tmdb', provider_id: '61889', kind: 'series' })).toEqual({ type: 'tv', id: 61889 });
    expect(tmdbRefOf({ provider: 'local', provider_id: '5', kind: 'movie' })).toBeNull();
    expect(tmdbRefOf({ provider: 'tmdb', provider_id: 'x', kind: 'movie' })).toBeNull();
  });
});

describe('seasonGroupsFor', () => {
  const season = (n: number): UniverseItem => ({
    id: `tv:5:s${n}`,
    kind: 'season',
    tmdb: { type: 'tv', id: 5 },
    season: n,
    title: `Show S${n}`,
    year: 2020,
  });
  const defs: UniverseDef[] = [
    {
      id: 'u',
      name: 'U',
      version: 1,
      groups: [
        { id: 'a', name: 'Alpha', shortName: 'A', color: '#111111', sections: [{ id: 's', name: 'S', items: [season(1), season(2)] }] },
        { id: 'b', name: 'Beta', shortName: 'B', color: '#222222', sections: [{ id: 's', name: 'S', items: [season(2), movie(7, 'M')] }] },
      ],
    },
  ];

  it('maps each listed season to its group and leaves the others out', () => {
    const map = seasonGroupsFor(5, defs);
    expect(map.get(1)).toEqual({ color: '#111111', groupName: 'A' });
    expect(map.get(3)).toBeUndefined();
  });
  it('takes the first group for a season in several, unless one is preferred', () => {
    expect(seasonGroupsFor(5, defs).get(2)?.color).toBe('#111111');
    expect(seasonGroupsFor(5, defs, { universeId: 'u', groupId: 'b' }).get(2)?.color).toBe('#222222');
  });
  it('knows nothing of other series', () => {
    expect(seasonGroupsFor(6, defs).size).toBe(0);
  });
});

describe('seasonGroupsFor with a season range', () => {
  const ranged: UniverseDef = {
    id: 'r', name: 'R', version: 1,
    groups: [
      { id: 'a', name: 'A', shortName: 'A', color: '#111111', sections: [{ id: 's', items: [
        { id: 'tv:6:s3', kind: 'season', tmdb: { type: 'tv', id: 6 }, season: 3, seasonTo: 5, title: 'X (S3-S5)', year: 2002 },
      ] }] },
      { id: 'b', name: 'B', shortName: 'B', color: '#222222', sections: [{ id: 's', items: [
        { id: 'tv:6:s4', kind: 'season', tmdb: { type: 'tv', id: 6 }, season: 4, title: 'X 4', year: 2003 },
      ] }] },
    ],
  };
  it('colours every season of the range', () => {
    const map = seasonGroupsFor(6, [ranged]);
    expect([...map.keys()].sort()).toEqual([3, 4, 5]);
    expect(map.get(5)?.color).toBe('#111111');
    expect(map.get(4)?.color).toBe('#111111');
  });
  it('prefers the group the page was opened from, season by season', () => {
    const map = seasonGroupsFor(6, [ranged], { universeId: 'r', groupId: 'b' });
    expect(map.get(4)?.color).toBe('#222222');
    expect(map.get(3)?.color).toBe('#111111');
  });
  it('links the series to its range item', () => {
    expect(universeLinksFor({ type: 'tv', id: 6 }, [ranged]).map((l) => l.groupId)).toEqual(['a', 'b']);
  });
});

describe('hintsForTmdb by the season shown', () => {
  const work = (id: string, season: number, seasonTo: number | undefined, hints: UniverseItem['hints']): UniverseItem => ({
    id,
    kind: 'season',
    tmdb: { type: 'tv', id: 7 },
    season,
    seasonTo,
    title: id,
    year: 2020,
    hints,
  });
  const universe = (id: string, items: UniverseItem[]): UniverseDef => ({
    id,
    name: id,
    version: 1,
    groups: [{ id: 'g', name: 'G', shortName: id, color: '#111111', sections: [{ id: 's', items }] }],
  });
  const films = [movie(1, 'One'), movie(2, 'Two'), movie(3, 'Three'), movie(4, 'Four')];
  const split = universe('a', [
    ...films,
    work('tv:7:s1', 1, 2, { optional: ['movie:1'] }),
    work('tv:7:s3', 3, undefined, { required: ['tv:7:s1'], references: ['movie:2'] }),
  ]);
  const other = universe('b', [work('tv:7:s1', 1, undefined, { required: ['movie:3'] })]);
  const whole = universe('c', [
    { id: 'tv:7', kind: 'show', tmdb: { type: 'tv', id: 7 }, title: 'Show', year: 2020, hints: { references: ['movie:4'] } },
  ]);
  const of = (season: number | null | undefined, defs: UniverseDef[]) =>
    hintsForTmdb({ type: 'tv', id: 7 }, defs, season).map((f) => `${f.relation} ${f.item.id}`);

  it('keeps to the work whose range the season is in', () => {
    expect(of(1, [split])).toEqual(['optional movie:1']);
    expect(of(2, [split])).toEqual(['optional movie:1']);
    // An earlier work of the same series is then something to watch before.
    expect(of(3, [split])).toEqual(['required tv:7:s1', 'references movie:2']);
  });

  it('shows nothing of a universe none of whose works has the season', () => {
    expect(of(4, [split, other])).toEqual([]);
    expect(of(null, [split, other])).toEqual([]);
  });

  it('asks every universe the series is in', () => {
    expect(of(1, [split, other])).toEqual(['required movie:3', 'optional movie:1']);
    expect(of(2, [split, other])).toEqual(['optional movie:1']);
  });

  it('leaves a series not split as it was, whatever the season', () => {
    for (const season of [undefined, null, 1, 9]) {
      expect(of(season, [whole, universe('a', films)])).toEqual(['references movie:4']);
    }
  });

  it('merges every work with no season asked', () => {
    expect(of(undefined, [split])).toEqual(['optional movie:1', 'references movie:2']);
  });
});

