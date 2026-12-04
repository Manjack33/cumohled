import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import { changeDraft, currentDraft, dropDraft, startDraft } from './draft';
import { removeItem } from './editOps';
import { validateUniverse } from './ids';
import { findUniverse } from './registry';
import { mergeUniverses, type Entry, type Picture } from './store';
import { archivesFor, asCopy, exportUniverses, moveTo, packEntry, readIncoming, reimportChoice, store, type Incoming } from './transfer';
import type { UniverseDef } from './types';

const film = { id: 'movie:1', kind: 'movie' as const, tmdb: { type: 'movie' as const, id: 1 }, title: 'F1', year: 2000 };
const own = (id: string, name: string, more: Partial<UniverseDef> = {}): UniverseDef => ({
  id,
  name,
  version: 1,
  groups: [{ id: 'g', name: 'G', shortName: 'G', color: '#fff', sections: [{ id: 's', items: [film] }] }],
  ...more,
});
const entry = (def: UniverseDef, poster: Picture | null = null): Entry => ({ def, origin: 'own', poster });
const png: Picture = { ext: 'png', data: 'AA==' };
const incoming = (def: UniverseDef, poster: Picture | null = null): Incoming => ({ def, poster });
const shipped = (id: string) => mergeUniverses([findUniverse(id)!], [])[0];
const czech = (key: string) => (key === 'universe.startrek.group.kelvin.name' ? 'Kelvinova linie' : undefined);

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async (command: string) => (command === 'list_universes' ? [] : null));
});
afterEach(() => dropDraft());

describe('archivesFor', () => {
  const two = [entry(own('u-1', 'One')), entry(own('u-2', 'Two'))];

  it('puts them all into one ZIP', () => {
    const archives = archivesFor(two, ['Marvel', 'Star Wars'], true, '2026-12-04');
    expect(archives.map((a) => [a.file_name, a.universes.length])).toEqual([['cumohled-universes-2026-12-04', 2]]);
  });

  it('or each into its own, named after it', () => {
    const archives = archivesFor(two, ['Marvel', 'Star Wars'], false, '2026-12-04');
    expect(archives.map((a) => [a.file_name, a.universes.length])).toEqual([
      ['cumohled-universe-Marvel-2026-12-04', 1],
      ['cumohled-universe-Star Wars-2026-12-04', 1],
    ]);
  });

  it('names a single one by itself either way', () => {
    const archives = archivesFor([two[0]], ['One'], true, '2026-12-04');
    expect(archives.map((a) => a.file_name)).toEqual(['cumohled-universe-One-2026-12-04']);
  });
});

describe('packEntry', () => {
  it('takes no picture of an untouched shipped universe: its logo is not exported', () => {
    const packed = packEntry(shipped('marvel'));
    expect(packed.poster).toBeNull();
    expect(JSON.parse(packed.json).id).toBe('marvel');
  });

  it('takes the picture of the user’s own', () => {
    expect(packEntry(entry(own('u-1', 'One', { poster: 'u-1.png' }), png)).poster).toEqual(png);
  });
});

describe('readIncoming', () => {
  const packed = (def: unknown, poster: Picture | null = null) => ({ json: JSON.stringify(def), poster });

  it('sorts out what cannot be used, by name or by number', () => {
    const { good, bad } = readIncoming([
      packed(own('u-1', 'Fine')),
      { json: '{', poster: null },
      packed(own('a/b', 'Slash')),
    ]);
    expect(good.map((i) => i.def.id)).toEqual(['u-1']);
    expect(bad).toEqual(['#2', 'Slash']);
  });

  it('takes a definition naming a picture that is not there, without one', () => {
    const { good, bad } = readIncoming([packed(own('a', 'A', { poster: 'a.png' }))]);
    expect(bad).toEqual([]);
    expect(good[0].def).not.toHaveProperty('poster');
    expect(good[0].poster).toBeNull();
  });

  it('keeps a picture only where the definition names one', () => {
    const { good } = readIncoming([packed(own('a', 'A', { poster: 'a.png' }), png), packed(own('b', 'B', { poster: null }), png)]);
    expect(good.map((i) => i.poster)).toEqual([png, null]);
  });
});

describe('moveTo', () => {
  it('stores a shipped universe under another id in the language shown', () => {
    const source = incoming(findUniverse('startrek')!);
    const before = JSON.stringify(source);
    const moved = moveTo(source, 'marvel', czech);
    expect(moved.def.id).toBe('marvel');
    expect(moved.def.groups?.find((g) => g.id === 'kelvin')?.name).toBe('Kelvinova linie');
    // Its own logo goes along, not that of the universe whose place it takes.
    expect(moved.def.poster).toBeUndefined();
    expect(moved.def.logoId).toBe('startrek');
    expect(() => validateUniverse(JSON.parse(JSON.stringify(moved.def)))).not.toThrow();
    expect(JSON.stringify(source)).toBe(before);
  });

  it('keeps naming the first logo through a second move, and a removed poster stays removed', () => {
    const copy = moveTo(incoming(findUniverse('startrek')!), 'u-1', czech);
    expect(moveTo(copy, 'u-2', czech).def.logoId).toBe('startrek');
    expect(moveTo(incoming(own('u-1', 'One', { poster: null })), 'u-9', czech).def.poster).toBeNull();
  });

  it('makes the definition name its picture anew', () => {
    const moved = moveTo(incoming(own('u-1', 'One', { poster: 'u-1.png' }), png), 'u-9', czech);
    expect(moved.def.poster).toBe('u-9.png');
    expect(moved.poster).toEqual(png);
  });

  it('leaves one that keeps its id as it is', () => {
    const source = incoming(findUniverse('startrek')!);
    expect(moveTo(source, 'startrek', czech)).toBe(source);
  });
});

describe('asCopy', () => {
  const copy = (names: string[], taken: Entry[] = []) => asCopy(incoming(own('u-1', 'X')), taken, names, 36, czech);

  it('takes an id that is free', () => {
    expect(copy([]).def.id).toBe('u-10-1');
    expect(copy([], [entry(own('u-10-1', 'Y'))]).def.id).toBe('u-10-2');
  });

  it('numbers a name that is taken', () => {
    expect(copy([]).def.name).toBe('X');
    expect(copy(['X']).def.name).toBe('X (2)');
    expect(copy(['X', 'X (2)']).def.name).toBe('X (3)');
  });
});

describe('reimportChoice', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => incoming(own(id, id.toUpperCase())));

  it('takes only the open universe where the ZIP has it', () => {
    expect(reimportChoice([b, a], 'a')).toEqual({ kind: 'same', one: a });
  });

  it('takes a single other one', () => {
    expect(reimportChoice([b], 'a')).toEqual({ kind: 'other', one: b });
  });

  it('asks which of several others', () => {
    expect(reimportChoice([b, c], 'a')).toEqual({ kind: 'pick', from: [b, c] });
  });
});

describe('store', () => {
  const def = own('u-1', 'One');
  const edit = () => {
    startDraft(entry(def));
    changeDraft((d) => removeItem(d, 'movie:1'));
  };

  it('saves, and drops the unsaved edits of that universe', async () => {
    edit();
    await store(incoming({ ...def, poster: 'u-1.png' }, png));
    expect(invoke).toHaveBeenCalledWith('save_universe', expect.objectContaining({ id: 'u-1', poster: png }));
    expect(currentDraft()).toBeNull();
  });

  it('keeps edits of another universe', async () => {
    edit();
    await store(incoming(own('u-2', 'Two')));
    expect(currentDraft()?.def.id).toBe('u-1');
  });

  it('keeps the edits when saving fails', async () => {
    edit();
    invoke.mockImplementation(async () => {
      throw new Error('disk full');
    });
    await expect(store(incoming(def))).rejects.toThrow('disk full');
    expect(currentDraft()?.def.id).toBe('u-1');
  });
});

describe('exportUniverses', () => {
  it('writes one ZIP per call and goes on past one that fails', async () => {
    invoke.mockImplementation(async (_command: string, args: { archives: { file_name: string }[] }) => {
      const [{ file_name }] = args.archives;
      if (file_name === 'b') throw new Error('full');
      return [`/dl/${file_name}.zip`];
    });
    const archives = ['a', 'b', 'c'].map((file_name) => ({ file_name, universes: [] }));
    const result = await exportUniverses(archives);
    expect(result.saved).toEqual(['/dl/a.zip', '/dl/c.zip']);
    expect(result.failed.map((f) => f.fileName)).toEqual(['b']);
    expect(invoke).toHaveBeenCalledTimes(3);
  });
});
