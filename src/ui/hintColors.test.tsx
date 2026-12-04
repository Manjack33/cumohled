/**
 * "What to watch before" on a title's page: only the word for the kind of link
 * takes the kind's colour. No DOM: the part is drawn to markup, its data given.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const pass = vi.hoisted(() => ({ default: ({ children }: { children?: ReactNode }) => children }));
vi.mock('./FocusGroup', () => ({ ...pass, FocusProvider: pass.default }));
vi.mock('./focusGroups', () => ({
  useFocusLeaf: () => ({ ref: { current: null }, focused: false, navProps: {} }),
}));
vi.mock('./useHoldPress', () => ({ useHoldPress: () => ({ onContextMenu: () => undefined }) }));
vi.mock('./useWheelStep', () => ({ useWheelStep: () => undefined, useScrolledMark: () => undefined }));
vi.mock('./watchedActions', () => ({ toggleWorkWatched: vi.fn(), useWatchedChanged: () => undefined }));
vi.mock('./Art', () => ({ default: () => null }));
vi.mock('../i18n', async (original) => ({ ...(await original<typeof import('../i18n')>()), useAppLanguage: () => 'en' }));
vi.mock('../universes/useTitles', () => ({ useAllTitlesReload: () => [[], () => undefined] }));
vi.mock('../universes/useWorkWatched', () => ({ useWorkWatched: () => new Set() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('../universes/text', async (original) => {
  const film = (n: number, hints?: object) => ({
    id: `movie:${n}`,
    kind: 'movie',
    tmdb: { type: 'movie', id: n },
    title: `F${n}`,
    year: 2000 + n,
    hints,
  });
  const items = [film(1), film(2), film(3), film(4, { required: ['movie:1'], optional: ['movie:2'], references: ['movie:3'] })];
  const def = { id: 'u', name: 'U', version: 1, sections: [{ id: 's', items }] };
  return { ...(await original<typeof import('../universes/text')>()), useUniverses: () => [def] };
});

const { default: UniverseSection } = await import('./UniverseSection');

describe('what to watch before', () => {
  const html = renderToStaticMarkup(
    <UniverseSection
      part="hints"
      title={{ provider: 'tmdb', provider_id: '4', kind: 'movie' }}
      onOpenUniverse={() => undefined}
      onOpenTitle={() => undefined}
      onOpenMissing={() => undefined}
    />
  );

  it('colours the word of each kind, not the year beside it', () => {
    for (const [kind, word, year] of [
      ['required', 'Required', 2001],
      ['optional', 'Optional', 2002],
      ['references', 'Referenced', 2003],
    ]) {
      expect(html).toContain(`<span class="universe-hint-year">${year} · </span><span class="rel-${kind}">${word}</span>`);
    }
  });

  it('keeps the frame in the group’s colour', () => {
    expect(html).toContain('class="card universe-hint "');
    expect(html).toContain('--group-color:');
  });
});
