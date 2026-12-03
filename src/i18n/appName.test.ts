/** The running code names the app from the language files, never by writing the name. */
import { describe, expect, it } from 'vitest';
import en from '../../languages/en.json';
import cs from '../../languages/cs.json';

const sources = import.meta.glob(
  ['../**/*.ts', '../**/*.tsx', '!../**/*.test.*', '!../dev/**', '!../vite-env.d.ts'],
  { eager: true, query: '?raw', import: 'default' }
) as Record<string, string>;

/** Source without comments. */
const code = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .map((line) => line.replace(/(^|\s)\/\/\s.*$/, '$1'))
    .join('\n');

describe('the names in src', () => {
  it('has files to look at', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(200);
  });

  it.each(Object.entries(sources))('%s does not write "Skrin"', (_path, text) => {
    expect(code(text)).not.toContain('Skrin');
  });

  it('says {app} on the privacy page, not the name', () => {
    for (const texts of [en, cs]) {
      const words = JSON.stringify(
        Object.entries(texts as unknown as Record<string, unknown>).filter(
          ([key]) => key.startsWith('privacy.') && key !== 'privacy.basedOn'
        )
      );
      expect(words).not.toContain('Skrin');
      expect(words).toContain('{app}');
    }
  });

  it('writes the name nowhere in the running code either: it is in the language files', () => {
    const written = Object.entries(sources)
      .filter(([, text]) => code(text).includes('Čumahleď'))
      .map(([path]) => path);
    expect(written).toEqual([]);
  });
});

describe('the language files', () => {
  it.each([
    ['en', en],
    ['cs', cs],
  ])('%s says "Skrin" only where it says where the app comes from', (_code, texts) => {
    const named = Object.entries(texts as unknown as Record<string, unknown>)
      .filter(([, text]) => typeof text === 'string' && text.includes('Skrin'))
      .map(([key]) => key);
    expect(named).toEqual(['privacy.basedOn']);
  });
});
