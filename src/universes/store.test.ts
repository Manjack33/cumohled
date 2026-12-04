import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import { UNIVERSES } from './registry';
import {
  deleteUniverse,
  mergeUniverses,
  readPicture,
  reloadUniverses,
  saveUniverse,
  universeEntries,
  type StoredUniverse,
} from './store';
import type { UniverseDef } from './types';

const def = (id: string, name: string): UniverseDef => ({ id, name, version: 1, sections: [{ id: 's', items: [] }] });
const stored = (d: UniverseDef, id = d.id): StoredUniverse => ({ id, json: JSON.stringify(d), poster: null });
const builtIn = [def('a', 'Alpha'), def('b', 'Beta')];
const shape = (entries: ReturnType<typeof mergeUniverses>) => entries.map((e) => [e.def.id, e.def.name, e.origin]);

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  invoke.mockReset();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('mergeUniverses', () => {
  it('has the built-in ones when nothing is stored', () => {
    expect(shape(mergeUniverses(builtIn, []))).toEqual([
      ['a', 'Alpha', 'builtin'],
      ['b', 'Beta', 'builtin'],
    ]);
  });

  it('lets a stored one replace the built-in one in its place, and puts the own ones after, by name', () => {
    const merged = mergeUniverses(builtIn, [stored(def('u-1', 'Zeta')), stored(def('b', 'Mine')), stored(def('u-2', 'Eta'))]);
    expect(shape(merged)).toEqual([
      ['a', 'Alpha', 'builtin'],
      ['b', 'Mine', 'modified'],
      ['u-2', 'Eta', 'own'],
      ['u-1', 'Zeta', 'own'],
    ]);
  });

  it('shows the built-in one in place of a stored one that cannot be used, and says so', () => {
    const broken: StoredUniverse[] = [
      { id: 'a', json: '{', poster: null },
      { id: 'b', json: '{"id":"b","name":""}', poster: null },
      { id: 'u-1', json: 'null', poster: null },
    ];
    expect(shape(mergeUniverses(builtIn, broken))).toEqual(shape(mergeUniverses(builtIn, [])));
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('refuses a definition carrying another id than the one it is stored under', () => {
    const merged = mergeUniverses(builtIn, [stored(def('b', 'Wrong'), 'a'), stored(def('c', 'Wrong'), 'u-1')]);
    expect(shape(merged)).toEqual(shape(mergeUniverses(builtIn, [])));
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('keeps the picture only where the definition names one', () => {
    const picture = { ext: 'png', data: 'YWJj' };
    const merged = mergeUniverses(builtIn, [
      { ...stored({ ...def('a', 'A'), poster: 'a.png' }), poster: picture },
      { ...stored(def('b', 'B')), poster: picture },
    ]);
    expect(merged.map((e) => e.poster)).toEqual([picture, null]);
  });
});

describe('the store', () => {
  const shipped = UNIVERSES.map((u) => u.id);

  it('has only the built-in universes when the list cannot be read', async () => {
    invoke.mockRejectedValue(new Error('no handler'));
    await reloadUniverses();
    expect(universeEntries().map((e) => e.def.id)).toEqual(shipped);
    expect(universeEntries().every((e) => e.origin === 'builtin')).toBe(true);
    expect(warn).toHaveBeenCalled();
  });

  it('saves a definition with its new picture named after it, then reads again', async () => {
    const own = def('u-1', 'Own');
    const picture = { ext: 'png', data: 'YWJj' };
    invoke.mockImplementation(async (cmd: string) =>
      cmd === 'list_universes' ? [{ ...stored({ ...own, poster: 'u-1.png' }), poster: picture }] : undefined
    );
    await saveUniverse(own, picture);
    expect(invoke.mock.calls[0]).toEqual([
      'save_universe',
      { id: 'u-1', json: JSON.stringify({ ...own, poster: 'u-1.png' }), poster: picture },
    ]);
    expect(universeEntries()[shipped.length]).toMatchObject({ origin: 'own', poster: picture });
    expect(own.poster).toBeUndefined();
  });

  it('writes nothing for a definition that would not be read back', async () => {
    await expect(saveUniverse({ ...def('u-1', 'Own'), name: '' })).rejects.toThrow();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('passes a failed save on', async () => {
    invoke.mockRejectedValue(new Error('disk full'));
    await expect(saveUniverse(def('u-1', 'Own'))).rejects.toThrow('disk full');
  });

  it('deletes, then reads again', async () => {
    invoke.mockImplementation(async (cmd: string) => (cmd === 'list_universes' ? [] : undefined));
    await deleteUniverse('u-1');
    expect(invoke.mock.calls.map((c) => c[0])).toEqual(['delete_universe', 'list_universes']);
    expect(universeEntries().map((e) => e.def.id)).toEqual(shipped);
  });

  it('reads a picture from a chosen file', async () => {
    invoke.mockResolvedValue({ ext: 'png', data: 'YWJj' });
    expect(await readPicture('/x/a.png')).toEqual({ ext: 'png', data: 'YWJj' });
    expect(invoke).toHaveBeenCalledWith('read_picture', { path: '/x/a.png' });
  });
});
