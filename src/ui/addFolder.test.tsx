/**
 * "Add folder": a page of one kind adds the chosen folder as that kind without
 * asking; elsewhere Movies or TV shows is asked. The hook is taken from a
 * static render and its handler called, as there is no DOM here.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryKind, LibraryRoot } from '../library/api';

const calls = vi.hoisted(() => ({
  invoke: vi.fn(),
  scan: vi.fn(async () => ({ status: 'done' })),
}));
const buttons = vi.hoisted(() => new Map<string, () => void>());
vi.mock('@tauri-apps/api/core', () => ({ invoke: calls.invoke }));
vi.mock('../library/folders', () => ({ chooseFolder: vi.fn(async () => '/media/New') }));
vi.mock('../library/pipeline', () => ({ runScanPipeline: calls.scan }));
vi.mock('./FocusButton', () => ({
  default: ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) => {
    buttons.set(String(children), onSelect);
    return <button>{children}</button>;
  },
}));
vi.mock('./FocusGroup', () => ({ default: ({ children }: { children: ReactNode }) => children }));

const { default: AddFolder, addAs, useAddFolder } = await import('./AddFolder');

let inside: Partial<LibraryRoot>[] = [];
let roots: Partial<LibraryRoot>[] = [];
beforeEach(() => {
  inside = [];
  roots = [];
  buttons.clear();
  calls.scan.mockClear();
  calls.invoke.mockReset();
  calls.invoke.mockImplementation(async (command: string) =>
    command === 'library_roots_inside' ? inside : command === 'list_library_roots' ? roots : 1
  );
});

async function press(kind?: LibraryKind) {
  const changed = vi.fn();
  let pick = () => {};
  function Page() {
    pick = useAddFolder(changed, kind).pick;
    return null;
  }
  renderToStaticMarkup(<Page />);
  pick();
  await new Promise((done) => setTimeout(done, 0));
  return changed;
}
const addedAs = () =>
  calls.invoke.mock.calls.filter(([c]) => c === 'add_library_root').map(([, args]) => args.kind);

describe('the "Add folder" button of a page', () => {
  it.each(['movies', 'tv'] as const)('adds as %s on a page of that kind, then scans', async (kind) => {
    const changed = await press(kind);
    expect(addedAs()).toEqual([kind]);
    expect(calls.scan).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalled();
  });

  it('adds nothing by itself where the kind is not known', async () => {
    await press();
    expect(addedAs()).toEqual([]);
    expect(calls.scan).not.toHaveBeenCalled();
  });

  it('adds nothing before a merge is answered', async () => {
    inside = [{ id: 1, path: '/media/New/Old', kind: 'tv' }];
    await press('tv');
    expect(addedAs()).toEqual([]);
    expect(calls.scan).not.toHaveBeenCalled();
  });
});

describe('what is asked about a chosen folder', () => {
  const draw = (merge?: Parameters<typeof AddFolder>[0]['merge']) =>
    renderToStaticMarkup(
      <AddFolder path="/media/New" merge={merge} onAdded={() => {}} onCancel={() => {}} />
    );

  it('is Movies or TV shows', () => {
    const html = draw();
    expect(html).toContain('<button>Movies</button>');
    expect(html).toContain('<button>TV shows</button>');
  });

  it('is only the merge where the kind was known', () => {
    const root = { id: 1, path: '/media/New/Old', kind: 'tv' } as LibraryRoot;
    const html = draw({ kind: 'tv', inside: [root] });
    expect(html).toContain('/media/New/Old');
    expect(html).not.toContain('<button>Movies</button>');
  });
});

describe('a folder already in the library as another kind', () => {
  beforeEach(() => {
    // As the library compares paths: case and a trailing slash do not count.
    roots = [{ id: 1, path: '/media/new/', kind: 'tv' }];
  });
  const changing = () =>
    calls.invoke.mock.calls.map(([c]) => c).filter((c) => c === 'add_library_root' || c === 'merge_library_roots');

  it('is said to be that', async () => {
    expect(await addAs('/media/New', 'movies')).toEqual({ already: 'tv' });
    expect(changing()).toEqual([]);
  });

  it('is neither added nor scanned from a page of one kind', async () => {
    const changed = await press('movies');
    expect(changing()).toEqual([]);
    expect(calls.scan).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it('is neither added nor taken as added by the question of the kind', async () => {
    const added = vi.fn();
    renderToStaticMarkup(<AddFolder path="/media/New" onAdded={added} onCancel={() => {}} />);
    buttons.get('Movies')!();
    await new Promise((done) => setTimeout(done, 0));
    expect(changing()).toEqual([]);
    expect(added).not.toHaveBeenCalled();
  });

  it('is added as before where the kind is the same', async () => {
    await press('tv');
    expect(addedAs()).toEqual(['tv']);
  });
});
