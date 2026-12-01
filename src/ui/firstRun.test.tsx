/** The first run: a page of languages, then the questions about the library. */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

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

const { default: FirstRun } = await import('./FirstRun');
const { detailsLanguage } = await import('../metadata/detailsLanguage');
const { setAppLanguage } = await import('../i18n');

afterEach(async () => {
  await setAppLanguage('en');
});

const page = (startPage: 1 | 2) =>
  renderToStaticMarkup(<FirstRun onScan={() => undefined} startPage={startPage} />);

describe('the first page', () => {
  it('welcomes by name and asks four language questions', () => {
    const html = page(1);
    expect(html).toMatch(/Welcome to \S+/);
    expect(html.match(/first-run-num">\d</g)).toHaveLength(4);
    for (const text of ['App language', 'Audio language', 'Subtitles', 'Film and show details', 'Next']) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain('Where are your movies and shows?');
  });

  it('asks in Czech once Czech is chosen', async () => {
    await setAppLanguage('cs');
    const html = page(1);
    expect(html).toContain('Vítejte');
    expect(html).toContain('Další');
  });
});

describe('the second page', () => {
  it('is the setup, without the welcome, the lede or the quiet line, and can go back', () => {
    const html = page(2);
    expect(html).not.toContain('Welcome to');
    expect(html).not.toContain('A few questions');
    expect(html).not.toContain('Keep everything on this computer');
    expect(html).toContain('Back');
    expect(html).toContain('Where are your movies and shows?');
    expect(html).toMatch(/first-run-num">1</);
  });

  it('is in Czech once Czech is chosen', async () => {
    await setAppLanguage('cs');
    const html = page(2);
    expect(html).toContain('Zpět');
    expect(html).not.toContain('Where are your movies');
  });
});

describe('the Scan button', () => {
  it('no longer promises more questions: Home opens after it', async () => {
    const en = (await import('../../languages/en.json')).default as unknown as Record<string, string>;
    const cs = (await import('../../languages/cs.json')).default as unknown as Record<string, string>;
    expect(en['firstRun.scan.some']).not.toMatch(/question/i);
    expect(cs['firstRun.scan.some']).not.toMatch(/otázk/i);
  });
});

describe('choosing Czech on the first page', () => {
  it('makes the details language Czech at once, even after English was read', async () => {
    expect(await detailsLanguage()).toBe('en');
    await setAppLanguage('cs');
    expect(await detailsLanguage()).toBe('cs-CZ');
  });
});
