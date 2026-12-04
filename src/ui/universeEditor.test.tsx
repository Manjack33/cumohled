/**
 * The editor's keys, without a layout: a work picked up, moved by an arrow and
 * put back; and the tile menu's "Remove". The buttons are taken as drawn and
 * their handlers called, as there is no DOM here.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pressed = vi.hoisted(() => new Map<string, () => void>());
vi.mock('./FocusButton', () => ({
  default: ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) => {
    pressed.set(String(children), onSelect);
    return null;
  },
}));
vi.mock('./FocusGroup', () => ({ FocusProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('./focusGroups', () => ({ useFocusGroup: () => ({ ref: { current: null }, focusKey: 'menu' }) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const { default: ItemMenu } = await import('./ItemMenu');
const { currentDraft, dropDraft, startDraft } = await import('../universes/draft');
const { removeItem } = await import('../universes/editOps');
const { changeDraft } = await import('../universes/draft');
const { heldKey, moveHeld, pickUp, putBack } = await import('../universes/holding');

const film = (n: number) => ({ id: `movie:${n}`, kind: 'movie' as const, tmdb: { type: 'movie' as const, id: n }, title: `F${n}`, year: 2000 });
const def = {
  id: 'u-1',
  name: 'Mine',
  version: 1,
  groups: [{ id: 'g', name: 'G', shortName: 'G', color: '#fff', sections: [{ id: 's', items: [film(1), film(2), film(3)] }] }],
};
const order = () => currentDraft()!.def.groups![0].sections[0].items.map((i) => i.id);

beforeEach(() => startDraft({ def, origin: 'own', poster: null }));
afterEach(() => dropDraft());

describe('a held work', () => {
  it('is moved by an arrow and put back by Back', () => {
    const held = pickUp('g', 'movie:1')!;
    expect(heldKey('ArrowRight')).toBe('right');
    moveHeld(held, 'right', 5);
    expect(order()).toEqual(['movie:2', 'movie:1', 'movie:3']);
    expect(heldKey('Escape')).toBe('back');
    putBack(held);
    expect(order()).toEqual(['movie:1', 'movie:2', 'movie:3']);
  });

  it('leaves Enter to the tile', () => {
    expect(heldKey('Enter')).toBeNull();
  });
});

describe('the menu of a work', () => {
  it('removes its tile', () => {
    renderToStaticMarkup(
      <ItemMenu
        name="F2"
        onClose={() => undefined}
        onEdit={() => undefined}
        onGroups={() => undefined}
        onRemove={() => changeDraft((d) => removeItem(d, 'movie:2'))}
      />
    );
    pressed.get('Remove')!();
    expect(order()).toEqual(['movie:1', 'movie:3']);
  });
});
