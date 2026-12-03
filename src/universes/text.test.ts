import { describe, expect, it } from 'vitest';
import en from '../../languages/en.json';
import cs from '../../languages/cs.json';
import { UNIVERSES } from './registry';
import { groupsOf } from './groups';
import { localizeUniverse, workTitle } from './text';
import type { UniverseDef, UniverseItem } from './types';

const texts: Record<string, Record<string, unknown>> = { en, cs };

/** Every key a shipped universe needs: its name, its groups' names and short names, its named sections. */
function keysOf(def: UniverseDef): string[] {
  const keys = [`universe.${def.id}.name`];
  for (const g of def.groups ?? []) {
    keys.push(`universe.${def.id}.group.${g.id}.name`, `universe.${def.id}.group.${g.id}.short`);
  }
  for (const g of groupsOf(def)) {
    for (const s of g.sections) if (s.name) keys.push(`universe.${def.id}.section.${s.id}`);
  }
  return keys;
}

describe('universe texts in the language files', () => {
  for (const code of ['en', 'cs']) {
    it(`${code} names every universe, group and section, and has nothing left over`, () => {
      const needed = UNIVERSES.flatMap(keysOf).sort();
      const have = Object.keys(texts[code]).filter((k) => k.startsWith('universe.')).sort();
      expect(have).toEqual(needed);
    });
  }

  it('Marvel has FOX and Sony tabs in both languages', () => {
    for (const code of ['en', 'cs']) {
      expect(texts[code]['universe.marvel.group.fox-marvel-cinematic-universe.short']).toBe('FOX');
      expect(texts[code]['universe.marvel.group.sonys-spider-man-universe.short']).toBe('Sony');
    }
  });
});

describe('localizeUniverse', () => {
  const def: UniverseDef = {
    id: 'u',
    name: 'Fallback',
    version: 1,
    groups: [{ id: 'g', name: 'G', shortName: 'Gs', color: '#fff', sections: [{ id: 's', name: 'S', items: [] }, { id: 'bare', items: [] }] }],
  };

  it('uses the language file text where there is one', () => {
    const lookup = (k: string) => ({ 'universe.u.name': 'Un', 'universe.u.group.g.short': 'Short', 'universe.u.section.s': 'Sec' })[k];
    const out = localizeUniverse(def, lookup);
    expect(out.name).toBe('Un');
    expect(out.groups?.[0].name).toBe('G');
    expect(out.groups?.[0].shortName).toBe('Short');
    expect(out.groups?.[0].sections[0].name).toBe('Sec');
    expect(out.groups?.[0].sections[1].name).toBeUndefined();
  });

  it('falls back to the names in the definition (a universe the user made has no translation)', () => {
    expect(localizeUniverse(def, () => undefined)).toEqual(def);
  });

  it('localizes the sections of a flat universe and leaves the original untouched', () => {
    const flat: UniverseDef = { id: 'f', name: 'F', version: 1, sections: [{ id: 's', name: 'S', items: [] }] };
    const out = localizeUniverse(flat, (k) => (k === 'universe.f.section.s' ? 'Sekce' : undefined));
    expect(out.sections?.[0].name).toBe('Sekce');
    expect(flat.sections?.[0].name).toBe('S');
  });
});

describe('workTitle', () => {
  const item = (kind: UniverseItem['kind']): UniverseItem => ({
    id: 'movie:1', kind, tmdb: { type: 'movie', id: 1 }, title: 'Preset', year: null,
  });
  it('prefers the stored title and falls back to the preset, for a season item too', () => {
    expect(workTitle(item('movie'), { title: 'Stored' })).toBe('Stored');
    expect(workTitle(item('movie'), null)).toBe('Preset');
    expect(workTitle(item('season'), { title: 'Series' })).toBe('Series');
    expect(workTitle(item('season'), undefined)).toBe('Preset');
  });
});
