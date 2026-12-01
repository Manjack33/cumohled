/** The language rows Settings and the first-run page share. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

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

const { AudioLanguageRow, SubtitlesRow } = await import('./LanguageSection');

describe('the language rows', () => {
  it('offer the five subtitle choices, None chosen to begin with', () => {
    const html = renderToStaticMarkup(<SubtitlesRow onError={() => undefined} />);
    for (const label of ['None', 'English', 'English forced', 'Czech', 'Czech forced']) {
      expect(html).toContain(label);
    }
    expect(html).toMatch(/choice chosen[^>]*><span class="choice-tick">✓<\/span>None</);
  });

  it('offer Czech for the sound on an English system', () => {
    const html = renderToStaticMarkup(<AudioLanguageRow onError={() => undefined} />);
    expect(html).toContain('Czech');
  });
});
