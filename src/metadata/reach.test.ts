/**
 * What is said when a service gives no answer: which one, why, and that some
 * networks block it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const answers = new Map<string, { reached: boolean; status: number | null; cause: string }>();
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: { host: string }) => {
    if (command !== 'check_reach') return null;
    return answers.get(args.host) ?? { reached: false, status: null, cause: 'other' };
  }),
}));

const { explainUnreachable } = await import('./reach');
const { Unreachable, TMDB_HOSTS } = await import('./providers');

const tmdb = () => new Unreachable('TMDB', TMDB_HOSTS);

beforeEach(() => answers.clear());

describe('explainUnreachable', () => {
  it('names the service and why, and mentions both the connection and a block', async () => {
    answers.set('api.themoviedb.org', { reached: false, status: null, cause: 'dns' });
    expect(await explainUnreachable(tmdb())).toBe(
      'TMDB (api.themoviedb.org or api.tmdb.org) could not be reached: its name could not be looked up. ' +
        'Check the internet connection; some networks block it.'
    );
  });

  it('says so when TMDB answers on the second look', async () => {
    answers.set('api.tmdb.org', { reached: true, status: 404, cause: '' });
    expect(await explainUnreachable(tmdb())).toMatch(/answers now/);
  });
});
