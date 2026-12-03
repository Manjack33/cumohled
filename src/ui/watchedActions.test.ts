import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Title } from './api';
import type { UniverseItem } from '../universes/types';

const api = vi.hoisted(() => ({
  setTitleWatched: vi.fn(),
  loadProviderKeys: vi.fn(),
  prepareTitle: vi.fn(),
}));
vi.mock('../player/api', () => ({ setTitleWatched: api.setTitleWatched }));
vi.mock('../metadata/match', () => ({
  loadProviderKeys: api.loadProviderKeys,
  prepareTitle: api.prepareTitle,
}));

import {
  onWatchedChanged,
  toggleFilmsWatched,
  toggleTitleWatched,
  toggleWorkWatched,
  watchedNote,
} from './watchedActions';

const title = (id: number, kind = 'movie') => ({ id, kind, title: `T${id}` }) as Title;
const show: UniverseItem = {
  id: 'tv:7:s2',
  kind: 'season',
  tmdb: { type: 'tv', id: 7 },
  season: 2,
  seasonTo: 3,
  title: 'Example Show',
  year: 2000,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  api.setTitleWatched.mockResolvedValue(1);
  api.loadProviderKeys.mockResolvedValue({ tmdb: 'key' });
  api.prepareTitle.mockResolvedValue(42);
});

describe('marking from a tile', () => {
  it('sets the opposite of what is shown, on held files only outside a universe', async () => {
    await toggleTitleWatched(title(1), true);
    expect(api.setTitleWatched).toHaveBeenCalledWith(1, { includeUnowned: false }, false);
  });

  it('takes a work’s own seasons, unowned episodes too, in a universe', async () => {
    await toggleWorkWatched(show, title(5, 'series'), 'Example Show', false);
    expect(api.setTitleWatched).toHaveBeenCalledWith(5, { from: 2, to: 3, includeUnowned: true }, true);
    expect(api.prepareTitle).not.toHaveBeenCalled();
  });

  it('fetches a work with no title row first', async () => {
    await toggleWorkWatched(show, null, 'Example Show', false);
    expect(api.prepareTitle).toHaveBeenCalledWith('tmdb', '7', true, { tmdb: 'key' });
    expect(api.setTitleWatched).toHaveBeenCalledWith(42, expect.anything(), true);
  });

  it('says so, and marks nothing, with no key to fetch it with', async () => {
    api.loadProviderKeys.mockResolvedValue({ tmdb: null });
    await toggleWorkWatched(show, null, 'Example Show', false);
    expect(api.setTitleWatched).not.toHaveBeenCalled();
    expect(watchedNote()).toContain('Example Show');
    expect(watchedNote()).toContain('TMDB');
  });

  it('fetches the episodes of a show whose row has none, and says so if still none', async () => {
    api.setTitleWatched.mockResolvedValue(0);
    await toggleWorkWatched(show, title(5, 'series'), 'Example Show', false);
    expect(api.prepareTitle).toHaveBeenCalledTimes(1);
    expect(api.setTitleWatched).toHaveBeenCalledTimes(2);
    expect(watchedNote()).toContain('Example Show');
  });

  it('ignores a second press while the first is still at work', async () => {
    let finish: (n: number) => void = () => undefined;
    api.setTitleWatched.mockReturnValue(new Promise<number>((resolve) => (finish = resolve)));
    const first = toggleTitleWatched(title(1, 'series'), false);
    await toggleTitleWatched(title(1, 'series'), false);
    finish(12);
    await first;
    expect(api.setTitleWatched).toHaveBeenCalledTimes(1);
    // Done: the next press counts again.
    api.setTitleWatched.mockResolvedValue(12);
    await toggleTitleWatched(title(1, 'series'), true);
    expect(api.setTitleWatched).toHaveBeenCalledTimes(2);
  });

  it('marks every film of a series of films', async () => {
    await toggleFilmsWatched({ id: 'c', title: 'Saga', films: [title(1), title(2)] }, false);
    expect(api.setTitleWatched.mock.calls.map((c) => [c[0], c[2]])).toEqual([
      [1, true],
      [2, true],
    ]);
  });

  it('has the library read again, after a failure too, and says what failed', async () => {
    const reread = vi.fn();
    const stop = onWatchedChanged(reread);
    await toggleTitleWatched(title(1), false);
    api.setTitleWatched.mockRejectedValue('disk full');
    await toggleTitleWatched(title(1), false);
    stop();
    await toggleTitleWatched(title(1), false);
    expect(reread).toHaveBeenCalledTimes(2);
    expect(watchedNote()).toContain('T1');
  });
});
