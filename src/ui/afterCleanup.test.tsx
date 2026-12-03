/**
 * What the app says once TMDB is the only service that identifies titles, and
 * what it still owes the sources of text it keeps.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.stubEnv('VITE_TMDB_API_KEY', '');
// The app's stores give no server snapshot; rendering to markup asks for one.
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return {
    ...react,
    useSyncExternalStore: <T,>(subscribe: (change: () => void) => () => void, read: () => T) =>
      react.useSyncExternalStore(subscribe, read, read),
  };
});
vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (path: string, scheme = 'asset') => `${scheme}://localhost/${path}`,
  invoke: vi.fn(async () => null),
}));

import detailSource from './TitleDetail.tsx?raw';
import introsSource from './IntrosSetup.tsx?raw';
import settingsSource from './Settings.tsx?raw';
import security from '../../SECURITY.md?raw';
import en from '../../languages/en.json';
import cs from '../../languages/cs.json';

const { default: FirstRun } = await import('./FirstRun');
const { adviceFor } = await import('../library/fixAdvice');
const { NO_KEY_REASON } = await import('../metadata/match');

/** Source text with string concatenations and line breaks joined up. */
const joined = (source: string) => source.replace(/' \+\s*'/g, '').replace(/\s+/g, ' ');

describe('a build with no TMDB key', () => {
  it('says on the first run that nothing is identified without one', () => {
    const html = renderToStaticMarkup(<FirstRun onScan={() => undefined} startPage={2} />);
    expect(html).toContain('TMDB key');
    expect(html).toContain('films and shows are not identified');
    expect(html).toContain('Needs attention');
    expect(html).not.toContain('Everything is identified without it');
    expect(html).not.toContain('first-run-optional');
  });

  it('says the same in Settings', () => {
    expect(settingsSource.includes("t('settings.ratings.noKey')")).toBe(true);
    expect(en['settings.ratings.noKey']).toContain('Without a TMDB key films and shows are not identified');
    expect(joined(settingsSource).includes('titles come from the file names alone')).toBe(false);
  });

  it('advises adding a key, not a search that cannot run', () => {
    const advice = adviceFor(NO_KEY_REASON);
    expect(advice).toContain('TMDB key');
    expect(advice).not.toContain('Search for it below');
  });

  it('keeps the old advice for a refusal stored by an earlier version', () => {
    expect(adviceFor('no provider available')).toContain('Search for it below');
  });
});

describe('text kept from Wikipedia', () => {
  it('is still credited on the title page', () => {
    expect(detailSource.includes("title.provider === 'wikidata'")).toBe(true);
    expect(detailSource.includes("t('detail.wikipedia')")).toBe(true);
    for (const words of [en, cs]) {
      expect((words as Record<string, unknown>)['detail.wikipedia']).toContain('CC BY-SA');
    }
  });
});

describe('what the intro lookups are said to send', () => {
  it("includes the file's length for TheIntroDB wherever it is described", () => {
    expect(settingsSource.includes("t('settings.theIntroDb.hint')")).toBe(true);
    expect(introsSource.includes("t('setup.intros.sends'")).toBe(true);
    const said = {
      settings: en['settings.theIntroDb.hint'],
      setup: en['setup.intros.sends'],
      security: joined(security),
    };
    const silent = Object.entries(said)
      .filter(([, words]) => !words.includes('how long the file is'))
      .map(([name]) => name);
    expect(silent).toEqual([]);
  });
});
