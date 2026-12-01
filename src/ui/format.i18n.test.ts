/** The shared formats, in the app's language. */
import { afterEach, describe, expect, it } from 'vitest';
import { showLanguageForTest } from '../i18n';
import { endsAtLabel, formatBytes, kindWord } from './format';

afterEach(() => showLanguageForTest('en'));

describe('formats in the app’s language', () => {
  it('writes sizes with its decimal mark, and without grouping', () => {
    expect(formatBytes(1503238553)).toBe('1.4 GB');
    expect(formatBytes(1023 * 1024)).toBe('1023.0 KB');
    expect(formatBytes(0)).toBe('0 B');
    showLanguageForTest('cs');
    expect(formatBytes(1503238553)).toBe('1,4 GB');
  });

  it('names a folder’s kind', () => {
    expect([kindWord('movies'), kindWord('tv'), kindWord('videos')]).toEqual(['Movies', 'TV shows', 'Videos']);
    showLanguageForTest('cs');
    expect([kindWord('movies'), kindWord('tv'), kindWord('videos')]).toEqual(['Filmy', 'Seriály', 'Videa']);
  });

  it('says when a film ends by its clock', () => {
    showLanguageForTest('cs');
    const now = new Date(2026, 11, 1, 22, 0).getTime();
    expect(endsAtLabel(0, 40 * 60, now)).toBe('22:40');
  });
});
