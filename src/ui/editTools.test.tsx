/**
 * The editor's group dialog (rename, delete, and where there is no delete), the
 * "what to watch first" dialog with its mark on a tile, and a physical keyboard
 * beside the on-screen one. No DOM: the controls are taken as drawn and their
 * handlers called.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const drawn = vi.hoisted(() => ({
  fields: new Map<string, (value: string) => void>(),
  confirms: new Map<string, () => void>(),
  buttons: new Map<string, () => void>(),
  closes: [] as (() => void)[],
  // State kept from one static drawing to the next, by the order it is asked for.
  state: [] as unknown[],
  asked: 0,
}));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  const useState = (initial: unknown) => {
    const at = drawn.asked++;
    if (!(at in drawn.state)) drawn.state[at] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    const set = (next: unknown) => {
      drawn.state[at] = typeof next === 'function' ? (next as (v: unknown) => unknown)(drawn.state[at]) : next;
    };
    return [drawn.state[at], set];
  };
  return { ...react, useState };
});
vi.mock('./NameField', () => ({
  default: ({ label, onCommit }: { label: string; onCommit: (v: string) => void }) => {
    drawn.fields.set(label, onCommit);
    return null;
  },
}));
vi.mock('./ConfirmButton', () => ({
  default: ({ children, onConfirm }: { children: ReactNode; onConfirm: () => void }) => {
    drawn.confirms.set(String(children), onConfirm);
    return null;
  },
}));
vi.mock('./EditDialog', () => ({
  default: ({ children, onClose }: { children: ReactNode; onClose: () => void }) => {
    drawn.closes.push(onClose);
    return children;
  },
}));
vi.mock('./EditInput', () => ({ default: () => null }));
vi.mock('./FocusButton', () => ({
  default: ({ children, label, onSelect }: { children: ReactNode; label?: string; onSelect: () => void }) => {
    drawn.buttons.set(label ?? String(children), onSelect);
    return children;
  },
}));
vi.mock('./FocusGroup', () => ({
  default: ({ children }: { children: ReactNode }) => children,
  FocusProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./focusGroups', () => ({
  useFocusGroup: () => ({ ref: { current: null }, focusKey: 'menu' }),
  useFocusLeaf: () => ({ ref: { current: null }, focusKey: 'tile', focused: false, navProps: {} }),
}));
const ring = vi.hoisted(() => vi.fn());
vi.mock('./focusStore', async (original) => ({ ...(await original<typeof import('./focusStore')>()), navFocus: ring }));
vi.mock('./useHoldPress', () => ({ useHoldPress: () => ({ onContextMenu: () => undefined }) }));
vi.mock('./Art', () => ({ default: () => null }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const { GroupDialog } = await import('./GroupDialog');
const { currentDraft, dropDraft, isDirty, startDraft } = await import('../universes/draft');
const { default: ItemMenu } = await import('./ItemMenu');
const { default: LinksDialog } = await import('./LinksDialog');
const { default: EditCard } = await import('./EditCard');
const { typedKey } = await import('./typedKey');

const group = (id: string) => ({ id, name: id, shortName: id, color: '#fff', sections: [{ id: `${id}-1`, items: [] }] });
const open = (ids: string[], groupId: string) => {
  const def = { id: 'u-1', name: 'Mine', version: 1, groups: ids.map(group) };
  startDraft({ def, origin: 'own', poster: null });
  drawn.fields.clear();
  drawn.confirms.clear();
  return renderToStaticMarkup(<GroupDialog def={def} groupId={groupId} onClose={() => undefined} />);
};
const groups = () => currentDraft()!.def.groups!;

afterEach(() => {
  dropDraft();
  drawn.buttons.clear();
  drawn.closes.length = 0;
  ring.mockClear();
  drawn.state.length = 0;
  drawn.asked = 0;
});

describe('the group dialog', () => {
  it('renames the group, its tab included', () => {
    open(['a', 'b'], 'b');
    drawn.fields.get('Name')!('Second');
    drawn.fields.get('Short name (on the tab)')!('2nd');
    expect(groups()[1]).toMatchObject({ name: 'Second', shortName: '2nd' });
  });

  it('deletes the group', () => {
    open(['a', 'b'], 'b');
    drawn.confirms.get('Delete')!();
    expect(groups().map((g) => g.id)).toEqual(['a']);
  });

  it('offers no delete for the only group while it is empty, and says so', () => {
    const html = open(['a'], 'a');
    expect(drawn.confirms.size).toBe(0);
    expect(html).toContain('This group cannot be deleted.');
  });
});

const film = (n: number, name: string) => ({
  id: `movie:${n}`,
  kind: 'movie' as const,
  tmdb: { type: 'movie' as const, id: n },
  title: name,
  year: 2000 + n,
});

describe('the menu of a work', () => {
  it('offers “Edit” after “Remove”', () => {
    const edit = vi.fn();
    renderToStaticMarkup(
      <ItemMenu name="F" onClose={() => undefined} onRemove={() => undefined} onEdit={edit} onGroups={() => undefined} />
    );
    expect([...drawn.buttons.keys()]).toEqual(['Remove', 'Edit', 'Groups']);
    drawn.buttons.get('Edit')!();
    expect(edit).toHaveBeenCalled();
  });
});

describe('the “what to watch first” dialog', () => {
  const sections = (id: string, items: ReturnType<typeof film>[]) => [{ id: `${id}-1`, items }];
  const first = film(1, 'First');
  const second = film(2, 'Second');
  const third = film(3, 'Third');
  const def = {
    id: 'u-1',
    name: 'Mine',
    version: 1,
    groups: [
      { id: 'a', name: 'Alpha', shortName: 'a', color: '#fff', sections: sections('a', [first, second]) },
      { id: 'b', name: 'Beta', shortName: 'b', color: '#000', sections: sections('b', [third]) },
    ],
  };
  const rows = { rowOf: () => undefined };
  const closed = vi.fn();
  const draw = () => {
    drawn.asked = 0;
    drawn.buttons.clear();
    drawn.closes.length = 0;
    return renderToStaticMarkup(
      <LinksDialog def={currentDraft()!.def} item={second} groupId="a" rows={rows} onClose={closed} />
    );
  };
  const press = (label: string) => {
    drawn.buttons.get(label)!();
    return draw();
  };
  const start = () => {
    startDraft({ def, origin: 'own', poster: null });
    return draw();
  };

  const marked = (html: string) => /edit-links-heading current.*?aria-hidden="true">.<\/span>.*?<span>(\w+)/.exec(html)?.[1];

  it('opens the group the work is edited in, without the work itself', () => {
    const html = start();
    expect(html).toContain('Second');
    expect([...drawn.buttons.keys()]).toEqual(['Heading above', 'Next group', 'Alpha', 'First, 2001', 'Beta', 'Close']);
  });

  it('opens and closes a group by its heading', () => {
    start();
    press('Beta');
    expect(drawn.buttons.has('Third, 2003')).toBe(true);
    press('Alpha');
    expect(drawn.buttons.has('First, 2001')).toBe(false);
    expect(drawn.buttons.has('Third, 2003')).toBe(true);
  });

  it('sets a link by the buttons beside a picked work, and takes it off by the same one', () => {
    start();
    expect(drawn.buttons.has('Optional')).toBe(false);
    press('First, 2001');
    expect(isDirty()).toBe(false);
    const html = press('Optional');
    expect(currentDraft()!.def.groups![0].sections[0].items[1].hints).toEqual({ optional: ['movie:1'] });
    expect(isDirty()).toBe(true);
    expect(html).toContain('link-icon rel-optional');
    expect([...drawn.buttons.keys()]).toEqual(expect.arrayContaining(['Alpha, linked: 1', 'First, 2001, Optional']));
    press('Optional ✓');
    expect(isDirty()).toBe(false);
  });

  it('shows the buttons beside one work only', () => {
    start();
    press('Beta');
    press('First, 2001');
    press('Third, 2003');
    expect([...drawn.buttons.keys()]).toEqual(
      ['Heading above', 'Next group', 'Alpha', 'First, 2001', 'Beta', 'Third, 2003', 'Required', 'Optional', 'Referenced', 'Close']
    );
  });

  it('steps between the groups without opening, closing or changing anything', () => {
    start();
    expect(marked(draw())).toBeUndefined();
    expect(marked(press('Next group'))).toBe('Beta');
    expect(marked(press('Next group'))).toBe('Beta');
    expect(ring).not.toHaveBeenCalled();
    expect(marked(press('Heading above'))).toBe('Alpha');
    expect(drawn.buttons.has('First, 2001')).toBe(true);
    expect(drawn.buttons.has('Third, 2003')).toBe(false);
    expect(isDirty()).toBe(false);
  });

  it('goes up to the heading of the group the ring is in first, the ring staying on the button', () => {
    start();
    press('Beta');
    press('Third, 2003');
    expect(marked(press('Heading above'))).toBe('Beta');
    expect(ring).not.toHaveBeenCalled();
    expect(marked(press('Heading above'))).toBe('Alpha');
    expect(ring).toHaveBeenLastCalledWith('edit-links-group:a');
  });

  it('puts the ring on the first heading going up from inside the first group, and again when there', () => {
    start();
    press('First, 2001');
    expect(marked(press('Heading above'))).toBe('Alpha');
    expect(ring).toHaveBeenCalledTimes(1);
    expect(marked(press('Heading above'))).toBe('Alpha');
    expect(ring).toHaveBeenCalledTimes(2);
    expect(ring).toHaveBeenLastCalledWith('edit-links-group:a');
  });

  it('goes down to the next group from inside one, and nowhere from inside the last', () => {
    start();
    press('First, 2001');
    expect(marked(press('Next group'))).toBe('Beta');
    press('Beta');
    press('Third, 2003');
    expect(marked(press('Next group'))).toBeUndefined();
    expect(ring).not.toHaveBeenCalled();
  });

  it('closes, having changed nothing', () => {
    start();
    drawn.buttons.get('Close')!();
    expect(closed).toHaveBeenCalled();
    expect(isDirty()).toBe(false);
  });
});

describe('a tile in the editor', () => {
  const tile = (link: 'required' | null) =>
    renderToStaticMarkup(
      <EditCard
        groupId="a"
        sectionId="a-1"
        index={0}
        item={film(1, 'First')}
        row={undefined}
        owned
        held={false}
        link={link}
        menu={null}
        onPress={() => undefined}
        onMenu={() => undefined}
        onDragStart={() => undefined}
      />
    );

  it('is marked when the work has a link, in the colour of its kind', () => {
    expect(tile('required')).toContain('link-icon rel-required');
    expect(tile('required')).toContain('aria-label="Required"');
    expect(tile(null)).not.toContain('link-icon');
  });
});

describe('a physical key beside the on-screen keyboard', () => {
  const press = (key: string, ctrlKey = false) => {
    let value = 'ab';
    const taken = typedKey({ key, ctrlKey, altKey: false, metaKey: false }, value, (v) => (value = v));
    return [taken, value];
  };

  it('types and deletes, and leaves other keys alone', () => {
    expect(press('č')).toEqual([true, 'abč']);
    expect(press('Backspace')).toEqual([true, 'a']);
    expect(press('Enter')).toEqual([false, 'ab']);
    expect(press('v', true)).toEqual([false, 'ab']);
  });
});
