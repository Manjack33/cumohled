/** Removing universes, and what "Manage universes" does to the shipped ones. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import { changeDraft, currentDraft, dropDraft, saveDraft, startDraft, startNewDraft } from './draft';
import { newUniverse, removeItem } from './editOps';
import { applyShipped, removeUniverses } from './manage';
import { findUniverse, UNIVERSES } from './registry';
import { reloadUniverses, shippedStates, universeEntries, type StoredUniverse } from './store';
import type { UniverseDef } from './types';

const own = (id: string, name: string): UniverseDef => ({ id, name, version: 1, sections: [{ id: 's', items: [] }] });
const stored = (def: UniverseDef): StoredUniverse => ({ id: def.id, json: JSON.stringify(def), poster: null });
const shipped = UNIVERSES.map((u) => u.id);

let saved: Map<string, StoredUniverse>;
let settings: Map<string, string>;
const ids = () => universeEntries().map((e) => e.def.id);
const states = () => Object.fromEntries(shippedStates().map((s) => [s.id, s.state]));
const list = (key: string) => JSON.parse(settings.get(key) ?? '[]') as string[];

beforeEach(async () => {
  saved = new Map([['u-1', stored(own('u-1', 'Mine'))]]);
  settings = new Map();
  invoke.mockReset();
  invoke.mockImplementation(async (command: string, args: { id: string; json: string; key: string; value: string }) => {
    if (command === 'list_universes') return [...saved.values()];
    if (command === 'save_universe') saved.set(args.id, { id: args.id, json: args.json, poster: null });
    if (command === 'delete_universe' && !saved.delete(args.id)) throw new Error('no saved universe');
    if (command === 'get_setting') return settings.get(args.key) ?? null;
    if (command === 'set_setting') settings.set(args.key, args.value);
    return null;
  });
  await reloadUniverses();
});
afterEach(() => dropDraft());

describe('removing', () => {
  it('hides a shipped one, writing no file', async () => {
    await removeUniverses(['starwars']);
    expect(ids()).toEqual(['marvel', 'startrek', 'u-mxa8dxfv-1', 'u-1']);
    expect(list('universe_hidden')).toEqual(['starwars']);
    expect(states()).toEqual({
      marvel: 'unchanged',
      starwars: 'removed',
      startrek: 'unchanged',
      'u-mxa8dxfv-1': 'unchanged',
    });
    expect(invoke.mock.calls.some(([c]) => c === 'delete_universe')).toBe(false);
  });

  it('deletes a saved change of a shipped one with it', async () => {
    saved.set('marvel', stored(own('marvel', 'My Marvel')));
    await reloadUniverses();
    expect(states().marvel).toBe('modified');
    await removeUniverses(['marvel']);
    expect(saved.has('marvel')).toBe(false);
    expect(states().marvel).toBe('removed');
    expect(ids()).not.toContain('marvel');
  });

  it('deletes the user’s own', async () => {
    await removeUniverses(['u-1']);
    expect(ids()).toEqual(shipped);
    expect(saved.has('u-1')).toBe(false);
    expect(list('universe_hidden')).toEqual([]);
  });

  it('can leave no universe at all', async () => {
    await removeUniverses([...shipped, 'u-1']);
    expect(ids()).toEqual([]);
  });

  it('drops the unsaved edits of a removed one, and of no other', async () => {
    startDraft(universeEntries().find((e) => e.def.id === 'u-1')!);
    await removeUniverses(['marvel']);
    expect(currentDraft()?.def.id).toBe('u-1');
    await removeUniverses(['u-1']);
    expect(currentDraft()).toBeNull();
  });

  it('names what could not be removed and goes on, keeping its edits', async () => {
    startDraft(universeEntries().find((e) => e.def.id === 'u-1')!);
    const before = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command: string, args: unknown) => {
      if (command === 'delete_universe') throw new Error('read only');
      return before(command, args);
    });
    const { failed } = await removeUniverses(['u-1', 'startrek']);
    expect(failed.map((f) => f.id)).toEqual(['u-1']);
    expect(currentDraft()?.def.id).toBe('u-1');
    expect(ids()).not.toContain('startrek');
  });
});

describe('manage', () => {
  beforeEach(async () => {
    saved.set('marvel', stored(own('marvel', 'My Marvel')));
    await reloadUniverses();
    await removeUniverses(['starwars']);
    invoke.mockClear();
  });

  it('changes nothing for “keep”', async () => {
    await applyShipped([
      ['marvel', 'keep'],
      ['starwars', 'keep'],
    ]);
    expect(invoke.mock.calls.filter(([c]) => c !== 'list_universes' && c !== 'get_setting')).toEqual([]);
    expect(states()).toMatchObject({ marvel: 'modified', starwars: 'removed' });
  });

  it('restores a modified and a removed one, in their places', async () => {
    await applyShipped([
      ['marvel', 'restore'],
      ['starwars', 'restore'],
    ]);
    expect(ids()).toEqual([...shipped, 'u-1']);
    expect(Object.values(states())).toEqual(shipped.map(() => 'unchanged'));
    expect(saved.has('marvel')).toBe(false);
  });

  it('drops the unsaved edits of a restored one', async () => {
    startDraft(universeEntries().find((e) => e.def.id === 'marvel')!);
    changeDraft((d) => ({ ...d, name: 'Other' }));
    await applyShipped([['marvel', 'restore']]);
    expect(currentDraft()).toBeNull();
  });

  it('adds the default as a copy at the end, numbered, with the shipped logo', async () => {
    await applyShipped([['startrek', 'copy']]);
    const copy = universeEntries().slice(-1)[0];
    expect(copy.origin).toBe('own');
    expect(copy.def.id).not.toBe('startrek');
    expect(copy.def.name).toBe('Star Trek (2)');
    expect(copy.def.logoId).toBe('startrek');
    expect(copy.def.poster).toBeUndefined();
    expect(copy.def.groups?.length).toBe(findUniverse('startrek')!.groups?.length);
  });

  it('copies the default of a removed one, which stays removed, under its own name', async () => {
    await applyShipped([['starwars', 'copy']]);
    expect(states().starwars).toBe('removed');
    expect(universeEntries().slice(-1)[0].def).toMatchObject({ name: 'Star Wars', logoId: 'starwars' });
  });

  it('copies the default, not the user’s change', async () => {
    await applyShipped([['marvel', 'copy']]);
    expect(universeEntries().slice(-1)[0].def.name).toBe('Marvel');
    expect(universeEntries()[0].def.name).toBe('My Marvel');
  });
});

describe('saving', () => {
  it('puts a new universe at the end', async () => {
    startNewDraft(newUniverse('u-0', { universe: 'Aaa', group: 'G', short: 'G' }));
    await saveDraft();
    expect(ids()).toEqual([...shipped, 'u-1', 'u-0']);
  });

  it('leaves a known one in its place', async () => {
    startDraft(universeEntries().find((e) => e.def.id === 'marvel')!);
    changeDraft((d) => removeItem(d, d.groups![0].sections[0].items[0].id));
    await saveDraft();
    expect(ids()).toEqual([...shipped, 'u-1']);
    expect(settings.has('universe_order')).toBe(false);
  });
});
