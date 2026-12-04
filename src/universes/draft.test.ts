import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import {
  beginEditing,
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
import { moveItem, newUniverse, removeItem, setLink, toEditable } from './editOps';
import { allItems } from './ids';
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

describe('starting to edit while edits of another universe wait', () => {
  const other: Entry = { def: { ...own, id: 'u-2', name: 'Other' }, origin: 'own', poster: null };
  const dirty = () => {
    startDraft(entry);
    changeDraft((d) => removeItem(d, 'movie:1'));
  };
  const begin = (answer: 'save' | 'discard' | 'cancel') => {
    const asked: string[] = [];
    const done = beginEditing(
      'u-2',
      () => startDraft(other),
      async (waiting) => {
        asked.push(waiting.def.name);
        return answer;
      }
    );
    return { asked, done };
  };

  it('asks first, and “Cancel” keeps them', async () => {
    dirty();
    const { asked, done } = begin('cancel');
    expect(asked).toEqual(['Mine']);
    expect(currentDraft()?.def.id).toBe('u-1');
    expect(await done).toBe(false);
    expect(currentDraft()?.def.groups?.[0].sections[0].items).toHaveLength(1);
    expect(saved()).toHaveLength(0);
  });

  it('saves them on “Save”, then starts', async () => {
    dirty();
    expect(await begin('save').done).toBe(true);
    expect(saved()[0][1]).toMatchObject({ id: 'u-1' });
    expect(currentDraft()?.def.id).toBe('u-2');
  });

  it('keeps them and starts nothing when saving fails', async () => {
    dirty();
    invoke.mockImplementation(async () => {
      throw new Error('disk full');
    });
    await expect(begin('save').done).rejects.toThrow('disk full');
    expect(currentDraft()?.def.id).toBe('u-1');
    expect(isDirty()).toBe(true);
  });

  it('drops them on “Discard”, then starts', async () => {
    dirty();
    expect(await begin('discard').done).toBe(true);
    expect(saved()).toHaveLength(0);
    expect(currentDraft()?.def.id).toBe('u-2');
  });

  it('asks nothing about a copy without changes', async () => {
    startDraft(entry);
    const { asked, done } = begin('cancel');
    expect(await done).toBe(true);
    expect(asked).toEqual([]);
    expect(currentDraft()?.def.id).toBe('u-2');
  });

  it('asks before a new universe too', async () => {
    dirty();
    const start = vi.fn();
    await beginEditing(undefined, start, async () => 'cancel');
    expect(start).not.toHaveBeenCalled();
  });
});

describe('a link made and taken back', () => {
  const linked = (hints: UniverseDef['groups']) => ({ def: { ...own, groups: hints }, origin: 'own' as const, poster: null });
  const works = (...items: object[]) =>
    [{ ...own.groups![0], sections: [{ id: 's', items }] }] as UniverseDef['groups'];

  it('leaves nothing unsaved on a work without links', () => {
    startDraft(entry);
    changeDraft((d) => setLink(d, 'movie:2', 'movie:1', 'required'));
    expect(isDirty()).toBe(true);
    changeDraft((d) => setLink(d, 'movie:2', 'movie:1', null));
    expect(isDirty()).toBe(false);
  });

  it('leaves nothing unsaved on a work with several links', () => {
    startDraft(linked(works(film(1), film(2), film(3), { ...film(4), hints: { required: ['movie:1', 'movie:2', 'movie:3'] } })));
    changeDraft((d) => setLink(d, 'movie:4', 'movie:1', null));
    expect(isDirty()).toBe(true);
    changeDraft((d) => setLink(d, 'movie:4', 'movie:1', 'required'));
    expect(isDirty()).toBe(false);
  });

  it('takes empty lists and empty hints for none', () => {
    startDraft(linked(works(film(1), { ...film(2), hints: {} }, { ...film(3), hints: { required: [] } })));
    changeDraft((d) => setLink(d, 'movie:2', 'movie:1', 'optional'));
    changeDraft((d) => setLink(d, 'movie:2', 'movie:1', null));
    changeDraft((d) => setLink(d, 'movie:3', 'movie:1', 'optional'));
    changeDraft((d) => setLink(d, 'movie:3', 'movie:1', null));
    expect(isDirty()).toBe(false);
  });

  it('is clean again in a shipped universe that writes a series without its season', () => {
    const def = toEditable(findUniverse('starwars')!);
    const items = allItems(def);
    const from = items.find((i) => i.hints?.required?.some((t) => !items.some((o) => o.id === t)) || i.hints?.optional?.some((t) => !items.some((o) => o.id === t)) || i.hints?.references?.some((t) => !items.some((o) => o.id === t)))!;
    const [kind, written] = (['required', 'optional', 'references'] as const)
      .flatMap((k) => (from.hints?.[k] ?? []).map((t) => [k, t] as const))
      .find(([, t]) => !items.some((o) => o.id === t))!;
    const target = items.find((i) => i.id.startsWith(`${written}:s`))!;
    startDraft({ def, origin: 'builtin', poster: null });
    changeDraft((d) => setLink(d, from.id, target.id, null));
    expect(isDirty()).toBe(true);
    changeDraft((d) => setLink(d, from.id, target.id, kind));
    expect(isDirty()).toBe(false);
  });
});
