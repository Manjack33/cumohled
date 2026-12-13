import { describe, expect, it } from 'vitest';
import { allItems, validateUniverse } from '../ids';
import { resolveHint } from '../groups';
import { computeStates } from '../state';
import type { Title } from '../../ui/api';
import { UNIVERSES } from '../registry';
import starwars from '../../../universes/starwars.json';

describe('Star Wars preset', () => {
  const def = validateUniverse(starwars);
  const items = allItems(def);
  const byId = new Map(items.map((i) => [i.id, i]));

  it('has a logo background colour but no logo path (logos are optional files in logos/)', () => {
    expect('logo' in starwars).toBe(false);
    expect(starwars.logoBackground).toBe('#000000');
  });

  it('is registered next to Marvel', () => {
    expect(UNIVERSES.map((u) => u.id)).toEqual(['marvel', 'starwars', 'startrek', 'u-mxa8dxfv-1']);
  });

  it('has the seven era groups with distinct colours', () => {
    expect(def.groups?.map((g) => g.id)).toEqual([
      'high-republic',
      'prequels',
      'empire',
      'original',
      'new-republic',
      'first-order',
      'outside',
    ]);
    const colors = (def.groups ?? []).map((g) => g.color);
    expect(new Set(colors).size).toBe(colors.length);
    for (const c of colors) expect(c).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('lists every work once and derives ids from TMDB', () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const it of items) {
      const base = `${it.tmdb.type}:${it.tmdb.id}`;
      expect(it.id).toBe(it.kind === 'season' ? `${base}:s${it.season}` : base);
    }
  });

  it('resolves every hint to an item of the preset', () => {
    for (const it of items) {
      for (const list of Object.values(it.hints ?? {})) {
        for (const id of list ?? []) expect(resolveHint(id, [def]), `${it.id} -> ${id}`).not.toBeNull();
      }
    }
  });

  it('keeps the Clone Wars film, the series and the 2003 Legends series apart', () => {
    expect(byId.get('movie:12180')?.kind).toBe('movie');
    expect(byId.has('tv:4194')).toBe(false);
    expect(items.filter((i) => i.tmdb.id === 4194).map((i) => [i.id, i.season, i.seasonTo])).toEqual([
      ['tv:4194:s1', 1, 6],
      ['tv:4194:s7', 7, undefined],
    ]);
    expect(items.some((i) => i.tmdb.id === 3122)).toBe(false);
  });

  it('does not mix the Clone Wars film and series when matching the library', () => {
    const title = (id: number, kind: 'movie' | 'series', providerId: string): Title =>
      ({ id, kind, provider: 'tmdb', provider_id: providerId, file_count: 1, title: `T${id}` }) as Title;
    const onlyFilm = computeStates(items, [title(1, 'movie', '12180')]);
    expect(onlyFilm.get('movie:12180')).toEqual({ kind: 'owned', titleId: 1 });
    expect(onlyFilm.get('tv:4194:s1')).toEqual({ kind: 'missing' });
    const onlySeries = computeStates(items, [title(2, 'series', '4194')]);
    expect(onlySeries.get('movie:12180')).toEqual({ kind: 'missing' });
    expect(onlySeries.get('tv:4194:s7')).toEqual({ kind: 'owned', titleId: 2 });
  });

  it('merges the seasons that follow each other, and leaves the parted ones apart', () => {
    expect(items.filter((i) => i.seasonTo !== undefined).map((i) => [i.id, i.season, i.seasonTo])).toEqual([
      ['tv:4194:s1', 1, 6],
      ['tv:105971:s1', 1, 3],
      ['tv:83867:s1', 1, 2],
      ['tv:60554:s1', 1, 4],
      ['tv:79093:s1', 1, 2],
    ]);
    for (const id of ['tv:82856:s1', 'tv:82856:s2', 'tv:82856:s3', 'tv:114461:s1', 'tv:114461:s2']) expect(byId.get(id)?.seasonTo).toBeUndefined();
  });

  it('keeps the left-out works out', () => {
    // Tales of the Jedi (203085) is out for now, Rebels: Spark of Rebellion (287663) is a special of the Rebels series.
    for (const id of [203085, 287663, 3122]) expect(items.some((i) => i.tmdb.id === id)).toBe(false);
  });
});
