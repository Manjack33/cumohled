import { describe, expect, it } from 'vitest';
import { allItems, coversSeason, itemId, validateUniverse } from './ids';
import type { UniverseItem } from './types';

function item(id: string, extra: Partial<UniverseItem> = {}): UniverseItem {
  return { id, kind: 'movie', tmdb: { type: 'movie', id: 1 }, title: id, year: 2000, ...extra };
}

describe('itemId', () => {
  it('builds ids from TMDB refs', () => {
    expect(itemId({ type: 'movie', id: 1726 })).toBe('movie:1726');
    expect(itemId({ type: 'tv', id: 84958 })).toBe('tv:84958');
    expect(itemId({ type: 'tv', id: 84958 }, 2)).toBe('tv:84958:s2');
  });
});

describe('validateUniverse', () => {
  const group = (id: string, items: UniverseItem[]) => ({
    id, name: id, shortName: id, color: '#fff', sections: [{ id: 's', name: 's', items }],
  });

  it('accepts a valid grouped definition', () => {
    const def = { id: 'u', name: 'U', version: 1, groups: [group('g', [item('movie:1')])] };
    expect(validateUniverse(def).id).toBe('u');
  });

  it('rejects groups and sections together', () => {
    const def = { id: 'u', name: 'U', version: 1, groups: [], sections: [] };
    expect(() => validateUniverse(def)).toThrow(/groups or sections/);
  });

  it('rejects duplicate item ids within a group', () => {
    const def = { id: 'u', name: 'U', version: 1, groups: [group('g', [item('movie:1'), item('movie:1')])] };
    expect(() => validateUniverse(def)).toThrow(/duplicate item id movie:1/);
  });

  it('allows the same item in two groups', () => {
    const def = { id: 'u', name: 'U', version: 1, groups: [group('a', [item('movie:1')]), group('b', [item('movie:1')])] };
    expect(() => validateUniverse(def)).not.toThrow();
  });

  it('rejects a season item without season number', () => {
    const bad = item('tv:2:s1', { kind: 'season', tmdb: { type: 'tv', id: 2 } });
    const def = { id: 'u', name: 'U', version: 1, sections: [{ id: 's', name: 's', items: [bad] }] };
    expect(() => validateUniverse(def)).toThrow(/season/);
  });

  it('accepts a poster that is absent, null or a file name, and nothing that leads elsewhere', () => {
    const def = { id: 'u', name: 'U', version: 1, sections: [] };
    for (const poster of [undefined, null, 'u.svg', 'u-1_a.jpeg', 'u.jpg', 'u.webp', 'u.png']) {
      expect(() => validateUniverse({ ...def, poster }), String(poster)).not.toThrow();
    }
    for (const poster of ['', '../x.png', 'a/b.png', 'u.gif', 'u.PNG', 'u', '.png', 'a.b.png', 3]) {
      expect(() => validateUniverse({ ...def, poster }), String(poster)).toThrow(/poster/);
    }
  });

  it('rejects non-objects', () => {
    expect(() => validateUniverse(null)).toThrow();
  });
});

describe('allItems', () => {
  it('keeps group, section and item order', () => {
    const def = validateUniverse({
      id: 'u', name: 'U', version: 1,
      groups: [
        { id: 'a', name: 'a', shortName: 'a', color: '#fff', sections: [
          { id: 's1', name: 's1', items: [item('movie:1'), item('movie:2')] },
          { id: 's2', name: 's2', items: [item('movie:3')] },
        ] },
        { id: 'b', name: 'b', shortName: 'b', color: '#000', sections: [
          { id: 's3', name: 's3', items: [item('movie:4')] },
        ] },
      ],
    });
    expect(allItems(def).map((i) => i.id)).toEqual(['movie:1', 'movie:2', 'movie:3', 'movie:4']);
  });

  it('handles flat sections', () => {
    const def = validateUniverse({ id: 'u', name: 'U', version: 1, sections: [{ id: 's', name: 's', items: [item('movie:9')] }] });
    expect(allItems(def).map((i) => i.id)).toEqual(['movie:9']);
  });
});

describe('season ranges and section names', () => {
  const tvSeason = (extra: Partial<UniverseItem>): UniverseItem => ({
    id: 'tv:7:s3', kind: 'season', tmdb: { type: 'tv', id: 7 }, season: 3, title: 'Show (S3-S5)', year: 2020, ...extra,
  });
  const flat = (sections: unknown[]) => ({ id: 'u', name: 'U', version: 1, sections });

  it('accepts a range and a single-season range', () => {
    expect(() => validateUniverse(flat([{ id: 's', name: 'n', items: [tvSeason({ seasonTo: 5 })] }]))).not.toThrow();
    expect(() => validateUniverse(flat([{ id: 's', name: 'n', items: [tvSeason({ seasonTo: 3 })] }]))).not.toThrow();
  });

  it('rejects seasonTo below season, non-integer, on non-seasons and on movies', () => {
    const bad = (i: UniverseItem) => () => validateUniverse(flat([{ id: 's', name: 'n', items: [i] }]));
    expect(bad(tvSeason({ seasonTo: 2 }))).toThrow(/seasonTo/);
    expect(bad(tvSeason({ seasonTo: 4.5 }))).toThrow(/seasonTo/);
    expect(bad(item('movie:1', { seasonTo: 2 }))).toThrow(/season/);
    expect(bad(tvSeason({ tmdb: { type: 'movie', id: 7 }, seasonTo: 5 }))).toThrow(/not a series/);
  });

  it('keeps ids unique: a range and its first season share an id', () => {
    const items = [tvSeason({ seasonTo: 5 }), tvSeason({})];
    expect(() => validateUniverse(flat([{ id: 's', name: 'n', items }]))).toThrow(/duplicate/);
  });

  it('allows an empty or missing name only for the single section of a group', () => {
    expect(() => validateUniverse(flat([{ id: 's', name: '', items: [item('movie:1')] }]))).not.toThrow();
    expect(() => validateUniverse(flat([{ id: 's', items: [item('movie:1')] }]))).not.toThrow();
    const two = [{ id: 'a', name: '', items: [item('movie:1')] }, { id: 'b', name: 'B', items: [item('movie:2')] }];
    expect(() => validateUniverse(flat(two))).toThrow(/section name/);
  });
});

describe('order and logoId', () => {
  const def = (more: object) => () => validateUniverse({ id: 'a', name: 'A', version: 1, sections: [], ...more });

  it('are optional: a number, and a universe id', () => {
    expect(def({ order: 2, logoId: 'marvel' })).not.toThrow();
    expect(def({ order: '2' })).toThrow(/order/);
    expect(def({ logoId: '../x' })).toThrow(/logoId/);
    expect(def({ logoId: 5 })).toThrow(/logoId/);
  });
});

describe('coversSeason', () => {
  it('covers the range, or just its own season', () => {
    const r: UniverseItem = { id: 'tv:7:s3', kind: 'season', tmdb: { type: 'tv', id: 7 }, season: 3, seasonTo: 5, title: 'x', year: null };
    expect([2, 3, 4, 5, 6].map((n) => coversSeason(r, n))).toEqual([false, true, true, true, false]);
    expect(coversSeason({ ...r, seasonTo: undefined }, 4)).toBe(false);
    expect(coversSeason(item('movie:1'), 1)).toBe(false);
  });
});
