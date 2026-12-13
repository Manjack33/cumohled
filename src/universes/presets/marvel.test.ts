import { describe, expect, it } from 'vitest';
import { allItems, validateUniverse } from '../ids';
import marvel from '../../../universes/marvel.json';

describe('Marvel preset', () => {
  const def = validateUniverse(marvel);

  it('has the nine groups with short names and colours', () => {
    expect(def.id).toBe('marvel');
    expect(def.groups?.map((g) => g.shortName)).toEqual(['MCU', 'Marvel TV', 'Netflix', 'FOX', 'Sony', 'Columbia', 'Blade', 'Fox Daredevil', 'F4']);
    expect(def.groups?.[0]?.color).toBe('#ef4444');
    for (const g of def.groups ?? []) expect(g.color).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('keeps item ids unique within each group', () => {
    for (const g of def.groups ?? []) {
      const ids = g.sections.flatMap((s) => s.items.map((i) => i.id));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('derives item ids from TMDB and keeps seasons consistent', () => {
    for (const it of allItems(def)) {
      const base = `${it.tmdb.type}:${it.tmdb.id}`;
      expect(it.id).toBe(it.kind === 'season' ? `${base}:s${it.season}` : base);
    }
  });

  it('points every hint at an item present in the preset', () => {
    const present = new Set(allItems(def).map((i) => i.id));
    for (const it of allItems(def)) {
      for (const list of Object.values(it.hints ?? {})) {
        for (const id of list ?? []) expect(present.has(id), `${it.id} -> ${id}`).toBe(true);
      }
    }
  });

  it("lists X-Men '97 as a whole show under Marvel TV, Other", () => {
    const other = def.groups
      ?.find((g) => g.id === 'marvel-television')
      ?.sections.find((s) => s.id === 'marvel-television-other');
    expect(other?.items.find((i) => i.id === 'tv:138502')).toEqual({
      id: 'tv:138502',
      kind: 'show',
      tmdb: { type: 'tv', id: 138502 },
      title: "X-Men '97",
      year: 2024,
    });
  });

  // Raised with every work added: a universe opened before fetches again.
  it('is at version 2', () => {
    expect(def.version).toBe(2);
  });
});
