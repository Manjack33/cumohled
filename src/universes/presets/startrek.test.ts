import { describe, expect, it } from 'vitest';
import { allItems, validateUniverse } from '../ids';
import { resolveHint } from '../groups';
import { UNIVERSES } from '../registry';
import startrek from '../../../universes/startrek.json';

describe('Star Trek preset', () => {
  const def = validateUniverse(startrek);
  const items = allItems(def);
  const groups = def.groups ?? [];

  it('has no logo path and no logo background (logos are optional files in logos/)', () => {
    expect('logo' in startrek).toBe(false);
    expect('logoBackground' in startrek).toBe(false);
  });

  it('is registered next to Marvel and Star Wars', () => {
    expect(UNIVERSES.map((u) => u.id)).toContain('startrek');
  });

  it('has Kelvin and the four centuries with distinct colours', () => {
    expect(groups.map((g) => g.id)).toEqual(['kelvin', 'century-22', 'century-23', 'century-24', 'century-32']);
    const colors = groups.map((g) => g.color);
    expect(new Set(colors).size).toBe(colors.length);
    for (const c of colors) expect(c).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('has a heading-less single section, except two sections (main and extras) in the extras of the 23rd and 24th century', () => {
    for (const g of groups) {
      if (g.id === 'century-23' || g.id === 'century-24') {
        expect(g.sections.map((s) => s.name)).toEqual(['Main story', 'Extras']);
      } else {
        expect(g.sections.map((s) => s.name)).toEqual(['']);
      }
    }
  });

  it('derives ids from TMDB and keeps them unique (Discovery appears twice as a range)', () => {
    for (const g of groups) {
      const ids = g.sections.flatMap((s) => s.items.map((i) => i.id));
      expect(new Set(ids).size).toBe(ids.length);
    }
    for (const it of items) {
      const base = `${it.tmdb.type}:${it.tmdb.id}`;
      expect(it.id).toBe(it.kind === 'season' ? `${base}:s${it.season}` : base);
    }
    const dis = items.filter((i) => i.tmdb.id === 67198);
    expect(dis.map((i) => [i.id, i.season, i.seasonTo])).toEqual([
      ['tv:67198:s1', 1, 2],
      ['tv:67198:s3', 3, 5],
    ]);
  });

  it('resolves every hint to an item of the preset', () => {
    for (const it of items) {
      for (const list of Object.values(it.hints ?? {})) {
        for (const id of list ?? []) expect(resolveHint(id, [def]), `${it.id} -> ${id}`).not.toBeNull();
      }
    }
  });

  it('puts Picard with TNG, Section 31 and Short Treks in the extras, and leaves Continues out', () => {
    const g24 = groups.find((g) => g.id === 'century-24')!;
    const ids = (s: number) => g24.sections[s].items.map((i) => i.id);
    expect(ids(0)).toContain('tv:655');
    expect(ids(0)).toContain('tv:85949');
    expect(ids(1)).toEqual(['movie:1114894']);
    const g23 = groups.find((g) => g.id === 'century-23')!;
    expect(g23.sections[1].items.map((i) => i.id)).toEqual(['movie:1143894', 'tv:82491', 'tv:1992']);
    expect(items.some((i) => /continues/i.test(i.title))).toBe(false);
  });

  it('makes the Lower Decks and Prodigy hints optional only', () => {
    for (const id of ['tv:85948', 'tv:106393']) {
      const it = items.find((i) => i.id === id)!;
      expect(it.hints?.required).toBeUndefined();
      expect(it.hints?.optional?.length).toBeGreaterThan(0);
    }
  });
});
