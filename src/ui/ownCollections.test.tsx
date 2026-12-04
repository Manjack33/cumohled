/**
 * Own collections are not made anywhere; those kept stay usable. Drawn without
 * a DOM, as the other page tests.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const buttons = vi.hoisted(() => new Set<string>());
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }));
vi.mock('./FocusButton', () => ({
  default: ({ children, focusKey }: { children: ReactNode; focusKey?: string }) => {
    buttons.add(focusKey ?? 'back');
    return <button>{children}</button>;
  },
}));
vi.mock('./ConfirmButton', () => ({
  default: ({ focusKey }: { focusKey: string }) => {
    buttons.add(focusKey);
    return null;
  },
}));
vi.mock('./FocusGroup', () => ({
  default: ({ children }: { children: ReactNode }) => children,
  FocusProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./focusGroups', () => ({ useNavGroup: () => ({ ref: { current: null }, focusKey: 'page' }) }));
vi.mock('./focusStore', () => ({ useLanding: () => undefined }));
vi.mock('./CardGrid', () => ({ default: () => null }));
vi.mock('../library/collections', async (original) => ({
  ...(await original<typeof import('../library/collections')>()),
  useSavedCollections: () => [{ id: 'mine', rule: { traits: ['4k'] } }],
  useTitleTraits: () => new Map(),
}));

const { default: CollectionPage } = await import('./CollectionPage');
const { SHOW_OWN_COLLECTIONS } = await import('./features');

const page = (id: string | null) =>
  renderToStaticMarkup(<CollectionPage titles={[]} id={id} onSelect={() => {}} onBack={() => {}} onSaved={() => {}} />);

beforeEach(() => buttons.clear());

describe('own collections', () => {
  it('cannot be made', () => {
    expect(SHOW_OWN_COLLECTIONS).toBe(false);
    page(null);
    expect(buttons.has('collection-save')).toBe(false);
  });

  it('are still shown, changed and deleted once kept', () => {
    expect(page('mine')).toContain('4K');
    expect(buttons.has('collection-delete')).toBe(true);
    expect(buttons.has('collection-unwatched')).toBe(true);
  });
});
