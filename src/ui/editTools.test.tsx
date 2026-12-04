/**
 * The editor's group dialog (rename, delete, and where there is no delete), and
 * a physical keyboard beside the on-screen one. No DOM: the dialog's controls
 * are taken as drawn and their handlers called.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const drawn = vi.hoisted(() => ({
  fields: new Map<string, (value: string) => void>(),
  confirms: new Map<string, () => void>(),
}));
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
vi.mock('./EditDialog', () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock('./EditInput', () => ({ default: () => null }));
vi.mock('./FocusButton', () => ({ default: () => null }));
vi.mock('./FocusGroup', () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const { GroupDialog } = await import('./GroupDialog');
const { currentDraft, dropDraft, startDraft } = await import('../universes/draft');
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

afterEach(() => dropDraft());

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
