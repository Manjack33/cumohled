import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Title } from './api';
import type { UniverseItem } from '../universes/types';
import type { ReleaseEntry } from '../metadata/releases';

const api = vi.hoisted(() => ({
  setTitleWatched: vi.fn(),
  setEpisodeWatched: vi.fn(),
  loadProviderKeys: vi.fn(),
  prepareTitle: vi.fn(),
}));
vi.mock('../player/api', () => ({
  setTitleWatched: api.setTitleWatched,
  setEpisodeWatched: api.setEpisodeWatched,
}));
vi.mock('../metadata/match', () => ({
  loadProviderKeys: api.loadProviderKeys,
  prepareTitle: api.prepareTitle,
}));

import {
  markReleaseWatched,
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

const release = (over: Partial<ReleaseEntry>): ReleaseEntry => ({
  kind: 'movie',
  tmdb_id: '101',
  title_id: null,
  title: 'Part Two',
  year: 2000,
  poster_url: null,
  poster_path: null,
  date: '2000-01-01',
  from: null,
  to: null,
  episodes: [],
  collection_id: null,
  collection_name: null,
  ...over,
});

describe('marking from a release tile', () => {
  it('marks the episodes the tile stands for, and no season', async () => {
    const episodes = [
      { season: 1, episode: 2 },
      { season: 2, episode: 1 },
    ];
    await markReleaseWatched(
      release({ kind: 'series', title_id: 5, from: episodes[0], to: episodes[1], episodes })
    );
    expect(api.setEpisodeWatched.mock.calls).toEqual([
      [5, 1, 2, true],
      [5, 2, 1, true],
    ]);
    expect(api.setTitleWatched).not.toHaveBeenCalled();
  });

  it('marks a film by its title row', async () => {
    await markReleaseWatched(release({ title_id: 8 }));
    expect(api.setTitleWatched).toHaveBeenCalledWith(8, { includeUnowned: true }, true);
    expect(api.prepareTitle).not.toHaveBeenCalled();
  });

  it('fetches a film with no title row first', async () => {
    await markReleaseWatched(release({}));
    expect(api.prepareTitle).toHaveBeenCalledWith('tmdb', '101', false, { tmdb: 'key' });
    expect(api.setTitleWatched).toHaveBeenCalledWith(42, { includeUnowned: true }, true);
  });

  it('says so with no key to fetch the film with', async () => {
    api.loadProviderKeys.mockResolvedValue({ tmdb: null });
    await markReleaseWatched(release({}));
    expect(api.setTitleWatched).not.toHaveBeenCalled();
    expect(watchedNote()).toContain('Part Two');
    expect(watchedNote()).toContain('TMDB');
  });

  it('has the lists read again before it takes another press', async () => {
    let finish: () => void = () => undefined;
    const reread = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const stop = onWatchedChanged(reread);
    const first = markReleaseWatched(release({ title_id: 8 }));
    await vi.waitFor(() => expect(reread).toHaveBeenCalledTimes(1));
    await markReleaseWatched(release({ title_id: 8 }));
    expect(api.setTitleWatched).toHaveBeenCalledTimes(1);
    finish();
    await first;
    stop();
  });
});
