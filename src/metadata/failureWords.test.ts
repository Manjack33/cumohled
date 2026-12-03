import { afterEach, describe, expect, it } from 'vitest';
import { failureWords } from './failureWords';
import { describeError } from '../ui/errors';
import { showLanguageForTest } from '../i18n';

const REACH = [
  'TMDB (api.themoviedb.org or api.tmdb.org) did not answer, but answers now. Try again.',
  'TMDB (api.themoviedb.org or api.tmdb.org) could not be reached: the connection was refused. Check the internet connection; some networks block it.',
];

describe('failureWords', () => {
  afterEach(() => showLanguageForTest('en'));

  it.each([
    ...REACH,
    'TMDB could not be reached at api.themoviedb.org or api.tmdb.org',
    'TMDB /search/movie: no answer within 30 s',
    'TMDB /search/movie: the service asked for a wait of 90 s; try again later',
    'TMDB sent an answer Čumahleď could not read',
    'Keep everything on this computer is on, so Čumahleď does not ask the internet for this.',
    "IMDb's list of titles is not downloaded yet",
  ])('says in English what was said: %s', (sentence) => {
    expect(failureWords(`Dune: ${sentence}`)).toBe(`Dune: ${sentence}`);
  });

  it('says them in Czech, keeping what stands around', () => {
    showLanguageForTest('cs');
    for (const sentence of REACH) {
      const said = failureWords(`Dune: ${sentence}`);
      expect(said).toMatch(/^Dune: .*api\.themoviedb\.org nebo api\.tmdb\.org/);
      expect(said).not.toMatch(/answer|reached|connection/);
      // The same on screen, not taken for a plain refused connection.
      expect(describeError(sentence)).toBe(failureWords(sentence));
    }
    expect(failureWords('Dune: TMDB /search/movie: no answer within 30 s')).toBe(
      'Dune: TMDB /search/movie: žádná odpověď do 30 s'
    );
  });
});
