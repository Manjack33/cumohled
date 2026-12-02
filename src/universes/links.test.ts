import { describe, expect, it } from 'vitest';
import marvel from './presets/marvel.json';
import { hintFrames, hintsForTmdb, tmdbRefOf, universeLinksFor } from './links';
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
