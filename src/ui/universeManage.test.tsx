/**
 * "Remove" and "Manage universes": what the dialogs say and hand back. Drawn
 * without a DOM, their buttons' handlers called.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const buttons = vi.hoisted(() => new Map<string, { onSelect: () => void; disabled: boolean }>());
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('./FocusButton', () => ({
  default: ({ children, focusKey, onSelect, disabled = false }: { children: ReactNode; focusKey?: string; onSelect: () => void; disabled?: boolean }) => {
    buttons.set(focusKey ?? String(children), { onSelect, disabled });
    return <button>{children}</button>;
  },
}));
vi.mock('./FocusGroup', () => ({
  default: ({ children }: { children: ReactNode }) => children,
  FocusProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./EditDialog', () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h2>{title}</h2>
      {children}
    </div>
  ),
}));

const { default: RemoveDialog, RemoveConfirm } = await import('./RemoveDialog');
const { default: ManageDialog } = await import('./ManageDialog');

beforeEach(() => buttons.clear());

const alpha = { id: 'a', name: 'Alpha', shipped: true, unsaved: false };
const mine = { id: 'u-1', name: 'Mine', shipped: false, unsaved: true };

describe('the remove dialog', () => {
  it('has no OK until something is ticked', () => {
    renderToStaticMarkup(<RemoveDialog universes={[alpha, mine]} onConfirm={() => {}} onCancel={() => {}} />);
    expect(buttons.get('remove-ok')?.disabled).toBe(true);
  });

  it('only asks on OK; nothing is removed yet', () => {
    const onConfirm = vi.fn();
    renderToStaticMarkup(<RemoveDialog universes={[alpha, mine]} initialTicked={['a']} onConfirm={onConfirm} onCancel={() => {}} />);
    buttons.get('remove-ok')!.onSelect();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('names what goes, says what stays, and that unsaved edits go', () => {
    const onConfirm = vi.fn();
    const html = renderToStaticMarkup(<RemoveConfirm chosen={[alpha, mine]} onConfirm={onConfirm} onCancel={() => {}} />);
    expect(html).toContain('Alpha, Mine');
    expect(html).toContain('what you have watched are not touched');
    expect(html).toContain('unsaved changes to Mine');
    expect(html).not.toContain('unsaved changes to Alpha');
    buttons.get('remove-confirm')!.onSelect();
    expect(onConfirm).toHaveBeenCalledWith(['a', 'u-1']);
  });
});

describe('the manage dialog', () => {
  const rows = [
    { id: 'a', name: 'Alpha', state: 'unchanged' as const, unsaved: false },
    { id: 'b', name: 'Beta', state: 'modified' as const, unsaved: false },
    { id: 'c', name: 'Gamma', state: 'removed' as const, unsaved: false },
  ];

  it('offers no restoring of an unchanged one', () => {
    const html = renderToStaticMarkup(<ManageDialog rows={rows} onDone={() => {}} onCancel={() => {}} />);
    expect(buttons.has('manage:a:restore')).toBe(false);
    for (const key of ['manage:a:keep', 'manage:a:copy', 'manage:b:restore', 'manage:c:restore']) expect(buttons.has(key)).toBe(true);
    for (const word of ['unchanged', 'modified', 'removed']) expect(html).toContain(word);
  });

  it('keeps everything unless told otherwise', () => {
    const onDone = vi.fn();
    renderToStaticMarkup(<ManageDialog rows={rows} onDone={onDone} onCancel={() => {}} />);
    buttons.get('manage-ok')!.onSelect();
    expect(onDone).toHaveBeenCalledWith([
      ['a', 'keep'],
      ['b', 'keep'],
      ['c', 'keep'],
    ]);
  });

  it('hands over the choices on OK only', () => {
    const onDone = vi.fn();
    const onCancel = vi.fn();
    renderToStaticMarkup(<ManageDialog rows={rows} initialChoices={{ b: 'restore', c: 'copy' }} onDone={onDone} onCancel={onCancel} />);
    buttons.get('manage-cancel')!.onSelect();
    expect(onCancel).toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    buttons.get('manage-ok')!.onSelect();
    expect(onDone).toHaveBeenCalledWith([
      ['a', 'keep'],
      ['b', 'restore'],
      ['c', 'copy'],
    ]);
  });
});
