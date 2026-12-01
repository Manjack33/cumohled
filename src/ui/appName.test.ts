/** The interface names the app from the language files, never by writing the name. */
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob(['./*.ts', './*.tsx', '!./*.test.*'], {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

/** Source without comments. */
const code = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n');

describe('the names in src/ui', () => {
  it('has files to look at', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
  });

  it.each(Object.entries(sources))('%s does not write "Skrin"', (_path, text) => {
    expect(code(text)).not.toContain('Skrin');
  });
});
