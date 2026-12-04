/**
 * A film of a series not in the library says which it is: missing, or still to
 * come. No DOM: the card is drawn to markup, the focus engine stood in for.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { OtherFilm, Title } from './api';
import { gridKey, seriesEntry } from './filmShelf';
import OtherFilmCard from './OtherFilmCard';

const pass = vi.hoisted(() => ({ default: ({ children }: { children?: ReactNode }) => children }));
vi.mock('./FocusGroup', () => ({ ...pass, FocusProvider: pass.default }));
vi.mock('./focusGroups', () => ({
  useFocusLeaf: () => ({ ref: { current: null }, focused: false, navProps: {} }),
}));
vi.mock('./useHoldPress', () => ({ useHoldPress: () => ({ onContextMenu: () => undefined }) }));
vi.mock('./watchedActions', () => ({ toggleFilmWatched: vi.fn() }));
vi.mock('./Art', () => ({ default: () => null }));
vi.mock('./ScrollingText', () => ({ default: ({ children }: { children?: ReactNode }) => <span>{children}</span> }));
vi.mock('../i18n', async (original) => ({ ...(await original<typeof import('../i18n')>()), useAppLanguage: () => 'en' }));
vi.mock('../metadata/seriesNames', () => ({ useFilmSeriesName: () => 'The Saga' }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const film: OtherFilm = {
  tmdb_id: '101',
  title_id: null,
  title: 'Part Two',
  year: 2027,
  poster_url: null,
  poster_path: null,
  watched: false,
  upcoming: false,
  collection_id: '9',
  collection_name: 'The Saga Collection',
};

const html = (over: Partial<OtherFilm> = {}) =>
  renderToStaticMarkup(<OtherFilmCard film={{ ...film, ...over }} focusKey="x" />);

describe('a film of a series not in the library', () => {
  it('is dimmed and says so, with its series at the foot', () => {
    expect(html()).toContain('universe-missing');
    expect(html()).toContain('Not in library');
    expect(html()).toContain('The Saga<');
  });

  it('says it is upcoming when it is not out', () => {
    const upcoming = html({ upcoming: true });
    expect(upcoming).toContain('>Upcoming<');
    expect(upcoming).not.toContain('Not in library');
  });

  it('has its tick, on when watched', () => {
    expect(html()).toContain('aria-pressed="false"');
    expect(html({ watched: true })).toContain('aria-pressed="true"');
  });

  it('has no tick while it is upcoming, watched or not', () => {
    expect(html({ upcoming: true })).not.toContain('card-tick');
    expect(html({ upcoming: true, watched: true })).not.toContain('card-tick');
  });

  it('keeps one key in a grid, with or without a title row', () => {
    const key = (title_id: number | null) => gridKey('grid', seriesEntry({ other: { ...film, title_id } }));
    expect([key(null), key(5)]).toEqual(['grid:m101', 'grid:m101']);
    expect(gridKey('grid', seriesEntry({ held: { id: 7 } as Title }))).toBe('grid:7');
  });
});
