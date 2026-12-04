import { describe, expect, it } from 'vitest';
import marvel from '../../universes/marvel.json';
import { groupColor, locate, resolveHint } from './groups';
import type { UniverseDef } from './types';

const def = marvel as unknown as UniverseDef;

const seasonal: UniverseDef = {
  id: 'x',
  name: 'X',
  version: 1,
  groups: [
    {
      id: 'g',
      name: 'G',
      shortName: 'G',
      color: '#123456',
      sections: [
        {
          id: 's',
          name: 'S',
          items: [
            { id: 'tv:5:s2', kind: 'season', tmdb: { type: 'tv', id: 5 }, season: 2, title: 'Show', year: 2020 },
            { id: 'tv:5:s1', kind: 'season', tmdb: { type: 'tv', id: 5 }, season: 1, title: 'Show', year: 2019 },
          ],
        },
      ],
    },
  ],
};

describe('locate', () => {
  it('finds Avengers in the MCU group of Marvel', () => {
    const hits = locate([def], 'movie:24428');
    expect(hits.map((h) => [h.universe.id, h.group.id])).toEqual([['marvel', hits[0].group.id]]);
    expect(hits[0].group.shortName).toBe('MCU');
  });

  it('returns every group a work is listed in', () => {
    const spider = { id: 'movie:9', kind: 'movie' as const, tmdb: { type: 'movie' as const, id: 9 }, title: 'Spider', year: 2019 };
    const group = (id: string) => ({ id, name: id, shortName: id, color: '#000000', sections: [{ id: 's', name: 's', items: [spider] }] });
    const two: UniverseDef = { id: 'u', name: 'U', version: 1, groups: [group('a'), group('b')] };
    expect(locate([two], 'movie:9').map((h) => h.group.id)).toEqual(['a', 'b']);
  });

  it('finds nothing for an unknown id', () => {
    expect(locate([def], 'movie:0')).toEqual([]);
  });
});

describe('resolveHint', () => {
  it('returns an existing item', () => {
    expect(resolveHint('movie:1726', [def])?.title).toBe('Iron Man');
  });
  it('points a split series at its first season', () => {
    expect(resolveHint('tv:5', [seasonal])?.id).toBe('tv:5:s1');
  });
  it('gives null for an unknown id', () => {
    expect(resolveHint('movie:0', [def])).toBeNull();
    expect(resolveHint('tv:0', [def])).toBeNull();
  });
});

describe('groupColor', () => {
  it('carries the colours of the preset', () => {
    const colours = Object.fromEntries((def.groups ?? []).map((g) => [g.shortName, groupColor(def, g.id)]));
    expect(colours.MCU).toBe('#ef4444');
    expect(colours.Netflix).toBe('#e50914');
    expect(colours['Marvel TV'].toLowerCase()).toBe('#a855f7');
    expect(colours.FOX.toLowerCase()).toBe('#e3d51b');
    expect(Object.keys(colours)).toHaveLength(7);
  });
  it('is neutral for an unknown group', () => {
    expect(groupColor(def, 'nope')).toBe('#9c9c9c');
  });
});

describe('resolveHint with a season range', () => {
  const ranged: UniverseDef = {
    id: 'r', name: 'R', version: 1,
    groups: [{ id: 'g', name: 'G', shortName: 'G', color: '#123456', sections: [{ id: 's', items: [
      { id: 'tv:6:s1', kind: 'season', tmdb: { type: 'tv', id: 6 }, season: 1, title: 'A', year: 2000 },
      { id: 'tv:6:s3', kind: 'season', tmdb: { type: 'tv', id: 6 }, season: 3, seasonTo: 5, title: 'A (S3-S5)', year: 2002 },
    ] }] }],
  };
  it('points a season inside the range at the range item', () => {
    expect(resolveHint('tv:6:s4', [ranged])?.id).toBe('tv:6:s3');
    expect(resolveHint('tv:6:s3', [ranged])?.id).toBe('tv:6:s3');
    expect(resolveHint('tv:6:s2', [ranged])).toBeNull();
    expect(resolveHint('tv:6', [ranged])?.id).toBe('tv:6:s1');
  });
});
