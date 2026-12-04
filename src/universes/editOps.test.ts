import { describe, expect, it } from 'vitest';
import {
  UNASSIGNED,
  addGroup,
  addItems,
  addSection,
  deleteGroup,
  deleteSection,
  groupsHolding,
  linksOf,
  mergeSeries,
  moveByArrow,
  moveGroup,
  moveItem,
  moveSection,
  newId,
  newUniverse,
  removeItem,
  renameSection,
  setItemGroups,
  setLink,
  siblingsOf,
  splitSeries,
  strongestLink,
  toEditable,
  updateGroup,
  type Labels,
} from './editOps';
import { allItems, validateUniverse } from './ids';
import { UNIVERSES } from './registry';
import type { UniverseDef, UniverseGroup, UniverseItem, UniverseSection } from './types';

const labels: Labels = { unassigned: 'Unassigned', unassignedShort: 'Other', phase: (n) => `Phase ${n}` };

const movie = (id: number, hints?: UniverseItem['hints']): UniverseItem => ({
  id: `movie:${id}`,
  kind: 'movie',
  tmdb: { type: 'movie', id },
  title: `Movie ${id}`,
  year: 2000,
  ...(hints ? { hints } : {}),
});

const show = (id: number, hints?: UniverseItem['hints']): UniverseItem => ({
  id: `tv:${id}`,
  kind: 'show',
  tmdb: { type: 'tv', id },
  title: `Show ${id}`,
  year: 2010,
  ...(hints ? { hints } : {}),
});

const season = (id: number, from: number, to?: number, hints?: UniverseItem['hints']): UniverseItem => ({
  id: `tv:${id}:s${from}`,
  kind: 'season',
  tmdb: { type: 'tv', id },
  season: from,
  ...(to === undefined ? {} : { seasonTo: to }),
  title: `Show ${id}`,
  year: 2010 + from,
  ...(hints ? { hints } : {}),
});

const section = (id: string, items: UniverseItem[], name?: string): UniverseSection => ({
  id,
  ...(name === undefined ? {} : { name }),
  items,
});

const group = (id: string, sections: UniverseSection[]): UniverseGroup => ({
  id,
  name: id.toUpperCase(),
  shortName: id,
  color: '#123456',
  sections,
});

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

/** A frozen definition, so any operation that writes into its input throws. */
const universe = (...groups: UniverseGroup[]): UniverseDef => freeze({ id: 'u', name: 'U', version: 1, groups });

/** `group/section: ids` for every section, the shape most tests care about. */
const shape = (def: UniverseDef) =>
  (def.groups ?? []).flatMap((g) => g.sections.map((s) => `${g.id}/${s.id}: ${s.items.map((i) => i.id).join(' ')}`));

const find = (def: UniverseDef, groupId: string, itemId: string) =>
  def.groups
    ?.find((g) => g.id === groupId)
    ?.sections.flatMap((s) => s.items)
    .find((i) => i.id === itemId);

const valid = (def: UniverseDef) => {
  expect(() => validateUniverse(JSON.parse(JSON.stringify(def)))).not.toThrow();
  return def;
};

describe('toEditable', () => {
  it('turns a flat universe into one group with the universe id, keeping other fields', () => {
    const flat = freeze({ id: 'f', name: 'Flat', version: 1, poster: null, sections: [section('s', [movie(1)])] });
    const out = valid(toEditable(flat as UniverseDef));
    expect(out.sections).toBeUndefined();
    expect(out.groups?.map((g) => [g.id, g.name, g.shortName])).toEqual([['f', 'Flat', 'Flat']]);
    expect(shape(out)).toEqual(['f/s: movie:1']);
    expect((out as { poster?: unknown }).poster).toBeNull();
  });

  it('gives a flat universe without sections one to add into', () => {
    const out = valid(toEditable(freeze({ id: 'f', name: 'Flat', version: 1, sections: [] }) as UniverseDef));
    expect(out.groups?.[0].sections).toHaveLength(1);
  });

  it('returns a grouped universe as it is', () => {
    const def = universe(group('a', [section('s', [])]));
    expect(toEditable(def)).toBe(def);
  });

  it('lets an operation on a flat universe return a grouped one, and a no-op the input', () => {
    const flat = freeze({ id: 'f', name: 'Flat', version: 1, sections: [section('s', [movie(1)])] }) as UniverseDef;
    expect(removeItem(flat, 'movie:9')).toBe(flat);
    expect(shape(valid(removeItem(flat, 'movie:1')))).toEqual(['f/s: ']);
  });
});

describe('newUniverse and newId', () => {
  it('has one group with one unnamed phase', () => {
    const def = valid(newUniverse('u-1', { universe: 'New universe', group: 'Main', short: 'Main' }));
    expect(def.id).toBe('u-1');
    expect(def.name).toBe('New universe');
    expect(def.groups).toHaveLength(1);
    expect(def.groups?.[0].shortName).toBe('Main');
    expect(def.groups?.[0].sections).toHaveLength(1);
    expect(def.groups?.[0].sections[0].items).toEqual([]);
  });

  it('gives an id not taken', () => {
    expect(newId('group', [])).toBe('group-1');
    expect(newId('group', ['group-1', 'group-3'])).toBe('group-2');
  });
});

describe('moveItem', () => {
  const def = universe(group('a', [section('s1', [movie(1), movie(2)], 'One'), section('s2', [movie(3)], 'Two')]));

  it('moves to a place in another phase', () => {
    expect(shape(valid(moveItem(def, 'a', 'movie:1', { sectionId: 's2', index: 1 })))).toEqual([
      'a/s1: movie:2',
      'a/s2: movie:3 movie:1',
    ]);
  });

  it('clips the index', () => {
    expect(shape(moveItem(def, 'a', 'movie:3', { sectionId: 's1', index: 99 }))[0]).toBe('a/s1: movie:1 movie:2 movie:3');
  });

  it('returns the input for no move or an unknown target', () => {
    expect(moveItem(def, 'a', 'movie:1', { sectionId: 's1', index: 0 })).toBe(def);
    expect(moveItem(def, 'a', 'movie:1', { sectionId: 'x', index: 0 })).toBe(def);
    expect(moveItem(def, 'x', 'movie:1', { sectionId: 's1', index: 0 })).toBe(def);
    expect(moveItem(def, 'a', 'movie:9', { sectionId: 's1', index: 0 })).toBe(def);
  });
});

describe('moveByArrow', () => {
  const def = universe(
    group('a', [
      section('s1', [movie(1), movie(2), movie(3), movie(4), movie(5)], 'One'),
      section('s2', [], 'Two'),
      section('s3', [movie(6), movie(7)], 'Three'),
    ])
  );
  const go = (id: number, arrow: 'up' | 'down' | 'left' | 'right', from = def) =>
    valid(moveByArrow(from, 'a', `movie:${id}`, arrow, 3));

  it('keeps the first at the left edge and the last at the right edge', () => {
    expect(go(1, 'left')).toBe(def);
    expect(go(7, 'right')).toBe(def);
  });

  it('moves one place left and right', () => {
    expect(shape(go(2, 'left'))[0]).toBe('a/s1: movie:2 movie:1 movie:3 movie:4 movie:5');
    expect(shape(go(2, 'right'))[0]).toBe('a/s1: movie:1 movie:3 movie:2 movie:4 movie:5');
  });

  it('crosses into an empty phase and on', () => {
    const right = go(5, 'right');
    expect(shape(right)).toEqual(['a/s1: movie:1 movie:2 movie:3 movie:4', 'a/s2: movie:5', 'a/s3: movie:6 movie:7']);
    expect(shape(go(5, 'right', right))[2]).toBe('a/s3: movie:5 movie:6 movie:7');
    const left = go(6, 'left');
    expect(shape(left)[1]).toBe('a/s2: movie:6');
    expect(shape(go(6, 'left', left))[0]).toBe('a/s1: movie:1 movie:2 movie:3 movie:4 movie:5 movie:6');
  });

  it('moves a row within a phase', () => {
    expect(shape(go(4, 'up'))[0]).toBe('a/s1: movie:4 movie:1 movie:2 movie:3 movie:5');
    expect(shape(go(1, 'down'))[0]).toBe('a/s1: movie:2 movie:3 movie:4 movie:1 movie:5');
  });

  it('goes to the end when the row below does not reach the column', () => {
    expect(shape(go(3, 'down'))[0]).toBe('a/s1: movie:1 movie:2 movie:4 movie:5 movie:3');
  });

  it('goes from the last row to the same column of the next phase, clipped', () => {
    expect(shape(go(5, 'down'))).toEqual(['a/s1: movie:1 movie:2 movie:3 movie:4', 'a/s2: movie:5', 'a/s3: movie:6 movie:7']);
  });

  it('goes from the first row to the same column in the last row of the previous phase', () => {
    const two = universe(
      group('a', [section('s1', [movie(1), movie(2), movie(3), movie(4), movie(5)], 'One'), section('s2', [movie(6), movie(7)], 'Two')])
    );
    expect(shape(go(6, 'up', two))).toEqual(['a/s1: movie:1 movie:2 movie:3 movie:6 movie:4 movie:5', 'a/s2: movie:7']);
    expect(shape(go(7, 'up', two))[0]).toBe('a/s1: movie:1 movie:2 movie:3 movie:4 movie:7 movie:5');
  });

  it('stays at the top of the first and the bottom of the last phase', () => {
    expect(go(2, 'up')).toBe(def);
    expect(go(7, 'down')).toBe(def);
  });

  it('loses nothing whatever is pressed', () => {
    let at = def;
    for (const arrow of ['up', 'right', 'down', 'down', 'down', 'down', 'left', 'up', 'up', 'up', 'up'] as const) {
      at = go(3, arrow, at);
      expect(allItems(at).map((i) => i.id).sort()).toEqual(allItems(def).map((i) => i.id).sort());
    }
  });
});

describe('addItems', () => {
  const def = universe(
    group('a', [section('s', [movie(1)])]),
    group('b', [section('t', [movie(2, { required: ['movie:1'] })])])
  );

  it('adds to the end and skips what the group holds', () => {
    expect(shape(valid(addItems(def, 'a', 's', [movie(1), movie(3), movie(3)])))[0]).toBe('a/s: movie:1 movie:3');
    expect(addItems(def, 'a', 's', [movie(1)])).toBe(def);
    expect(addItems(def, 'a', 'x', [movie(3)])).toBe(def);
    expect(addItems(def, 'a', 's', [])).toBe(def);
  });

  it('copies a work of another group with its hints', () => {
    const out = valid(addItems(def, 'a', 's', [movie(2)]));
    expect(find(out, 'a', 'movie:2')?.hints).toEqual({ required: ['movie:1'] });
    expect(groupsHolding(out, 'movie:2')).toEqual(['a', 'b']);
  });

  it('takes an added work out of unassigned', () => {
    const loose = universe(group('a', [section('s', [])]), group(UNASSIGNED, [section('unassigned-1', [movie(1)])]));
    const out = valid(addItems(loose, 'a', 's', [movie(1)]));
    expect(shape(out)).toEqual(['a/s: movie:1']);
  });

  it('does not put into unassigned a work a group holds', () => {
    const loose = universe(group('a', [section('s', [movie(1)])]), group(UNASSIGNED, [section('unassigned-1', [movie(2)])]));
    expect(addItems(loose, UNASSIGNED, 'unassigned-1', [movie(1)])).toBe(loose);
  });
});

describe('removeItem', () => {
  const def = universe(
    group('a', [section('s', [movie(1), movie(2, { required: ['movie:1'], references: ['movie:999'] })])]),
    group('b', [section('t', [movie(1), movie(3, { optional: ['movie:1'] })])])
  );

  it('removes every occurrence and the hints to it, keeping hints that never resolved here', () => {
    const out = valid(removeItem(def, 'movie:1'));
    expect(shape(out)).toEqual(['a/s: movie:2', 'b/t: movie:3']);
    expect(find(out, 'a', 'movie:2')?.hints).toEqual({ references: ['movie:999'] });
    expect(find(out, 'b', 'movie:3')?.hints).toBeUndefined();
  });

  it('keeps a series hint that another season still answers', () => {
    const two = universe(group('a', [section('s', [season(9, 1), season(9, 2), movie(1, { required: ['tv:9'] })])]));
    expect(find(removeItem(two, 'tv:9:s1'), 'a', 'movie:1')?.hints).toEqual({ required: ['tv:9'] });
    expect(find(removeItem(removeItem(two, 'tv:9:s1'), 'tv:9:s2'), 'a', 'movie:1')?.hints).toBeUndefined();
  });

  it('returns the input for an unknown id', () => {
    expect(removeItem(def, 'movie:9')).toBe(def);
  });
});

describe('setItemGroups', () => {
  const def = universe(
    group('a', [section('s', [movie(1, { required: ['movie:2'] }), movie(2)])]),
    group('b', [section('t1', [], 'One'), section('t2', [movie(3)], 'Two')])
  );

  it('lists the groups holding a work', () => {
    expect(groupsHolding(def, 'movie:1')).toEqual(['a']);
    expect(groupsHolding(def, 'movie:9')).toEqual([]);
  });

  it('puts a newly ticked group at the end of its last phase', () => {
    const out = valid(setItemGroups(def, 'movie:1', ['a', 'b'], labels));
    expect(shape(out)).toEqual(['a/s: movie:1 movie:2', 'b/t1: ', 'b/t2: movie:3 movie:1']);
    expect(find(out, 'b', 'movie:1')?.hints).toEqual({ required: ['movie:2'] });
  });

  it('moves a work with no group to unassigned, made at the end', () => {
    const out = valid(setItemGroups(def, 'movie:1', [], labels));
    expect(shape(out)).toEqual(['a/s: movie:2', 'b/t1: ', 'b/t2: movie:3', 'unassigned/unassigned-1: movie:1']);
    const made = out.groups?.[out.groups.length - 1];
    expect([made?.id, made?.name, made?.shortName]).toEqual([UNASSIGNED, 'Unassigned', 'Other']);
    expect(made?.sections[0].name).toBeUndefined();
    expect(find(out, UNASSIGNED, 'movie:1')?.hints).toEqual({ required: ['movie:2'] });
  });

  it('drops unassigned once empty, and does not keep it beside a real group', () => {
    const loose = setItemGroups(def, 'movie:1', [], labels);
    expect(shape(valid(setItemGroups(loose, 'movie:1', [UNASSIGNED, 'a'], labels)))).toEqual([
      'a/s: movie:2 movie:1',
      'b/t1: ',
      'b/t2: movie:3',
    ]);
  });

  it('returns the input when nothing changes or no named group exists', () => {
    expect(setItemGroups(def, 'movie:1', ['a'], labels)).toBe(def);
    expect(setItemGroups(def, 'movie:9', ['a'], labels)).toBe(def);
    expect(setItemGroups(def, 'movie:1', ['nope'], labels)).toBe(def);
    const loose = setItemGroups(def, 'movie:1', [], labels);
    expect(setItemGroups(loose, 'movie:1', [], labels)).toBe(loose);
  });
});

describe('groups', () => {
  const def = universe(group('a', [section('s', [movie(1), movie(2)])]), group('b', [section('t', [movie(2)])]));

  it('adds a group with an empty phase and an unused id', () => {
    const out = valid(addGroup(def, 'New', 'N', '#ff0000'));
    const made = out.groups?.[2];
    expect([made?.name, made?.shortName, made?.color]).toEqual(['New', 'N', '#ff0000']);
    expect(new Set(out.groups?.map((g) => g.id)).size).toBe(3);
    expect(made?.sections).toHaveLength(1);
    expect(addGroup(def, ' ', 'N', '#ff0000')).toBe(def);
    expect(addGroup(def, 'New', '', '#ff0000')).toBe(def);
  });

  it('adds a group before a trailing unassigned', () => {
    const loose = setItemGroups(def, 'movie:1', [], labels);
    expect(addGroup(loose, 'New', 'N', '#ff0000').groups?.slice(-1)[0].id).toBe(UNASSIGNED);
  });

  it('updates name, short name and colour, refusing empty ones', () => {
    const out = valid(updateGroup(def, 'a', { name: 'Alpha ', color: '#000000' }));
    expect([out.groups?.[0].name, out.groups?.[0].shortName, out.groups?.[0].color]).toEqual(['Alpha ', 'a', '#000000']);
    expect(updateGroup(def, 'a', { name: '  ' })).toBe(def);
    expect(updateGroup(def, 'a', { shortName: '', color: '#000000' })).toBe(def);
    expect(updateGroup(def, 'a', { name: 'A' })).toBe(def);
    expect(updateGroup(def, 'x', { name: 'X' })).toBe(def);
  });

  it('moves a group', () => {
    expect(valid(moveGroup(def, 'b', 0)).groups?.map((g) => g.id)).toEqual(['b', 'a']);
    expect(moveGroup(def, 'a', -5)).toBe(def);
    expect(moveGroup(def, 'b', 9)).toBe(def);
    expect(moveGroup(def, 'x', 0)).toBe(def);
  });

  it('deletes a group, sending only works held nowhere else to unassigned', () => {
    const out = valid(deleteGroup(def, 'a', labels));
    expect(shape(out)).toEqual(['b/t: movie:2', 'unassigned/unassigned-1: movie:1']);
  });

  it('deletes the last group with works into unassigned, but not an empty last one or unassigned with works', () => {
    const one = universe(group('a', [section('s', [movie(1)])]));
    const out = valid(deleteGroup(one, 'a', labels));
    expect(shape(out)).toEqual(['unassigned/unassigned-1: movie:1']);
    expect(deleteGroup(out, UNASSIGNED, labels)).toBe(out);
    const empty = universe(group('a', [section('s', [])]));
    expect(deleteGroup(empty, 'a', labels)).toBe(empty);
  });

  it('keeps an emptied unassigned only while it is the sole group', () => {
    const one = universe(group('a', [section('s', [movie(1)])]));
    const bare = valid(removeItem(deleteGroup(one, 'a', labels), 'movie:1'));
    expect(bare.groups?.map((g) => g.id)).toEqual([UNASSIGNED]);
    expect(valid(addGroup(bare, 'New', 'N', '#ff0000')).groups?.map((g) => g.name)).toEqual(['New']);
  });
});

describe('phases', () => {
  const def = universe(group('a', [section('s', [movie(1)])]), group('b', [section('t', [movie(2)])]));
  const two = universe(
    group('a', [section('s1', [movie(1), movie(2)], 'One'), section('s2', [movie(3)], 'Two')]),
    group('b', [section('t', [movie(2)])])
  );

  it('names the lone unnamed phase when a second is added', () => {
    const out = valid(addSection(def, 'a', labels));
    expect(out.groups?.[0].sections.map((s) => s.name)).toEqual(['Phase 1', 'Phase 2']);
    const third = valid(addSection(out, 'a', labels));
    expect(third.groups?.[0].sections.map((s) => s.name)).toEqual(['Phase 1', 'Phase 2', 'Phase 3']);
    const ids = third.groups?.flatMap((g) => g.sections.map((s) => s.id)) ?? [];
    expect(new Set(ids).size).toBe(ids.length);
    expect(addSection(def, 'x', labels)).toBe(def);
  });

  it('keeps the name of a lone named phase', () => {
    const named = universe(group('a', [section('s', [], 'Mine')]));
    expect(addSection(named, 'a', labels).groups?.[0].sections.map((s) => s.name)).toEqual(['Mine', 'Phase 2']);
  });

  it('renames a phase; only a lone one may lose its name', () => {
    expect(valid(renameSection(two, 'a', 's1', 'First')).groups?.[0].sections[0].name).toBe('First');
    expect(renameSection(two, 'a', 's1', ' ')).toBe(two);
    expect(renameSection(two, 'a', 's1', 'One')).toBe(two);
    expect(renameSection(two, 'a', 'x', 'First')).toBe(two);
    expect(renameSection(def, 'a', 's', '')).toBe(def);
    const named = renameSection(def, 'a', 's', 'Mine');
    expect(valid(renameSection(named, 'a', 's', '')).groups?.[0].sections[0]).not.toHaveProperty('name');
  });

  it('moves a phase', () => {
    expect(valid(moveSection(two, 'a', 's2', -1)).groups?.[0].sections.map((s) => s.id)).toEqual(['s2', 's1']);
    expect(moveSection(two, 'a', 's1', -1)).toBe(two);
    expect(moveSection(two, 'a', 's2', 1)).toBe(two);
    expect(moveSection(two, 'a', 'x', 1)).toBe(two);
  });

  it('deletes a phase, sending only works held nowhere else to unassigned', () => {
    expect(shape(valid(deleteSection(two, 'a', 's1', labels)))).toEqual([
      'a/s2: movie:3',
      'b/t: movie:2',
      'unassigned/unassigned-1: movie:1',
    ]);
    expect(deleteSection(def, 'a', 's', labels)).toBe(def);
  });

  it('keeps works of a phase deleted inside unassigned', () => {
    const loose = universe(
      group('a', [section('s', [])]),
      group(UNASSIGNED, [section('u1', [movie(1)], 'One'), section('u2', [movie(2)], 'Two')])
    );
    expect(shape(valid(deleteSection(loose, UNASSIGNED, 'u2', labels)))[1]).toBe('unassigned/u1: movie:1 movie:2');
  });
});

describe('splitSeries', () => {
  const def = universe(
    group('a', [section('s', [movie(1), show(9, { required: ['movie:1'] }), movie(2, { required: ['tv:9'] })])]),
    group('b', [section('t', [show(9, { required: ['movie:1'] })])])
  );

  it('splits into runs before, chosen and after, in every group', () => {
    const out = valid(splitSeries(def, 'tv:9', [1, 2, 3, 4], [2, 3]));
    expect(shape(out)).toEqual(['a/s: movie:1 tv:9:s1 tv:9:s2 tv:9:s4 movie:2', 'b/t: tv:9:s1 tv:9:s2 tv:9:s4']);
    for (const g of ['a', 'b']) {
      expect(find(out, g, 'tv:9:s1')).toMatchObject({ kind: 'season', season: 1, title: 'Show 9' });
      expect(find(out, g, 'tv:9:s1')).not.toHaveProperty('seasonTo');
      expect(find(out, g, 'tv:9:s2')).toMatchObject({ season: 2, seasonTo: 3 });
      expect(find(out, g, 'tv:9:s1')?.hints).toEqual({ required: ['movie:1'] });
      expect(find(out, g, 'tv:9:s2')?.hints).toBeUndefined();
    }
    expect(find(out, 'a', 'movie:2')?.hints).toEqual({ required: ['tv:9'] });
  });

  it('splits a range within itself', () => {
    const ranged = universe(group('a', [section('s', [season(9, 3, 5)])]));
    expect(shape(valid(splitSeries(ranged, 'tv:9:s3', [3, 4, 5], [5])))).toEqual(['a/s: tv:9:s3 tv:9:s5']);
    expect(find(splitSeries(ranged, 'tv:9:s3', [1, 2, 3, 4, 5, 6], [3]), 'a', 'tv:9:s4')).toMatchObject({ seasonTo: 5 });
  });

  it('refuses a broken run, the whole, nothing, a film and an id already used', () => {
    expect(splitSeries(def, 'tv:9', [1, 2, 3, 4], [1, 3])).toBe(def);
    expect(splitSeries(def, 'tv:9', [1, 2, 3, 4], [1, 2, 3, 4])).toBe(def);
    expect(splitSeries(def, 'tv:9', [1, 2, 3, 4], [])).toBe(def);
    expect(splitSeries(def, 'tv:9', [1, 2], [7])).toBe(def);
    expect(splitSeries(def, 'movie:1', [1, 2], [1])).toBe(def);
    expect(splitSeries(def, 'tv:8', [1, 2], [1])).toBe(def);
    const taken = universe(group('a', [section('s', [show(9), season(9, 2)])]));
    expect(splitSeries(taken, 'tv:9', [1, 2], [2])).toBe(taken);
  });

  it('drops a hint to a season no piece covers', () => {
    const ranged = universe(group('a', [section('s', [season(9, 1, 3), movie(1, { required: ['tv:9:s2'] })])]));
    expect(find(splitSeries(ranged, 'tv:9:s1', [1, 3], [3]), 'a', 'movie:1')?.hints).toBeUndefined();
  });
});

describe('siblingsOf and mergeSeries', () => {
  const def = universe(
    group('a', [
      section('s', [
        movie(1),
        season(9, 1, undefined, { optional: ['movie:1'], references: ['movie:2'] }),
        movie(2, { required: ['tv:9:s2'], optional: ['tv:9:s1', 'movie:1'] }),
        season(9, 2, 3, { required: ['movie:1', 'tv:9:s1'] }),
      ]),
    ]),
    group('b', [section('t', [movie(3, { references: ['tv:9:s4'] }), season(9, 4)])])
  );

  it('lists the other season tiles of the series once each', () => {
    expect(siblingsOf(def, 'tv:9:s1').map((i) => i.id)).toEqual(['tv:9:s2', 'tv:9:s4']);
    expect(siblingsOf(def, 'movie:1')).toEqual([]);
    expect(siblingsOf(def, 'tv:8')).toEqual([]);
  });

  it('merges into the whole series when every season is covered', () => {
    const out = valid(mergeSeries(def, 'tv:9:s2', [1, 2, 3, 4]));
    expect(shape(out)).toEqual(['a/s: movie:1 tv:9 movie:2', 'b/t: movie:3 tv:9']);
    for (const g of ['a', 'b']) {
      const merged = find(out, g, 'tv:9');
      expect(merged).toMatchObject({ kind: 'show', title: 'Show 9', year: 2011 });
      expect(merged).not.toHaveProperty('season');
      expect(merged).not.toHaveProperty('seasonTo');
      expect(merged?.hints).toEqual({ required: ['movie:1'], references: ['movie:2'] });
    }
    expect(find(out, 'a', 'movie:2')?.hints).toEqual({ required: ['tv:9'], optional: ['movie:1'] });
    expect(find(out, 'b', 'movie:3')?.hints).toEqual({ references: ['tv:9'] });
  });

  it('merges into a range when seasons are missing or unknown', () => {
    for (const seasons of [[1, 2, 3, 4, 5], null]) {
      const out = valid(mergeSeries(def, 'tv:9:s4', seasons));
      expect(shape(out)).toEqual(['a/s: movie:1 tv:9:s1 movie:2', 'b/t: movie:3 tv:9:s1']);
      expect(find(out, 'b', 'tv:9:s1')).toMatchObject({ kind: 'season', season: 1, seasonTo: 4 });
      expect(find(out, 'a', 'movie:2')?.hints).toEqual({ required: ['tv:9:s1'], optional: ['movie:1'] });
      expect(find(out, 'b', 'movie:3')?.hints).toEqual({ references: ['tv:9:s1'] });
    }
  });

  it('leaves a work merged from unassigned and a group only in the group', () => {
    const loose = universe(group('a', [section('s', [season(9, 1)])]), group(UNASSIGNED, [section('unassigned-1', [season(9, 2)])]));
    expect(shape(valid(mergeSeries(loose, 'tv:9:s2', [1, 2])))).toEqual(['a/s: tv:9']);
  });

  it('returns the input without another tile', () => {
    const one = universe(group('a', [section('s', [season(9, 1), movie(1)])]));
    expect(mergeSeries(one, 'tv:9:s1', [1, 2])).toBe(one);
    expect(mergeSeries(one, 'movie:1', null)).toBe(one);
  });

  it('puts a split series back together', () => {
    const whole = universe(group('a', [section('s', [show(9, { required: ['movie:1'] }), movie(1, { references: ['tv:9'] })])]));
    const split = splitSeries(whole, 'tv:9', [1, 2, 3], [2]);
    expect(mergeSeries(split, 'tv:9:s3', [1, 2, 3])).toEqual(whole);
  });
});

describe('the shipped presets', () => {
  it.each(UNIVERSES.map((def) => [def.id, def] as const))('%s stays valid through every operation', (_id, preset) => {
    const def = freeze(structuredClone(preset));
    const base = valid(toEditable(def));
    const [first] = base.groups ?? [];
    const phase = first.sections[0];
    const item = phase.items[0];
    valid(moveByArrow(base, first.id, item.id, 'right', 6));
    valid(moveItem(base, first.id, item.id, { sectionId: first.sections[first.sections.length - 1].id, index: 99 }));
    valid(addItems(base, first.id, phase.id, [movie(1)]));
    valid(addGroup(base, 'New', 'N', '#ff0000'));
    valid(moveGroup(base, first.id, 99));
    valid(addSection(base, first.id, labels));
    for (const work of allItems(base)) {
      valid(removeItem(base, work.id));
      valid(setItemGroups(base, work.id, [], labels));
      if (work.kind === 'season') {
        const range = Array.from({ length: (work.seasonTo ?? work.season!) - work.season! + 1 }, (_, n) => work.season! + n);
        if (range.length > 1) valid(splitSeries(base, work.id, range, [range[0]]));
        if (siblingsOf(base, work.id).length > 0) valid(mergeSeries(base, work.id, null));
      }
      if (work.kind === 'show') valid(splitSeries(base, work.id, [1, 2, 3], [2]));
    }
    let emptied = base;
    for (const g of base.groups ?? []) {
      for (const s of g.sections) valid(deleteSection(base, g.id, s.id, labels));
      emptied = valid(deleteGroup(emptied, g.id, labels));
    }
    const ids = (d: UniverseDef) => [...new Set(allItems(d).map((i) => i.id))].sort();
    expect(ids(emptied)).toEqual(ids(base));
  });
});

describe('links', () => {
  const links = (def: UniverseDef, id: string) => Object.fromEntries(linksOf(def, id));

  it('reads a link to a split series as one to its first tile, to a season in a range as one to the range', () => {
    const def = universe(
      group('a', [section('s', [season(9, 1, 2), season(9, 3, 5), movie(1, { required: ['tv:9'], optional: ['tv:9:s4'] })])])
    );
    expect(links(def, 'movie:1')).toEqual({ 'tv:9:s1': 'required', 'tv:9:s3': 'optional' });
  });

  it('leaves out links out of the universe and to the work itself', () => {
    const def = universe(group('a', [section('s', [season(9, 1), movie(1), movie(2, { required: ['movie:99', 'movie:1', 'movie:2'] })])]));
    expect(links(def, 'movie:2')).toEqual({ 'movie:1': 'required' });
    expect(links(def, 'movie:99')).toEqual({});
  });

  it('takes the stronger link where two occurrences differ', () => {
    const def = universe(
      group('a', [section('s', [movie(1), movie(2, { references: ['movie:1'] })])]),
      group('b', [section('t', [movie(2, { optional: ['movie:1'] })])])
    );
    expect(links(def, 'movie:2')).toEqual({ 'movie:1': 'optional' });
  });

  it('adds a link, changes its kind and drops the last one with the whole field', () => {
    const def = universe(group('a', [section('s', [movie(1), movie(2)])]));
    const added = valid(setLink(def, 'movie:2', 'movie:1', 'optional'));
    expect(find(added, 'a', 'movie:2')?.hints).toEqual({ optional: ['movie:1'] });
    const changed = valid(setLink(added, 'movie:2', 'movie:1', 'references'));
    expect(find(changed, 'a', 'movie:2')?.hints).toEqual({ references: ['movie:1'] });
    const removed = valid(setLink(changed, 'movie:2', 'movie:1', null));
    expect(find(removed, 'a', 'movie:2')).not.toHaveProperty('hints');
  });

  it('removes every way of writing the link, keeping the others in order', () => {
    const def = universe(
      group('a', [
        section('s', [
          season(9, 1),
          movie(1),
          movie(2, { required: ['movie:99', 'tv:9', 'movie:1', 'tv:88'], optional: ['tv:9:s1'] }),
        ]),
      ])
    );
    const out = valid(setLink(def, 'movie:2', 'tv:9:s1', null));
    expect(find(out, 'a', 'movie:2')?.hints).toEqual({ required: ['movie:99', 'movie:1', 'tv:88'] });
  });

  it('acts on all occurrences of a work, keeping links into other universes', () => {
    const def = universe(
      group('a', [section('s', [movie(1), movie(2, { required: ['movie:99'] })])]),
      group('b', [section('t', [movie(2)])])
    );
    const out = valid(setLink(def, 'movie:2', 'movie:1', 'optional'));
    expect(find(out, 'a', 'movie:2')?.hints).toEqual({ required: ['movie:99'], optional: ['movie:1'] });
    expect(find(out, 'b', 'movie:2')?.hints).toEqual({ optional: ['movie:1'] });
  });

  it('returns the input where nothing changes', () => {
    const def = universe(group('a', [section('s', [movie(1), movie(2, { optional: ['movie:1'] })])]));
    expect(setLink(def, 'movie:2', 'movie:1', 'optional')).toBe(def);
    expect(setLink(def, 'movie:1', 'movie:2', null)).toBe(def);
    expect(setLink(def, 'movie:2', 'movie:2', 'required')).toBe(def);
    expect(setLink(def, 'movie:9', 'movie:1', 'required')).toBe(def);
    expect(setLink(def, 'movie:2', 'movie:9', 'required')).toBe(def);
  });

  it('keeps a shipped universe valid', () => {
    const marvel = toEditable(UNIVERSES.find((u) => u.id === 'marvel')!);
    const items = allItems(marvel);
    const out = valid(setLink(marvel, items[items.length - 1].id, items[0].id, 'references'));
    expect(linksOf(out, items[items.length - 1].id).get(items[0].id)).toBe('references');
  });

  it('names the strongest of a work\u2019s links', () => {
    expect(strongestLink(new Map())).toBeNull();
    expect(strongestLink(new Map([['a', 'references'], ['b', 'optional']]))).toBe('optional');
    expect(strongestLink(new Map([['a', 'references'], ['b', 'required']]))).toBe('required');
    expect(strongestLink(new Map([['a', 'references']]))).toBe('references');
  });
});
