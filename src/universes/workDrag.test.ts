/** Works dragged to another place outside the editor: what moves, what is saved, what shows. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import { currentDraft, dropDraft, startDraft } from './draft';
import { UNIVERSES } from './registry';
import type { UniverseDef } from './types';
import { createWorkOrder, dropSpot } from './workDrag';

const film = (n: number) => ({ id: `movie:${n}`, kind: 'movie' as const, tmdb: { type: 'movie' as const, id: n }, title: `F${n}`, year: 2000 });
const own: UniverseDef = {
  id: 'u-1',
  name: 'Mine',
  version: 1,
  groups: [
    {
      id: 'g',
      name: 'G',
      shortName: 'G',
      color: '#fff',
      sections: [
        { id: 'a', name: 'A', items: [film(1), film(2), film(3)] },
        { id: 'b', name: 'B', items: [] },
      ],
    },
  ],
};
const order = (def: UniverseDef | null) => def?.groups?.[0].sections.map((s) => s.items.map((i) => i.tmdb.id));

function make(stored: UniverseDef = own) {
  let shown: UniverseDef | null = null;
  const errors: (unknown | null)[] = [];
  const saves: { def: UniverseDef; done: () => void; fail: (e: unknown) => void }[] = [];
  const works = createWorkOrder({
    stored: () => stored,
    save: (def) => new Promise<void>((done, fail) => saves.push({ def, done, fail })),
    show: (def) => (shown = def),
    fail: (e) => errors.push(e),
  });
  return { works, saves, errors, shown: () => shown };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => invoke.mockResolvedValue(null));
afterEach(() => dropDraft());

describe('a work dragged outside the editor', () => {
  it('shows where it is dragged, across phases, and is saved on the drop', async () => {
    const t = make();
    const drag = t.works.start('g', 'movie:1')!;
    drag.over({ sectionId: 'a', index: 2 });
    expect(order(t.shown())).toEqual([[2, 3, 1], []]);
    drag.over({ sectionId: 'b', index: Number.MAX_SAFE_INTEGER });
    expect(t.saves).toHaveLength(0);
    drag.drop();
    expect(order(t.saves[0].def)).toEqual([[2, 3], [1]]);
    // The new order stays on screen while it is written.
    expect(order(t.shown())).toEqual([[2, 3], [1]]);
    t.saves[0].done();
    await settle();
    expect(t.shown()).toBeNull();
    expect(order(own)).toEqual([[1, 2, 3], []]);
  });

  it('saves nothing when it ends where it began, or is undone', () => {
    const t = make();
    const there = t.works.start('g', 'movie:1')!;
    there.over({ sectionId: 'a', index: 1 });
    there.over({ sectionId: 'a', index: 0 });
    there.drop();
    const undone = t.works.start('g', 'movie:1')!;
    undone.over({ sectionId: 'a', index: 2 });
    undone.cancel();
    expect(t.saves).toHaveLength(0);
    expect(t.shown()).toBeNull();
  });

  it('brings the old order back, with the error, when it cannot be saved', async () => {
    const t = make();
    const drag = t.works.start('g', 'movie:1')!;
    drag.over({ sectionId: 'a', index: 2 });
    drag.drop();
    t.saves[0].fail(new Error('full'));
    await settle();
    expect(t.shown()).toBeNull();
    expect(t.errors[t.errors.length - 1]).toEqual(new Error('full'));
  });

  it('builds a second move on one still being written', async () => {
    const t = make();
    const first = t.works.start('g', 'movie:1')!;
    first.over({ sectionId: 'a', index: 2 });
    first.drop();
    const second = t.works.start('g', 'movie:2')!;
    second.over({ sectionId: 'b', index: 0 });
    t.saves[0].done();
    await settle();
    second.drop();
    expect(order(t.saves[1].def)).toEqual([[3, 1], [2]]);
    expect(order(t.shown())).toEqual([[3, 1], [2]]);
  });

  it('keeps a shipped universe’s names as shipped, so they follow the language', () => {
    const shipped = UNIVERSES.find((u) => u.id === 'marvel')!;
    const t = make(shipped);
    const group = shipped.groups![0];
    const section = group.sections[0];
    const drag = t.works.start(group.id, section.items[0].id)!;
    drag.over({ sectionId: section.id, index: 1 });
    drag.drop();
    const saved = t.saves[0].def;
    expect(saved.groups!.map((g) => [g.name, g.shortName, g.sections.map((s) => s.name)])).toEqual(
      shipped.groups!.map((g) => [g.name, g.shortName, g.sections.map((s) => s.name)])
    );
    expect(saved.groups![0].sections[0].items[1]).toEqual(section.items[0]);
  });

  it('leaves a universe with a working copy alone, and another’s working copy untouched', () => {
    startDraft({ def: own, origin: 'own', poster: null });
    expect(make().works.start('g', 'movie:1')).toBeNull();
    const copy = currentDraft();
    const other = make({ ...own, id: 'u-2' });
    const drag = other.works.start('g', 'movie:1')!;
    drag.over({ sectionId: 'a', index: 2 });
    drag.drop();
    expect(other.saves).toHaveLength(1);
    expect(currentDraft()).toBe(copy);
  });
});

describe('where the pointer would put a dragged work', () => {
  type Box = { right: number; top: number; bottom: number };
  const card = (box: Box) => ({ getBoundingClientRect: () => box });
  const over = (dataset: Record<string, string>, cards: Box[] = []) => {
    const spot = { dataset, querySelectorAll: () => cards.map(card) };
    return { closest: () => spot } as unknown as Element;
  };
  const tile = { dropSection: 'a', dropIndex: '2', dropItem: 'movie:3' };
  const grid = { dropSection: 'a', dropIndex: 'end' };
  const cards = [{ right: 200, top: 0, bottom: 100 }];

  it('is the place of the work under it, but not its own', () => {
    expect(dropSpot(over(tile), 0, 0, 'movie:1')).toEqual({ sectionId: 'a', index: 2 });
    expect(dropSpot(over(tile), 0, 0, 'movie:3')).toBeNull();
  });

  it('is the end of a phase behind its last work, or in an empty one; not in a gap', () => {
    const end = { sectionId: 'a', index: Number.MAX_SAFE_INTEGER };
    expect(dropSpot(over(grid, cards), 250, 50, 'movie:1')).toEqual(end);
    expect(dropSpot(over(grid, cards), 50, 150, 'movie:1')).toEqual(end);
    expect(dropSpot(over(grid), 5, 5, 'movie:1')).toEqual(end);
    expect(dropSpot(over(grid, cards), 100, 50, 'movie:1')).toBeNull();
  });

  it('is nowhere off the grids', () => {
    expect(dropSpot({ closest: () => null } as unknown as Element, 0, 0, 'movie:1')).toBeNull();
  });
});
