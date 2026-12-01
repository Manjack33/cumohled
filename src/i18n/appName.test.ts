/** The running code names the app from the language files, never by writing the name. */
import { describe, expect, it } from 'vitest';
import whatLeaves from '../trust/whatLeaves.json';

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
    const words = JSON.stringify(whatLeaves);
    expect(words).not.toContain('Skrin');
    expect(words).toContain('{app}');
  });
});
