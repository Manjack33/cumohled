/**
 * The rows of a folder's tree in Settings → Library: which buttons each has.
 * Drawn without a DOM, as the other page tests.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TreeFile, TreeFolder } from '../library/fileTree';

const buttons = vi.hoisted(() => [] as string[]);
const button = vi.hoisted(
  () =>
    ({ children }: { children: ReactNode }) => {
      buttons.push([children].flat().filter((c) => typeof c === 'string').join(''));
      return <button>{children}</button>;
    }
);
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }));
vi.mock('../library/FilePath', () => ({ default: ({ path }: { path: string }) => <div>{path}</div> }));
vi.mock('./FocusButton', () => ({ default: button }));
vi.mock('./ConfirmButton', () => ({ default: button }));
vi.mock('./FocusGroup', () => ({
  default: ({ children }: { children: ReactNode }) => children,
  FocusProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./focusGroups', () => ({ useFocusGroup: () => ({ ref: { current: null }, focusKey: 'menu' }) }));

const { FileRow, FolderLine } = await import('./FolderTree');
const { default: ScopeDialog } = await import('./ScopeDialog');

const file: TreeFile = {
  file_id: 1,
  path: '/tv/Show/S01E05.mkv',
  file_name: 'S01E05.mkv',
  missing: false,
  match_status: 'matched',
  title_id: 1,
  title: 'Show',
  year: null,
  is_series: true,
  season: 1,
  episode: 5,
  episode_last: null,
  episode_name: null,
};
const folder: TreeFolder = { path: '/tv/Show', name: 'Show', total: 8, identified: 6, episodes: 8 };
const nothing = () => {};

const row = (videos: boolean) =>
  renderToStaticMarkup(
    <FileRow
      file={videos ? { ...file, match_status: 'video', title: null } : file}
      videos={videos}
      onPlay={nothing}
      onAgain={nothing}
      onUnlink={nothing}
    />
  );

const line = (videos: boolean, over: Partial<TreeFolder> = {}) =>
  renderToStaticMarkup(
    <FolderLine
      rootId={1}
      folder={{ ...folder, ...over }}
      videos={videos}
      open={false}
      onToggle={nothing}
      onAgain={nothing}
      onUnlink={nothing}
    />
  );

beforeEach(() => {
  buttons.length = 0;
});

describe('a file’s row', () => {
  it('says what the file is, with Play, Identify again and Unlink', () => {
    expect(row(false)).toContain('Show · S01E05');
    expect(buttons).toEqual(['Play', 'Identify again', 'Unlink']);
  });

  it('only plays a Videos folder’s file', () => {
    row(true);
    expect(buttons).toEqual(['Play']);
  });
});

describe('a folder’s line', () => {
  it('counts what is recognised, with two buttons beside the name for episodes', () => {
    expect(line(false)).toContain('recognised 6/8');
    expect(buttons.slice(1)).toEqual(['Identify again', 'Unlink']);
  });

  it('has only the name without episodes, or in a Videos folder', () => {
    line(false, { episodes: 0 });
    expect(buttons).toHaveLength(1);
    buttons.length = 0;
    line(true, { total: 0 });
    expect(buttons).toHaveLength(1);
  });
});

describe('the question about how far', () => {
  it('offers each choice with its count, and Cancel', () => {
    renderToStaticMarkup(
      <ScopeDialog
        action="unlink"
        name="S01E05.mkv"
        options={[
          { kind: 'episode', ids: [1] },
          { kind: 'season', ids: [1, 2] },
          { kind: 'series', ids: [1, 2, 3] },
        ]}
        onChoose={nothing}
        onCancel={nothing}
      />
    );
    expect(buttons).toEqual(['Only this episode', 'The whole season (2 files)', 'The whole show (3 files)', 'Cancel']);
  });
});
