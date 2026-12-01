/**
 * Ids from an NFO or a name: which of them TMDB is asked about.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('./providers', async (original) => ({
  ...(await original<typeof import('./providers')>()),
  tmdbFindByImdb: vi.fn(async () => null),
  tmdbFindByTvdb: vi.fn(async (_key: string, tvdb: string) => (tvdb === '81189' ? '1396' : null)),
}));

const { resolveIds } = await import('./nfo');

const key = { tmdb: 'k', tmdbSource: 'own' as const };
const none = { tmdb: null, tmdbSource: null };

describe('resolveIds', () => {
  it('finds a show by its TheTVDB number through TMDB', async () => {
    expect(await resolveIds({ tmdb: null, imdb: null, tvdb: '81189' }, true, key)).toEqual({
      provider: 'tmdb',
      providerId: '1396',
      via: 'tvdb:81189',
    });
  });

  it('resolves nothing without a key', async () => {
    expect(await resolveIds({ tmdb: '1', imdb: 'tt1', tvdb: '81189' }, true, none)).toBeNull();
  });
});
