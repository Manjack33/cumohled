import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import {
  changeDraft,
  currentDraft,
  dropDraft,
  isDirty,
  saveDraft,
  setGroupText,
  setPoster,
  setUniverseName,
  startDraft,
  startNewDraft,
} from './draft';
import { moveItem, newUniverse, removeItem } from './editOps';
import { findUniverse } from './registry';
import { mergeUniverses, type Entry } from './store';
import type { UniverseDef } from './types';

const film = (n: number) => ({ id: `movie:${n}`, kind: 'movie' as const, tmdb: { type: 'movie' as const, id: n }, title: `F${n}`, year: 2000 });
const own: UniverseDef = {
  id: 'u-1',
  name: 'Mine',
  version: 1,
  groups: [{ id: 'g', name: 'G', shortName: 'G', color: '#fff', sections: [{ id: 's', items: [film(1), film(2)] }] }],
};
const entry: Entry = { def: own, origin: 'own', poster: null };
const saved = () => invoke.mock.calls.filter(([command]) => command === 'save_universe');

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async (command: string) => (command === 'list_universes' ? [] : null));
});
afterEach(() => dropDraft());

describe('the draft', () => {
  it('is dirty after a change and clean again once it is undone', () => {
    startDraft(entry);
    expect(isDirty()).toBe(false);
    changeDraft((d) => moveItem(d, 'g', 'movie:1', { sectionId: 's', index: 1 }));
    expect(isDirty()).toBe(true);
    changeDraft((d) => moveItem(d, 'g', 'movie:1', { sectionId: 's', index: 0 }));
    expect(isDirty()).toBe(false);
  });

  it('counts a poster as a change', () => {
    startDraft(entry);
    setPoster({ ext: 'png', data: 'AA==' });
    expect(currentDraft()?.def.poster).toBe('u-1.png');
    expect(isDirty()).toBe(true);
  });

  it('stays when saving fails', async () => {
    startDraft(entry);
    changeDraft((d) => removeItem(d, 'movie:1'));
    invoke.mockImplementation(async () => {
      throw new Error('disk full');
    });
    await expect(saveDraft()).rejects.toThrow('disk full');
    expect(currentDraft()?.def.groups?.[0].sections[0].items).toHaveLength(1);
  });

  it('is gone once saved, and a chosen poster goes with it', async () => {
    startDraft(entry);
    setPoster({ ext: 'png', data: 'AA==' });
    await saveDraft();
    expect(saved()[0][1]).toMatchObject({ id: 'u-1', poster: { ext: 'png', data: 'AA==' } });
    expect(currentDraft()).toBeNull();
  });

  it('does not send a poster that is the saved one', async () => {
    startDraft({ def: { ...own, poster: 'u-1.png' }, origin: 'own', poster: { ext: 'png', data: 'AA==' } });
    changeDraft((d) => removeItem(d, 'movie:1'));
    await saveDraft();
    expect(saved()[0][1]).toMatchObject({ poster: null });
  });

  it('writes nothing when nothing changed', async () => {
    startDraft(entry);
    await saveDraft();
    expect(saved()).toHaveLength(0);
    expect(currentDraft()).toBeNull();
  });

  it('holds a new universe as unsaved from the start', async () => {
    startNewDraft(newUniverse('u-2', { universe: 'New', group: 'Group', short: 'Group' }));
    expect(isDirty()).toBe(true);
    await saveDraft();
    expect(saved()).toHaveLength(1);
  });

  it('keeps a shipped name that was typed back as shown', () => {
    const shipped = findUniverse('marvel')!;
    startDraft(mergeUniverses([shipped], [])[0]);
    // What the English file shows for the group differs from nothing here: typing the same is no change.
    setUniverseName('Marvel');
    setGroupText('mcu', 'shortName', 'MCU');
    expect(isDirty()).toBe(false);
    setUniverseName('My Marvel');
    expect(currentDraft()?.def.name).toBe('My Marvel');
    setUniverseName('   ');
    expect(currentDraft()?.def.name).toBe('My Marvel');
  });
});
