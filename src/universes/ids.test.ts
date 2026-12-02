import { describe, expect, it } from 'vitest';
import { allItems, itemId, validateUniverse } from './ids';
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
